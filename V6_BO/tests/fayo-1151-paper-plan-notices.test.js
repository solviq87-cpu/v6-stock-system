'use strict';
// Synthetic snapshots and local counters only. No sender is configured.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {fixture,now,day,symbol}=require('./helpers/c-entry-veto-fixture');
const {createAutomaticInputProvenance}=require('../src/core/paper-input-provenance');
const {createConditionalOrderStore}=require('../src/core/paper-conditional-orders');
const {observePaperPlans,alertsForRecord,validateObservation,planVersion}=require('../src/core/paper-plan-observer');
const {queuedPlanMatches}=require('../src/core/fayo-queued-plan-evidence');
const {createDecisionEvidenceRuntime}=require('../src/server/decision-evidence-runtime');
const calendar={isOpen:value=>value===day};
const vetoes=[{canNotify:false},{feed:{canNotify:false}},{quality:{canNotify:false}},{canNotify:'false'}];
function wire(patch={},price=10,at=now){
 const q={symbol,tradeDate:day,price,quoteAt:at-500,timestamp:at-500,receivedAt:at-100,
  quoteSource:'tencent',provider:'tencent',mode:'public-live-unverified',volume:100000,volumeUnit:'shares',
  lowerLimit:8,upperLimit:13,suspended:false,tradable:true,canTrade:true};
 const row={...q,code:symbol,preClose:10.5};
 return {...q,inputProvenance:createAutomaticInputProvenance({stock:row,observation:row,
  stockOrigin:'S.lastPx.wireQuote',priceOrigin:'S.lastPx.wireQuote',limitPct:2.5/10.5}),...patch};
}
function observe(plan,patch={},at=now,sourceAt=now){
 return observePaperPlans({plans:[plan],quotes:{[symbol]:wire(patch,10,sourceAt)},day,now:at,calendar,continuous:true,
  book:{account:{cash:10000,events:[],positions:{}}}});
}

test('C37 SYS06 a source notification veto preserves the observation but creates no private trigger',async()=>{
 const {plan}=await fixture();
 const clean=observe(plan);
 assert.equal(clean.alerts.length,1);
 for(const patch of vetoes){
  const {alerts,records}=observe(plan,patch);
  assert.equal(records.length,1);
  assert.equal(records[0].canNotify,false);
  assert.equal(alerts.length,0);
  const saved=JSON.parse(JSON.stringify(records[0]));
  validateObservation(saved,{now:now+60000,plan,day});
  assert.deepEqual(alertsForRecord(saved),[]);
 }
});

test('C37 receipt expiry is checked at commit and queue recheck, without rewriting the recorded trigger',async()=>{
 const {plan}=await fixture();
 const {alerts:[alert],records:[record]}=observe(plan,{quality:{validUntil:now+250,firstKnownAt:now}});
 assert.equal(alert.validUntil,now+250);assert.equal(alert.quoteAvailableAt,now);
 validateObservation(record,{now:now+60000,plan,day});
 const queued={alert,plan,versionOf:planVersion,context:{current:true,entry:null},quote:wire(),
  risk:{status:'active',priceDependent:true,sourceAt:alert.quoteAt,object:{id:symbol},
   references:{kind:'entry',planId:plan.id,alertId:alert.id,observationId:alert.observationId}},
  queuedGeneration:2,currentGeneration:2,now:now+250};
 assert.ok(queuedPlanMatches(queued));
 assert.equal(queuedPlanMatches({...queued,now:now+251}),false);
 for(const patch of vetoes)assert.equal(queuedPlanMatches({...queued,quote:wire(patch)}),false);
 for(const [at,calls] of [[now+250,1],[now+251,0]]){
  let counter=0,stamp=now;
  const runtime=createDecisionEvidenceRuntime({clock:()=>stamp,isPrimary:()=>true,session:()=>({day,continuous:true}),
   privateReady:()=>true,sendPrivate:async()=>{counter++;return false;},
   readArchive:async()=>({ok:true,state:{plans:[plan]}}),readContext:async()=>({now}),
   observe:()=>({records:[record],alerts:[alert]}),
   store:{append:async()=>{stamp=at;return {added:1,duplicate:0,alerts:[alert]};}}});
  await runtime.tick();
  assert.equal(counter,calls);
 }
});

