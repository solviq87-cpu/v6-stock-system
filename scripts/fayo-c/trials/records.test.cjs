'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createHash } = require('node:crypto');
const { shadowArchiveEvidence: read } = require('../../../V6_BO/src/core/total-taskbook-closure-runtime.cjs');
const { lockedTrialRecord } = require('../../../V6_BO/src/core/taskbook-real-verification-runtime.cjs');
const { preregisterSeedCandidate, SEED_POLICY } = require('../../../V6_BO/src/core/factor-candidate-prereg');
const { tradeDates: dates } = require('../../../docs/validation/fayo-wb122-real-market-input-20261225.json');
const hash = x => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const packFingerprint = hash(require('../../../V6_BO/strategies/extended-factor-pack.json'));
const at = i => Date.parse(dates[i]+'T16:00:00+08:00');
function archive(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'fayo-archive-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const dir = path.join(root,'docs','validation');
  fs.mkdirSync(dir,{recursive:true});
  const put = (name,x)=>fs.writeFileSync(path.join(dir,name+'.json'), JSON.stringify(x));
  return { put, root, through: i => read(root,dates.slice(0,i+1)) };
}
function inspected(i, n, parent = null, pack = packFingerprint) {
  return lockedTrialRecord({day:dates[i],status:n%2?'shadow-retained':'paused-market-shock',
    holdout:dates[i-4],packFingerprint:pack,inspected:true,previousFingerprint:null,
    trialAudit:{schemaVersion:1,status:'consumed',firstHoldoutDay:dates[i-4],lastHoldoutDay:dates[i],
      holdoutDays:5,candidateFingerprint:hash(n),trialNumber:n,previousTrialFingerprint:parent,
      previousAcceptedFingerprint:null,canTrade:false,productionWeightsChanged:false}});
}
test('C23 FN099 WB122 replay days do not satisfy S6-K2 without native archives',()=>{
  const r=require('./review.cjs')();
  assert.equal(r.days,109);
  assert.equal(r.historicalInspections,5);
  assert.equal(r.check.conditions[1].observed.shadowTrialDays,0);
  assert.equal(r.check.conditionsMet,0);
  const a=r.persisted.activity;
  assert.deepEqual([a.replayReportDays,a.replayInspectionDays,a.persistentTrialRecords],[109,5,0]);
  assert.equal(r.persisted.trialBudget.archiveEvidence,'empty-input');
  assert.equal(a.independentTrialsCertified,false);
  assert.equal(r.persisted.productionWeightsChanged,false);
});
test('STR08 SYS46 count six rejected inspections across packs, stop on overspend even after expiry', t=>{
  const {put,through}=archive(t);
  let prev=null;
  for(let n=1;n<=7;n++){
    const r=inspected(95+n*5,n,prev,n===1?hash('another-version'):packFingerprint);
    put('trial-'+n,r);
    prev=r.fingerprint;
  }
  assert.equal(through(99).trialBudget.usedTrials,0);
  assert.equal(through(124).trialBudget.remainingTrials,1);
  const six=through(125);
  assert.equal(six.trialBudget.status,'budget-exhausted');
  assert.equal(six.trialBudget.remainingTrials,0);
  assert.equal(six.activity.windowCheck,true);
  assert.equal(six.activity.persistedTrialDays,6);
  assert.deepEqual(six.activity.linkedShadowDecisions,[]);
  assert.equal(through(130).trialBudget.usedTrials,7);
  assert.equal(through(130).activity.windowCheck,false);
  assert.equal(through(220).trialBudget.usedTrials,0);
  assert.equal(through(220).activity.windowCheck,false);
});
test('STR08 metadata, isolated review, monitor and legacy summary cannot sign off a trial',t=>{
  const {put,through}=archive(t);
  put('prereg-draft',{mode:'v6-shadow-candidate-prereg-v1',registeredAt:at(50)});
  put('shadow-review',{factorPromotionReview:{originalShadowOutcome:'shadow-unchanged'}});
  put('trial-legacy',{mode:'v6-factor-shadow-evolution-v1',packFingerprint,status:'shadow-retained',
    lastObservationDay:dates[101],fingerprint:hash('legacy'),holdout:{firstFreshDay:dates[90]}});
  put('shadow-monitor',lockedTrialRecord({day:dates[105],status:'paused-shadow-decay',
    holdout:dates[99],packFingerprint,inspected:false,previousFingerprint:null}));
  const {trialBudget:b,activity:a}=through(106);
  assert.equal(b.usedTrials,1);
  assert.equal(b.archiveEvidence,'legacy-summary-present');
  assert.deepEqual([a.persistentTrialRecords,a.verifiedSeedMetadata,a.linkedShadowDecisions.length],[0,0,0]);
  assert.equal(a.windowCheck,false);
});
test('FN099 invalid, duplicate and unreadable archives fail closed',t=>{
  const {root,put,through}=archive(t);
  const r=inspected(105,1);
  put('trial-1',{...r,lastObservationDay:dates[106]});
  assert.throws(()=>through(107),/完整性/);
  put('trial-1',r);
  put('trial-2',r);
  assert.throws(()=>through(107),/重复/);
  fs.writeFileSync(path.join(root,'docs/validation/trial-2.json'),'{');
  assert.throws(()=>through(107),/读取不完整/);
});
test('S6-K2 synthetic seed plus linked rejection only appears after review, never certifies independence',t=>{
  const {put,through}=archive(t);
  t.mock.method(Date,'now',()=>at(80));
  const seed=preregisterSeedCandidate({registeredAt:at(80),seedConfig:{
    schemaVersion:1,mode:'v6-fixed-shadow-seed-config-v1',researchOnly:true,canTrade:false,
    seedPolicy:SEED_POLICY,factorIds:['sector_heat','leader_strength']}});
  t.mock.restoreAll();
  put('prereg-seed',seed);
  assert.equal(through(79).activity.verifiedSeedMetadata,0);
  assert.equal(through(80).activity.verifiedSeedMetadata,1);
  const r=inspected(105,1);
  const trainingEnd=dates[95];
  const candidateFingerprint=hash({factorIds:seed.factorIds,oldWeights:seed.acceptedWeights,
    proposal:seed.candidateWeights,trainingEnd});
  const preregistration={status:'candidate-committed-before-new-signal',registrationFingerprint:seed.fingerprint,
    registeredAt:at(80),recordedAt:at(80),holdoutFirstDay:dates[101],frozenPrefixDays:0,
    canTrade:false,productionWeightsChanged:false};
  const factorPromotionReview={candidateFingerprint,packFingerprint,inputsObservedAt:at(105),reviewedAt:at(106),
    rollbackReviewSuggested:false,originalShadowOutcome:'shadow-unchanged',
    shadowResearchUse:'not-approved-for-new-shadow-weights',approvedUses:[],independentEconomicValueVerified:false,
    requiresOriginalHumanApproval:true,canTrade:false,canNotify:false,productionWeightsChanged:false,
    note:'不复制权重到正式四体系',preregistrationStatus:preregistration.status,trialStatus:'consumed',
    holdoutFirstDay:dates[101],holdoutLastDay:dates[105]};
  function publish(delta={}) {
    const {fingerprint,...payload}={...r,trainingEnd,preregistration,factorPromotionReview,
      trialAudit:{...r.trialAudit,candidateFingerprint},rollbackReviewSuggested:false,
      factorIds:seed.factorIds,proposedShadowWeights:seed.candidateWeights,...delta};
    put('trial-seed',{...payload,fingerprint:hash(payload)});
  }
  publish();
  assert.equal(through(105).trialBudget.usedTrials,1);
  assert.equal(through(105).activity.linkedShadowDecisions.length,0);
  assert.equal(through(106).activity.linkedShadowDecisions.length,1);
  assert.equal(through(106).activity.independentTrialsCertified,false);
  for (const delta of [{proposedShadowWeights:seed.acceptedWeights},{trainingEnd:dates[94]},
      {preregistration:{...preregistration,registrationFingerprint:hash('other')}},
      {factorPromotionReview:{...factorPromotionReview,holdoutLastDay:dates[104]}},
      {factorPromotionReview:{...factorPromotionReview,canTrade:true}}]) {
    publish(delta);
    const result=through(106);
    assert.equal(result.trialBudget.usedTrials,1);
    assert.equal(result.activity.linkedShadowDecisions.length,0);
  }
});
