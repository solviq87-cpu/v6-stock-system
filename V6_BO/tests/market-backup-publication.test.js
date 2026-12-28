'use strict';
// MD14 / MD15. Original publication methods, offline provider controls.
// No transport, market authorization or evidence of independent upstreams.
const test=require('node:test');
const assert=require('node:assert/strict');
const {createMarketBatchEvidence}=require('../src/core/market-batch-evidence');
const day='2026-12-28',at=Date.parse(day+'T10:10:00+08:00');
const version='a'.repeat(64);
const quote=(i,fields={})=>({code:String(600000+i),name:'离线核验',quoteSource:'tencent',quoteAt:at,
 receivedAt:at,priceBasis:'unadjusted',price:10.3,preClose:10,pct:3,tradeDate:day,volume:300000,
 volumeUnit:'lots',amount:3e8,amountUnit:'CNY',amountMethod:'reported',turnover:3,floatCap:10e9,
 open:10,low:9.9,high:10.4,speed:1,...fields});
const em=(i,patch)=>quote(i,{quoteSource:'eastmoney',...patch});
function stage(){
 return createMarketBatchEvidence({clock:()=>at,active:()=>true,candidates:()=>[],prior:()=>null,
  readFunds:()=>null,readHistory:()=>new Map(),sessionAt:()=>({day:'20261228',openDay:true})});
}
const rosterFor=rows=>({day,codes:new Set(rows.map(q=>q.code)),receivedAt:at-1,sha256:'b'.repeat(64)});
async function batch({rows=[quote(1)],roster=rosterFor(rows),first=[],outcome='returned',
 meta={},incoming=rows,repeat=false,publishAt=at}={}){
 const w=stage();
 w.onPrimary(first,roster,at,at,outcome);
 const receipt={provider:'tencent',startedAt:at,attemptEndedAt:at,requested:incoming?.length,
  requestedCodes:incoming?.map(q=>q.code),outcome:'returned',...meta};
 if(incoming)await w.onBatch(incoming,receipt);
 if(repeat)await w.onBatch(incoming,receipt);
 await w.finish();
 return w.commit(rows,version,publishAt,roster).result;
}