async function conditional(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-plan-notices-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const {plan}=await fixture();
 let counter=0,stamp=now;
 const store=createConditionalOrderStore({root,clock:()=>stamp});
 const book={account:{events:[],positions:{}}},readBook=()=>structuredClone(book);
 store.create({requestId:'isolated-plan-notices',plan,authorization:{mode:'local',principal:null,generation:0}},{readBook});
 // Supply a previously recorded isolated original lot. The test must never
 // run an execution callback in order to observe the exit window.
 book.account.events.push({eventId:'local-lot',side:'buy',symbol,price:10,quantity:100,tradeDate:day,
  timestamp:now-1200,reason:'作战台计划['+plan.id+'] 原账户风控'});
 book.account.positions[symbol]={quantity:100};
 return {calls:()=>counter,advance:t=>{stamp=t;},
  tick:(quoteFor,patch={})=>store.tick({now:stamp,day,replica:false,authorized:()=>true,continuous:true,
   planFor:()=>plan,quoteFor,readBook,execute:()=>assert.fail('must not invoke execution'),
   notificationOwner:'conditional-order',notify:()=>{counter++;return {status:'unconfigured'};},...patch}).orders[0]};
}

test('C37 conditional-order notification ownership preserves denials and rechecks after persistence',async t=>{
 for(const patch of vetoes){
  const run=await conditional(t);
  let order=run.tick(()=>wire(patch,8.8));
  assert.equal(run.calls(),0);assert.equal(order.alerts.length,0);
  assert.equal(order.observations[0].canNotify,false);
  run.advance(now+1);
  order=run.tick(()=>wire({},8.8));
  assert.equal(order.alerts.length,0);
  order=run.tick(()=>wire({},8.8,now+1));
  assert.equal(order.alerts.length,1);assert.equal(run.calls(),1);
  run.tick(()=>wire({},8.8));assert.equal(run.calls(),1);
 }
 for(const changed of ['permission','time','authority']){
  const run=await conditional(t);
  let reads=0,checks=0;
  const order=run.tick(()=>{
   reads++;
   if(reads===2&&changed==='time')run.advance(now+201);
   return wire({validUntil:now+200,canNotify:reads===1||changed!=='permission'},8.8);
  },{authorized:()=>++checks===1||changed!=='authority'});
  assert.equal(run.calls(),0,changed);
  assert.equal(order.alerts[0].status,'blocked');
 }
});

test('C37 replaying the same print after restart cannot drop a veto or lengthen a deadline',async t=>{
 const {createPaperPlanObservationStore}=require('../src/core/paper-plan-observation-store');
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-observation-restart-'));
 t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 const {plan}=await fixture();
 for(const [name,patch] of [['denied',{canNotify:false}],['short',{validUntil:now+100}]]){
  let at=now;
  const open=()=>createPaperPlanObservationStore({root:path.join(base,name),clock:()=>at,canWrite:()=>true});
  const original=observe(plan,patch);
  const first=await open().append({...original,now:at});
  assert.equal(first.alerts.length,name==='denied'?0:1);
  at=now+201;
  const replay=await open().append({...observe(plan,{},at),now:at});
  assert.equal(replay.alerts.length,0);
  at++;
  const fresh=await open().append({...observe(plan,{},at,at),now:at});
  assert.equal(fresh.alerts.length,name==='denied'?1:0);
  const saved=await open().read({day,now:at});
  assert.equal(saved.records.length,3);assert.equal(saved.alerts.length,1);
 }
});
