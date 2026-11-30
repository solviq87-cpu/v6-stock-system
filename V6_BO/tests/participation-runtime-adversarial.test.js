'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {fixture}=require('./helpers/participation-plan-fixture');
const {createParticipationPlan}=require('../src/core/participation-plan');
const {createParticipationLifecycleRuntime}=require('../src/server/participation-lifecycle-runtime');
const {evaluatePosition}=require('../src/core/participation-monitor');

// These are isolated journals and a captured sender. No gateway or live service
// is used; assertions inspect the real monitor and original notification store.
function setup(t,{candidateOnly=false}={}){
  const input=fixture(),plan=createParticipationPlan(input),root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-participation-adversarial-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const state={now:input.now,quote:{...input.quote,price:plan.risk.initialStop-.1},confirmations:{...input.confirmations},
    includeCandidate:true,queued:[],legacy:[{code:'600000',locked:true}],signals:[]};
  const position={positionId:'a'.repeat(64),symbol:'600000',name:'隔离持仓测试',quantity:100,availableToSell:100,costPrice:10.22,costCents:102200,
    openedAt:state.now-1000,lastFillAt:state.now-1000,userConfirmed:true,entryPrice:10.22,maxConfirmedPrice:10.22,
    planRefs:[{recordId:'manual-test',planId:plan.planId,planVersion:1}]};
  const manual={revision:candidateOnly?0:1,headHash:'b'.repeat(64),positions:candidateOnly?[]:[position],
    plans:candidateOnly?[]:[{id:'manual-test',participationPlan:plan}]};
  function restart(){return createParticipationLifecycleRuntime({root,clock:()=>state.now,isPrimary:()=>true,
    readManual:async()=>manual,readManualHead:()=>manual.headHash,
    readCandidates:()=>candidateOnly&&state.includeCandidate?[plan]:[],
    readQuotes:()=>({'600000':state.quote}),
    readSignals:()=>[{...input.signal,knownAt:input.signal.dataAt,confirmations:state.confirmations},...state.signals],
    readLegacyPreferences:()=>state.legacy,calendar:{isOpen:()=>true},session:()=>({continuous:true}),
    privateReady:()=>true,notificationAllowed:()=>({ok:true}),sendPrivate:(message,options)=>{state.queued.push({message,...options});return true;}});}
  function advance(price=state.quote.price){state.now+=1000;state.quote={...state.quote,price,quoteAt:state.now,receivedAt:state.now};
    state.confirmations={...state.confirmations,dataAt:state.now,availableAt:state.now};}
  return {state,plan,position,manual,restart,advance,runtime:restart()};
}

test('a routine newer quote does not cancel an already queued stop that still holds',async t=>{
  const f=setup(t);await f.runtime.tick();
  const notice=f.state.queued.find(n=>n.participationNotice.kind==='stop');assert.ok(notice);assert.equal(notice.beforeSend().ok,true);
  const revision=(await f.runtime.read()).monitor.revision;
  f.advance(f.state.quote.price-.01);await f.runtime.tick();
  assert.ok((await f.runtime.read()).monitor.revision>revision,'a real monitor update occurred while the message waited');
  assert.equal(notice.beforeSend().ok,true,'unchanged journal, stop condition and authority must survive routine monitoring');
  notice.onReceipt({status:'accepted',ok:true});
  const stored=(await f.runtime.read()).monitor.deliveries.find(d=>d.deliveryId===notice.participationNotice.deliveryId);
  assert.equal(stored.status,'gateway-accepted');assert.equal(stored.receiverConfirmed,false);
  const count=f.state.queued.length;f.advance();await f.restart().tick();
  assert.equal(f.state.queued.length,count,'restart does not repeat an accepted stop notification');
});

test('the final queue check rejects a fresh price row belonging to another security',async t=>{
  const f=setup(t);await f.runtime.tick();const notice=f.state.queued.find(n=>n.participationNotice.kind==='stop');assert.ok(notice);
  f.state.quote={...f.state.quote,code:'000001'};
  assert.equal(notice.beforeSend().ok,false,'map key cannot certify the identity of its price row');
});

test('an invalid plan version cannot revive on rebound, confirmation or service restart',async t=>{
  const f=setup(t,{candidateOnly:true});await f.runtime.tick();
  let snapshot=await f.runtime.read();assert.equal(snapshot.monitor.plans[0].state,'invalid');assert.equal(snapshot.candidates[0].state,'invalid');
  f.advance((f.plan.entry.low+f.plan.entry.high)/2);await f.runtime.tick();snapshot=await f.runtime.read();
  assert.equal(snapshot.monitor.plans[0].state,'invalid');assert.equal(snapshot.candidates[0].state,'invalid');
  f.advance();const reboot=f.restart();await reboot.tick();snapshot=await reboot.read();
  assert.equal(snapshot.monitor.plans[0].state,'invalid');assert.equal(snapshot.candidates[0].canParticipate,false);
  assert.equal(f.state.queued.some(n=>n.participationNotice.kind==='plan-ready'),false);
});

test('temporary candidate source absence does not erase an invalid version history',async t=>{
  const f=setup(t,{candidateOnly:true});await f.runtime.tick();
  f.state.includeCandidate=false;f.advance();await f.runtime.tick();
  f.state.includeCandidate=true;f.advance((f.plan.entry.low+f.plan.entry.high)/2);await f.runtime.tick();
  assert.equal((await f.runtime.read()).monitor.plans[0].state,'invalid','source absence cannot authorize the old invalid version again');
});

test('saving mute is immediately reflected without a tick and preserves inherited lock across restart',async t=>{
  const f=setup(t);await f.runtime.tick();const first=await f.runtime.read();
  const command={positionId:f.position.positionId,muted:true,requestId:'adversarial-mute-1',expectedRevision:first.monitor.revision};
  f.runtime.setPreferences(command,()=>true);
  const saved=await f.runtime.read();assert.equal(saved.monitor.positions[0].muted,true);assert.equal(saved.monitor.positions[0].locked,true);
  assert.equal(saved.monitor.preferences[f.position.positionId].locked,undefined,'mute does not overwrite the existing lock preference');
  f.runtime.setPreferences(command,()=>true);
  const reboot=await f.restart().read();assert.equal(reboot.monitor.positions[0].muted,true);assert.equal(reboot.monitor.positions[0].locked,true);
  assert.deepEqual(f.state.legacy,[{code:'600000',locked:true}]);
});

test('a wrong-security or pre-addition price cannot increase the actual holding high watermark',t=>{
  const f=setup(t),records=f.manual.plans;
  const options={now:f.state.now,calendar:{isOpen:()=>true},continuous:true};
  const wrong=evaluatePosition(f.position,records,null,{...options,quote:{...f.state.quote,code:'000001',price:90}});
  assert.equal(wrong.quoteStatus,'degraded');assert.equal(wrong.currentPrice,null);assert.equal(wrong.highWater,10.22);
  const laterPosition={...f.position,lastFillAt:f.state.now+1000,maxConfirmedPrice:10.3};
  const beforeAddition=evaluatePosition(laterPosition,records,wrong,{...options,now:f.state.now+2000,quote:{...f.state.quote,price:90}});
  assert.equal(beforeAddition.quoteStatus,'degraded');assert.equal(beforeAddition.currentPrice,null);assert.equal(beforeAddition.highWater,10.22);
});
