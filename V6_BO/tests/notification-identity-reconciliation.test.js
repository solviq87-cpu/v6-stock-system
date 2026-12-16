'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const {reconcileNotificationIdentities} = require('../src/core/notification-identity-reconciliation');

const {reviewPushedOutcomes} = require('../src/core/pushed-outcome-review');
const ds = '20261215';
const at = h => Date.parse(ds.slice(0, 4) + '-' + ds.slice(4, 6) + '-' + ds.slice(6, 8) + 'T' + h + ':00+08:00');
const accepted = code => ({ts: at('10:00'), status: '✅ 已送达(私密)', title: '机会', codes: [code]});

function originals() {
  const code = '600000', now = at('16:00'), receipt = accepted(code);
  const review = reviewPushedOutcomes({date: ds, now, pushlog: [receipt],
    histories: {[code]: [{date: ds, pct: 2, close: 10, receivedAt: at('15:05')}]}});
  return {date: ds, now, receipts: [receipt], archive: [{...receipt}],
    opportunityPool: [{code, tradeDate: '2026-12-15'}], reviewSamples: review.samples};
}

test('same identity across receipt, pool, review and archive reconciles as matched', () => {
  const report = reconcileNotificationIdentities(originals());
  assert.equal(report.diagnosticOnly, true);
  assert.equal(report.canNotify, false);
  assert.equal(report.receiverConfirmed, false);
  assert.deepEqual(report.summary, {identities: 1, matched: 1, partial: 0, mismatch: 0, issues: {}});
  assert.equal(report.rows[0].id, ds + ':600000');
  assert.deepEqual(report.rows[0].sources.receipt.deliveryStates, ['gateway-accepted']);
  assert.equal(report.rows[0].receiverConfirmed, false);
});

test('identity-level mismatches are named per source, never averaged away', () => {
  const report = reconcileNotificationIdentities({
    date: ds,
    receipts: [accepted('600001'), {ts: at('10:05'), status: '⚠️ 送达结果未知(私密)', codes: ['600002']},
      accepted('600002')],
    archive: [accepted('600003')],
    opportunityPool: [{code: '600004'}],
    reviewSamples: [{id: ds + ':600005', ds, code: '600005'}],
  });
  const by = Object.fromEntries(report.rows.map(r => [r.code, r]));
  assert.ok(by['600001'].issues.includes('accepted-not-archived'));
  assert.ok(by['600001'].issues.includes('receipt-without-pool-or-review'));
  assert.ok(by['600002'].issues.includes('receipt-states-conflict'));
  assert.ok(by['600003'].issues.includes('archive-without-receipt'));
  assert.ok(by['600004'].issues.includes('pool-without-receipt'));
  assert.ok(by['600005'].issues.includes('review-without-receipt'));
  assert.equal(report.summary.mismatch, 5);
  assert.equal(report.summary.matched, 0);
});

test('other-day and malformed rows are excluded or counted invalid, inputs untouched', () => {
  const receipts = [accepted('600000'), {ts: at('10:00') - 86400000, status: '✅ 已送达', codes: ['600009']},
    {status: '✅ 已送达', codes: ['600010']}, {ts: at('11:00'), status: '✅ 已送达', codes: []}];
  const before = JSON.stringify(receipts);
  const report = reconcileNotificationIdentities({date: '2026-12-15', receipts});
  assert.deepEqual(report.rows.map(r => r.code), ['600000']);
  assert.equal(report.invalid.receipts, 2);
  assert.equal(JSON.stringify(receipts), before);
  assert.throws(() => reconcileNotificationIdentities({date: '20261301'}), TypeError);
  assert.throws(() => reconcileNotificationIdentities({date: ds, receipts: {}}), TypeError);
});

test('empty sources yield an honest zero report, not a fabricated match', () => {
  const report = reconcileNotificationIdentities({date: ds});
  assert.deepEqual(report.summary, {identities: 0, matched: 0, partial: 0, mismatch: 0, issues: {}});
  assert.deepEqual(report.rows, []);
});

test('a common stock day cannot override acceptance, review, or original conflicts', () => {
  const base = originals(), [receipt] = base.receipts, [sample] = base.reviewSamples;
  const changed = [{status: '送达结果未知'}, {status: 'gateway-rejected'}, {retracted: true},
    {ts: at('15:02')}, {ts: at('16:01')}].map(change => ({...receipt, ...change}));
  for (const override of [
    ...changed.map(row => ({receipts: [row], archive: [row]})),
    {opportunityPool: [{code: sample.code, tradeDate: '2026-12-14'}]},
    {reviewSamples: [{...sample, withdrawn: true}]}, {reviewSamples: [sample, sample]},
    {archive: [{...receipt, ts: at('11:00'), title: 'different'}]},
    {receipts: [receipt, receipt]},
    {receipts: [receipt, changed[2]], archive: [receipt, changed[2]]},
    {opportunityPool: [{code: sample.code, date: ds, revokedAt: at('13:45')}]},
    {reviewSamples: [{...sample, titles: ['mismatch']}]},
    {reviewSamples: [sample, {...sample, ds: '20261214'}]},
  ]) {
    const report = reconcileNotificationIdentities({...base, ...override});
    assert.equal(report.rows[0].status, 'mismatch');
    assert.equal(report.canNotify, false);
    assert.equal(report.receiverConfirmed, false);
    assert.ok(!JSON.stringify(report).includes(receipt.title));
  }
});

test('clock overflow is isolated and missing evidence stays distinct from an empty source', () => {
  const base = originals();
  const report = reconcileNotificationIdentities({...base,
    receipts: [...base.receipts, {...base.receipts[0], ts: Number.MAX_SAFE_INTEGER}]});
  assert.equal(report.inputCounts.receipts, 2);
  assert.equal(report.invalid.receipts, 1);
  assert.equal(report.summary.matched, 1);
  assert.equal(report.archiveVerified, false);
  for (const override of [{now: undefined}, {archive: undefined}, {opportunityPool: [{code: '600000'}]}])
    assert.equal(reconcileNotificationIdentities({...base, ...override}).summary.partial, 1);
  assert.equal(reconcileNotificationIdentities({...base, archive: undefined}).inputCounts.archive, null);
  assert.equal(reconcileNotificationIdentities({...base, archive: []}).inputCounts.archive, 0);
});
