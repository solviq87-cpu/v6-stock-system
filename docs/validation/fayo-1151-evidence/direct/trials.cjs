'use strict';
// Run from V6_BO with the already frozen, public WB122 inputs. No network or new calibration.
const fs=require('node:fs'), path=require('node:path'),assert=require('node:assert/strict');
const crypto=require('node:crypto'),sha=v=>crypto.createHash('sha256').update(v).digest('hex');
const root=path.resolve('..'),load=require('node:module').createRequire(path.resolve('server.js'));
const v=load('./src/core/taskbook-real-verification-runtime.cjs');
const file=path.join(root,'docs/validation/fayo-wb122-real-market-input-20261225.json'),text=fs.readFileSync(file);
const d=JSON.parse(text),syms=d.stocks.map(s=>s.symbol),dates=d.tradeDates;
const rows=new Map(d.stocks.map(s=>[s.symbol,new Map(s.bars.map(b=>[b.date,b]))]));
const factors=v.factorDefinitions(root).defs.map(r=>r.id);
const report=v.dailyLearning(root,dates,syms,rows,d.splitDay,factors);
const copies=report.trialLedger.entries, history=report.dailyReport;
const records=[],checked=[],warnings={},misstated=[];
let previous;
for(const r of copies){
 const {fingerprint,...payload}=r;
 assert.equal(sha(JSON.stringify(payload)),fingerprint);
 for(const field of ['canTrade','productionWeightsChanged','productionStrategyChanged','autoPromotion','verifiedLive'])assert.equal(r[field],false);
 if(!r.trialAudit)continue;
 const slot=r.trialAudit,i=dates.indexOf(r.lastObservationDay),rep=history.find(x=>x.day===r.lastObservationDay);
 assert.equal(slot.previousTrialFingerprint,checked.at(-1)?.fingerprint??null);
 const holdout=dates.slice(i-4,i+1);
 assert.equal(holdout[0],slot.firstHoldoutDay);assert.equal(holdout.at(-1),slot.lastHoldoutDay);
 assert.equal(sha(JSON.stringify({day:rep.day,holdout,effect:rep.factorEffect.map(e=>[e.id,e.ic]),packFingerprint:r.packFingerprint})),slot.candidateFingerprint);
 checked.push({fingerprint,day:rep.day,holdout,trialNumber:slot.trialNumber,status:slot.status,candidateFingerprint:slot.candidateFingerprint});
}
for(const rep of history){
 const version=rep.version;
 if(previous)assert.equal(previous.version.versionId,version.previousVersionId);
 assert.equal(version.rollbackPointer,version.previousVersionId);
 assert.equal(version.productionWeightsChanged,false);
 assert.equal(rep.shadowTrial.promoted,0);
 assert.ok(copies.some(x=>x.fingerprint===rep.shadowTrial.realTrialRecord&&x.lastObservationDay===rep.day));
 assert.equal(rep.strategyEvaluation.netReturnClaimed,false);
 for(const f of rep.health){
  const from=previous?.health.find(q=>q.factorId===f.factorId)?.meanIC;
  if((!Number.isFinite(from)||!Number.isFinite(f.meanIC))&&Number.isFinite(f.meanShift))misstated.push({day:rep.day,factorId:f.factorId,previous:from??null,current:f.meanIC,meanShift:f.meanShift});
  for(const reason of f.reasons)warnings[reason]=(warnings[reason]||0)+1;
 }
 records.push({day:rep.day,trial:rep.shadowTrial.realTrialRecord,used:rep.shadowTrial.usedTrials,version:version.versionId,rollback:version.rollbackPointer,approved:version.approval,promoted:rep.shadowTrial.promoted});
 previous=rep;
}
assert.equal(new Set(copies.map(x=>x.fingerprint)).size,copies.length);
assert.equal(new Set(copies.map(x=>x.packFingerprint)).size,1);
assert.equal(checked.length,report.trialLedger.inspectedTrials);
console.log(JSON.stringify({scope:'Historical replay of public WB122 bars. No independent prospective trial, live proof, strategy change or selection approval.',archive:sha(text),engine:sha(fs.readFileSync('src/core/taskbook-real-verification-runtime.cjs')),symbols:syms.length,days:history.length,factors:factors.length,first:history[0].day,last:previous.day,pack:copies[0].packFingerprint,entries:copies.length,checked,budget:report.budget,replay:report.recoveryDrill,warnings,unsupportedMeanShift:misstated.length,examples:misstated.slice(0,3),records},null,2));
