'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter,once}=require('node:events'),{Worker}=require('node:worker_threads');
const {updateLifecycle}=require('../src/strategy/signal-pool-lifecycle');
const {candidatePlanFromRow}=require('../src/core/participation-candidate-bridge');
const {preflightPaperExecution}=require('../src/core/paper-execution-preflight');
const helper=require.resolve('../src/server/worker-admission-budget'),budget=require(helper);
const d1='2026-11-04',d2='2026-11-05',at=d=>Date.parse(d+'T15:15:00+08:00'),code='600000',h='a'.repeat(64);
const row=(day,patch={})=>({symbol:code,name:'isolated',patternDate:day,quality:{usable:true,fresh:true,simulated:false},patterns:{symbol:code,usable:true,matched:[{id:'r',status:'matched',side:'bullish'}]},strategy:{version:'v1',configHash:h},...patch});
test('L22 original strategy identity survives projection; a different version cannot inherit confirmation',()=>{
 const first=updateLifecycle({items:[row(d1)],now:at(d1)});
 assert.equal(first.states[0].strategyEvidence.configHash,h);
 assert.equal(first.pools['新发现观察池'][0].strategyEvidence.version,'v1');
 first.pools['新发现观察池'][0].strategyEvidence.version='changed';
 assert.equal(first.states[0].strategyEvidence.version,'v1');
 const same=updateLifecycle({items:[row(d2)],previous:first.states,now:at(d2)});
 assert.equal(same.states[0].stage,'focus');
 const next=updateLifecycle({items:[row(d2,{strategy:{version:'v2',configHash:'b'.repeat(64)}})],previous:first.states,now:at(d2)});
 assert.equal(next.states[0].stage,'observe');assert.equal(next.states[0].discovery.firstSeenDate,d2);
 assert.equal(next.canTrade,false);
});
test('L22 wrong security, date or disputed evidence cannot enter the watch pool',()=>{
 for(const patch of [{code:'000001'},{patterns:{...row(d1).patterns,symbol:'000001'}},{bars:[{date:d2}]},{sourceConflict:true}]){
  const out=updateLifecycle({items:[row(d1,patch)],now:at(d2)});
  assert.equal(out.states[0].dataStatus,'unavailable');assert.equal(Object.values(out.pools).flat().length,0);
 }
 assert.equal(updateLifecycle({items:[row(d1,{symbol:600000})],now:at(d1)}).states.length,0);
 assert.equal(updateLifecycle({items:[row(d1),row(d1,{symbol:600000})],now:at(d1)}).states[0].dataStatus,'unavailable');
});
test('L29 conflicting declared candidate identities are rejected before plan creation',()=>{
 for(const input of [{code,symbol:'000001'},{code,signal:{code:'000001'}},
  {code,strategyVersion:'v1',signal:{strategyVersion:'v2'}},{code,signalId:'new',participationPlan:{code,signalId:'old'}}])
  assert.throws(()=>candidatePlanFromRow(input,{now:at(d1)}),/身份冲突|版本冲突/);
});
function fixture(){return {plan:{mode:'paper-order-intent-plan',canTrade:false,executed:false,datasetFingerprint:h,intents:[{system:'fourteen',symbol:code,executionDate:d1,side:'buy',status:'proposal-only',referencePrice:10,quantity:100}]},snapshot:{datasetFingerprint:h,asOf:d1,symbols:[{symbol:code,price:10,complete:true,stale:false,tradable:true}]},account:{cash:100000,positions:{}}};}
const pre=x=>preflightPaperExecution(x.plan,x.snapshot,x.account);
test('L27 impossible date, sparse intent list and quote alias conflict fail closed',()=>{
 for(const mutate of [x=>x.snapshot.asOf='2026-02-30',x=>x.plan.intents=Array(1),x=>delete x.plan.intents,x=>x.snapshot.symbols[0].code='000001']){
  const x=fixture();mutate(x);assert.throws(()=>pre(x));
 }
});
test('L27 malformed status, synthetic source and wrong intent security never pass read-only preflight',()=>{
 for(const patch of [{suspended:'false'},{sourceConflict:true},{simulated:true},{atUpperLimit:0}]){
  const x=fixture();Object.assign(x.snapshot.symbols[0],patch);assert.equal(pre(x).passCount,0);
 }
 const x=fixture();x.plan.intents[0].code='000001';assert.equal(pre(x).passCount,0);
 const ok=pre(fixture());assert.equal(ok.passCount,1);assert.equal(ok.canTrade,false);assert.equal(ok.accountMutated,false);
});
test('L40 released lease options cannot be used',async()=>{
 const lease=budget.tryAcquire('research');assert.ok(lease);await lease.stop();assert.throws(()=>lease.options({}),/released/);
});
test('L40 one worker per lease',async t=>{
 class FakeWorker extends EventEmitter{async terminate(){this.emit('exit',0);return 0;}}
 const lease=budget.tryAcquire('research');assert.ok(lease);t.after(()=>lease.stop());
 lease.watch(new FakeWorker());assert.throws(()=>lease.watch(new FakeWorker()),/reused worker lease/);await lease.stop();assert.equal(budget.stats().background.active,0);
});
test('L40 an initialized worker with a reclaimed capability cannot acquire new work',{timeout:5000},async t=>{
 const root=budget.tryAcquire('research');assert.ok(root);t.after(()=>root.stop());
 const worker=new Worker(`const {parentPort,workerData}=require('node:worker_threads');const b=require(workerData.helper);parentPort.on('message',()=>{const lease=b.tryAcquire('public-factor');parentPort.postMessage(Boolean(lease));if(lease)lease.stop();});parentPort.postMessage('ready');`,{...root.options({helper}),eval:true});
 t.after(()=>worker.terminate());assert.deepEqual(await once(worker,'message'),['ready']);await root.stop();const msg=once(worker,'message');worker.postMessage('check');assert.deepEqual(await msg,[false]);assert.equal(budget.stats().background.active,0);
});
