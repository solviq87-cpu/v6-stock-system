'use strict';
// S6-K3. Verify the diagnostic archive separately from the live shadow
// registry. Rewinding the active report must never refund a later trial.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { assessGlobalTrialBudget } = require('./factor-global-trial-budget');
const sha = b => createHash('sha256').update(b).digest('hex');
const json = data => Buffer.from(JSON.stringify(data));
const protectedFiles = [
  'V6_BO/strategies/public-research-factors.json',
  'V6_BO/strategies/extended-factor-pack.json',
  'docs/validation/fayo-opensource-20261202/model-protocol.json',
  'V6_BO/src/core/factor-global-trial-budget.js',
  'V6_BO/src/core/learning-restore-proof.cjs',
  'V6_BO/scripts/verify-1151-learning-restore.cjs',
  'V6_BO/scripts/disaster-recovery.js'
];
function sources(root) {
  return Object.fromEntries(protectedFiles.map(file => [file, sha(fs.readFileSync(path.join(root, file)))]));
}
function snapshot(root, learning) {
  const l = learning.dailyLearning;
  return {
    'market.json': fs.readFileSync(path.join(root,'docs/validation/fayo-wb122-real-market-input-20261225.json')),
    'factors.json': fs.readFileSync(path.join(root,protectedFiles[0])),
    'reports.json': json(l.dailyReport),
    'trials.json': json(l.trialLedger.entries),
    'cohort.json': json(learning.frozenCohort)
  };
}
function inventory(files) {
  return Object.entries(files).map(([name, bytes]) => ({name,size:bytes.length,sha256:sha(bytes)}));
}
function withActive(files, day) {
  const active = JSON.parse(files['reports.json']).find(r=>r.day === day);
  assert.ok(active);
  return {...files,'active.json':json(active)};
}
function assess(files, { endpointsOnly = false } = {}) {
  const active = JSON.parse(files['active.json']), activeDay = active.day;
  const {tradeDates:dates, stocks, splitDay} = JSON.parse(files['market.json']);
  const reports = JSON.parse(files['reports.json']), entries = JSON.parse(files['trials.json']);
  const cohort = JSON.parse(files['cohort.json']), pack = sha(files['factors.json']);
  assert.ok(cohort.signalCount > 0 && cohort.canTrade === false);
  assert.deepEqual(reports.map(r => r.day), dates.slice(splitDay));
  const checkpoint = reports.find(r => r.day === activeDay);
  assert.ok(checkpoint && entries.length && stocks.length);
  assert.deepEqual(checkpoint,active);
  let previous, currentBudget, headBudget;
  for (const row of reports) {
    const v = row.version;
    assert.ok(v.productionWeightsChanged === false && v.approval.promotions === 0);
    if (previous) assert.equal(v.previousVersionId, previous);
    assert.equal(v.rollbackPointer, v.previousVersionId);
    previous = v.versionId;
    const visible = entries.filter(e => e.lastObservationDay <= row.day);
    assert.equal(visible.length, row.trialLedgerCount);
    assert.equal(visible.at(-1).fingerprint, row.shadowTrial.realTrialRecord);
    if (endpointsOnly && row !== checkpoint && row !== reports.at(-1)) continue;
    const budget = assessGlobalTrialBudget(visible, dates.slice(0, dates.indexOf(row.day)+1), pack);
    assert.equal(budget.archiveEvidence, 'sealed-native-verified');
    for (const key of ['usedTrials','remainingTrials','allTimeTrialCount','manifestDayCount','status'])
      assert.equal(budget[key], row.budgetSnapshot[key]);
    if (row === checkpoint) currentBudget = row.budgetSnapshot;
    headBudget = row.budgetSnapshot;
  }
  assert.equal(entries.length, reports.at(-1).trialLedgerCount);
  assert.ok(currentBudget.allTimeTrialCount > 0);
  return {activeDay, activeVersion:checkpoint.version.versionId, headVersion:previous,
    historicalBudget:currentBudget, retainedBudget:headBudget,
    days:reports.length, records:entries.length, signals:cohort.signalCount,
    bars:stocks.reduce((n,x)=>n+x.bars.length,0), files: inventory(files)};
}
// Only the verifier writes to isolated scratch storage. The application checks
// its published receipt against the current originals and recomputed budgets.
function verifiedRestore(root, learning, receipt) {
  if (!receipt) return null;
  try {
    const l = learning.dailyLearning;
    const {runs, before, after, damagedCopyRejected} = receipt;
    assert.ok(Number.isSafeInteger(receipt.parent) && receipt.parent > 0);
    assert.equal(receipt.scope,'isolated-offline-learning-restore-v1');
    assert.equal(damagedCopyRejected,true);
    assert.deepEqual(before, sources(root));
    assert.deepEqual(after, before);
    const files = snapshot(root, learning);
    assert.ok(l.versionChainIntact && !l.productionWeightsChanged);
    assert.deepEqual(runs.map(r=>r.readback.activeDay),[l.recoveryDrill.restoredTo,l.lastDay]);
    assert.equal(new Set(runs.map(r=>r.process)).size,2);
    for (const r of runs) {
      assert.ok(Number.isSafeInteger(r.process) && r.process>0 && r.process!==receipt.parent);
      assert.ok(r.restored===true && r.verified===true && r.exitCode===0);
      const expected = withActive(files,r.readback.activeDay);
      assert.deepEqual(r.archive.files,inventory(expected));
      assert.deepEqual(r.readback, assess(expected,{endpointsOnly:true}));
    }
    const [prior,head] = runs.map(r=>r.readback);
    assert.notEqual(prior.activeVersion,head.activeVersion);
    assert.equal(head.activeVersion,l.versionChainHead);
    assert.ok(prior.historicalBudget.allTimeTrialCount < head.retainedBudget.allTimeTrialCount);
    return {scope:receipt.scope, checkpoint:prior.activeDay, head:head.activeDay, records:head.records,
      historicalTrials:prior.historicalBudget.allTimeTrialCount, retainedTrials:head.retainedBudget.allTimeTrialCount,
      remainingTrials:head.retainedBudget.remainingTrials, days:head.days, bars:head.bars};
  } catch { return null; }
}
module.exports = { protectedFiles:Object.freeze(protectedFiles), sources, snapshot, withActive, inventory, assess, verifiedRestore };
