#!/usr/bin/env node
'use strict';
// #168 FD179 / C03 / SYS42. Original quant scan and match store with local
// deterministic K bars as in quant-same-day-confirmation. No live traffic.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const file=path.resolve('server.js'),body=fs.readFileSync(file,'utf8');
const load=require('node:module').createRequire(file);
const sourceOf=(prefix,start=prefix)=>{const i=body.indexOf(prefix),j=body.indexOf('\n}',body.indexOf(start,i));assert(i>=0&&j>i);return body.slice(i,j+2);};
const capLine=body.split('\n').find(line=>line.startsWith('function capTooSmall('));
assert.ok(capLine.endsWith('}'));
const src=[sourceOf('function reviewSnapshotFields('),capLine,
 sourceOf('async function* quantHistoryBatches(','async function quantPicksScan('),'quantPicksScan'].join('\n');
const {baseQuoteEligibility,quoteUseEligibility}=load('./src/core/quote-observation-view');
const code='600000',day='2026-12-21',prior='2026-12-18',at=Date.parse(day+'T10:05:00+08:00');
const days=[];
for(let t=Date.parse(day);days.length<61;t-=86400000)if(![0,6].includes(new Date(t).getUTCDay()))days.unshift(new Date(t).toISOString().slice(0,10));
const rows=days.map((date,i)=>{
 const price=i===60?6.28:+(4.82+.02*i).toFixed(2);
 return {date,open:price,high:price,low:price,close:price,volume:i===60?250:100,turnover:4,pct:1};
});
const history={code,rows,src:'ths',adjust:'qfq',frequency:'1d',volumeUnit:'lots',sharesPerLot:100,receivedAt:at-100};
function scan(patch={},publication=at,late=null){
 let clock=at;
 const q={name:'隔离样本',code,tradeDate:day,price:6.28,preClose:6,pct:4,turnover:1,quoteAt:at,receivedAt:at,
    quoteSource:'tencent',priceBasis:'unadjusted',volume:250,volumeUnit:'lots',floatCap:90e8,canTrade:true,canNotify:true,...patch};
 const S={stocks:[q],stocksAt:publication,stocksVersion:'a'.repeat(64),klines:new Map([[code,structuredClone(history)]]),
  ztDay:'20261221',ztDayProbed:true,ztBySector:{A:[{}]},mainline:{sourceDay:'20261221',items:[{sector:'A'}]}};
 const store=load('./src/core/v6-matches-snapshot').createV6MatchesSnapshotStore();
 const errors=[];
 const engine=vm.runInNewContext(src,{S,Date:class extends Date{static now(){return clock;}},
  console:{error:(...v)=>errors.push(v.join(' '))},setImmediate,require:load,A:load('./analysis'),
  exchangeRoster:{forDay:()=>null},_quantPicksCache:{},prevTradeDay:()=>prior,sectorOfStock:()=>'A',
  marketDisplaySession:()=>({trading:true,day:'20261221'}),measureSession:d=>days.includes(d),
  scoreSmoothOf:(_,score)=>{if(late)clock=late;return {score};},rankedPoolSectors:()=>[],v6MatchesSnapshotStore:store});
 return async(now=at,force=true)=>{
  clock=now;
  const result=await engine({force,board:'all',max:50});
  assert.equal(errors.length,0,errors.join(';'));
  return {use:quoteUseEligibility(q,now).canNotify,base:baseQuoteEligibility(q,now).screeningEligible,
   total:result.totalScanned,count:result.count,items:result.items.length,status:result.status,
   matches:store.page().totalStocks,invalid:result.scanCoverage?.invalidQuote};
 };
}
const labels=['firstKnownAt','recordedAt','capturedAt','knownAt','availableAt','revisedAt','retrievedAt','quoteAvailableAt'];
const patches=Object.fromEntries(labels.map(label=>[label,{[label]:at+1}]));
Object.assign(patches,{expired:{expiresAt:at-1},validUntil:{validUntil:at-1},partial:{partial:true},
  withdrawn:{withdrawn:true},lateFeed:{feedStatus:'pending'},status:{status:'withdrawn'}});
for(const k of ['quality','feed']){
 for(const [field,value] of Object.entries({canNotify:false,canTrade:false,revoked:true,status:'withdrawn',
    receivedAt:at+1,firstKnownAt:at+1,revisedAt:at+1,validUntil:at-1,quoteAt:at-1,
    code:'600001',symbol:'600001',quoteSource:'eastmoney',tradeDate:'2026-12-18'}))
    patches[k+'.'+field]={[k]:{[field]:value}};
}
function checkHit(r){
 assert.equal(r.total,1);assert.equal(r.items,1);assert.equal(r.count,1);assert.equal(r.matches,1);
}
const misses=[];
function denied(key,r,cached=false){
 if(r.count!=null||r.items!==0||r.total>0||!cached&&r.matches>0)misses.push(key);
}
(async()=>{
 const positive=[{}, {validUntil:at}, {firstKnownAt:at},
   {quality:{code,quoteSource:'tencent',quoteAt:at}}, {feed:{receivedAt:at,tradeDate:day}},
   {quoteAt:at-16500,receivedAt:at-300}];
 for(const control of positive)checkHit(await scan(control)());
 for(const [key,patch] of Object.entries(patches)){
  const r=await scan(patch)();
  assert.equal(r.use,false,'source should reject '+key);
  denied(key,r);
 }
 // This signal is knowable now, but after the ranked stock batch was sealed.
 // Use the actual batch timestamp, not a later refresh, for admission.
 const publication=at-300,initial={quoteAt:at-1000,receivedAt:at-500};
 checkHit(await scan({...initial,firstKnownAt:publication},publication)());
 let n=Object.keys(patches).length;
 for(const k of labels){
  denied(k+'-after-batch',await scan({...initial,[k]:publication+1},publication)());n++;
 }
 const windows=[{validUntil:at+5},{expiresAt:at+5},{quality:{validUntil:at+5}},{feed:{expiresAt:at+5}}];
 for(const [i,patch] of windows.entries()){
  const next=scan(patch);
  checkHit(await next());
  checkHit(await next(at+5,false));
  denied('cache-expiry-'+i,await next(at+6,false),true);
  denied('during-score-'+i,await scan(patch,at,at+6)());
  n+=2;
 }
 for(const k of ['quality','feed']){
  const receipt={canNotify:true};
  const read=scan({[k]:receipt});
  checkHit(await read());
  receipt.revoked=true;
  denied(k+'-revoked-in-cache',await read(at+1,false),true);n++;
 }
 console.log(JSON.stringify({isolated:true,controls:positive.length+3+2*windows.length,negative:n,affected:misses.length,keys:misses}));
 if(misses.length)process.exitCode=1;
})().catch(error=>{console.error(error);process.exitCode=1;});
