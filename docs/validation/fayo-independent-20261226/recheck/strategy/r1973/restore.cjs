'use strict';
// Fresh cold restoration in a private stage via the unmodified candidate script, then independent consistency controls.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js')),O=__dirname;
const C=req('./src/core/total-taskbook-closure-runtime.cjs'),R=req('./src/core/learning-restore-proof.cjs'),B=req('./src/core/factor-global-trial-budget.js');
const root=path.resolve('..'),p='../docs/validation/fayo-1151-browser/learning-restore.json';
const digest=b=>crypto.createHash('sha256').update(b).digest('hex'),H=f=>digest(fs.readFileSync(f)),read=f=>JSON.parse(fs.readFileSync(f));
const summary=require('./dedup-health.json'),old=read(p),q=process.argv[2];
const learning=C.learningLoop(root,C.marketFoundation(root),C.businessLoop(root)),L=learning.dailyLearning;
const verify=receipt=>R.verifiedRestore(root,learning,receipt);
const current=q?read(q):req('./scripts/verify-1151-learning-restore.cjs').exercise(root,learning);
const held=verify(old),live=verify(current);assert(held&&live);assert.deepEqual(held,live);
assert.notEqual(old.parent,current.parent);assert.equal(digest(JSON.stringify(L.trialLedger.entries)),summary.unique.ledger);
assert.equal(L.versionChainHead,summary.unique.head);
const report={head:summary.candidate,runAt:new Date().toISOString(),sourceFiles:R.sources(root),taskFile:H('src/core/taskbook-real-verification-runtime.cjs'),
  boundReceipt:H(p),replayReceipt:q?H(q):digest(JSON.stringify(current)),retained:live,headVersion:L.versionChainHead,
  originalReplayEqual:true,independentProcesses:new Set(current.runs.map(s=>s.process)).size,stages:[],refused:[],safety:[],decayCount:0,alsoInspected:[]};
for(const [i,r]of current.runs.entries()){
 const s=old.runs[i];assert.deepEqual(s.readback,r.readback);assert.deepEqual(s.archive.files,r.archive.files);
 const b=r.readback;report.stages.push({day:b.activeDay,version:b.activeVersion,replayEqual:true,files:b.files,
  budgetAtActive:b.historicalBudget,retained:b.retainedBudget,verified:r.verified,restored:r.restored,exitCode:r.exitCode});
}
const frozen=R.snapshot(root,learning),dual=[];
const dates=JSON.parse(frozen['market.json']).tradeDates,records=L.trialLedger.entries,pack=digest(frozen['factors.json']);
let reversal=0,independent=0,budgetChecks=0;
for(const [i,r]of L.dailyReport.entries()){
 const d=r.day,m=records.filter(s=>s.lastObservationDay===d),dayData=records.filter(s=>s.lastObservationDay<=d);
 const monitor=m[0],slot=m.length===2&&m[1].trialAudit?.status==='consumed',flag='recent-factor-decay-or-sign-reversal';
 assert.equal(r.version.approval.approvedByOwner,false);assert(!r.version.approval.promotions&&!r.shadowTrial.promoted&&!r.productionWeightsChanged);
 const expected=r.factorEffect.some(e=>e.reasons.includes(flag))?'paused-shadow-decay':'paused-shadow-cooldown';
 assert.equal(monitor.status,expected);assert.equal(r.shadowTrial.status,m.at(-1).status);assert.equal(r.shadowTrial.inspectedTrial,slot);
 assert.equal(r.preRegistration.prospectiveCertified,false);assert(!r.preRegistration.canTrade&&r.preRegistration.verified);
 if(monitor.status==='paused-shadow-decay'){report.decayCount++;if(slot)report.alsoInspected.push(d);}
 const days=dates.slice(0,dates.indexOf(d)+1),used=dayData.filter(v=>v.trialAudit?.status==='consumed'&&days.slice(-90).includes(v.lastObservationDay)).length;
 const budget=B.assessGlobalTrialBudget(dayData,days,pack);assert.equal(used,budget.usedTrials);assert.equal(budget.remainingTrials,6-used);
 assert.equal(r.budgetSnapshot.usedTrials,used);assert(!budget.productionWeightsChanged&&!budget.canTrade);budgetChecks++;
 if(i){
  const prior=L.dailyReport[i-1],x=r.patternChanges;
  const expected=prior.candidateStates.flatMap((a,j)=>a.state!==r.candidateStates[j].state?[{id:a.id,from:a.state,to:r.candidateStates[j].state}]:[]);
  assert.deepEqual(x.transitions,expected);reversal+=expected.length;independent++;
  assert.equal(r.version.rollbackPointer,prior.version.versionId);assert.equal(r.version.previousVersionId,prior.version.versionId);
 }
}
report.coldClock={budgetChecks,independentStatePairs:independent,stateTransitionCount:reversal,diagnosticLedger:summary.unique.ledger,cohortCount:learning.frozenCohort.signalCount,
 duplicateTargets:L.dailyReport.reduce((n,r)=>n+r.newSamples.repeatedTargets,0),matured:L.dailyReport.reduce((n,r)=>n+r.newSamples.maturedLabels,0)};
