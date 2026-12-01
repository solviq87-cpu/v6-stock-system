'use strict';

// Explicit isolated contract doubles, not the other task's production rule
// implementation or evidence store. Missing original fact/review bindings in
// production remain fail-closed; these tests only verify engineering mapping.
const test=require('node:test'),assert=require('node:assert/strict');
const {createAssistantPolicyBridge}=require('../src/server/investment-assistant-policy');
const {normalizeAssistantDispatchPolicy}=require('../src/server/investment-assistant-runtime');
const at=Date.parse('2026-11-30T08:50:00+08:00'),eventId='a'.repeat(64),messageId='b'.repeat(64);
function fixture(){
  const f={event:{eventId,judgedAt:at,center:'market'},
    context:{eventId,now:at,text:'隔离契约摘要',report:{expiresAt:at+300000}},calls:[],decision:'allow'};
  f.input={schemaVersion:1,message:{id:messageId,eventId,eventVersion:1,ruleIds:['B01.01'],purpose:'report',
    generatedAt:at,expiresAt:at+300000,change:'first',sensitivity:'private',text:f.context.text},
    context:{userId:'isolated-user',accountId:'isolated-account',severity:'info',
      channel:{visibility:'private',authorized:true,ownerId:'isolated-user'}}};
  f.catalog={SCHEMA_VERSION:1,RULE_SET_VERSION:'isolated-contract-v1',payloadDigest:()=>messageId,getRuleCatalog:()=>({}),
    evaluatePushRules(input,options){
      f.calls.push({input,options});
      return {schemaVersion:1,ruleSetVersion:'isolated-contract-v1',decision:f.decision,
        scopeCategory:'B',priority:'P3',matchedRules:['B01.01'],freshness:{expiresAt:at+60000},
        reasons:[{code:f.decision==='allow'?'RULE_ALLOWED':'ORIGINAL_EVIDENCE_REQUIRED',message:'fixture prose must not enter logs'}],
        canExecute:false,deliveryVerified:false,requiresFinalRecheck:true,...f.resultPatch};
    }};
  f.record={id:'original-record-id',kind:'fact',observedAt:at};
  f.deps={loadRules:()=>({catalog:f.catalog,ruleVersion:'sha256:'+'c'.repeat(64),fingerprint:'c'.repeat(64),sourceKind:'isolated-fixture'}),
    deliveryReview:text=>({ok:true,text}),buildRuleInput:()=>f.input,resolveEvidence:()=>f.record,
    timingPolicies:()=>({report:{maxAgeMs:60000}})};
  f.review=()=>createAssistantPolicyBridge(f.deps).review(f.event,f.context);
  return f;
}

test('a discovered catalog without trusted event/evidence/timing adapters stays blocked and advertises the actual gap',()=>{
  const f=fixture();delete f.deps.buildRuleInput;
  const bridge=createAssistantPolicyBridge(f.deps),status=bridge.status();
  assert.equal(status.available,true);assert.equal(status.contract,'rule-catalog-v1');assert.equal(status.evidenceAdapterReady,false);
  assert.equal(bridge.review(f.event,f.context).decision,'unknown');
  assert.deepEqual(bridge.review(f.event,f.context).reasonCodes,['RULE_EVENT_EVIDENCE_ADAPTER_MISSING']);
  assert.equal(f.calls.length,0);
});

test('a complete schema-v1 allow becomes only a bounded private transport policy that the runtime can validate',()=>{
  const f=fixture(),result=f.review();
  assert.equal(result.decision,'allow');assert.equal(result.category,'B');assert.equal(result.categoryCode,'B01');
  assert.equal(result.priority,'P3');assert.equal(result.expiresAt,at+60000);
  assert.equal(result.sourcePolicy.messageId,messageId);assert.equal(result.sourcePolicy.privateChannel,true);
  assert.equal(result.sourcePolicy.urgent,false);assert.equal(result.sourcePolicy.bypassOrdinaryQuota,false);
  assert.equal(normalizeAssistantDispatchPolicy(result,eventId,at).decision,'allow');
  assert.equal(Object.isFrozen(f.calls[0].input.message),true);
  assert.equal(JSON.stringify(result).includes('fixture prose'),false);
});

