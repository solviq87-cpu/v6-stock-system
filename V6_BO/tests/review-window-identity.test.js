'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { classifyReviewCases, buildHypothesisDraft } = require('../src/core/review-case-contract');

const thresholds = { horizonDays: 1, successPct: 0, missedPct: 5, asOf: Date.parse('2026-12-21T16:00:00+08:00') };
const t1 = { days: 1, status: 'observed', target: '2026-12-21', changePct: 2, benchmarkPct: 1 };
const row = { code: '600000', freezeHash: 'a'.repeat(64), role: 'selected' };
const classify = (windows, config = thresholds) => classifyReviewCases([{ ...row, windows }], config).cases[0];

test('matched horizon cannot use the first of two different maturity dates, even at the same return', () => {
  const future = { ...t1, target: '2026-12-22' };
  for (const windows of [[t1, future], [future, t1]]) {
    const c = classify(windows);
    assert.equal(c.learningEligible, false);
    assert.equal(c.reason, 'duplicate-window-conflict');
    assert.equal(c.target, null);
    assert.equal(c.changePct, null);
  }
});

test('matched horizon cannot depend on benchmark arrival order', () => {
  const other = { ...t1, benchmarkPct: 4 };
  for (const windows of [[t1, other], [other, t1]]) {
    const c = classify(windows);
    assert.equal(c.learningEligible, false);
    assert.equal(c.reason, 'duplicate-window-conflict');
    assert.equal(c.excessPct, null);
  }
});

test('window horizon aliases must agree and any declared horizon must be valid', () => {
  for (const horizonDays of [1, 5, undefined]) {
    const c = classify([{ ...t1, horizonDays: 5 }], { ...thresholds, horizonDays });
    assert.equal(c.learningEligible, false);
    assert.equal(c.reason, 'window-horizon-conflict');
  }
  for (const days of [0, 2.5, '1', 251]) {
    assert.equal(classify([{ ...t1, days }], { ...thresholds, horizonDays: undefined }).learningEligible, false);
  }
});

test('conflicting benchmark sources keep raw return but never produce excess return', () => {
  for (const benchmark of [{ status: 'conflict' }, { status: 'observed', changePct: 4 },
    { status: 'observed', changePct: 1, target: '2026-12-22' }]) {
    const c = classify([{ ...t1, benchmark }]);
    assert.equal(c.changePct, 2);
    assert.equal(c.benchmarkPct, null);
    assert.equal(c.excessPct, null);
    assert.equal(c.grossOnly, true);
  }
});

test('T+1 classification cannot be turned into a T+5 research draft', () => {
  const declaration = { hypothesis: 'H', target: 'T', refutation: 'R', budget: { maxTrials: 1 } };
  const c = classify([t1]);
  assert.equal(buildHypothesisDraft(c, { ...declaration, thresholds }).status, 'pending-owner-ruling');
  const wrong = buildHypothesisDraft(c, { ...declaration, thresholds: { ...thresholds, horizonDays: 5 } });
  assert.equal(wrong.status, 'rejected');
  assert.equal(wrong.reason, 'case-horizon-conflict');
});

test('identical repeats, numeric horizon aliases, and matching benchmark remain admissible', () => {
  const same = { ...t1, horizonDays: 1, days: undefined };
  const c = classify([t1, same, { ...t1 }]);
  assert.equal(c.learningEligible, true);
  assert.equal(c.excessPct, 1);
  for (const benchmarkPct of [undefined, 1]) {
    const nested = classify([{ ...t1, benchmarkPct, benchmark: { status: 'observed', changePct: 1, target: t1.target } }]);
    assert.equal(nested.excessPct, 1);
  }
  const separate = classify([{ ...t1, days: 5, target: '2026-12-25' }, t1]);
  assert.equal(separate.target, t1.target);
  assert.equal(separate.changePct, 2);
});

test('explicitly late receipts cannot supply labels or benchmark at the evaluation time', () => {
  const receivedAt = thresholds.asOf + 1;
  const late = classify([{ ...t1, receivedAt }]);
  assert.equal(late.learningEligible, false);
  assert.equal(late.changePct, null);
  const lateIndex = classify([{ ...t1, benchmark: { status: 'observed', changePct: 1, receivedAt } }]);
  assert.equal(lateIndex.excessPct, null);
  const current = classify([{ ...t1, receivedAt: thresholds.asOf }]);
  assert.equal(current.learningEligible, true);
});

test('control projection defaults to T+1 only when the requested horizon was omitted', () => {
  const { projectReviewControlCases } = require('../src/core/review-case-contract');
  const rows = [{ ...row, role: 'blocked', exclusionKind: 'quote-gate', windows: [t1] }];
  const view = horizonDays => projectReviewControlCases({ rows, asOf: thresholds.asOf, thresholds: { ...thresholds, horizonDays } });
  assert.equal(view(undefined).cases[0].type, 'correct-rejection');
  const invalid = view('5');
  assert.equal(invalid.learningEligibleCount, 0);
  assert.equal(invalid.cases[0].reason, 'horizon-days-invalid');
  assert.equal(invalid.horizonSource, 'caller-declared');
});