test('MD15 publication binds actual backup requests, received packets, eligible fields and a real primary gap',async()=>{
 const rows=[quote(1),quote(2),quote(3,{pct:null}),quote(4),quote(5,{upstreamGroup:'eastmoney'}),quote(6,{quoteAt:at-600001})];
 const result=await batch({rows,first:[em(2,{pct:null}),em(4)]});
 assert.equal(result.base10m.eligible,5);
 assert.equal(result.base10m.missingPct,1);
 assert.equal(result.base10m.backupRecovered,2);
 const proof=result.base10m.backupAudit;
 assert.equal(proof.requested,6);
 assert.equal(proof.alreadyCovered,1);
 assert.equal(proof.recoveredAbsent,1);
 assert.equal(proof.recoveredIncomplete,1);
 assert.equal(proof.verifiedIndependent,false);
 assert.equal(proof.netIndependent,null);
 assert.equal(result.canNotify||result.canTrade||result.fullMarketCertified,false);
 const serialized=JSON.stringify(result);
 assert.doesNotMatch(serialized,/requestedCodes|600001"/);
});

test('MD15 stale, unmatched, duplicate, held or disconnected fallback observations get no recovery credit',async()=>{
 for(const control of [{incoming:null},{repeat:true},{incoming:[quote(1,{price:10.31})]},
   {rows:[quote(1,{pct:null})]},{rows:[quote(1,{listingSupplement:true})]},{first:[em(1)]},{first:[em(1,{pct:null,upstream:'tencent'})]},
   {first:[em(1,{pct:null}),em(1,{pct:null})]},{first:[em(1,{price:11,pct:null})]},
   {rows:[quote(1,{upstream:'eastmoney'})]},{meta:{requestedCodes:undefined}},
   {meta:{requestedCodes:['600002']}},{meta:{requestedCodes:['600001','600001'],requested:2}},
   {meta:{outcome:'failed'}},{meta:{notDispatched:true}},{meta:{startedAt:at-1}},
   {meta:{attemptEndedAt:at+1}},{publishAt:at+600001}]){
  const r=await batch(control);
  assert.equal(r.base10m.backupRecovered,0,JSON.stringify(control));
  assert.equal(r.base10m.backupAudit.netIndependent,null);
 }
 for(const outcome of ['circuit-held','admission-held']){
  const r=await batch({outcome});
  assert.equal(r.base10m.backupRecovered,null);
  assert.equal(r.base10m.backupAudit,undefined);
 }
 assert.equal((await batch({outcome:'failed'})).base10m.backupRecovered,1);
});

test('MD15 a discarded same-tick contradiction prevents a complete projection, including covered counts',async()=>{
 const r=await batch({first:[em(1,{price:11,pct:null})]});
 assert.equal(r.rosterQuality.conflict,1);
 assert.equal(r.quoteGovernance.complete,false);
 assert.equal(r.quoteGovernance.coverage.covered,0);
 assert.equal(r.quoteGovernance.coverage.complete,false);
 assert.equal(r.quoteGovernance.coverage.missing,1);
 assert.equal(r.quoteGovernance.observationStates.unknown,1);
});

test('MD14 existing, duplicate and failed page rows are never counted as new repairs',async()=>{
 const w=stage(),rows=[em(0),em(1),em(2),em(3)],roster=rosterFor(rows);
 const info={provider:'eastmoney',startedAt:at,attemptEndedAt:at,page:1,outcome:'returned'};
 await w.onBatch([rows[0]],info);
 await w.onBatch([rows[0],rows[1],rows[1],rows[2]],{...info,page:2,repairRound:1,newCodes:rows.map(q=>q.code)});
 await w.onBatch([rows[3]],{...info,page:3,repairRound:2,outcome:'failed',newCodes:[rows[3].code]});
 await w.finish();
 w.onPrimary(rows,roster,at,at,'returned');
 const {batchTimings:t}=w.commit(rows,version,at,roster).result;
 assert.deepEqual(t.slice(1).map(x=>x.newSymbols),[1,0]);
 assert.deepEqual(t.slice(1).map(x=>x.recoveredAtPublication),[1,0]);
 assert.equal(JSON.stringify(t).includes('newCodes'),false);
});

test('MD15 actual scanner binds only missing codes and counts sparse retries once across 4,000 controls',async()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const file=require.resolve('../em'),w=stage(),calls=[];
 const roster={day,receivedAt:at-1,identity:{verifiedMembership:true},sha256:'b'.repeat(64),
  codes:new Set(Array.from({length:4000},(_,i)=>String(600000+i)))};
 const first=[em(0),em(1,{pct:null,speed:null})];
 class Clock extends Date{static now(){return at;}}
 const reply=async url=>{
  const codes=new URL(url).pathname.slice(3).split(',').map(x=>x.slice(2));
  calls.push(codes);
  const body=codes.filter(code=>calls.length>1||code!=='600008').map(code=>{
   const fields=new Array(50).fill('');
   Object.assign(fields,{1:'OFFLINE',2:code,3:'10.3',4:'10',5:'10',6:'300000',30:'20261228101000',
    32:'3',33:'10.4',34:'9.9',37:'30000',38:'3',44:'100'});
   return 'v_sh'+code+'="'+fields.join('~')+'";';
  }).join('\n');
  return {bytes:Buffer.from(body),receivedAt:at};
 };
 const ctx=vm.createContext({Set,Map,URL,Date:Clock,Buffer,TextDecoder,console:{warn(){},error(){},log(){}},process,
  setTimeout,clearTimeout,module:{exports:{}},__dirname:path.dirname(file),require:require('node:module').createRequire(file),
  main:async()=>first,reply});
 vm.runInContext(fs.readFileSync(file,'utf8')+'\nfetchAllStocksEM=main;requestQuoteBytes=reply;',ctx);
 const rows=await ctx.module.exports.fetchAllStocks({incremental:true,roster,onBatch:w.onBatch,onPrimary:w.onPrimary});
 await w.finish();
 assert.equal(rows.length,4000);
 const r=w.commit(rows,version,at,roster).result;
 assert.equal(r.base10m.eligible,4000);
 assert.equal(calls.flat().includes('600000'),false);
 assert.deepEqual(calls.at(-1),['600008']);
 assert.equal(r.base10m.backupAudit.requested,3999);
 assert.equal(r.base10m.backupAudit.alreadyCovered,0);
 assert.equal(r.base10m.backupAudit.recoveredIncomplete,1);
 assert.equal(r.base10m.backupAudit.recoveredAbsent,3998);
 assert.equal(r.base10m.backupRecovered,3999);
 assert.equal(r.speedCoverage.sameStock.withTurnover,4000);
 assert.equal(r.base10m.backupAudit.netIndependent,null);
 assert.equal(r.fullMarketCertified,false);
});
