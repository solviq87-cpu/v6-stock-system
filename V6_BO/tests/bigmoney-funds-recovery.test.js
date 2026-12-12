'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(require.resolve('../server.js'),'utf8'),now=Date.parse('2026-12-10T02:00:00Z');
const receipt=(status,complete)=>({schemaVersion:1,provider:'eastmoney',startedAt:now-1,finishedAt:now,status,requested:2,returned:complete,completeTodayRows:complete,currentUseCertified:false});
function fn(name){let a=source.indexOf('function '+name+'(');assert.ok(a>=0,name);if(source.slice(a-6,a)==='async ')a-=6;const b=source.indexOf('\n}\n',a)+2;assert.ok(b>a);return source.slice(a,b);}
function harness(fetch){
 const S={stocks:['000001','000002'].map(code=>({code,name:'fixture',price:10,pct:2,amount:1e8,floatCap:5e9,mainPct:null,mainInflow:null})),stocksAt:now,stocksVersion:'a',candidatePool:[]};
 const logs=[],captures=[],ctx=vm.createContext({S,Date,require,captureFundsBatch:(eligible,rows,coverage,id,required)=>{
  captures.push(structuredClone({eligible,rows:[...rows],coverage,id,required}));return 'isolated-capture';
 },console:{log:value=>logs.push(value),error(){}},_govCfg:()=>6,
 A:{isJunkName:()=>false,limitUpProbability:()=>.5},capTooSmall:()=>false,marketReady:()=>true,
 staleMark(){},emptyWhyOf:()=>'',em:{fetchBatchFlowEM:fetch,fetchThsActiveBatch:async()=>new Map(),flowBalance:()=>null},
 THS_ACTIVE_SCAN_MAX:20,currentThsSnapshot:()=>false,calibratedProb:v=>v,numNeutral:(_k,v)=>v,
 numGapRaw:()=>5,reviewSnapshotFields:s=>({...s}),sectorOfStock:()=>'',sectorHeat:()=>({hot:false}),
 ensureStockBoards:async()=>{},enrichHigh20:async()=>{},missingOf:()=>.7,annotateSignalConditions(){}});
 for(const name of ['fundsNumber','fundsRounded','applyObservedFunds','bigMoneyBatchCurrent','scanBigMoneyInner'])vm.runInContext(fn(name),ctx);
 return {S,logs,captures,run:()=>ctx.scanBigMoneyInner()};
}
test('actual scanner retains original partial funds, counts complete fields only, and publishes the original receipt',async()=>{
 const rows=[{code:'000001',today:0,pct:0,fundsSource:'eastmoney',retrievedAt:now,sourceTimestamp:null},
  {code:'000002',today:null,pct:null,retrievedAt:now,sourceTimestamp:null}];
 const coverage=receipt('partial',1);Object.defineProperty(rows,'fundsCoverage',{value:coverage});
 const h=harness(async()=>rows);assert.equal((await h.run()).length,0);
 assert.equal(h.S.bigMoney.fundsSupplement,coverage);assert.equal(h.S.stocks[0].mainInflow,0);
 assert.equal(h.S.stocks[1].mainInflow,null);assert.equal(h.S.stocks[0].fundsSourceTimestamp,null);
 assert.match(h.logs[0],/1\/2/);assert.equal(h.S.bigMoney.source,'em');
 assert.equal(h.captures.length,1);assert.equal(h.captures[0].coverage.status,'partial');
 assert.equal(h.captures[0].rows[0].today,0);assert.equal(h.captures[0].id,'big-money-fallback');assert.equal(h.captures[0].required,true);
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
