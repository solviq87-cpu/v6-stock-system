'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto');
const {persistentRecords,trialWindow}=require('../src/core/wb129-learning-ledger.cjs');
const {readShadowRollbackReceipt}=require('../src/core/shadow-rollback-executor');
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function isolated(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'shadow-evidence-'));
 t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
 const docs=path.join(root,'docs','validation');fs.mkdirSync(docs,{recursive:true});
 return {root,docs};
}
test('a matching filename and a reserialized unsafe rollback cannot verify any daily report',t=>{
 const {root,docs}=isolated(t);
 const file=path.join(docs,'shadow-rollback-2026-12-25-xxxxxxxxxxxx.json');
 fs.writeFileSync(file,'{}');
 assert.deepEqual(persistentRecords({root}).rollbackReceipts,[]);
 const shell={environment:'shadow',productionWeightsChanged:false,requiresOriginalHumanApproval:true,
  canTrade:false,canNotify:true,archivesRemoved:false};
 fs.writeFileSync(file,JSON.stringify({...shell,fingerprint:hash(shell)}));
 assert.throws(()=>readShadowRollbackReceipt(file),/完整性/);
 assert.deepEqual(persistentRecords({root}).rollbackReceipts,[]);
});
test('budget only sees its date prefix and counts the inspection day once, not every later day',()=>{
 const dates=require('../../docs/validation/fayo-wb122-real-market-input-20261225.json').tradeDates;
 const {lockedTrialRecord}=require('../src/core/taskbook-real-verification-runtime.cjs');
 const packFingerprint=hash('pack');
 const report=(day,status)=>lockedTrialRecord({day,status,holdout:dates[76],packFingerprint,
   inspected:status==='shadow-retained',previousFingerprint:null,trialAudit:{schemaVersion:1,
     status:'consumed',firstHoldoutDay:dates[76],lastHoldoutDay:day,holdoutDays:5,
     candidateFingerprint:hash('candidate'),trialNumber:1,previousTrialFingerprint:null,
     previousAcceptedFingerprint:null,canTrade:false,productionWeightsChanged:false}});
 const archives=[{file:'first',report:report(dates[80],'shadow-retained')},
   {file:'monitor',report:report(dates[81],'paused-shadow-decay')}];
 const day=i=>trialWindow(archives,dates.slice(0,i+1),packFingerprint);
 assert.deepEqual(day(79).files,[]);
 assert.equal(day(79).budget.usedTrials,0);
 assert.equal(day(80).consumed,1);
 assert.deepEqual(day(80).files,['first']);
 assert.equal(day(81).consumed,0);
 assert.equal(day(81).budget.usedTrials,1);
 assert.deepEqual(day(81).files,['first','monitor']);
 assert.throws(()=>trialWindow([...archives,archives[0]],dates,packFingerprint),/重复/);
});

test('STR08 STR13 a shadow review joins the ledger only when both evidence clocks are known',t=>{
 const {root,docs}=isolated(t);
 const day='2026-12-14',cut=Date.parse(day+'T16:00:00+08:00');
 const packHash=hash('study-pack'),candidateFingerprint=hash('candidate');
 const review={candidateFingerprint,packFingerprint:packHash,
  inputsObservedAt:cut,reviewedAt:cut+1,rollbackReviewSuggested:true,
  originalShadowOutcome:'shadow-unchanged',shadowResearchUse:'not-approved-for-new-shadow-weights',
  approvedUses:[],independentEconomicValueVerified:false,requiresOriginalHumanApproval:true,
  canTrade:false,canNotify:false,productionWeightsChanged:false,note:'不复制权重到正式四体系'};
 function publish(delta={}){
  const payload={schemaVersion:1,mode:'v6-factor-shadow-evolution-v1',
   shadowOnly:true,canTrade:false,productionWeightsChanged:false,packFingerprint:packHash,
   lastObservationDay:day,rollbackReviewSuggested:true,trialAudit:{candidateFingerprint},
   factorPromotionReview:{...review,...delta}};
  fs.writeFileSync(path.join(docs,'shadow-clock.json'),JSON.stringify({...payload,fingerprint:hash(payload)}));
 }
 const count=lastRealDay=>persistentRecords({root,packHash,lastRealDay}).promotionReviews.length;
 publish();
 assert.equal(count(day),0);
 assert.equal(count('2026-12-15'),1);
 publish({reviewedAt:cut});
 assert.equal(count(day),1);
 for(const delta of [{rollbackReviewSuggested:false},{inputsObservedAt:cut-1},{reviewedAt:cut-1}]){
  publish(delta);
  assert.equal(count('2026-12-15'),0);
 }
});