test('digest and insufficient never become a send allow, and explicit rejection reasons survive mapping',()=>{
  for(const decision of ['digest','insufficient','deny']){
    const f=fixture();f.decision=decision;const result=f.review();
    assert.equal(result.decision,decision==='deny'?'deny':'unknown');
    assert.deepEqual(result.reasonCodes,['ORIGINAL_EVIDENCE_REQUIRED']);
    assert.equal(result.sourcePolicy,undefined);
  }
});

test('the event adapter cannot change reviewed body, identity, original time, privacy or reuse the investment path for OTP',()=>{
  const patches=[{text:'changed'},{eventId:'d'.repeat(64)},{id:'not-a-stable-id'},{generatedAt:at-1},
    {expiresAt:at+300001},{expiresAt:at},{purpose:'account_otp'},{eventVersion:0},{ruleIds:[]}];
  for(const patch of patches){
    const f=fixture();Object.assign(f.input.message,patch);
    assert.equal(f.review().decision,'deny');assert.equal(f.calls.length,0);
  }
  const f=fixture();f.input.context.channel.visibility='public';
  assert.equal(f.review().decision,'deny');assert.equal(f.calls.length,0);
});

test('an explicitly fixture-only input envelope is denied before catalog or timing callbacks',()=>{
  const f=fixture();f.input.fixtureOnly=true;let timingCalls=0,evidenceCalls=0;
  f.deps.timingPolicies=()=>{timingCalls++;return {report:{maxAgeMs:60000}};};
  f.deps.resolveEvidence=()=>{evidenceCalls++;return f.record;};
  const result=f.review();
  assert.equal(result.decision,'deny');
  assert.deepEqual(result.reasonCodes,['RULE_FIXTURE_INPUT_REJECTED']);
  assert.equal(result.sourcePolicy,undefined);assert.equal(f.calls.length,0);
  assert.equal(timingCalls,0);assert.equal(evidenceCalls,0);
  f.input.fixtureOnly=false;assert.equal(f.review().decision,'allow');
});

test('explicitly fixture-only timing policy bundles and active-purpose policies cannot approve a message',()=>{
  for(const policies of [
    {fixtureOnly:true,report:{maxAgeMs:60000}},
    {report:{fixtureOnly:true,maxAgeMs:60000}}
  ]){
    const f=fixture();let evidenceCalls=0;
    f.deps.timingPolicies=()=>policies;
    f.deps.resolveEvidence=()=>{evidenceCalls++;return f.record;};
    const result=f.review();
    assert.equal(result.decision,'deny');
    assert.deepEqual(result.reasonCodes,['RULE_FIXTURE_TIMING_POLICY_REJECTED']);
    assert.equal(result.sourcePolicy,undefined);
    assert.equal(f.calls.length,0);assert.equal(evidenceCalls,0);
  }
  const f=fixture();
  f.deps.timingPolicies=()=>({fixtureOnly:false,report:{fixtureOnly:false,maxAgeMs:60000}});
  assert.equal(f.review().decision,'allow');
});

test('trusted evidence resolution rejects async, wrong identity and fixture-only records',()=>{
  for(const record of [Promise.resolve({id:'original-record-id'}),{id:'wrong-id'},
    {id:'original-record-id',fixtureOnly:true},null]){
    const f=fixture();f.record=record;f.review();
    assert.equal(f.calls[0].options.resolveEvidence('original-record-id'),undefined);
  }
  const f=fixture();f.review();const resolved=f.calls[0].options.resolveEvidence('original-record-id');
  assert.equal(resolved.id,'original-record-id');assert.equal(Object.isFrozen(resolved),true);
  assert.notEqual(resolved,f.record);
});

test('only the original runtime context can supply the reservation continuation capability',()=>{
  const f=fixture(),verify=()=>false;
  f.input.context.activeReservation=true;f.input.context.verifyReservationContinuation=true;
  f.review();assert.equal(f.calls[0].options.verifyReservationContinuation,undefined);
  f.context.verifyReservationContinuation=verify;
  f.review();assert.equal(f.calls[1].options.verifyReservationContinuation,verify);
});

test('version drift, expiry inflation, execution claims, unrecognized decisions or async outcomes cannot create an allow',()=>{
  for(const resultPatch of [{ruleSetVersion:'another'}, {freshness:{expiresAt:at+300001}},
    {freshness:{expiresAt:null}},{canExecute:true},{deliveryVerified:true},{requiresFinalRecheck:false},
    {decision:'approved'},{priority:'P9'},{scopeCategory:'C'},{matchedRules:[]},
    {reasons:[{code:'secret text not a bounded reason'}]}]){
    const f=fixture();f.resultPatch=resultPatch;assert.notEqual(f.review().decision,'allow',JSON.stringify(resultPatch));
  }
  const f=fixture();f.catalog.evaluatePushRules=()=>Promise.resolve({decision:'allow'});
  assert.equal(f.review().decision,'unknown');
});

