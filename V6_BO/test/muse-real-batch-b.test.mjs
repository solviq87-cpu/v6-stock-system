// 批次 b 合并逻辑离线回归（合成夹具只验合并/剔除/计数，
// 不冒充真实供数；真实结果见 validation 凭据）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeRouteTable, cardPayload, summarize326,
  SAMPLE_POOL_ROUTES } from '../public/nova/muse-real-batch-b.mjs';

const aTable = {
  '/api/state': { dashboard: { indices: [{ code: '000001', price: 1 }],
    rows: [] }, opportunityRadar: { items: [] } },
  '/api/quant-picks': { items: [] },
  '/api/shortline': { candidates: [] },
  '/api/fast-stock-moves/watch': { items: [] },
  '/api/kline': { code: '600000', rows: [] },
};
const bSupply = { payloadByRoute: {
  '/api/state': { marketClock: { day: '2026-12-18', trading: false },
    snapshotDay: '20261218',
    dashboard: { observedAt: 123, indices: [{ code: '000001', pct: 0.1 }] } },
  '/api/search': { items: [] },
  '/api/analyze': { code: '600000' },
  '/api/kline': { code: '600000', n: 2,
    rows: [{ date: '2026-12-17', close: 1, volume: 100 },
      { date: '2026-12-18', close: 2, volume: 200 }],
    dataQuality: { priceBasis: 'unadjusted' } },
} };

test('merge: state 时钟/search/analyze 并入，kline 末行额 reported 其余 null', () => {
  const t = mergeRouteTable(aTable, bSupply,
    { fetchedAtMs: 999, focusAmount: 555 });
  assert.equal(t['/api/state'].marketClock.day, '2026-12-18');
  assert.equal(t['/api/state'].snapshotDay, '20261218');
  assert.equal(t['/api/state'].dashboard.observedAt, 123);
  assert.equal(t['/api/state'].dashboard.indices[0].pct, 0.1);
  assert.ok(t['/api/search'] && t['/api/analyze']);
  assert.equal(t['/api/kline'].rows[0].amount, null);
  assert.equal(t['/api/kline'].rows[1].amount, 555);
  assert.equal(t['/api/kline'].n, 2);
  assert.equal(t['/api/shortline'].snapshotDay, '20261218');
  assert.equal(t['/api/shortline'].generatedAt, 999);
  assert.equal(t['/api/fast-stock-moves/watch'].limit, 20);
  // 不改入参
  assert.equal(aTable['/api/state'].marketClock, undefined);
});

test('cardPayload 剔除样本池三路由，保留真实池', () => {
  const t = mergeRouteTable(aTable, bSupply, { fetchedAtMs: 1 });
  const p = cardPayload(t);
  for (const r of SAMPLE_POOL_ROUTES) assert.equal(p[r], undefined);
  assert.ok(p['/api/shortline']);
});

test('summarize326 分开计 ok/consumed/undetermined', () => {
  const s = summarize326([
    { id: 'A', ok: true, verdict: 'consumed', ownerRoute: 'x' },
    { id: 'B', ok: false, verdict: 'consumed', ownerRoute: 'x' },
    { id: 'C', ok: false, verdict: 'undetermined', ownerRoute: 'y' },
    { id: 'D', ok: false, verdict: 'missing', ownerRoute: 'y' }]);
  assert.deepEqual(s.ok, ['A']);
  assert.deepEqual(s.consumed, ['A', 'B']);
  assert.deepEqual(s.undetermined, ['C']);
  assert.equal(s.byVerdict.missing, 1);
});

test('判定真源：B 路拒绝信封不合并，summarize ok 排除拒绝行', () => {
  const a = { '/api/state': { dashboard: { indices: [] } } };
  const t = mergeRouteTable(a, { ok: false, payloadByRoute: {
    '/api/search': { items: [{ code: '600000' }] } } }, {});
  assert.equal(t['/api/search'], undefined);
  const t2 = mergeRouteTable(a, { payloadByRoute: {
    '/api/search': { ok: false, items: [{ code: '600000' }] } } }, {});
  assert.equal(t2['/api/search'], undefined);
  const s = summarize326([
    { id: 'A', ownerRoute: '/x', verdict: 'consumed', ok: true },
    { id: 'B', ownerRoute: '/x', verdict: 'consumed', ok: true,
      error: 'boom' }]);
  assert.deepEqual(s.ok, ['A']);
});
