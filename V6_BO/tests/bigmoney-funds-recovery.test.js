'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(require.resolve('../server.js'),'utf8'),now=Date.parse('2026-12-10T02:00:00Z');
const receipt=(status,complete)=>({schemaVersion:1,provider:'eastmoney',startedAt:now-1,finishedAt:now,status,requested:2,returned:complete,completeTodayRows:complete,currentUseCertified:false});
function fn(name){let a=source.indexOf('function '+name+'(');assert.ok(a>=0,name);if(source.slice(a-6,a)==='async ')a-=6;const b=source.indexOf('\n}\n',a)+2;assert.ok(b>a);return source.slice(a,b);}
function harness(fetch,{thsRows=[],clock=()=>now,readActive,afterEnrich}={}){
 const S={stocks:['000001','000002'].map(code=>({code,name:'fixture',price:10,pct:2,amount:1e8,floatCap:5e9,mainPct:null,mainInflow:null})),stocksAt:now,stocksVersion:'a',candidatePool:[]};
 const thsByCode=new Map(thsRows.map(row=>[row.code,row]));
 const {currentThsSnapshot}=require('../src/core/ths-snapshot-evidence');
 const logs=[],captures=[],modelInputs=[],ctx=vm.createContext({S,Date:class extends Date{static now(){return clock();}},require:require('node:module').createRequire(require.resolve('../server.js')),captureFundsBatch:(eligible,rows,coverage,id,required)=>{
  captures.push(structuredClone({eligible,rows:[...rows],coverage,id,required}));return 'isolated-capture';
 },console:{log:value=>logs.push(value),error(){}},_govCfg:key=>key==='activePctThreshold'?7:6,
 A:{isJunkName:()=>false,limitUpProbability:input=>{modelInputs.push(input);return .5;}},capTooSmall:()=>false,marketReady:()=>true,
 staleMark(){},emptyWhyOf:()=>'',em:{fetchBatchFlowEM:fetch,fetchThsActiveBatch:async()=>new Map(thsByCode),flowBalance:()=>null,
  readThsActiveObservation:readActive||((code,at)=>{const row=thsByCode.get(code);return currentThsSnapshot(row,at)?row:null;})},
 THS_ACTIVE_SCAN_MAX:20,currentThsSnapshot,calibratedProb:v=>v,numNeutral:(_k,v)=>v,
 numGapRaw:()=>5,reviewSnapshotFields:s=>({...s}),sectorOfStock:()=>'',sectorHeat:()=>({hot:false}),
 ensureStockBoards:async()=>{},enrichHigh20:afterEnrich|| (async()=>{}),missingOf:()=>.7,annotateSignalConditions(){}});
 for(const name of ['fundsNumber','fundsRounded','applyObservedFunds','bigMoneyBatchCurrent','scanBigMoneyInner'])vm.runInContext(fn(name),ctx);
 return {S,logs,captures,modelInputs,run:()=>ctx.scanBigMoneyInner()};
}
const active=(code,activePct,extra={})=>({code,netAmt:1e7,activePct,providerUpdatedAt:now-1000,providerTradeDate:'2026-12-10',retrievedAt:now-500,...extra});
test('actual scanner retains original partial funds, counts complete fields only, and publishes the original receipt',async()=>{
 const rows=[{code:'000001',today:0,pct:0,fundsSource:'eastmoney',retrievedAt:now,sourceTimestamp:null},
  {code:'000002',today:null,pct:null,retrievedAt:now,sourceTimestamp:null}];
 const coverage=receipt('partial',1);Object.defineProperty(rows,'fundsCoverage',{value:coverage});
 const h=harness(async()=>rows);assert.equal((await h.run()).length,0);
 assert.equal(h.S.bigMoney.fundsSupplement,coverage);
 assert.equal(h.S.stocks[0].mainInflow,null,'scanner must not overwrite the live quote publication');
 assert.equal(h.S.stocks[1].mainInflow,null);assert.equal(h.S.stocks[0].fundsSourceTimestamp,undefined);
 assert.match(h.logs[0],/1\/2/);assert.equal(h.S.bigMoney.source,'em');
 assert.equal(h.captures.length,1);assert.equal(h.captures[0].coverage.status,'partial');
 assert.equal(h.captures[0].rows[0].today,0);assert.equal(h.captures[0].id,'big-money-fallback');assert.equal(h.captures[0].required,true);
});
test('untimed funds stay in the observer and independent price proxy requires its original inputs',async()=>{
 const a=harness(async()=>[{code:'000001',today:1e7,pct:8,upstream:'eastmoney',fundsMethod:'vendor-order-size-estimate',unit:'CNY',retrievedAt:now,sourceTimestamp:null}]);
 const [unverified]=await a.run();assert.equal(unverified.mainInflow,1e7);assert.equal(unverified.fundsProof.analysisEligible,false);
 assert.equal(unverified.turnover,null);assert.equal(unverified.speed,null);
 assert.equal(a.S.stocks[0].mainInflow,null);
 const b=harness(async()=>[]);
 for(const row of b.S.stocks)Object.assign(row,{amount:4e8,turnover:4,high:10.05,speed:.6});
 delete b.S.stocks[0].high;
 const rows=await b.run();assert.deepEqual(Array.from(rows,row=>row.code),['000002']);
 assert.equal(rows[0].fundsProof,null);assert.equal(rows[0].mainInflow,null);
});
test('funds source outage is preserved without stopping the existing independent price path',async()=>{
 const coverage=receipt('unavailable',0),h=harness(async()=>{throw Object.assign(Error('sanitized failure'),{code:'FUNDS_SOURCE_UNAVAILABLE',fundsCoverage:coverage});});
 assert.equal((await h.run()).length,0);assert.equal(h.S.bigMoney.fundsSupplement,coverage);
 assert.equal(h.S.bigMoney.source,'none');assert.equal(h.S.bigMoney.items.length,0);
 assert.ok(h.S.stocks.every(row=>row.mainInflow===null));
 assert.equal(h.captures.length,1);assert.deepEqual(h.captures[0].rows,[]);assert.equal(h.captures[0].coverage.status,'unavailable');
});
test('a changed quote generation cannot publish the old supplement as the current scan',async()=>{
 let release;const h=harness(()=>new Promise(resolve=>{release=resolve;})),work=h.run();
 h.S.stocksVersion='new';release(Object.assign([],{fundsCoverage:receipt('partial',0)}));
 await assert.rejects(work,/BIGMONEY_MARKET_PUBLICATION_CHANGED/);assert.equal(h.S.bigMoney,undefined);
 assert.equal(h.captures.length,1,'received evidence is retained even when the scan publication is no longer current');
 assert.equal(h.captures[0].coverage.status,'partial');assert.equal(h.captures[0].id,'big-money-fallback');
});
test('THS uses its own strict threshold, position weighting and observation fields',async()=>{
 const thsRows=[active('000001',8),active('000002',12)];
 const h=harness(async()=>[],{thsRows,afterEnrich:async list=>{for(const row of list)row.ctx={weight:row.code==='000001'?1:.25};}});
 const ranked=await h.run();assert.deepEqual(Array.from(ranked,row=>row.code),['000001','000002']);
 assert.ok(ranked[0].bmScore>ranked[1].bmScore);
 for(const row of ranked){
  const receipt=thsRows.find(item=>item.code===row.code);
  assert.equal(row.source,'ths');assert.equal(row.activeNetAmt,receipt.netAmt);assert.equal(row.activePct,receipt.activePct);
  assert.equal(row.providerUpdatedAt,receipt.providerUpdatedAt);assert.equal(row.providerTradeDate,receipt.providerTradeDate);
  assert.equal(row.retrievedAt,receipt.retrievedAt);assert.equal(row.sourceTimestamp,null);
  for(const key of ['mainPct','mainInflow','superNet','bigNet','midNet','smallNet','prob','fundsProof'])assert.equal(row[key],null);
 }
 assert.equal(h.modelInputs.length,0);
 const threshold=harness(async()=>[],{thsRows:[active('000001',7),active('000002',7.01)]});
 const above=await threshold.run();assert.deepEqual(Array.from(above,row=>row.code),['000002']);
 assert.equal(above[0].activePct,7.01);
});
test('THS receipt expiry, withdrawal or replacement while K-lines load prevents publication',async()=>{
 const original=active('000001',8);
 for(const change of ['expired','withdrawn','replaced']){
  let time=now,current=original;
  const h=harness(async()=>[],{thsRows:[original],clock:()=>time,
   readActive:(_code,at)=>at-original.providerUpdatedAt>180000?null:current,
   afterEnrich:async()=>{
    if(change==='expired')time=original.providerUpdatedAt+180001;
    if(change==='withdrawn')current=null;
    if(change==='replaced')current=active('000001',9,{retrievedAt:now});
   }});
  assert.equal((await h.run()).length,0,change);
  assert.equal(h.S.bigMoney.items.length,0,change);
 }
});
