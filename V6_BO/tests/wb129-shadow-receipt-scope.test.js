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
