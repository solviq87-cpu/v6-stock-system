'use strict';

// Explicit joint-contract probe, invoked with the separately delivered rules
// checkout and exact commit. Every input/record below remains fixtureOnly.
// It neither installs that ruleset nor creates production facts or approvals.
// Usage: node tests/fixtures/assistant-catalog-ledger-handoff.js RULES_REPO SHA
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const {normalizeAssistantDispatchPolicy}=require('../../src/server/investment-assistant-runtime');
const {normalizeRecord,projectRuleDeliveryHistory}=require('../../src/server/assistant-dispatch-index');
const {createAssistantPolicyBridge}=require('../../src/server/investment-assistant-policy');
const root=path.resolve(process.argv[2]||''),commit=process.argv[3];
assert.match(commit||'',/^[a-f0-9]{40}$/,'an exact rules commit is required');
const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim();
assert.equal(git('rev-parse','HEAD'),commit);
const sourceFiles=['V6_BO/src/core/push-rules/index.js','V6_BO/src/core/push-rules/content-safety.js',
  'V6_BO/config/push-rules/mandatory.v1.json','V6_BO/config/push-rules/conditional-prohibited.v1.json',
  'V6_BO/config/push-rules/workflow-priority.v1.json','V6_BO/tests/helpers/push-rule-fixture.js'];
git('diff','--exit-code',commit,'--',...sourceFiles);
const fingerprint=crypto.createHash('sha256').update(Buffer.concat(sourceFiles.map(file=>
  Buffer.concat([Buffer.from(file+'\0'),fs.readFileSync(path.join(root,file))])))).digest('hex');
const catalog=require(path.join(root,'V6_BO/src/core/push-rules'));
const {fixture}=require(path.join(root,'V6_BO/tests/helpers/push-rule-fixture'));
const f=fixture('B01.01'),now=f.options.now,day=new Date(now+8*3600000).toISOString().slice(0,10);
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const eventId=hash('investment-assistant:'+day+':premarket'),messageId=hash('joint-fixture-message');
// Rebind only the separately owned synthetic helper's records. The fixture tag
// is retained on the input and every fact/review and is asserted below.
Object.assign(f.input.message,{id:messageId,eventId,generatedAt:now,expiresAt:now+60000});
f.input.context.severity='info';
for(const record of Object.values(f.records))record.eventId=eventId;
f.seal();
assert.equal(f.input.fixtureOnly,true);
assert.ok(Object.values(f.records).every(record=>record.fixtureOnly===true));
const evaluate=()=>catalog.evaluatePushRules(f.input,f.options);
let verdict=evaluate();assert.equal(verdict.decision,'allow');assert.equal(verdict.priority,'P3');
const expiry=verdict.freshness.expiresAt;
const policy=normalizeAssistantDispatchPolicy({decision:'allow',ruleVersion:'sha256:'+fingerprint,eventId,
  category:verdict.scopeCategory,priority:verdict.priority,expiresAt:expiry,privacy:'private',reasonCodes:['RULE_ALLOWED'],
  sourceKind:'repository-rule-catalog',sourcePolicy:{schemaVersion:1,messageId,category:'B01',priority:verdict.priority,
    generatedAt:now,expiresAt:expiry,eventId,eventVersion:1,phase:'first',severity:'info',privateChannel:true,
    sensitiveKind:'private',bypassOrdinaryQuota:false,urgent:false,purpose:'report'},
  deliveryScope:{schemaVersion:1,userId:f.input.context.userId,accountId:f.input.context.accountId,eventVersion:1,change:'first'}
},eventId,now);
assert.ok(policy);
const base={schemaVersion:1,eventId,messageId,reportKey:'premarket',day,createdAt:now,at:now,expiresAt:expiry,
  sourceRefs:[],policy,gatewayAccepted:null,receiverConfirmed:false,sequence:1,status:'queued',reason:'queued'};
