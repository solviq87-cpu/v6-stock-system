// batch96 原反例回归:14 组离线缺陷。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeStockCode, quoteKeyForCode }
  from '../public/nova/muse-code-normalize.mjs';
import { fetchTencentDailyBars } from '../public/nova/muse-daily-bars.mjs';
import { fetchTencentMinute } from '../public/nova/muse-minute-series.mjs';
import { parseSinaFundFlow, fetchSinaFundFlow }
  from '../public/nova/muse-fund-flow.mjs';
import { fetchMinuteFundFlowCandidate }
  from '../public/nova/muse-minute-fund-flow.mjs';
import { classifyDataTiers } from '../public/nova/muse-data-tiers.mjs';
import { createBatchDispatcherD }
  from '../public/nova/muse-dispatch-cache-d.mjs';
import { factorTotal, rankRows, logSummary, normalizeRow,
  normalizeObject } from '../public/nova/muse-backend-producers.mjs';
import { validateCard18, supplyCard18Public, formatCard18Evidence,
  closeC06Gaps } from '../public/nova/muse-card-contract18.mjs';
import { verifyCardWithTier, summarizeTierVerify }
  from '../public/nova/muse-card-tier-verify.mjs';
import { buildC1Evidence, fetchC1Public }
  from '../public/nova/muse-cards-c1-public-evidence.mjs';
import { guardAltEvidence, normalizeHotRank, buildGdeltUrl,
  buildOpenMeteoUrl, createQuotaGuard, fetchAltOfficial }
  from '../public/nova/muse-source-altdata.mjs';
import { summarizeWire08 } from '../public/nova/muse-batch72-wire08.mjs';
import { createGuardedWriteExecutor }
  from '../public/nova/muse-batch72-wire09.mjs';
import { planFullMarket, annotateResult, mergeQuotes,
  createRateLimiter, tryAcquire, backoffMs, BatchFailoverScheduler }
  from '../public/nova/muse-source-batch-failover.mjs';

test('1 code归一:null opts不抛,constructor hint不冒充市场', () => {
  assert.equal(normalizeStockCode('600000', null).key, 'sh600000');
  assert.equal(normalizeStockCode('600000',
    { market: 'constructor' }).status, 'invalid');
  assert.equal(quoteKeyForCode('600000', { market: {} }), null);
});

test('2 日线:null opts不抛,期望日非法不发请求', async () => {
  assert.equal((await fetchTencentDailyBars('sh600000', null)).status,
    'missing');
  let called = 0;
  const r = await fetchTencentDailyBars('sh600000', {
    expectedDate: '2026-02-30',
    fetchImpl: async () => { called++; } });
  assert.equal(r.status, 'invalid'); assert.equal(called, 0);
});

test('3 分时:null opts不抛,期望日非法不发请求', async () => {
  assert.equal((await fetchTencentMinute('sh600000', null)).status,
    'missing');
  let called = 0;
  const r = await fetchTencentMinute('sh600000', {
    expectedDate: {}, fetchImpl: async () => { called++; } });
  assert.equal(r.status, 'invalid'); assert.equal(called, 0);
});

test('4 资金流:null opts不抛,code与key不一致不串股', async () => {
  assert.equal(parseSinaFundFlow('[]', null).status, 'invalid');
  let called = 0;
  const r = await fetchSinaFundFlow('sh600000', { code: '000001',
    fetchImpl: async () => { called++; } });
  assert.equal(r.status, 'invalid'); assert.equal(called, 0);
  assert.equal((await fetchSinaFundFlow('sh600000', null)).status,
    'missing');
});

test('5 分钟资金:null opts/期望日非法不发请求', async () => {
  assert.equal((await fetchMinuteFundFlowCandidate('sh600000', null))
    .status, 'invalid');
  let called = 0;
  await fetchMinuteFundFlowCandidate('sh600000', {
    expectedDate: '2026-02-30',
    fetchImpl: async () => { called++; } });
  assert.equal(called, 0);
});

test('6 数据分层:巨型id/对象source不回显放大', () => {
  const r = classifyDataTiers([{ id: 'x'.repeat(5000),
    granularity: 'realtime', at: 1000,
    source: { big: 'y'.repeat(5000) }, kind: ['z'] }], 1000);
  assert.equal(r.items[0].id, null);
  assert.equal(r.items[0].source, null);
  assert.equal(r.items[0].canUseForIntradaySignal, false);
});

test('7 批量派发:超量钳2000登记overflow,null opts不抛', async () => {
  const d = createBatchDispatcherD((id) => ({ id }));
  const r = d.dispatchBatch(Array(20001).fill('X'));
  assert.equal(r.results.length, 2000);
  assert.equal(r.stats.overflow, 18001);
  const a = await d.dispatchBatchAsync(['X'], null);
  assert.equal(a.results.length, 1);
});