test('simultaneously supplied legacy and catalog rule sources are rejected as ambiguous',()=>{
  const f=fixture(),load=f.deps.loadRules;
  f.deps.loadRules=()=>({...load(),admission:{preparePushPolicy(){},reviewPushPolicy(){}},content:{reviewPushContent(){}}});
  assert.equal(f.review().decision,'unknown');assert.equal(f.calls.length,0);
});

test('a known prohibited category and matched rule IDs survive as diagnostics without an allow policy',()=>{
  const f=fixture();f.decision='deny';f.resultPatch={scopeCategory:'C',priority:null,matchedRules:['C01.01']};
  const result=f.review();assert.equal(result.category,'C');
  assert.deepEqual(result.matchedRules,['C01.01']);assert.equal(result.sourcePolicy,undefined);
  assert.equal(result.ruleVersion,'sha256:'+'c'.repeat(64));
});

test('catalog allow preserves original owner/account identity and cannot invent missing delivery scope',()=>{
  const f=fixture(),result=f.review();
  assert.deepEqual(result.deliveryScope,{schemaVersion:1,userId:'isolated-user',accountId:'isolated-account',
    eventVersion:1,change:'first'});
  assert.equal(Object.isFrozen(result.deliveryScope),true);
  assert.deepEqual(normalizeAssistantDispatchPolicy(result,eventId,at).deliveryScope,result.deliveryScope);
  for(const mutate of [input=>delete input.context.userId,input=>{input.context.userId='';},
    input=>{input.context.accountId='';},input=>{input.context.channel.ownerId='another-user';}]){
    const g=fixture();mutate(g.input);const denied=g.review();
    assert.equal(denied.decision,'unknown');
    assert.deepEqual(denied.reasonCodes,['RULE_CATALOG_DELIVERY_SCOPE_UNAVAILABLE']);
    assert.equal(denied.sourcePolicy,undefined);
  }
});


test('the production archive callback replaces builder history and rejects incomplete or asynchronous original coverage',()=>{
  const f=fixture(),day='2026-11-30',start=Date.parse(day+'T00:00:00+08:00');
  f.context.report={key:'premarket',day,dueAt:at,expiresAt:at+300000,dedupeKey:'investment-assistant:'+day+':premarket'};
  const originalRow={messageId:'prior-message',eventId:'prior-event',eventVersion:1,userId:'isolated-user',status:'unknown',change:'first'};
  const history={ok:true,scope:'assistant-scheduled-reports-v1',eventId,reportDay:day,readAt:at,
    wholeHistoryComplete:false,completeForRequestedRange:true,coverage:{fromAt:start-1,throughAt:at,priorHistory:'unknown'},
    requestedRange:{fromAt:start,throughAt:at},rows:[originalRow]};
  f.input.context.previousDeliveries=[];
  f.deps.readDeliveryHistory=()=>history;
  assert.equal(f.review().decision,'allow');
  assert.deepEqual(f.calls[0].input.context.previousDeliveries,[originalRow]);
  assert.deepEqual(f.input.context.previousDeliveries,[],'original builder input remains unchanged');
  for(const bad of [null,{...history,ok:false},{...history,completeForRequestedRange:false},{...history,wholeHistoryComplete:true},
    {...history,readAt:at-1},{...history,eventId:'wrong'},{...history,requestedRange:{fromAt:start+1,throughAt:at}},
    {...history,coverage:{...history.coverage,fromAt:start+1}},{...history,rows:null},Promise.resolve(history)]){
    f.calls.length=0;f.deps.readDeliveryHistory=()=>bad;
    assert.equal(f.review().decision,'unknown');assert.equal(f.calls.length,0);
  }
  f.deps.readDeliveryHistory=()=>{throw Error('private archive error');};
  assert.equal(f.review().decision,'unknown');assert.equal(f.calls.length,0);
});

