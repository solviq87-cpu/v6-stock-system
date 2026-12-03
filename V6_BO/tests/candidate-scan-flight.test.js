'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {runCandidateScan}=require('../src/core/candidate-scan-flight');
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}
test('candidate refreshes have one active scan and one shared pending rescan with fresh inputs',async()=>{
 const state={generation:1},gate=deferred(),started=deferred(),calls=[],published=[];
 let active=0,maxActive=0;
 const run=async ({follow})=>{
  active++;maxActive=Math.max(maxActive,active);const generation=state.generation;calls.push({generation,follow});
  if(calls.length===1){started.resolve();await gate.promise;}
  published.push(generation);active--;return generation;
 };
 const first=runCandidateScan(state,{follow:false},run);await started.promise;
 state.generation=2;
 const pending=runCandidateScan(state,{follow:false},run);
 for(let i=0;i<1000;i++)assert.equal(runCandidateScan(state,{follow:i===999},run),pending);
 assert.equal(calls.length,1);gate.resolve();assert.equal(await first,1);assert.equal(await pending,2);
 assert.equal(maxActive,1);assert.deepEqual(published,[1,2]);assert.deepEqual(calls,[{generation:1,follow:false},{generation:2,follow:true}]);
 assert.equal(await runCandidateScan(state,{},run),2);assert.equal(calls.length,3);
});
test('failure, synchronous throw and unusual rejection release the slot without dropping the pending refresh',async()=>{
 for(const failure of [Error('fixture failure'),null,undefined]){
  const state={},gate=deferred();
  const first=runCandidateScan(state,{},()=>gate.promise);const rejected=assert.rejects(first,e=>e===failure);
  const next=runCandidateScan(state,{follow:true},({follow})=>follow);
  gate.reject(failure);await rejected;assert.equal(await next,true);
  await assert.rejects(runCandidateScan(state,{},()=>{throw Error('sync failure');}),/sync failure/);
  assert.equal(await runCandidateScan(state,{},()=>5),5);
 }
});
test('independent runtime states and unrelated risk work are not blocked by a scan',async()=>{
 const gate=deferred(),state={},first=runCandidateScan(state,{},()=>gate.promise);
 assert.equal(await runCandidateScan({}, {},()=>42),42);
 let patrol=0;await Promise.resolve().then(()=>patrol++);assert.equal(patrol,1);
 gate.resolve();await first;
});
test('original rebuildPool acquires and traces each serialized run, including failed source retry',async()=>{
 const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const begin=source.indexOf('async function rebuildPool('),end=source.indexOf('\n}\n',begin)+2;
 const realRequire=require('node:module').createRequire(require.resolve('../server.js'));
 const trace=require('../src/core/runtime-trace').createRuntimeTrace();
 const firstGate=deferred(),started=deferred();let calls=0,active=0,maxActive=0;
 const context=vm.createContext({S:{stocks:[]},require:path=>path==='./src/core/runtime-trace'?trace:realRequire(path),
  refreshAllStocks:async()=>{calls++;active++;maxActive=Math.max(maxActive,active);if(calls===1){started.resolve();await firstGate.promise;}active--;throw Error('SOURCE_FIXTURE_'+calls);}});
 vm.runInContext(source.slice(begin,end),context);
 const first=context.rebuildPool(),firstRejected=assert.rejects(first,/SOURCE_FIXTURE_1/);await started.promise;
 const second=context.rebuildPool({follow:true}),secondRejected=assert.rejects(second,/SOURCE_FIXTURE_2/);
 assert.equal(calls,1);firstGate.resolve();await Promise.all([firstRejected,secondRejected]);
 assert.equal(calls,2);assert.equal(maxActive,1);assert.equal(trace.read().active,0);
 assert.equal(trace.read().spans.filter(row=>row.stage==='task.pool').length,2);
});

test('real pool refuses superseded market or parameter inputs and the pending scan reads the new version',async()=>{
 const src=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const begin=src.indexOf('async function rebuildPool('),end=src.indexOf('\n}\n',begin)+2;
 const realRequire=require('node:module').createRequire(require.resolve('../server.js'));
 for(const change of ['universe','path-weights','model']){
  const ready=deferred(),resume=deferred(),archive=[],follow=[],trace=realRequire('./src/core/runtime-trace').createRuntimeTrace();
  const prior=[{code:'600010'}],s={stocks:[{code:'600001'}],stocksAt:100,stocksVersion:'a'.repeat(64),candidatePool:prior,klines:new Map(),learn:{paths:{}}};
  let reads=0,model={base:0};
  const context=vm.createContext({S:s,latestCandidateStages:null,console:{log(){},error(){}},
   require:path=>path==='./src/core/runtime-trace'?trace:realRequire(path),dataTradeDay:async()=>{
    reads++;if(reads===1){ready.resolve();await resume.promise;}return '2026-12-03';
   },exchangeRoster:{forDay:()=>null},A:{isJunkName:()=>false},capTooSmall:()=>false,
   todayStr:()=>'20261203',em:{pool:async()=>{}},fundHistoryCache:()=>({}),
   laDb:()=>model,get LA_DB(){return model;},V6ReferenceStrategyStats:()=>({}),
   isReplica:()=>false,followSystemPicks:async()=>{follow.push(s.candidateScanReceipt.receivedAt);},
   opportunityStudy:()=>({recordScores:(_picked,stocks)=>archive.push(stocks)}),
   staleMark(){throw Error('stop after verified publication');}});
  vm.runInContext(src.slice(begin,end),context);
  const first=context.rebuildPool({follow:true});
  await ready.promise;
  if(change==='universe')Object.assign(s,{stocks:[{code:'600002'}],stocksAt:200,stocksVersion:'b'.repeat(64)});
  if(change==='path-weights')s.learn.paths={somePath:{adj:4}};
  if(change==='model')model={base:0.1};
  const second=context.rebuildPool({follow:true});
  resume.resolve();
  const settled=await Promise.allSettled([first,second]);
  assert.deepEqual(follow,[s.stocksAt],change);
  assert.equal(settled[0].status,'fulfilled',change);
  assert.match(settled[1].reason.message,/stop after verified publication/);
  assert.equal(archive.length,1,change);assert.equal(archive[0],s.stocks,change);
  assert.equal(s.candidateScanReceipt.receivedAt,s.stocksAt,change);
  assert.equal(s.candidateScanReceipt.snapshotVersion,s.stocksVersion,change);
  assert.equal(trace.read().spans.filter(span=>span.stage==='candidate.publish').length,1,change);
 }
});

test('system follow rechecks the original generation after its async rules read',async()=>{
 const src=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const begin=src.indexOf('async function followSystemPicks('),end=src.indexOf('\n}\n',begin)+2;
 const ready=deferred(),resume=deferred();let current=true,paperReads=0;
 const context=vm.createContext({isReplica:()=>false,isContinuousTrading:()=>true,aShareCalendarDate:()=> '2026-12-03',
  loadSystemPickRules:async()=>{ready.resolve();await resume.promise;
   return {systemPickDay:()=> '2026-12-03',pickReasons:()=>['研究'],topSystemPicks:rows=>rows};
  },reviewRecommendationNews:()=>({canRecommend:true}),refreshPaperAuthority:()=>{paperReads++;},
  PAPER:{pool:{trades:[],positions:{}}},paperPrices:()=>({}),paperBuy(){throw Error('superseded pick reached paper entry');}});
 vm.runInContext(src.slice(begin,end),context);
 const done=context.followSystemPicks([{code:'600001'}],'2026-12-03',()=>current);
 await ready.promise;current=false;resume.resolve();await done;
 assert.equal(paperReads,0);
});