assert.equal(report.decayCount,71);assert.equal(budgetChecks,109);
for(const [name,fn]of Object.entries({
 corruptScope:x=>x.scope='test',skippedDamage:x=>x.damagedCopyRejected=false,processReuse:x=>x.runs[1].process=x.runs[0].process,
 parentReuse:x=>x.runs[0].process=x.parent,wrongSource:x=>x.before[Object.keys(x.before)[0]]='0'.repeat(64),afterChanged:x=>x.after={},
 missingCheckpoint:x=>x.runs.splice(0,1),crashedReader:x=>x.runs[0].exitCode=1,notRestored:x=>x.runs[1].restored=false,notVerified:x=>x.runs[0].verified=false,
 missingFile:x=>x.runs[0].archive.files.pop(),wrongReport:x=>x.runs[1].readback.files[2].size++,
 switchHead:x=>x.runs.reverse(),refundSlot:x=>x.runs[0].readback.retainedBudget.remainingTrials++,
 rewindBudget:x=>x.runs[0].readback.retainedBudget=x.runs[0].readback.historicalBudget,wrongVersion:x=>x.runs[1].readback.activeVersion=x.runs[0].readback.activeVersion
})){const c=structuredClone(current);fn(c);assert.equal(verify(c),null,name);report.refused.push(name);}
for(const [name,key,fn]of [
 ['approval','reports',x=>x[13].version.approval.promotions++],['weightChange','reports',x=>x[30].version.productionWeightsChanged=true],
 ['brokenParent','reports',x=>x[52].version.previousVersionId=x[25].version.versionId],
 ['wrongRollback','reports',x=>x[36].version.rollbackPointer=x[14].version.versionId],
 ['droppedDebit','trials',x=>x.splice(x.findIndex(e=>e.trialAudit),1)],
 ['monitorChange','trials',x=>x[2].status='shadow-recovered'],['cohortAuthority','cohort',x=>x.canTrade=true],
 ['invalidActive','active',x=>x.day=L.dailyReport[0].day],['forgetHead','reports',x=>x.pop()]
]){
 const files=R.withActive(frozen,live.checkpoint),f=key+'.json',obj=JSON.parse(files[f]);fn(obj);files[f]=Buffer.from(JSON.stringify(obj));
 assert.throws(()=>R.assess(files,{endpointsOnly:true}),undefined,name);report.safety.push(name);
}
report.scopes={history:'109-day retrospective diagnostic ledger kept under both restored active revisions. This budget is not an executed candidate registry.',persistedRegistrySummary:learning.shadowWeight.trialBudget,
 diagnosticApprovals:L.approvedPromotions,noChange:!L.productionWeightsChanged,scratchDamageRejected:current.damagedCopyRejected,productionRollbackVerified:false};
fs.writeFileSync(path.join(O,'restore.json'),JSON.stringify(report,null,2)+'\n');console.log(report.retained,report.coldClock,report.refused.length,report.safety.length);