test('8 producers:敏感字段不带出,原型链kind/溢出不假绿', () => {
  const ranked = rankRows([{ code: '600000', score: 1,
    token: 'SECRET' }], 'score');
  assert.equal(JSON.stringify(ranked).includes('SECRET'), false);
  assert.equal(normalizeRow('constructor', {}).state, 'undetermined');
  assert.equal(factorTotal([{ score: 1e308, weight: 1e308 }]).state,
    'undetermined');
  assert.equal(logSummary(Array(300000).fill({ at: 1 }), 0)
    .value.logLines, 300000);
  const n = normalizeObject('x', { a: { token: 'SECRET', b: 1 } },
    ['a', '__proto__']);
  assert.equal(JSON.stringify(n).includes('SECRET'), false);
  assert.equal({}.polluted, undefined);
});

test('9 卡18契约:不存在日/天文时点不valued,null不抛', () => {
  const v = validateCard18('C04', { '/api/auction-review': {
    code: '600000', date: '2026-02-30', signal: null, outcome: null } });
  assert.equal(v.fields.find((f) => f.field === 'date').state,
    'invalid');
  assert.deepEqual(supplyCard18Public(null).local.syncClaim, false);
  assert.equal(supplyCard18Public({ breadth:
    { upCount: 1e9, downCount: 0 } })['/api/research/eastmoney-breadth'],
    undefined);
  assert.equal(formatCard18Evidence({ status: 'x' }), '');
  assert.equal(closeC06Gaps(null).amount.state, 'undecided');
  assert.equal(closeC06Gaps({ kline: { rows: [{ amount: -5 }] } })
    .amount.valuedRows, 0);
});

test('10 卡层级:ctx null不抛,extraRoutes钳64登记总数', () => {
  assert.ok(verifyCardWithTier('C01', {}, null).verdict);
  const payloads = Object.fromEntries(
    Array.from({ length: 5000 }, (_, i) => ['/x' + i, {}]));
  const r = verifyCardWithTier('C01', payloads, {});
  assert.equal(r.extraRoutes.length, 64);
  assert.equal(r.extraRoutesTotal, 5000);
  assert.ok(summarizeTierVerify({ tier: 'simple', blockers: 'x' }));
});

test('11 C1证据:null不抛,不存在日不发请求', async () => {
  assert.equal(buildC1Evidence(null).counts.total, 9);
  let called = 0;
  const r = await fetchC1Public({ tradeDay: '2026-02-30',
    fetchFn: async () => { called++; } });
  assert.equal(called, 0); assert.equal(r.pools, null);
  assert.equal((await fetchC1Public({
    fetchFn: async () => { throw new Error('offline'); } })).pools, null);
});

test('12 altdata:constructor源不假绿,URL/配额域校验', async () => {
  const g = guardAltEvidence({ source: 'constructor',
    entity: '600000', valueKind: 'rank', observedTs: 1767225600000,
    availableTs: 1767225600000 }, { decisionTs: 1767225600000 });
  assert.equal(g.usable, false);
  assert.ok(buildGdeltUrl('x', { maxRecords: NaN })
    .includes('maxrecords=50'));
  assert.throws(() => buildOpenMeteoUrl(
    { latitude: 999, longitude: 0 }), /lat-lon/);
  assert.equal(createQuotaGuard(null).tryAcquire(NaN).ok, false);
  assert.equal(normalizeHotRank(
    [{ code: '600000', rank: 1e9 }], 'xueqiu-hot', null).rows.length, 0);
  await assert.rejects(fetchAltOfficial(
    'http://api.gdeltproject.org/x', { fetchImpl: async () => {} }),
    /not-allowlisted/);
});

test('13 wire08/09:null行不拖垮汇总,null工厂降空', async () => {
  assert.equal(summarizeWire08([null, { state: 'ok' }]).counts.ok, 1);
  const ex = createGuardedWriteExecutor(null);
  const r = await ex.execute({});
  assert.equal(r.ok, false);
});

test('14 主备调度:null opts不抛,未来毒化/天文退避钳制', () => {
  assert.ok(planFullMarket(['600000'], null).total >= 0);
  assert.equal(annotateResult({ quoteAt: 1 }, null).source, null);
  const m = mergeQuotes({}, [{ code: '600000', price: 1e308,
    quoteAt: 1e15 }]);
  assert.equal(m.accepted, 0);
  assert.equal(backoffMs(1, { retryAfterMs: 1e15 }), 3600000);
  assert.equal(backoffMs(1, null), 1000);
  assert.equal(createRateLimiter(null).capacity, 1);
  assert.equal(tryAcquire(createRateLimiter(), 1000, 1e9)
    .retryAfterMs, null);
  const s = new BatchFailoverScheduler(null);
  assert.equal(s.cycleStatus(NaN).status, 'no-cycle');
});
