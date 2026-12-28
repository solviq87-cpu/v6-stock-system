// P2-A 内部 7（FD004/005/017/091/118/119/261）隔离契约接消费端
// + P2-A45 日期/tradeDay/coverage 收口复跑（离线合成回包，非真实
// 回包验收，success/responseVerified 恒 false，不计签收）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { consumeComplex52 } from '../public/nova/muse-p2a-complex52.mjs';
import { readP2aField, p2aProducers, isolatedSample, P2A7_IDS }
  from '../public/nova/muse-backend-producers.mjs';
import { consumeCandidateP2A }
  from '../public/nova/muse-p2a-card-candidate.mjs';
import { dispatchIntegrated }
  from '../public/nova/muse-integration-hub.mjs';

const NOW = Date.parse('2026-12-19T10:00:00+08:00');
const CTX = { now: NOW, tradeDay: '2026-12-19', totalStocks: 5582,
  roster: { '600000': '浦发银行', '000001': '平安银行' } };
const byId = (p, ctx = CTX) =>
  new Map(consumeComplex52(p, ctx).rows.map(r => [r.id, r]));
const ROUTE = { FD004: '/api/diag', FD005: '/api/diag',
  FD017: '/api/push-log',
  FD091: '/api/research/evidence-workbench',
  FD118: '/api/shortline', FD119: '/api/shortline',
  FD261: '/api/config' };
const INPUTS = {
  FD004: { failures: 2, lastFailureAt: NOW - 1000, now: NOW },
  FD005: { tradingDay: '20261219', calendarDay: '20261219',
    isTradingDay: true, checkedAt: NOW },
  FD017: { detail: { kind: 'plan-notice', id: 'n-secret-id',
    channel: 'feishu', receiptState: 'accepted', sentAt: NOW,
    code: '600000', attempts: 1 } },
  FD091: { mode: 'evidence-gaps', code: '600000', gaps: [] },
  FD118: { tradeDay: '20261219', phase: 'morning',
    observedAt: NOW, nextPhaseAt: NOW + 3600000, source: 'calendar' },
  FD119: { tradeDay: '20261219', stage: 'expansion', upCount: 3000,
    limitUpCount: 50, limitDownCount: 5, sampleSize: 5000,
    observedAt: NOW, source: 'breadth' },
  FD261: { enabled: true, mode: 'observe', riskProfile: 'balanced',
    watchCodes: ['600000'], notify: true } };
const payloadOf = id => isolatedSample(id, INPUTS[id]).payload;
const rowOf = (id, payload, ctx = CTX) =>
  byId({ [ROUTE[id]]: payload }, ctx).get(id);

test('内部7：生产者→complex52/hub 消费闭环，隔离口径不冒充真实', () => {
  assert.deepEqual([...P2A7_IDS], ['FD004', 'FD005', 'FD017', 'FD091',
    'FD118', 'FD119', 'FD261']);
  for (const id of P2A7_IDS) {
    const payload = payloadOf(id);
    assert.equal(readP2aField(id, payload, CTX).state, 'contract', id);
    const row = rowOf(id, payload);
    assert.equal(row.state, 'consumed', `${id} ${row.issues}`);
    assert.equal(row.success, false, id);
    assert.equal(row.responseVerified, false, id);
    assert.equal(row.evidence.countsAsReal, false, id);
    assert.equal(row.evidence.contract, 'muse-isolated-v1', id);
    assert.match(row.issues.join(' '), /不计真实\/签收/, id);
    const hub = dispatchIntegrated(id, { [ROUTE[id]]: payload }, CTX);
    assert.equal(hub.state, 'consumed', `hub ${id}`);
    assert.equal(hub.wired, true, id);
    assert.equal(hub.success, false, id);
    assert.equal(hub.acceptance, 'not-formally-accepted', id);
  }
  // 证据不回显通知 id/通道等敏感或无关值
  const fd017 = rowOf('FD017', payloadOf('FD017'));
  assert.ok(!JSON.stringify(fd017).includes('n-secret-id'));
  assert.equal(fd017.evidence.deliveredClaimed, false); // 受理≠实收
  const fd119 = rowOf('FD119', payloadOf('FD119'));
  assert.equal(fd119.evidence.coveragePct,
    Math.round(5000 / 5582 * 10000) / 100);
});