function ownedFixture(){
  const f=fixture();
  Object.assign(f.event,{privacy:'private',authorization:{authorized:true},contentCategories:['market'],
    sourceRefs:[{kind:'market',source:'original-market',sourceAt:at-1000,receivedAt:at-500,tradeDate:'2026-11-30'}]});
  Object.assign(f.input.context,{authorized:true,systemId:'isolated-system',accountId:null});
  f.identity={schemaVersion:1,principalId:'isolated-user',systemId:'isolated-system',identityRevision:1,
    configRevision:2,channelRevision:1,channelDigest:'d'.repeat(64),validFrom:at-2000};
  f.deps.readDeliveryIdentity=()=>({...f.identity});
  return f;
}
test('the production identity callback binds accountless scheduled content to its current private owner',()=>{
  const f=ownedFixture(),result=f.review();
  assert.equal(result.decision,'allow');
  assert.equal(result.deliveryScope.userId,f.identity.principalId);
  assert.equal(result.deliveryScope.accountId,null);
  assert.ok(!JSON.stringify(result).includes(f.identity.channelDigest));
  assert.equal(createAssistantPolicyBridge(f.deps).status().originalIdentityAdapterConnected,true);
});
test('foreign owners, systems, unauthorized routes and missing original identity cannot reach catalog review',()=>{
  for(const change of [
    f=>{f.input.context.userId='other-user';f.input.context.channel.ownerId='other-user';},
    f=>{f.input.context.channel.ownerId='other-user';},
    f=>{f.input.context.systemId='other-system';},
    f=>{f.input.context.authorized=false;},
    f=>{f.input.context.channel.authorized=false;},
    f=>{f.identity.validFrom=at+1;},
    f=>{f.deps.readDeliveryIdentity=()=>null;},
    f=>{f.deps.readDeliveryIdentity=()=>Promise.reject(Error('isolated-reader-failure'));},
    f=>{f.deps.readDeliveryIdentity=false;}
  ]){
    const f=ownedFixture();change(f);
    const result=f.review();
    assert.notEqual(result.decision,'allow');assert.equal(f.calls.length,0);
    assert.equal(result.sourcePolicy,undefined);
  }
});
test('the accountless identity contract cannot lend a private owner to portfolio or account content',()=>{
  for(const change of [
    f=>{f.input.context.accountId='paper-account';},
    f=>{f.event.contentCategories.push('portfolio');},
    f=>{f.event.sourceRefs[0].kind='portfolio';},
    f=>{f.event.center='portfolio';},
    f=>{f.event.accountId='paper-account';},
    f=>{f.input.message.sensitivity='holdings';},
    f=>{f.input.message.purpose='execution_hint';},
    f=>{f.event.authorization.authorized=false;}
  ]){
    const f=ownedFixture();change(f);
    const result=f.review();assert.equal(result.decision,'unknown');
    assert.deepEqual(result.reasonCodes,['RULE_ACCOUNT_OWNERSHIP_UNVERIFIED']);
    assert.equal(f.calls.length,0);
  }
});
test('the private recipient authority is checked again after a catalog allowance',()=>{
  for(const key of ['principalId','systemId','identityRevision','configRevision','channelRevision','channelDigest','validFrom']){
    const f=ownedFixture(),evaluate=f.catalog.evaluatePushRules;
    f.catalog.evaluatePushRules=(...args)=>{const out=evaluate(...args);f.identity[key]=typeof f.identity[key]==='number'?f.identity[key]+1:'other';return out;};
    const result=f.review();assert.equal(result.decision,'deny',key);
    assert.deepEqual(result.reasonCodes,['RULE_DELIVERY_IDENTITY_CHANGED']);
    assert.equal(result.sourcePolicy,undefined);
  }
});

test('original event expiry cannot be extended by the report or by a rule adapter',()=>{
  for(const expiresAt of [at-1,at,at+1000,null,'invalid']){
    const f=fixture();f.event.expiresAt=expiresAt;
    assert.equal(f.review().decision,'deny');assert.equal(f.calls.length,0);
  }
  const valid=fixture();valid.event.expiresAt=at+300000;
  assert.equal(valid.review().decision,'allow');
});

test('explicit original event revision cannot be silently replaced by a different catalog message revision',()=>{
  const f=fixture();f.event.eventVersion=2;
  assert.equal(f.review().decision,'deny');assert.equal(f.calls.length,0);
  f.input.message.eventVersion=2;
  assert.equal(f.review().decision,'allow');
});
