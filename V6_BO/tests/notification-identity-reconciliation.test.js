'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const {reconcileNotificationIdentities} = require('../src/core/notification-identity-reconciliation');

const ds = '20261215';
const at = h => Date.parse(ds.slice(0, 4) + '-' + ds.slice(4, 6) + '-' + ds.slice(6, 8) + 'T' + h + ':00+08:00');
const accepted = code => ({ts: at('10:00'), status: '✅ 已送达(私密)', title: '机会', codes: [code]});

test('same identity across receipt, pool, review and archive reconciles as matched', () => {
  const report = reconcileNotificationIdentities({
    date: ds, now: at('16:00'),
    receipts: [accepted('600000')],
    archive: [accepted('600000')],
    opportunityPool: [{code: '600000'}],
    reviewSamples: [{id: ds + ':600000', ds, code: '600000'}],
  });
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
