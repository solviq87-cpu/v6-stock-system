'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module'),realRequire=createRequire(require.resolve('../server.js'));
const {createOpportunityRadar}=require('../src/server/opportunity-radar');
const now=Date.parse('2026-12-03T10:30:00+08:00');
const quote=(n,extra={})=>({code:String(600000+n),name:'合成行情',price:10,pct:4,speed:2,amount:3e8,turnover:4,floatCap:1e10,volume:300000,quoteAt:now-100,receivedAt:now-20,quoteSource:'eastmoney',priceBasis:'unadjusted',quoteMode:'live',canNotify:true,canTrade:true,...extra});
function fixture(t){
 let clock=now;
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'radar-cooperative-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const radar=createOpportunityRadar({root,clock:()=>clock,canWrite:()=>true}),tasks=[],batches=[],state={replica:false,fail:false,open:true},source=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const start=source.indexOf('let _radarEvaluatedQuotes='),end=source.indexOf('\nfunction observeOpportunityRadar(',start);assert.ok(start>0&&end>start);
 const context=vm.createContext({require:realRequire,Date:class extends Date{static now(){return clock;}},Map,Set,JSON,Number,Array,console:{warn(){}},setImmediate:fn=>tasks.push(fn),SCAN_YIELD_EVERY:10,S:{klines:new Map(),fundDays:new Map(),candidatePool:[]},isReplica:()=>state.replica,isContinuousTrading:()=>state.open,productionSignalVersion:()=> 'isolated-native-producer',reviewRecommendationNews:()=>({status:'clear'}),sseSend(){},opportunityRadar:()=>({...radar,observe(input){if(state.fail)throw Error('isolated disk failure');batches.push(input.quotes);return radar.observe({...JSON.parse(JSON.stringify(input)),baseCodes:new Set(input.baseCodes)}); }})});
 vm.runInContext(source.slice(start,end)+'\nglobalThis.enqueue=observePublicRadarQuotes;',context);
 async function drain(){let budget=50;while(tasks.length&&budget--){tasks.shift()();await new Promise(setImmediate);}assert.ok(budget>0,'bounded original consumer must stop without new input');}
 return {publish:rows=>context.enqueue(rows,'all-market-publication',{receivedAt:now,snapshotVersion:'a'.repeat(64)}),cold:gate=>{context.prevTradeDay=()=> '2026-12-02';context.quantHistoryBatches=async function*(){await gate;yield []};},advance:ms=>{clock+=ms;},enqueue:rows=>context.enqueue(rows,'isolated-original-publication'),tasks,batches,state,radar,drain};
}
test('native public producer yields between bounded batches, coalesces pending quotes and finishes without a timer',async t=>{
 const f=fixture(t);f.enqueue(Array.from({length:25},(_,i)=>quote(i)));assert.equal(f.tasks.length,1);assert.equal(f.batches.length,0);
 f.tasks.shift()();assert.equal(f.batches.length,1);assert.equal(f.batches[0].length,10);
 f.enqueue([quote(24,{quoteAt:now-50,price:11})]);assert.equal(f.tasks.length,1,'new input reuses the same pending consumer');
 await f.drain();assert.deepEqual(f.batches.map(x=>x.length),[10,10,5]);assert.equal(f.batches[2].find(x=>x.code==='600024').price,11);
 assert.equal(f.tasks.length,0);const view=f.radar.view({day:'2026-12-03',quotes:Array.from({length:25},(_,i)=>quote(i,i===24?{quoteAt:now-50,price:11}:{}))});assert.equal(view.items.length,25,JSON.stringify(view));assert.equal(view.system.publicWork.pending,0);
});
test('native optional observer failure stays unavailable, then fresh input can recover without harming the original caller',async t=>{
 const f=fixture(t);f.state.fail=true;assert.doesNotThrow(()=>f.enqueue([quote(0)]));await f.drain();let view=f.radar.view({day:'2026-12-03'});assert.equal(view.status,'data-unavailable');assert.equal(view.system.publicWork.failed,'observation-failed');
 f.state.fail=false;f.enqueue([quote(0)]);await f.drain();view=f.radar.view({day:'2026-12-03',quotes:[quote(0)]});assert.equal(view.items.length,1,JSON.stringify(view));assert.equal(view.system.publicWork.failed,undefined);
});
test('capacity interruption survives the active consumer finishing and empty input until actual recovery',async t=>{
 const f=fixture(t),day='2026-12-03';
 f.enqueue(Array.from({length:11},(_,i)=>quote(i)));f.tasks.shift()();
 assert.deepEqual(f.batches.map(rows=>rows.length),[10]);
 f.enqueue(Array.from({length:6501},(_,i)=>quote(i)));
 assert.equal(f.radar.view({day}).system.publicWork.failed,'capacity-exceeded');
 await f.drain();
 let view=f.radar.view({day});
 assert.equal(view.system.publicWork.failed,'capacity-exceeded','old consumer cleanup must not erase the capacity failure');
 assert.equal(view.system.publicWork.dropped,6501);
 assert.equal(view.scanProgress.work.status,'failed');assert.equal(view.scanProgress.work.failure,'capacity-exceeded');
 assert.equal(view.scanProgress.runtimeLog.entries.at(-1).failure,'capacity-exceeded');
 assert.equal(f.batches.length,1);assert.equal(f.tasks.length,0);
 f.enqueue([]);f.enqueue([{code:'invalid'}]);await f.drain();
 view=f.radar.view({day});assert.equal(view.scanProgress.work.failure,'capacity-exceeded');
 assert.equal(f.batches.length,1,'empty input cannot perform a recovery observation');
 f.enqueue([quote(20)]);
 assert.equal(f.radar.view({day}).system.publicWork.failed,'capacity-exceeded','queued retry has not succeeded yet');
 await f.drain();view=f.radar.view({day});
 assert.deepEqual(f.batches.map(rows=>rows.length),[10,1]);assert.equal(f.batches[1][0].code,'600020');
 assert.equal(view.system.publicWork.failed,undefined);assert.equal(view.system.publicWork.dropped,undefined);
 assert.equal(view.scanProgress.work.status,'queue-empty-reported');
 assert.ok(view.scanProgress.runtimeLog.entries.some(e=>e.failure==='capacity-exceeded'));
});
test('fresh input arriving before interrupted consumer cleanup recovers only after that consumer observes it',async t=>{
 const f=fixture(t),day='2026-12-03';
 f.enqueue(Array.from({length:11},(_,i)=>quote(i)));f.tasks.shift()();
 f.enqueue(Array.from({length:6501},(_,i)=>quote(i)));f.enqueue([quote(21)]);
 assert.equal(f.tasks.length,1,'retry must reuse the original active consumer');
 assert.equal(f.batches.length,1);
 assert.equal(f.radar.view({day}).system.publicWork.failed,'capacity-exceeded','enqueuing a retry is not a successful observation');
 await f.drain();const view=f.radar.view({day});
 assert.deepEqual(f.batches.map(rows=>rows.length),[10,1]);assert.equal(f.batches[1][0].code,'600021');
 assert.equal(view.system.publicWork.failed,undefined);assert.equal(view.scanProgress.work.status,'queue-empty-reported');
 assert.equal(f.tasks.length,0);
});
test('a queued capacity retry abandoned by the original role or session gate cannot report recovery',async t=>{
 for(const gate of ['replica','closed']){
 const f=fixture(t),day='2026-12-03';
 f.enqueue(Array.from({length:11},(_,i)=>quote(i)));f.tasks.shift()();
 f.enqueue(Array.from({length:6501},(_,i)=>quote(i)));f.enqueue([quote(22)]);
 if(gate==='replica')f.state.replica=true;else f.state.open=false;
 await f.drain();let view=f.radar.view({day});
 assert.equal(f.batches.length,1);assert.equal(view.system.publicWork.pending,0);
 assert.equal(view.scanProgress.work.failure,'capacity-exceeded','discarding an unprocessed retry does not prove recovery');
 assert.equal(view.system.publicWork.dropped,6501);
 f.state.replica=false;f.state.open=true;f.state.fail=true;f.enqueue([quote(22)]);await f.drain();
 view=f.radar.view({day});assert.equal(view.scanProgress.work.failure,'observation-failed');
 assert.equal(view.system.publicWork.dropped,undefined);
 f.state.fail=false;f.enqueue([quote(22)]);await f.drain();view=f.radar.view({day});
 assert.equal(view.system.publicWork.failed,undefined);assert.equal(view.scanProgress.work.status,'queue-empty-reported');
 assert.deepEqual(f.batches.map(rows=>rows.length),[10,1]);
 }
});
test('capacity failure before the scheduled consumer first runs does not become an empty successful scan',async t=>{
 const f=fixture(t),day='2026-12-03';
 f.enqueue([quote(0)]);assert.equal(f.tasks.length,1);assert.equal(f.batches.length,0);
 f.enqueue(Array.from({length:6501},(_,i)=>quote(i)));await f.drain();
 let view=f.radar.view({day});
 assert.equal(f.batches.length,0);assert.equal(f.tasks.length,0);
 assert.equal(view.status,'data-unavailable');assert.equal(view.scanProgress.work.failure,'capacity-exceeded');
 assert.equal(view.system.publicWork.dropped,6501);
 f.enqueue([quote(23)]);await f.drain();view=f.radar.view({day});
 assert.equal(f.batches.length,1);assert.equal(view.system.publicWork.failed,undefined);
 assert.equal(view.scanProgress.work.status,'queue-empty-reported');
});
test('a queued public observation cannot be confirmed by an unrelated newer quote',t=>{
 const f=fixture(t),old=quote(0),observation={...old,ts:now,publicMarketDiscovery:true,type:'突破观察',observationSignature:'breakout',logic:'合成原条件'};
 f.radar.observe({observations:[observation],quotes:[old],publicOnly:true});const newer=quote(0,{quoteAt:now-20,price:9});f.radar.observe({observations:[observation],quotes:[newer],publicOnly:true});
 const row=f.radar.view({day:'2026-12-03',quotes:[newer]}).items[0];assert.equal(row.currentValid,false);assert.equal(row.kind,'waiting');assert.equal(row.currentPrice,9);assert.equal(row.firstPrice,10);assert.equal(row.history.length,1);
});

test('a later arrival with an older original quote cannot retract the public match',async t=>{
 const f=fixture(t), newer=quote(0);
 f.enqueue([newer]);await f.drain();
 const day='2026-12-03',before=f.radar.view({day}).items[0];
 assert.equal(before.currentValid,true);
 const late=quote(0,{quoteAt:now-500,receivedAt:now,price:9.5,pct:-5,amount:0,speed:0,turnover:0});
 f.enqueue([late]);await f.drain();
 const after=f.radar.view({day}).items[0];
 assert.equal(after.currentValid,true);
 assert.equal(after.revision,before.revision);
 assert.equal(after.currentPrice,newer.price);
});

test('equal-time disagreement cannot win a queue race or revive by repeat, newer ticks recover',async t=>{
 for(const consumed of [false,true]){
  const f=fixture(t),a=quote(2),b=quote(2,{price:11,quoteSource:'tencent'});
  f.enqueue([a]);if(consumed)await f.drain();
  f.enqueue([b]);await f.drain();
  assert.equal(f.batches.at(-1)[0].sourceConflict,true);
  if(consumed)assert.equal(f.radar.view({day:'2026-12-03'}).items[0]?.currentValid,false);
  f.enqueue([a]);await f.drain();assert.equal(f.batches.at(-1)[0].sourceConflict,true);
  f.enqueue([quote(2,{quoteAt:now-40})]);await f.drain();
  assert.notEqual(f.batches.at(-1)[0].sourceConflict,true);
  // Even a later observation from before withdrawal cannot revive it.
  if(consumed)assert.equal(f.radar.view({day:'2026-12-03'}).items[0]?.currentValid,false);
  f.advance(2000);
  f.enqueue([quote(2,{quoteAt:now+1000,receivedAt:now+1500})]);await f.drain();
  assert.equal(f.radar.view({day:'2026-12-03'}).items[0]?.currentValid,true);
 }
});

test('an invalid source clock cannot displace an already eligible pending quote',async t=>{
 for(const patch of [{quoteAt:now+1},{quoteAt:now-10,receivedAt:now-30},{receivedAt:now+20}]){
  const f=fixture(t);f.enqueue([quote(1)]);f.enqueue([quote(1,{price:12,...patch})]);await f.drain();
  assert.equal(f.batches.at(-1)[0].price,10);
 }
});

test('a disagreeing packet arriving during cold history read vetoes both observations',async t=>{
 const f=fixture(t);let release;
 f.cold(new Promise(resolve=>{release=resolve}));
 f.enqueue([quote(1)]);const running=f.tasks.shift()();await Promise.resolve();
 f.enqueue([quote(1,{turnover:0})]);release();await new Promise(setImmediate);await f.drain();await running;
 assert.equal(f.batches.length,2);
 assert.ok(f.batches.every(rows=>rows[0].sourceConflict===true));
});
test('original publication processes confirmation candidates before base-only rows without losing any code',async t=>{
 const f=fixture(t);
 const base=Array.from({length:11},(_,i)=>quote(i,{quoteAt:now-20000,canNotify:false,canTrade:false}));
 const candidates=[quote(20,{quoteAt:now-9800}),quote(21,{quoteAt:now-9900})];
 const input=[...base,...candidates];
 f.publish(input);
 f.tasks.shift()();
 assert.deepEqual(Array.from(f.batches[0].slice(0,2),q=>q.code),candidates.map(q=>q.code));
 f.advance(5500);
 await f.drain();
 assert.deepEqual(f.batches.flat().map(q=>q.code),[...candidates,...base].map(q=>q.code));
 assert.deepEqual(input.slice(0,11),base);
});

test('priority hint cannot make a 15001 ms old publication actionable',async t=>{
 const f=fixture(t);
 f.publish([quote(1,{quoteAt:now-15001,canNotify:true})]);
 await f.drain();
 assert.equal(f.batches.flat().length,1);
 assert.equal(f.radar.view({day:'2026-12-03'}).items.length,0);
});
