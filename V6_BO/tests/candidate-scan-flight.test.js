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
test('rebuildPool is the sole candidate scan entry and routes through the flight queue',()=>{
 const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
 // One flight wrapping (the formal scan entry) and one candidatePool
 // publication site: no bypass scan, and risk/account paths never enter
 // this queue (they do not call runCandidateScan).
 assert.equal(source.match(/runCandidateScan\(/g).length,1);
 assert.equal(source.match(/S\.candidatePool\s*=/g).length,1);
 assert.match(source,/async function rebuildPool\(\{follow = false\} = \{\}\) \{[\s\S]{0,600}runCandidateScan\(S,\{follow\}/);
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
 const context=vm.createContext({S:{stocks:[]},Date:class extends Date{static now(){return Date.parse('2026-12-03T10:00:00+08:00');}},
  marketDisplaySession:()=>({openDay:true,day:'20261203',minute:600}),require:path=>path==='./src/core/runtime-trace'?trace:realRequire(path),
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
  const ready=deferred(),resume=deferred(),archive=[],follow=[],captured=[],publicationOrder=[],trace=realRequire('./src/core/runtime-trace').createRuntimeTrace();
  const at=Date.parse("2026-12-03T10:00:00+08:00");
  const prior=[{code:'600010'}],s={stocks:[{code:'600001'}],stocksAt:at-100,stocksVersion:'a'.repeat(64),candidatePool:prior,klines:new Map(),learn:{paths:{}}};
  let reads=0,model={base:0};
  const context=vm.createContext({S:s,Date:class extends Date{static now(){return at;}},marketDisplaySession:()=>({openDay:true,day:"20261203",minute:600}),latestCandidateStages:null,console:{log(){},error(){}},
   require:path=>path==='./src/core/runtime-trace'?trace:realRequire(path),dataTradeDay:async()=>{
    reads++;if(reads===1){ready.resolve();await resume.promise;}return '2026-12-03';
   },exchangeRoster:{forDay:()=>null},A:{isJunkName:()=>false},capTooSmall:()=>false,
   todayStr:()=>'20261203',em:{pool:async()=>{}},fundHistoryCache:()=>({}),
   laDb:()=>model,get LA_DB(){return model;},V6ReferenceStrategyStats:()=>({}),
   freezePublishedPickRows:(producer,rows,sourceDay,options)=>{captured.push({producer,rows,sourceDay,options});publicationOrder.push('capture');},
   isReplica:()=>false,followSystemPicks:async()=>{follow.push(s.candidateScanReceipt.receivedAt);publicationOrder.push('follow');},
   opportunityStudy:()=>({recordScores:(_picked,stocks)=>archive.push(stocks)}),
   staleMark(){throw Error('stop after verified publication');}});
  // Use the real funds merge alongside rebuildPool, including for a zero-row scan.
  const helpers=src.slice(src.indexOf('function fundsNumber('),src.indexOf('function fundsWindowSum('));
  const merge=src.indexOf('function applyObservedFunds(');
  vm.runInContext(helpers+src.slice(merge,src.indexOf('\n}\n',merge)+2)+'\n'+src.slice(begin,end),context);
  const first=context.rebuildPool({follow:true});
  await ready.promise;
  if(change==='universe')Object.assign(s,{stocks:[{code:'600002'}],stocksAt:at,stocksVersion:'b'.repeat(64)});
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
  // Zero published rows still carry denominator evidence on the receipt.
  assert.equal(s.candidateScanReceipt.scanEvidence.published,0,change);
  assert.equal(s.candidateScanReceipt.scanEvidence.expectedListed,null,change);
  assert.equal(s.candidateScanReceipt.scanEvidence.scope,'source-rows-only',change);
  assert.equal(s.candidateScanReceipt.scanEvidence.funnelReconciled,true,change);
  assert.deepEqual(publicationOrder,['capture','follow'],change);
  assert.equal(captured.length,1,change);assert.equal(captured[0].producer,'candidate-pool',change);
  assert.equal(captured[0].rows,s.candidatePool,change);assert.equal(captured[0].sourceDay,'2026-12-03',change);
  assert.equal(captured[0].options.sourceContext.day,s.candidateScanReceipt.day,change);
  assert.equal(captured[0].options.sourceContext.receivedAt,s.candidateScanReceipt.receivedAt,change);
  // Public receipt carries only the stage summary; the full per-security
  // archive rides only into the frozen sourceContext.
  assert.equal(s.candidateScanReceipt.scanStages.groups,undefined,change);
  assert.equal(captured[0].options.sourceContext.scanStages.stagesHash,s.candidateScanReceipt.scanStages.stagesHash,change);
  assert.equal(captured[0].options.sourceContext.scanStages.total,1,change);
  assert.ok(Object.values(captured[0].options.sourceContext.scanStages.groups).join('').includes('60000'+(change==='universe'?2:1)),change);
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

function originalMarketPool(delay){
 const source=fs.readFileSync(require.resolve('../em.js'),'utf8');
 const begin=source.indexOf('async function pool(items, worker, limit = 6)'),end=source.indexOf('\n}\n',begin)+2;
 assert.ok(begin>=0&&end>begin);
 return vm.runInNewContext(source.slice(begin,end)+'\n;pool',{delay});
}
async function drainPoolMicrotasks(){for(let i=0;i<24;i++)await Promise.resolve();}
test('market restriction stops admitting items and keeps the candidate scan slot until already running workers finish',async()=>{
 const pool=originalMarketPool(async()=>{}),state={},gate=deferred(),started=deferred();
 const restriction=Object.assign(Error('restricted fixture'),{code:'MARKET_RESTRICTED',status:403,resumeAt:12345});
 const seen=[];let settled=false,secondStarted=false;
 const first=runCandidateScan(state,{},()=>pool([0,1,2,3,4],async n=>{
  seen.push(n);
  if(n===0){await started.promise;throw restriction;}
  if(n===1){started.resolve();await gate.promise;}
  return n;
 },2)).then(()=>{settled=true;return null;},error=>{settled=true;return error;});
 await started.promise;
 const second=runCandidateScan(state,{},()=>{secondStarted=true;return 'next';});
 await drainPoolMicrotasks();
 const held=!settled&&!secondStarted;
 gate.resolve();
 const returned=await first, next=await second;
 await drainPoolMicrotasks();
 assert.equal(held,true);
 assert.deepEqual(seen,[0,1]);
 assert.equal(returned,restriction);
 assert.equal(next,'next');
});
test('market restriction also cancels a pending ordinary retry without losing the first restriction',async()=>{
 const retryWaiting=deferred(),releaseRetry=deferred();
 const pool=originalMarketPool(async()=>{retryWaiting.resolve();await releaseRetry.promise;});
 const restriction=Object.assign(Error('rate-limited fixture'),{code:'MARKET_RESTRICTED',status:429,resumeAt:12345});
 const seen=[];let settled=false;
 const run=pool([0,1,2],async n=>{
  seen.push(n);
  if(n===0)throw Error('ordinary retry fixture');
  if(n===1){await retryWaiting.promise;throw restriction;}
  return n;
 },2).then(()=>{settled=true;return null;},error=>{settled=true;return error;});
 await retryWaiting.promise;await drainPoolMicrotasks();
 const held=!settled;
 releaseRetry.resolve();
 const returned=await run;await drainPoolMicrotasks();
 assert.equal(held,true);
 assert.deepEqual(seen,[0,1]);
 assert.equal(returned,restriction);
});
test('market pool preserves normal ordered results, one ordinary retry and explicit missing items',async()=>{
 const pool=originalMarketPool(async()=>{}),attempts={};
 const result=await pool([0,1,2],async n=>{
  attempts[n]=(attempts[n]||0)+1;
  if(n===1&&attempts[n]===1||n===2)throw Error('ordinary fixture');
  return n;
 },2);
 assert.deepEqual(Array.from(result),[0,1,null]);
 assert.deepEqual(attempts,{0:1,1:2,2:2});
 assert.equal((await pool([],async()=>{throw Error('unexpected worker')})).length,0);
});

test('auction and closing observations cannot authorize continuous use or cross a phase',()=>{
 const {publicationQuote,baseQuoteEligibility}=require('../src/core/quote-observation-view');
 const day='2026-12-18';
 for(const minute of ['09:26','14:58','15:02']){
  const at=Date.parse(day+'T'+minute+':00+08:00');
  const row={code:'600519',quoteAt:at-1000,receivedAt:at,price:10,quoteSource:'tencent',tradeDate:day};
  assert(publicationQuote(row,day,at));
  assert.equal(baseQuoteEligibility(row,at).screeningEligible,false);
  for(const patch of [{tradeDate:'2026-12-17'},{receivedAt:at+1},{quoteAt:at-3600000},
   {suspended:true},{simulated:true},{baseAnalysisAllowed:false},{canTrade:false}]){
   assert(!publicationQuote({...row,...patch},day,at),JSON.stringify(patch));
  }
 }
});
