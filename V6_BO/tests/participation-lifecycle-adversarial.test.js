'use strict';
// Independent first-round adversarial review. All transports are in-memory;
// no production account, endpoint, fee setting or channel is accessed.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {fixture:planFixture}=require('./helpers/participation-plan-fixture');
const {createParticipationPlan,reviseParticipationPlanFromCandidate}=require('../src/core/participation-plan');
const {createParticipationLifecycleRuntime}=require('../src/server/participation-lifecycle-runtime');
const {evaluatePosition}=require('../src/core/participation-monitor');
const {digest}=require('../src/core/research-workspace-store');
function scenario(t){
  const x=planFixture(),plan=createParticipationPlan(x),root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-lifecycle-adversarial-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  let now=x.now+1000,ready=true,riskFacts=[];
  let quote={...x.quote,price:plan.risk.initialStop-.02,quoteAt:now,receivedAt:now};
  const position={positionId:digest(['independent-position']),symbol:plan.code,name:'隔离实际成交样本',openedAt:x.now,
    quantity:100,availableToSell:0,entryPrice:10.22,maxConfirmedPrice:10.22,costPrice:10.22,costCents:102200,
    evidenceRevision:'original-fill',priceAdjustmentRevision:0,currentPriceFactor:1,adjustments:[],userConfirmed:true,
    planRefs:[{recordId:'manual-plan-one',planId:plan.planId,planVersion:1}]};
  const manual={revision:1,headHash:'a'.repeat(64),positions:[position],activePositions:[position],plans:[{id:'manual-plan-one',participationPlan:plan}]};
  const sent=[];
  const runtime=createParticipationLifecycleRuntime({root,clock:()=>now,isPrimary:()=>true,readManual:async()=>manual,readManualHead:()=>manual.headHash,
    readQuotes:()=>({[plan.code]:quote}),readRiskFacts:()=>riskFacts,readCandidates:()=>[],readSignals:()=>[],readLegacyPreferences:()=>[],
    calendar:{isOpen:()=>true},session:()=>({continuous:true}),privateReady:()=>ready,notificationAllowed:()=>({ok:true}),
    sendPrivate:(message,options)=>{sent.push({message,options});},authorityVersion:()=>1});
  return {...x,plan,root,position,manual,runtime,sent,setReady:v=>{ready=v;},setRiskFacts:v=>{riskFacts=v;},
    setQuote:patch=>{quote={...quote,...patch};},quote:()=>quote,time:()=>now,advance:delta=>{now+=delta;quote={...quote,quoteAt:now,receivedAt:now};}};
}

test('an unnotified stop remains notifyable when the private channel returns with a fresh still-breached quote',async t=>{
  const x=scenario(t);x.setReady(false);await x.runtime.tick();assert.equal(x.sent.length,0);
  x.advance(60000);x.setReady(true);await x.runtime.tick();
  assert.ok(x.sent.some(s=>s.options.participationNotice.kind==='stop'),'the retained stop cannot remain permanently silent merely because its first trigger is older than 15 seconds');
});

test('the original private queue guard rejects a fresh quotation belonging to another security',async t=>{
  const x=scenario(t);await x.runtime.tick();
  const stop=x.sent.find(s=>s.options.participationNotice.kind==='stop');assert.ok(stop);
  x.setQuote({code:'000001'});
  assert.equal(stop.options.beforeSend().ok,false,'an object placed under the expected quote-map key is not identity proof');
});

test('a revised version saved after a corporate action still converts prices frozen before that action',t=>{
  const x=scenario(t),effectiveAt=x.now+86400000,later=effectiveAt+60000;
  const revised=reviseParticipationPlanFromCandidate(x.plan,x.plan,{reason:'重新核对原计划版本',now:later});
  const position={...x.position,currentPriceFactor:.5,priceAdjustmentRevision:1,quantity:200,maxConfirmedPrice:5.11,entryPrice:5.11,costPrice:5.11,
    adjustments:[{effectiveAt,priceFactor:.5}],availableToSell:200};
  const quote={...x.quote(),price:5.11,quoteAt:later,receivedAt:later};
  const state=evaluatePosition(position,[{id:'manual-plan-one',participationPlan:revised}],null,
    {quote,now:later,continuous:true,calendar:{isOpen:()=>true}});
  assert.equal(state.initialRiskLine,x.plan.risk.initialStop*.5,'version save time must not replace the frozen price basis time');
  assert.equal(state.alerts.some(a=>a.kind==='stop'),false);
});

test('a company-event notice is rechecked against the original evidence immediately before private dispatch',async t=>{
  const x=scenario(t);x.setQuote({price:10.22});
  x.setRiskFacts([{id:'original-event',code:x.plan.code,knownAt:x.time(),dataAt:x.time()-1000,expiresAt:x.time()+86400000,
    description:'合成已核实不利事件',evidence:[{eventId:'original-event',eventHash:'b'.repeat(64),source:'original-news-evidence'}],
    invalidates:true,triggered:true,independent:true,reason:'已核实不利事件'}]);
  await x.runtime.tick();const event=x.sent.find(s=>s.options.participationNotice.kind==='event-original-event');assert.ok(event);
  x.setRiskFacts([]);
  assert.equal(event.options.beforeSend().ok,false,'a withdrawn original news source must not leave an unchecked queued claim');
});
