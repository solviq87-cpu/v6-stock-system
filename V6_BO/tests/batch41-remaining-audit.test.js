'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../src/core/batch41-remaining-audit');

test('#3 zero and nonzero scan receipts both persisted with denominator evidence', () => {
  const ok = A.auditScanReceiptPersistence([
    { id: 'a', selected: 0, status: 'valid-empty', persisted: true, evidence: { expectedListed: 5000, uniqueReceived: 4990, funnelBalanced: true } },
    { id: 'b', selected: 3, persisted: true, evidence: { expectedListed: 5000, uniqueReceived: 5000 } },
  ]);
  assert.equal(ok.ok, true); assert.equal(ok.zero, 1); assert.equal(ok.nonzero, 1);
  const bad = A.auditScanReceiptPersistence([{ id: 'c', selected: 0, status: 'valid-empty', persisted: false, evidence: {} }]);
  assert.equal(bad.ok, false); assert.equal(bad.issues.length, 3);
});

test('#4 same code keeps each strategy identity with first time and price', () => {
  const r = A.auditMultiStrategyIdentity([
    { code: '600000', strategy: 'trend', firstSeenAt: '09:35', firstPrice: 10 },
    { code: '600000', strategy: 'breakout', firstSeenAt: '10:01', firstPrice: 10.4 },
    { code: '000001', strategy: 'trend', firstSeenAt: '09:40', firstPrice: 12 },
  ]);
  assert.equal(r.ok, true); assert.equal(r.multiStrategyCodes, 1);
  assert.equal(A.auditMultiStrategyIdentity([{ code: '600000', strategy: 'trend' }]).ok, false);
});

test('#7 only matured T+ horizons are due, manual trigger, timer not enabled', () => {
  const plan = A.tPlusManualTriggerPlan([{ id: 's1', completedHorizons: [1] }], 3);
  assert.deepEqual(plan.due, [{ id: 's1', horizon: 3 }]);
  assert.equal(plan.timerEnabled, false); assert.equal(plan.trigger, 'manual-only');
  assert.ok(plan.pending.every(p => p.horizon > 3));
});

test('#8 yesterday denominator includes down, missing-price and withdrawn picks', () => {
  const r = A.auditYesterdayDenominator([
    { code: '1', changePct: 2 }, { code: '2', changePct: -3 },
    { code: '3' }, { code: '4', withdrawn: true }, { code: '5', changePct: 0 },
  ]);
  assert.equal(r.total, 5); assert.equal(r.down, 1); assert.equal(r.missingPrice, 1);
  assert.equal(r.withdrawn, 1); assert.equal(r.denominatorComplete, true);
});

test('#11/#12 conclusions are honest and non-executing', () => {
  assert.equal(A.RELEASE_PREFLIGHT_CONCLUSION.deployExecuted, false);
  assert.equal(A.UI_1105_DISPOSITION.mergedIntoDev, false);
});