test('内部7：空对象/缺失/null 不因接线升级（45 基线口径不变）', () => {
  const rows = byId({
    '/api/diag': { backoff: null, dayGuard: {} },
    '/api/push-log': { log: [] },
    '/api/research/evidence-workbench': { result: {} },
    '/api/shortline': { timing: {}, cycle: {} },
    '/api/config': { investmentAssistant: {} } });
  assert.equal(rows.get('FD004').state, 'ok-null');
  for (const id of ['FD005', 'FD118', 'FD119', 'FD261'])
    assert.equal(rows.get(id).state, 'needs-backend', id);
  // result:{} 是信封层拒绝形，判定真源整包 blocked（严于
  // needs-backend），不因内部7接线放宽真源。
  assert.equal(rows.get('FD091').state, 'blocked');
  assert.equal(rows.get('FD017').state, 'missing'); // 列表不冒充回执
  assert.equal(rowOf('FD118', { timing: null }).state, 'invalid');
  assert.equal(rowOf('FD005', { dayGuard: null }).state, 'ok-null');
});

test('内部7 日期/tradeDay：旧 stale、未来 invalid、无锚点 undetermined', () => {
  const old118 = payloadOf('FD118');
  old118.timing = { ...old118.timing, tradeDay: '20261218',
    observedAt: NOW - 86400000, nextPhaseAt: NOW - 82800000 };
  assert.equal(rowOf('FD118', old118).state, 'stale');
  const fut119 = payloadOf('FD119');
  fut119.cycle = { ...fut119.cycle, tradeDay: '20261220' };
  assert.equal(rowOf('FD119', fut119).state, 'invalid');
  const old005 = payloadOf('FD005');
  old005.dayGuard = { ...old005.dayGuard, tradingDay: '20261218',
    calendarDay: '20261218', checkedAt: NOW - 86400000 };
  assert.equal(rowOf('FD005', old005).state, 'stale');
  // 无可信 tradeDay（缺失/畸形/未来/过旧自报）fail-closed
  for (const ctx of [{ now: NOW }, { now: NOW, tradeDay: 'garbage' },
    { now: NOW, tradeDay: '2999-01-01' },
    { now: NOW, tradeDay: '2020-01-01' }])
    for (const id of ['FD005', 'FD118', 'FD119'])
      assert.equal(rowOf(id, payloadOf(id), ctx).state,
        'undetermined', `${id} ${JSON.stringify(ctx)}`);
  // 无日期语义的 4 条不借 tradeDay、也不被无锚点误杀
  for (const id of ['FD004', 'FD017', 'FD091', 'FD261'])
    assert.equal(rowOf(id, payloadOf(id), { now: NOW }).state,
      'consumed', id);
  // 时点未来 / observed 与 tradeDay 不一致
  const futObs = payloadOf('FD118');
  futObs.timing = { ...futObs.timing, observedAt: NOW + 3600000,
    nextPhaseAt: NOW + 7200000 };
  assert.equal(rowOf('FD118', futObs).state, 'invalid');
  const lie005 = payloadOf('FD005');
  lie005.dayGuard = { tradingDay: '20261218',
    calendarDay: '20261219', isTradingDay: false,
    guardState: 'open', intercept: false, reason: null,
    checkedAt: NOW };
  assert.equal(rowOf('FD005', lie005).state, 'invalid');
});

