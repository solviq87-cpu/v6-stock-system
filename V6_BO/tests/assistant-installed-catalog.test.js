'use strict';

// Exact delivered catalog + original engineering runtime. All policy facts in
// these tests remain explicit synthetic fixtures; no production approval is
// minted and no network transport or receiving device is exercised.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const catalog=require('../src/core/push-rules');
const {fixture}=require('./helpers/push-rule-fixture');
const {createAssistantPolicyBridge}=require('../src/server/investment-assistant-policy');
const {createInvestmentAssistantRuntime,normalizeAssistantDispatchPolicy}=require('../src/server/investment-assistant-runtime');
const {nextRecord,projectRuleDeliveryHistory}=require('../src/server/assistant-dispatch-index');
const {validateAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const provenance=require('../docs/push-rules/IMPORT_PROVENANCE_20261130.json');
const derivation=require('../docs/validation/fayo-push-integration-final-20261130/original-rules/manifest.json');
const continuation=require('../docs/validation/digital-twin-20261211/content-safety-continuation-20261214/manifest.json');
const root=path.resolve(__dirname,'../..');
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const AT=Date.parse('2026-11-30T08:50:00+08:00'),DAY='2026-11-30';
const EVENT=hash('investment-assistant:'+DAY+':premarket'),MESSAGE=hash('isolated-fixed-catalog-message');

function policyFixture(){
  const f=fixture('B01.01');
  Object.assign(f.input.message,{id:MESSAGE,eventId:EVENT,generatedAt:AT,expiresAt:AT+60000});
  Object.assign(f.input.context,{severity:'info'});
  f.input.context.schedule.at=AT;f.input.context.schedule.windowEnd=AT+300000;
  f.options.now=AT;
  for(const record of Object.values(f.records)){
    record.eventId=EVENT;record.observedAt=AT-1000;
    if(record.publishedAt!==undefined)record.publishedAt=AT-1000;
  }
  f.seal();
  for(const record of Object.values(f.records))if(record.kind!=='fact')record.observedAt=AT;
  assert.equal(f.input.fixtureOnly,true);
  assert.ok(Object.values(f.records).every(record=>record.fixtureOnly===true));
  return f;
}
function runtimeFixture(review){
  const f={rows:[],sent:0};
  f.runtime=createInvestmentAssistantRuntime({now:()=>AT,
    preferences:()=>validateAssistantPreferences({enabled:true}),
    session:()=>({day:DAY,minute:530,calendarKnown:true,openDay:true}),
    authority:()=>({primary:true,privateReady:true,revision:1,epoch:1}),
    buildReport:()=>({ready:true,text:'隔离验收：原证据已核对，请按已批准条件复核。',
      event:{eventId:EVENT,judgedAt:AT,center:'market',kind:'summary',sourceRefs:[],authorization:{authorized:true}}}),
    review,readLog:()=>f.rows.map(row=>structuredClone(row)),
    appendLog:row=>{
      assert.equal(nextRecord(f.rows.at(-1),row),true,'the original journal state transition is retained');
      f.rows.push(structuredClone(row));return true;
    },send:()=>{f.sent++;return true;}});
  return f;
}

test('all original rule files remain recoverable with exact delivered bytes after the versioned continuation fix',()=>{
  assert.equal(provenance.sourceCommit,'8a54454bb86aa60c4bcf77c4a4dca9ca9ceb30fb');
  assert.equal(provenance.ruleSetVersion,derivation.sourceRuleSetVersion);
  assert.equal(catalog.RULE_SET_VERSION,derivation.derivedRuleSetVersion);
  assert.equal(provenance.files.length,19);
  assert.equal(provenance.rootHandoffAndDeploymentImported,false);
  for(const row of provenance.files){
    const preserved=derivation.files.find(item=>item.path===row.path)||
      continuation.preservedFiles.find(item=>item.path===row.path);
    let bytes;
    if(preserved){
      const stored=fs.readFileSync(path.join(root,preserved.preservedPath));
      assert.equal(hash(stored),preserved.storedSha256);
      bytes=require('node:zlib').gunzipSync(stored);
      assert.equal(hash(bytes),preserved.originalSha256);assert.equal(bytes.length,preserved.originalBytes);
    }else bytes=fs.readFileSync(path.join(root,row.path));
    assert.equal(bytes.length,row.bytes,row.path);assert.equal(hash(bytes),row.sha256,row.path);
  }
});

test('derived .3 catalog status distinguishes H01 support from missing production prerequisites',()=>{
  const status=createAssistantPolicyBridge().status();
  assert.equal(status.available,true);assert.equal(status.ruleSetVersion,'2026-11-30.3');
  assert.equal(continuation.previousCatalogFingerprint,derivation.derivedCatalogFingerprint);
  assert.equal(continuation.ruleSetVersion,derivation.derivedRuleSetVersion);
  assert.equal(status.fingerprint,continuation.currentCatalogFingerprint);
  for(const row of continuation.currentFiles){
    const bytes=fs.readFileSync(path.join(root,row.path));
    assert.equal(bytes.length,row.bytes,row.path);assert.equal(hash(bytes),row.sha256,row.path);
  }
  assert.equal(status.evidenceAdapterReady,false);
  assert.equal(status.readiness.ready,false);
  assert.equal(status.readiness.checks.rules.status,'ready');
  assert.deepEqual(status.readiness.checks.inputAdapters.missing,['buildRuleInput','resolveEvidence','timingPolicies']);
  assert.equal(status.readiness.checks.messageReviews.status,'missing');
  assert.equal(status.readiness.checks.timingApproval.status,'missing');
  assert.equal(status.readiness.checks.reservationContinuation.status,'supported');
  assert.equal(status.readiness.blockerCodes.includes('RULE_ACTIVE_RESERVATION_UNSUPPORTED'),false);
  assert.ok(status.readiness.blockerCodes.includes('RULE_EVENT_EVIDENCE_ADAPTER_MISSING'));
});

test('function wiring alone cannot certify final message reviews, approved TTLs or H01 continuation',()=>{
  let called=0;const callback=()=>{called++;throw Error('must not run during status');};
  const status=createAssistantPolicyBridge({deliveryReview:callback,buildRuleInput:callback,
    resolveEvidence:callback,timingPolicies:callback}).status();
  assert.equal(called,0,'readiness does not invoke potential producer/approval work');
  assert.equal(status.evidenceAdapterReady,true);assert.equal(status.readiness.ready,false);
  assert.equal(status.readiness.checks.inputAdapters.status,'ready');
  assert.equal(status.readiness.checks.messageReviews.status,'unverified');
  assert.equal(status.readiness.checks.timingApproval.status,'unverified');
  assert.equal(status.readiness.checks.reservationContinuation.status,'supported');
  assert.ok(status.readiness.blockerCodes.includes('FINAL_MESSAGE_REVIEWS_UNVERIFIED'));
  assert.ok(status.readiness.blockerCodes.includes('APPROVED_TIMING_POLICY_UNVERIFIED'));
});

test('a missing module retains its concrete reason and never exposes raw loader errors',()=>{
  const status=createAssistantPolicyBridge({loadRules:()=>{throw Object.assign(Error('PRIVATE_INTERNAL_PATH'),{code:'ENOENT'});}}).status();
  assert.equal(status.available,false);assert.equal(status.reason,'RULE_MODULE_MISSING');
  assert.equal(status.readiness.ready,false);assert.equal(status.readiness.checks.rules.status,'missing');
  assert.ok(status.readiness.blockerCodes.includes('RULE_MODULE_MISSING'));
  assert.equal(JSON.stringify(status).includes('PRIVATE_INTERNAL_PATH'),false);
});

test('the H01 claim is pinned to reviewed bytes, not a version string copied by an unknown module',()=>{
  const status=createAssistantPolicyBridge({loadRules:()=>({catalog,fingerprint:'a'.repeat(64),
    ruleVersion:'sha256:'+'a'.repeat(64),sourceKind:'repository-rule-catalog'})}).status();
  assert.equal(status.available,true);assert.equal(status.readiness.ready,false);
  assert.equal(status.readiness.checks.reservationContinuation.status,'unverified');
  assert.ok(status.readiness.blockerCodes.includes('RULE_ACTIVE_RESERVATION_UNVERIFIED'));
  assert.equal(status.readiness.blockerCodes.includes('RULE_ACTIVE_RESERVATION_UNSUPPORTED'),false);
});

test('installed catalog with missing production inputs blocks real runtime preview and tick without a journal reservation',async()=>{
  const bridge=createAssistantPolicyBridge({deliveryReview:text=>({ok:true,text})});
  const f=runtimeFixture(bridge.review);
  const preview=await f.runtime.preview(),tick=await f.runtime.tick();
  for(const report of [preview.reports[0],tick.reports[0]]){
    assert.equal(report.status,'blocked');assert.equal(report.policy.decision,'unknown');
    assert.deepEqual(report.policy.reasonCodes,['RULE_EVENT_EVIDENCE_ADAPTER_MISSING']);
  }
  assert.equal(f.sent,0);assert.equal(f.rows.length,0);
});

test('fixed catalog initial allowance meets the original runtime queued reservation and blocks the same attempt on recheck',async()=>{
  const source=policyFixture(),calls=[];let f;
  // Direct pure-catalog fixture injection is deliberate: the production
  // bridge rejects these fixtureOnly records, as asserted separately below.
  const review=(event,context)=>{
    const projection=projectRuleDeliveryHistory(f.rows);assert.equal(projection.ok,true);
    source.input.context.previousDeliveries=projection.rows;
    const verdict=catalog.evaluatePushRules(source.input,source.options);
    calls.push({history:structuredClone(projection.rows),verdict:structuredClone(verdict)});
    const base={decision:verdict.decision==='allow'?'allow':'deny',eventId:event.eventId,
      ruleVersion:'sha256:'+provenance.catalogFingerprint,sourceKind:'repository-rule-catalog',
      category:verdict.scopeCategory,priority:verdict.priority,reasonCodes:verdict.reasons.map(row=>row.code),
      expiresAt:verdict.freshness?.expiresAt??context.report.expiresAt,privacy:'private'};
    if(verdict.decision!=='allow')return base;
    const policy={...base,sourcePolicy:{schemaVersion:1,messageId:MESSAGE,category:'B01',priority:'P3',
      generatedAt:AT,expiresAt:base.expiresAt,eventId:EVENT,eventVersion:1,phase:'first',severity:'info',
      privateChannel:true,sensitiveKind:'private',bypassOrdinaryQuota:false,urgent:false,purpose:'report'},
      deliveryScope:{schemaVersion:1,userId:source.input.context.userId,accountId:source.input.context.accountId,
        eventVersion:1,change:'first'}};
    assert.ok(normalizeAssistantDispatchPolicy(policy,EVENT,AT));return policy;
  };
  f=runtimeFixture(review);
  const result=await f.runtime.tick();
  assert.equal(calls[0].verdict.decision,'allow');assert.deepEqual(calls[0].history,[]);
  const occupied=calls.find(call=>call.history.some(row=>row.status==='queued'));
  assert.ok(occupied);assert.equal(occupied.history[0].messageId,MESSAGE);
  assert.equal(occupied.verdict.decision,'deny');
  assert.ok(occupied.verdict.reasons.some(row=>row.code==='DUPLICATE_EVENT_VERSION'));
  assert.equal(result.queued,1);assert.equal(result.dispatched,0);assert.equal(f.sent,0);
  assert.deepEqual(f.rows.map(row=>row.status),['queued','revoked']);
  assert.equal(f.rows[0].receiverConfirmed,false);assert.equal(f.rows[1].gatewayAccepted,false);
  await f.runtime.tick();assert.equal(f.sent,0);assert.equal(f.rows.length,2,'blocked reservations are not erased for retries');
});

test('production bridge rejects the original fixture-only facts despite a pure-catalog initial allowance',()=>{
  const source=policyFixture();assert.equal(catalog.evaluatePushRules(source.input,source.options).decision,'allow');
  const bridge=createAssistantPolicyBridge({deliveryReview:text=>({ok:true,text}),
    buildRuleInput:()=>source.input,resolveEvidence:id=>source.records[id],timingPolicies:()=>source.options.timingPolicies});
  const verdict=bridge.review({eventId:EVENT,judgedAt:AT,center:'market'},
    {now:AT,eventId:EVENT,text:source.input.message.text,report:{expiresAt:AT+60000}});
  assert.notEqual(verdict.decision,'allow');assert.equal(verdict.sourcePolicy,undefined);
  assert.ok(verdict.reasonCodes.includes('RULE_FIXTURE_INPUT_REJECTED'));
  // Remove only the envelope marker to exercise the original record-level guard.
  // The records remain fixtureOnly; do not manufacture production approvals.
  delete source.input.fixtureOnly;
  const recordVerdict=bridge.review({eventId:EVENT,judgedAt:AT,center:'market'},
    {now:AT,eventId:EVENT,text:source.input.message.text,report:{expiresAt:AT+60000}});
  assert.notEqual(recordVerdict.decision,'allow');assert.equal(recordVerdict.sourcePolicy,undefined);
  assert.ok(recordVerdict.reasonCodes.includes('SOURCE_REVIEW_REQUIRED'));
});
