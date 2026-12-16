'use strict';
// One frozen read of the archived comparison states. No supplier, labels or strategy runs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '../../../..');
const resultFile = path.join(__dirname, 'RESULT.json');
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
assert.equal(fs.existsSync(resultFile), false, 'retained result already exists');
const planBytes = fs.readFileSync(path.join(__dirname, 'PLAN.json'));
assert.equal(sha(planBytes), '8ddec568b9d12286f6794b48624b54dfc4e162eb779499312765eba66a574c37');
const plan = JSON.parse(planBytes);
const pins = new Map();
for (const pin of plan.sources) {
  const raw = fs.readFileSync(path.join(root, pin.path));
  assert.equal(sha(raw), pin.sha256);
  pins.set(path.basename(pin.path), {raw, ...pin});
}
const read = name => JSON.parse(pins.get(name).raw);
const saved = read('volume-observation-20261212.json');
const original = read('readout.json');
const readoutSHA = pins.get('readout.json').sha256;
const proof = original.independent;
assert.equal(read('volume-observation-20261212-review.json').projectionSha256, pins.get('volume-observation-20261212.json').sha256);
assert.equal(original.execution.finishedAt, plan.derivedRunFinishedUtc);
assert.equal(original.execution.effectiveExit, 0);
assert.deepEqual(original.execution.sourceOrInputChanges, []);
assert.equal(original.readoutGenerator.sha256, pins.get('generate-readout.py').sha256);
for (const file of ['consumer.cjs', 'independent.py', 'plan.json'])
  assert.equal(original.frozenSourceBindings[file].sha256, pins.get(file).sha256);
assert.equal(proof.status, 'verified');
assert.deepEqual(proof.differences, []);
assert.equal(proof.actualResultSha256, original.originalInputBindings.find(x => x.role === 'result.json').sha256);
assert.deepEqual(saved.rows.map(r => r.symbol), plan.scope);
assert.deepEqual(original.cases.map(c => c.symbol), plan.derivedCoverage);
const tradeDates = plan.window;
const knownAt = original.execution.finishedAt.slice(0, 10);
const asOf = '2026-12-15';
const inputs = [];
for (const observed of saved.rows) {
  const {symbol, identity, units} = observed;
  assert.equal(units.volume, 'shares');
  assert.equal(units.sourceVolume, 'lots-of-100-shares');
  assert.equal(units.volumeMultiplier, 100);
  assert.deepEqual(observed.recentVolumeFieldPresence.providedDates, tradeDates);
  assert.equal(observed.recentVolumeFieldPresence.numericPositiveFieldPresentAtEachProvidedDate, true);
  const base = {symbol, rawSha256: identity.providerRawSha256, receiptSha256: identity.intakeReceiptFileSha256,
    inputFirstKnownAt: observed.timeIdentity.originalIntakeRetrievedAt};
  const c = original.cases.find(row => row.symbol === symbol);
  if (!c) {
    inputs.push({...base, status: 'unknown', reason: 'no-same-window-prior20-comparisons', datesUnavailable: tradeDates});
    continue;
  }
  assert.equal(c.source.firstKnownAt, base.inputFirstKnownAt);
  assert.equal(c.source.rawSha256, base.rawSha256);
  assert.equal(c.source.inputSha256, base.receiptSha256);
  assert.equal(c.source.provider, 'tencent');
  assert.equal(c.source.usagePermission, 'private-research permission-pending');
  assert.ok(c.source.firstKnownAt < Date.parse(plan.derivedRunFinishedUtc));
  assert.deepEqual(c.recentRows.map(r => r.date), tradeDates);
  const observations = c.recentRows.map(({date, volumeRelation, group}) => {
    assert.ok(Object.hasOwn(plan.relationEncoding, volumeRelation));
    assert.ok(group.endsWith('-volume-' + volumeRelation));
    return {date, relation: volumeRelation};
  });
  assert.equal(observations.at(-1).relation, c.recentSlice.terminalState.volumeRelation);
  const anchor = observations.find(row => row.relation === 'below')?.date;
  assert.ok(anchor, 'no-below-reference-anchor');
  inputs.push({...base, observations, anchor});
}
// All source identity and complete-session checks precede the only projection pass.
const {projectRecoveryOrder} = require('../../../../src/core/observed-market-regime');
const startedAt = new Date().toISOString();
const cases = inputs.map(item => {
  if (item.status === 'unknown') return item;
  const {anchor, observations} = item;
  const rows = observations.map(r => ({date: r.date, knownAt, source: 'chronic-underwater-20261213/readout.json',
    version: original.methodId, scope: item.symbol, unit: 'ordinal-comparison-of-daily-shares-to-excluding-current-prior20-mean',
    value: plan.relationEncoding[r.relation], receiptHash: readoutSHA}));
  const projection = projectRecoveryOrder({tradeDates, troughDate: anchor, asOf,
    dimensions: {volume: rows}, thresholds: {volume: plan.threshold}});
  const volume = projection.dimensions.volume;
  const crossingRuns = [];
  for (let i = tradeDates.indexOf(anchor) + 1; i < rows.length; i++) {
    if (rows[i].value < 0 || rows[i - 1].value >= 0) continue;
    const next = rows[i + 1];
    crossingRuns.push({date: rows[i].date, nextSession: next?.date ?? null,
      outcome: !next ? 'right-censored' : next.value < 0 ? 'fell-back' : 'held'});
  }
  const confirmation = volume.recoveredDate ? tradeDates[tradeDates.indexOf(volume.recoveredDate) + 1] : null;
  return {...item, projectionStatus: projection.status, projectionReason: projection.reason,
    method: projection.method, status: volume.status, volume, confirmation, crossingRuns};
});
const confirmed = cases.filter(c => c.status === 'recovered-observed');
const order = [...new Set(confirmed.map(c => c.volume.recoveredDate))].sort().map(date => ({
  recoveredDate: date, symbols: confirmed.filter(c => c.volume.recoveredDate === date).map(c => c.symbol)
}));
const result = {condition: '30.e', planSha256: sha(planBytes), driverSha256: sha(fs.readFileSync(__filename)),
  baseCommit: plan.baseCommit, startedAt, finishedAt: new Date().toISOString(), asOf, knownAt,
  readoutSHA, derivedRunFinishedUtc: original.execution.finishedAt, sourceReadoutRecordedByUtc: plan.sourceReadoutRecordedByUtc,
  originalPrimaryIndependentVerifiedFlag: original.originalPrimaryIndependentVerifiedFlag,
  laterIndependent: {status: proof.status, comparisonCount: proof.comparisonCount, differences: proof.differences},
  usagePermission: 'private-research permission-pending', unit: 'relative comparison only; equal does not mean zero shares',
  declaredSessions: tradeDates, scope: plan.scope, cases, order,
  counts: {securities: cases.length, completeSeries: inputs.filter(x => x.observations).length,
    relations: inputs.reduce((n,x) => n + (x.observations?.length ?? 0), 0),
    byStatus: Object.fromEntries([...new Set(cases.map(x => x.status))].map(k => [k, cases.filter(x => x.status === k).length]))},
  canTrade: false, canNotify: false, canTrain: false, sourceAuthenticated: false, historicalDecisionClaim: false,
  extremeEndEstablished: false, wholeMarketClaim: false, acceptanceChanged: false};
fs.writeFileSync(resultFile, JSON.stringify(result, null, 2) + '\n', {flag: 'wx'});