test('内部7 coverage/count 与串股/敏感键原反例全降级', () => {
  const cases = [
    ['FD004', { backoff: { failures: 1, delayMs: 999999, capMs: 1000,
      nextRetryAt: null, coolingDown: null } }, 'invalid'],
    ['FD004', { backoff: { failures: 1, delayMs: 1000, capMs: 60000,
      nextRetryAt: NOW - 1000, coolingDown: true } }, 'invalid'],
    ['FD017', { result: { kind: 'plan-notice', noticeId: 'n', channel: 'f',
      receiptState: 'accepted', sentAt: NOW + 86400000,
      code: '600000', attempts: 0, deliveredClaimed: false } },
      'invalid'],
    ['FD017', { result: { kind: 'plan-notice', noticeId: 'n', channel: 'f',
      receiptState: 'accepted', sentAt: NOW, code: '999999',
      attempts: 1, deliveredClaimed: false } }, 'undetermined'],
    ['FD091', { result: { mode: 'evidence-gaps', code: '600000',
      gaps: [{ field: 'x', state: 'missing', detail: null,
        code: '000001' }], gapCount: 1, gapsComplete: false } }, 'invalid'],
    ['FD091', { result: { mode: 'templates',
      templates: [{ id: 't', token: 's' }, { id: 't' }],
      templateCount: 2 } }, 'invalid'],
    ['FD119', { cycle: { tradeDay: '20261219', stage: 'expansion',
      breadthUpRatio: 99, upCount: 10, limitUpCount: 4000,
      limitDownCount: 4000, sampleSize: 5000, observedAt: NOW,
      source: 'x' } }, 'invalid'],
    ['FD119', { cycle: { tradeDay: '20261219', stage: 'expansion',
      breadthUpRatio: 100, upCount: 6000, limitUpCount: null,
      limitDownCount: null, sampleSize: 6000, observedAt: NOW,
      source: 'x' } }, 'invalid'], // sampleSize>totalStocks
    ['FD261', { investmentAssistant: { enabled: true, mode: 'observe',
      riskProfile: null, watchCodes: ['999999'], notify: true } },
      'undetermined'],
    ['FD261', { investmentAssistant: { enabled: false, mode: 'assist',
      riskProfile: null, watchCodes: null, notify: false } },
      'invalid'],
  ];
  for (const [id, payload, state] of cases)
    assert.equal(rowOf(id, payload).state, state,
      `${id} ${JSON.stringify(payload)}`);
  // 生产者侧同口径：畸形日历日、涨停数超上涨数不生产
  assert.equal(p2aProducers.FD118({ tradeDay: '20261340',
    phase: 'morning', observedAt: NOW, source: 'x' }).state,
    'undetermined');
  assert.equal(p2aProducers.FD119({ tradeDay: '20261219',
    stage: 'expansion', upCount: 10, limitUpCount: 4000,
    sampleSize: 5000, observedAt: NOW, source: 'x' }).state,
    'undetermined');
  // 合法业务态不被信封键误杀：休市拦截 / gaps 非空可消费
  const closed = isolatedSample('FD005', { tradingDay: '20261218',
    calendarDay: '20261219', isTradingDay: false, reason: '休市',
    checkedAt: NOW }).payload;
  assert.equal(rowOf('FD005', closed).state, 'consumed');
  assert.equal(rowOf('FD005', closed).evidence.intercept, true);
  const gaps = isolatedSample('FD091', { mode: 'evidence-gaps',
    code: '600000',
    gaps: [{ field: 'price', state: 'missing' }] }).payload;
  assert.equal(rowOf('FD091', gaps).state, 'consumed');
  assert.equal(rowOf('FD091', gaps).evidence.gapsComplete, false);
  // snapshot 旧保留与 45 同口径阻断
  const snap = payloadOf('FD118');
  snap.snapshotRetained = true; snap.snapshotDay = '20261218';
  assert.equal(rowOf('FD118', snap).state, 'stale');
});

test('P2-A45 收口复跑：零候选 gate 不开、串股/count 谎报/snapshot 降级', () => {
  const gate = consumeCandidateP2A({}, CTX).gate;
  assert.equal(gate.usable, false);
  assert.equal(gate.candidateCodeCount, 0);
  const fake = byId({ '/api/quant-picks':
    { items: [{ code: '999999' }], count: 999 } }).get('FD178');
  assert.equal(fake.state, 'invalid');
  const snap = byId({ '/api/quant-picks': {
    items: [{ code: '600000', name: '浦发银行', price: 10 }],
    count: 1, snapshotRetained: true, snapshotDay: '20261218' } })
    .get('FD178');
  assert.equal(snap.state, 'stale');
  const oldRadar = byId({ '/api/state': { opportunityRadar: {
    items: [{ code: '600000', name: '浦发银行', type: 'x', at: 1000,
      severity: 'high' }] } } }).get('FD141');
  assert.equal(oldRadar.state, 'stale');
});
