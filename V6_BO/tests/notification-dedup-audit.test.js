'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {auditNotificationDedup, dedupKeyOf} = require('../src/core/notification-dedup-audit');
const {createRiskAlertLifecycle} = require('../src/core/risk-alert-lifecycle');

const base = {date: '20261215', code: '600000'};

test('enhanced, risk and correction notices keep independent eligibility after an ordinary notice', () => {
  const report = auditNotificationDedup({
    reservedKeys: [dedupKeyOf({...base, kind: 'ordinary'})],
    events: [
      {...base, kind: 'ordinary'},
      {...base, kind: 'enhanced'},
      {...base, kind: 'risk'},
      {...base, kind: 'correction'},
      {...base, kind: 'enhanced'},
      {...base, kind: 'risk', episode: 2},
    ],
  });
  assert.deepEqual(report.rows.map(r => r.verdict),
    ['duplicate', 'independent-eligible', 'independent-eligible', 'independent-eligible', 'duplicate', 'eligible']);
  assert.equal(report.summary.independentEligible, 3);
  assert.equal(report.canNotify, false);
});

test('invalid events are counted, never silently eligible', () => {
  const report = auditNotificationDedup({events: [
    {date: '2026-12-15', code: '600000', kind: 'risk'},
    {date: '20261215', code: '60000', kind: 'risk'},
    {date: '20261215', code: '600000', kind: 'promo'},
    {date: '20261215', code: '600000', kind: 'risk', episode: 0},
    null,
  ]});
  assert.equal(report.summary.invalid, 5);
  assert.deepEqual(report.rows, []);
  assert.throws(() => auditNotificationDedup({events: {}}), TypeError);
});

// Regression against the real reservation path (fake clock, temp dir, no
// transport): an ordinary first-seen reservation must not swallow the
// escalated (enhanced/risk) event, and a resolved-then-reopened episode
// (correction/new episode) must reserve again on its own event identity.
test('real lifecycle: escalated and reopened events reserve despite ordinary dedup', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'v6-dedup-audit-'));
  try {
    const epoch = Date.parse('2026-12-15T10:00:00+08:00');
    let now = epoch;
    const store = createRiskAlertLifecycle({root, clock: () => now, canWrite: () => true});
    const key = {accountId: 'pool', accountEpoch: 'original-ledger-period-1'};
    const risk = (extra = {}) => ({id: 'risk-1', rootCauseId: 'quote:600001', category: 'data',
      object: {type: 'stock', id: '600001'}, severity: 'warning', evidenceStatus: 'missing',
      executionStatus: 'blocked', status: 'active', sourceAt: now, source: 'original-quote-gate',
      facts: ['缺少当前原始报价'], impact: '估值覆盖不足', restrictions: ['暂停新判断'],
      checks: ['核对报价'], releaseConditions: ['获得合格报价'], ...extra});
    store.observe({...key, risks: [risk()]});
    assert.equal(store.reserveDelivery({...key, rootCauseId: 'quote:600001'}).reserved, true);
    // Same ordinary event again: dedup blocks.
    assert.equal(store.reserveDelivery({...key, rootCauseId: 'quote:600001'}).reserved, false);
    // Escalation inside ordinary cooldown: independent eligibility wins.
    now += 1000;
    store.observe({...key, risks: [risk({severity: 'critical', facts: ['报价冲突覆盖全部持仓']})]});
    assert.equal(store.reserveDelivery({...key, rootCauseId: 'quote:600001'}).reserved, true);
    // Resolution (correction) is its own event and reserves on its own identity.
    now += 121000;
    store.observe({...key, risks: [risk({status: 'resolved', evidenceStatus: 'available'})]});
    const resolved = store.read(key).groups[0];
    assert.equal(resolved.events.at(-1).kind, 'resolved');
    assert.equal(store.reserveDelivery({...key, rootCauseId: 'quote:600001'}).reserved, true);
    // Reopened episode reserves again; prior episodes do not block it.
    now += 121000;
    store.observe({...key, risks: [risk()]});
    const reopened = store.read(key).groups[0];
    assert.equal(reopened.events.at(-1).kind, 'reopened');
    assert.equal(store.reserveDelivery({...key, rootCauseId: 'quote:600001'}).reserved, true);
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
});
