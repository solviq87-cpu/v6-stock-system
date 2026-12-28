import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guardAltEvidence, normalizeHotRank, buildGdeltUrl, buildOpenMeteoUrl,
  buildCopernicusStacSearch, buildAisSubscription, createQuotaGuard, fetchAltOfficial }
  from '../public/nova/muse-source-altdata.mjs';
const T = Date.parse('2026-12-19T10:00:00+08:00');
const base = { source: 'xueqiu-hot', entity: '600519', valueKind: 'rank', rank: 3,
  observedTs: T, availableTs: T };
test('热榜排名可作关注度证据且非行情', () => {
  const r = guardAltEvidence(base, { decisionTs: T + 1000 });
  assert.equal(r.status, 'ok'); assert.equal(r.marketData, false); assert.equal(r.evidenceOnly, true);
});
test('另类携带价格/主力/涨速一律拒绝', () => {
  for (const f of ['price', 'mainFlow', 'riseSpeed', 'changePct'])
    assert.equal(guardAltEvidence({ ...base, [f]: 1 }, { decisionTs: T + 1 }).status, 'invalid');
});
test('另类单独触发信号拒绝;未来可用拒绝', () => {
  assert.equal(guardAltEvidence({ ...base, triggersSignal: true }, { decisionTs: T + 1 }).status, 'invalid');
  assert.equal(guardAltEvidence(base, { decisionTs: T - 1 }).status, 'undetermined');
});
test('指数分冒充次数拒绝;估算无方法拒绝', () => {
  assert.equal(guardAltEvidence({ source: 'baidu-index', entity: '茅台', valueKind: 'index-score',
    presentedAsCount: true, observedTs: T, availableTs: T }, { decisionTs: T + 1 }).status, 'invalid');
  assert.equal(guardAltEvidence({ source: 'ecommerce', entity: '某品牌', valueKind: 'count-estimate',
    observedTs: T, availableTs: T }, { decisionTs: T + 1 }).status, 'undetermined');
});
test('热榜归一剥离价格涨跌只留排名', () => {
  const r = normalizeHotRank([{ code: 'SH600519', name: '贵州茅台', rank: 2, heat: 99, price: 1500, changePct: 3 },
    { code: 'bad', rank: 1 }], 'xueqiu-hot', { observedTs: T, availableTs: T });
  assert.equal(r.rows.length, 1); assert.equal(r.rows[0].entity, '600519');
  assert.equal('price' in r.rows[0], false); assert.equal(r.marketData, false);
});
test('官方免费源URL/载荷构造与额度守卫', async () => {
  assert.match(buildGdeltUrl('semiconductor'), /api\.gdeltproject\.org/);
  assert.match(buildOpenMeteoUrl({ latitude: 31.2, longitude: 121.5 }), /open-meteo/);
  assert.equal(buildCopernicusStacSearch({ bbox: [120, 30, 122, 32] }).body.limit, 10);
  assert.throws(() => buildAisSubscription({ boundingBoxes: [[[30, 120], [32, 122]]] }), /owner-key/);
  assert.equal(buildAisSubscription({ apiKey: 'k', boundingBoxes: [[[30, 120], [32, 122]]] }).FilterMessageTypes.length, 2);
  const q = createQuotaGuard({ minIntervalMs: 5000, dailyCap: 2 });
  assert.equal(q.tryAcquire(T).ok, true); assert.equal(q.tryAcquire(T + 1000).ok, false);
  await assert.rejects(() => fetchAltOfficial('https://xueqiu.com/hq'), /not-allowlisted/);
  const ok = await fetchAltOfficial(buildGdeltUrl('x'), { fetchImpl: async () => ({ ok: true, json: async () => ({ articles: [] }) }) });
  assert.equal(ok.status, 'ok'); assert.equal(ok.marketData, false);
});
test('判定真源接线: 拒绝载荷不报可用', async () => {
  assert.equal(guardAltEvidence({ ...base, ok: false }, { decisionTs: T + 1 }).status, 'undetermined');
  assert.equal(normalizeHotRank([{ ok: false }], 'xueqiu-hot', {}).status, 'invalid');
  const r = await fetchAltOfficial(buildGdeltUrl('x'),
    { fetchImpl: async () => ({ ok: true, json: async () => ({ ok: false, articles: [] }) }) });
  assert.equal(r.status, 'undetermined'); assert.equal(r.data, null);
});