assert.ok(normalizeRecord(base));
const observations=[];
function check(row,expected,reason){
  const projection=projectRuleDeliveryHistory([row]);assert.equal(projection.ok,true);
  f.input.context.previousDeliveries=projection.rows;
  const result=evaluate();assert.equal(result.decision,expected);
  if(reason)assert.ok(result.reasons.some(item=>item.code===reason));
  observations.push({engineeringState:row.status,catalogState:projection.rows[0].status,
    decision:result.decision,reasons:result.reasons.map(item=>item.code)});
}
check(base,'deny','DUPLICATE_EVENT_VERSION');
check({...base,sequence:2,status:'sending',reason:'dispatch-persisted'},'deny','DUPLICATE_EVENT_VERSION');
check({...base,sequence:3,status:'unknown',reason:'transport-unknown'},'deny','DUPLICATE_EVENT_VERSION');
check({...base,sequence:3,status:'gateway-accepted',reason:'gateway-accepted',gatewayAccepted:true},'deny','DUPLICATE_EVENT_VERSION');
check({...base,sequence:3,status:'failed',reason:'gateway-rejected',gatewayAccepted:false},'allow');
const foreign=structuredClone(base);foreign.policy.deliveryScope.accountId='different-fixture-account';
check(foreign,'allow');
const queued=base,sending={...base,sequence:2,status:'sending',reason:'dispatch-persisted'},
  failed={...base,sequence:3,status:'failed',reason:'gateway-rejected',gatewayAccepted:false},
  accepted={...base,sequence:3,status:'gateway-accepted',reason:'gateway-accepted',gatewayAccepted:true};
const chainChecks=[];
const rejectedChain=projectRuleDeliveryHistory([failed,queued,sending]);
assert.equal(rejectedChain.ok,true);assert.equal(rejectedChain.rows.length,1);
assert.equal(rejectedChain.rows[0].status,'rejected');
f.input.context.previousDeliveries=rejectedChain.rows;
const rechecked=evaluate();assert.equal(rechecked.decision,'allow');
chainChecks.push({case:'complete-confirmed-rejection-chain',projectedStatus:'rejected',decision:rechecked.decision});
for(const [name,rows] of [
  ['same-sequence-conflicting-receipts',[queued,sending,accepted,failed]],
  ['terminal-outcome-rewrite',[queued,sending,accepted,{...failed,sequence:4}]],
  ['missing-state-transition',[queued,failed]]
]){
  const result=projectRuleDeliveryHistory(rows);
  assert.equal(result.ok,false);assert.equal(result.reason,'ASSISTANT_DELIVERY_HISTORY_CONFLICT');
  assert.equal(result.rows,undefined,'contradictory evidence cannot become empty/approved history');
  chainChecks.push({case:name,projection:'blocked',reason:result.reason,ruleEvaluationInvoked:false});
}
f.input.context.previousDeliveries=[];
const bridge=createAssistantPolicyBridge({
  loadRules:()=>({catalog,ruleVersion:'sha256:'+fingerprint,fingerprint,sourceKind:'repository-rule-catalog'}),
  deliveryReview:text=>({ok:true,text}),buildRuleInput:()=>f.input,
  resolveEvidence:id=>f.records[id],timingPolicies:()=>f.options.timingPolicies
});
const blocked=bridge.review({eventId,judgedAt:now,center:'market'},
  {now,eventId,text:f.input.message.text,report:{expiresAt:now+60000}});
assert.notEqual(blocked.decision,'allow','synthetic fixture evidence must remain rejected by the production adapter');
const result={status:'passed-isolated-contract-probe',rulesCommit:commit,ruleSetVersion:catalog.RULE_SET_VERSION,
  sourceFingerprint:fingerprint,observations,chainChecks,fixtureEvidenceRejected:true,
  h01:'blocked-current-rules-have-no-current-reservation-continuation-contract',
  productionEvidenceReady:false,realMessagesSent:false};
process.stdout.write(JSON.stringify(result,null,2)+'\n');
