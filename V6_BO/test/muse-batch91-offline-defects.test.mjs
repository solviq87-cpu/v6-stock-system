// batch91 原反例回归:batch90 新落地模块红队探针实证缺陷整改。
import test from 'node:test';
import assert from 'node:assert/strict';
import { MarketScheduler, decisionGate, gateAndRequeue, KlineCache }
  from '../public/nova/muse-market-scheduling.mjs';
import { validateKlineBars, buildKlineBusiness, attachToFourteen,
  attachToRules36, attachToPools22, attachToRadar }
  from '../public/nova/muse-kline-business.mjs';
import { separateNativeCalculated, assessSealEvidence,
  evaluateBreakoutHoldPullback } from '../public/nova/muse-selfcalc-signal.mjs';
import { normalizeMainFlow, aggregateMainFlow }
  from '../public/nova/muse-source-mainflow.mjs';
import { parseSmartbox, createRefreshGuard, detectWorkbenchAnomalies,
  movingAverage } from '../public/nova/muse-workbench-market.mjs';
import { classifyFreshness, createMarketSupply }
  from '../public/nova/muse-source-supply.mjs';
import { parseSinaQuoteLine, parseTencentQuotes, quoteObservation,
  buildRouteTable } from '../public/nova/muse-real-batch-a.mjs';
import { mergeRouteTable, summarize326 }
  from '../public/nova/muse-real-batch-b.mjs';
import { buildRealSupplyB, verifyRealCardsB }
  from '../public/nova/muse-real-cards-b.mjs';

const NOW = Date.parse('2026-12-18T15:00:00+08:00');

test('1 判定门:无代码/负价/放大maxAge不产信号,复核去重', () => {
  assert.equal(decisionGate({ quoteAt: NOW }, NOW).canSignal, false);
  assert.equal(decisionGate(
    { code: '600000', price: -5, quoteAt: NOW }, NOW).canSignal, false);
  assert.equal(decisionGate(
    { code: '600000', price: 10, quoteAt: NOW - 86400000 }, NOW, 1e15)
    .canSignal, false);
  assert.equal(decisionGate(
    { code: '600000', price: 10, quoteAt: NOW }, NOW).canSignal, true);
  const s = new MarketScheduler();
  const out = gateAndRequeue(s, [
    { code: '600000', price: 10, quoteAt: 0 },
    { code: 'sh600000', price: 10, quoteAt: 0 }], NOW);
  assert.deepEqual(out.requeuedCodes, ['600000']);
});

test('2 K线缓存:畸形根不入缓存,冲突标记不被干净增量清掉', () => {
  const bar = (time, close, extra = {}) => ({ code: '600000', scale: 240,
    time, open: close, high: close, low: close, close,
    volumeShares: 100, barState: 'closed', ...extra });
  const kc = new KlineCache();
  assert.equal(kc.merge('600000', 240,
    [bar('zzz', 10, { open: -1, high: 1, low: 99, volumeShares: -5 })])
    .accepted, 0);
  kc.merge('600000', 240, [bar('2026-12-18', 10)]);
  assert.equal(kc.merge('600000', 240, [bar('2026-12-18', 11)])
    .needsFullRefetch, true);
  assert.equal(kc.merge('600000', 240, [bar('2026-12-19', 11)])
    .needsFullRefetch, true);
  assert.equal(kc.merge('600000', 240, [bar('2026-12-19', 11)],
    { fullRefetch: true }).needsFullRefetch, false);
});

test('3 覆盖核验:拒绝行不计到齐,空名册覆盖率未判定', () => {
  const ms = new MarketScheduler();
  const v = ms.verifyCoverage(['600000'],
    [{ code: '600000', ok: false, error: 'x' }], NOW);
  assert.equal(v.complete, false); assert.equal(v.rejectedRows, 1);
  assert.equal(ms.verifyCoverage([], [], NOW).coveragePct, null);
});

const mkBars = scale => Array.from({ length: 12 }, (_, i) => ({
  code: '600000', scale, source: 'sina-kline', kind: 'native',
  adjust: 'sina-unverified',
  barEnd: `2026-12-${String(i + 1).padStart(2, '0')} 15:00:00`,
  barState: 'closed', open: 10, high: 10.1, low: 9.9, close: 10,
  volumeShares: 10000, volumeHands: 100 }));
const biz = () => buildKlineBusiness({ code: '600000',
  signalAt: '2026-12-18 15:00:00', byScale: { 240: mkBars(240) } });

test('4 K线业务:伪日历时刻整档无效', () => {
  const bad = mkBars(240).map(b => ({ ...b, barEnd: '2026-02-30 99:99:00' }));
  assert.equal(validateKlineBars(bad, '600000', 240,
    '2026-12-18 15:00:00').status, 'invalid');
  assert.equal(buildKlineBusiness({ code: '600000',
    signalAt: '2026-02-30 99:99:99', byScale: { 240: mkBars(240) } })
    .status, 'invalid');
});

test('5 挂载形状:十四计数/36串股/22伪池/Radar异股/伪造卡行拒绝', () => {
  const b = biz(); assert.equal(b.status, 'ok');
  assert.equal(attachToFourteen(
    { code: '600000', total: 14, hit: -5, miss: 0, unknown: 0 }, b).status,
    'rejected');
  assert.equal(attachToFourteen(
    { code: '600000', total: 14, hit: 14, miss: 14, unknown: 14 }, b).status,
    'rejected');
  assert.equal(attachToRules36(
    [{ code: '600000' }, { code: null }], b, '600000').status, 'rejected');
  assert.equal(attachToPools22(
    Array.from({ length: 22 }, (_, i) => ({ id: 'fake' + i, count: -3 })),
    b, '600000').status, 'rejected');
  assert.equal(attachToRadar(
    { code: '600000', events: [{ code: '000001' }] }, b).status, 'rejected');
  const forged = structuredClone(b);
  forged.cardRows = forged.cardRows.map(() => ({ label: '伪造', value: '突破是' }));
  assert.equal(attachToRadar({ code: '600000', events: [] }, forged).status,
    'rejected');
});

test('6 证据分离:伪时点/负窗口/空估算不升级', () => {
  const r = separateNativeCalculated([
    { id: 'a', kind: 'native', value: 1, source: 'x', at: -5 },
    { id: 'b', kind: 'calculated', value: 1, formula: 'f', windowMs: -5 },
    { id: 'c', kind: 'estimated', value: null },
    { id: 'd', kind: 'native', value: 1, source: 'x', at: NOW }]);
  assert.deepEqual(r.native.map(x => x.id), ['d']);
  assert.equal(r.calculated.length, 0);
  assert.equal(r.estimated.length, 0);
});

test('7 封单核验:无源/重复档/放大容忍不核验', () => {
  const book = { code: '600000', at: NOW, volUnit: 'hands',
    bids: [{ price: 11, vol: 100 }], asks: [] };
  assert.equal(assessSealEvidence({ code: '600000', book, limitUp: 11,
    limitUpSource: 'x', now: NOW }).determined, false);
  const dup = { ...book, source: 'tencent-free',
    bids: [{ price: 11, vol: 100 }, { price: 11, vol: 100 }] };
  assert.equal(assessSealEvidence({ code: '600000', book: dup, limitUp: 11,
    limitUpSource: 'x', now: NOW }).determined, false);
  const far = { ...book, source: 'tencent-free',
    bids: [{ price: 5, vol: 100 }] };
  const r = assessSealEvidence({ code: '600000', book: far, limitUp: 11,
    limitUpSource: 'x', now: NOW, tickTolerance: 100 });
  assert.equal(r.status, 'not-sealed');
  const stale = { ...book, source: 'tencent-free', at: NOW - 86400000 };
  assert.equal(assessSealEvidence({ code: '600000', book: stale,
    limitUp: 11, limitUpSource: 'x', now: NOW, sealFreshMs: 1e12 })
    .determined, false);
});

test('8 突破状态机:归零/天文配置不掏空结构定义', () => {
  const t0 = NOW - 600000;
  const pts = [[0, 9.9], [60000, 10.01], [120000, 10.02],
    [180000, 10.005], [240000, 10.02]].map(([dt, price]) => ({
    code: '600000', at: t0 + dt, price, source: 'tencent', volume: 1000 }));
  const r = evaluateBreakoutHoldPullback(pts, { now: t0 + 240000,
    level: 10, levelSource: 'x', breakoutBufferPct: 0, holdMs: 0,
    holdMinPoints: 1, pullbackBandPct: 1000, invalidatePct: 1000,
    promptValidMs: 1e15 });
  assert.equal(r.promptEligible, false);
});

test('9 主力归一:原型链源/负流入流出/语义混算拒绝', () => {
  assert.equal(normalizeMainFlow({ source: 'constructor', code: '600000',
    granularity: 'daily', date: '2026-12-18', unit: 'yuan', mainNet: 1000 })
    .usable, false);
  assert.equal(normalizeMainFlow({ source: 'futu', code: '600000',
    granularity: 'daily', date: '2026-12-18', unit: 'yuan',
    tiers: { xlarge: { in: -5, out: -10000 }, large: { in: 0, out: 0 } } })
    .usable, false);
  const agg = aggregateMainFlow([
    { source: 'eastmoney', code: '600000', granularity: 'minute',
      date: '2026-12-18', time: '10:00', unit: 'yuan',
      semantics: 'cumulative', mainNet: 1000 },
    { source: 'eastmoney', code: '000001', granularity: 'minute',
      date: '2026-12-18', time: '10:00', unit: 'yuan',
      semantics: 'incremental', mainNet: 2000 }],
    { granularity: 'minute', date: '2026-12-18' });
  assert.equal(agg.groups.length, 2);
  assert.ok(agg.groups.every(g => g.count === 1));
});

test('10 工作台:搜索串市/刷新倒退/负阈值/异股历史/均线域', () => {
  assert.equal(parseSmartbox(
    'v_hint="sz~600000~x~x~GP-A^sh~000001~y~y~GP-A"').length, 0);
  const g = createRefreshGuard(); const gen = g.next();
  assert.equal(g.accept(gen, '2026-12-18 15:00:00').accepted, true);
  assert.equal(g.accept(gen, '2026-12-17 15:00:00').accepted, false);
  assert.equal(g.accept(gen, null).accepted, false);
  assert.equal(detectWorkbenchAnomalies({
    quote: { symbol: 'sh600000', price: 10, pct: 0.1 },
    thresholds: { pct: -1, shortPct: 99, volumeMultiple: 99 } })
    .events.length, 0);
  const r = detectWorkbenchAnomalies({
    quote: { symbol: 'sh600000', price: 10, pct: 0,
      asOf: '2026-12-18 15:00:00' },
    history: [{ symbol: 'sz000001', price: 5, at: NOW - 60000 }],
    thresholds: { pct: 99, shortPct: 1.5, volumeMultiple: 99 } });
  assert.equal(r.events.length, 0);
  assert.equal(movingAverage([{ close: 1 }], 0), null);
  assert.equal(movingAverage(null, 5), null);
});

test('11 供数层:哨兵时点/未知场景/空行健康/批量形状/额度日界', async () => {
  assert.equal(classifyFreshness(0, NOW).freshness, 'no-timestamp');
  assert.equal(classifyFreshness(NOW, NOW, 'bogus').freshness, 'undetermined');
  const em = { stockChanges: async () => ({ ok: true, rows: [], total: 0 }) };
  const s = createMarketSupply({ fetchImpl: async () => { throw new Error('x'); },
    now: () => NOW, eastmoneyClient: em });
  assert.equal(await s.stockAnomalyEastmoney(), null);
  assert.notEqual(s.healthSnapshot().eastmoney.state, 'healthy');
  assert.equal((await s.quoteBatch('600000')).status, 'missing');
  const s2 = createMarketSupply({ now: () => NaN, eastmoneyClient: em,
    fetchImpl: async () => { throw new Error('x'); } });
  assert.equal(s2.ashareQuota().usable, false);
});

test('12 真实批次A:空字段不填零/串股剔除/涨跌幅域/count与额日期', () => {
  const line = ['Name', ...Array(31).fill('')].join(',');
  assert.equal(parseSinaQuoteLine('sh600000', line).price, null);
  assert.equal(parseTencentQuotes('v_sh600000="' +
    ['1', 'Name', '000001', ...Array(35).fill('1')].join('~') + '"').length, 0);
  assert.equal(quoteObservation({ code: '600000', price: null,
    prevClose: 10, date: '2026-12-18', time: '15:00:00' }).changePct, null);
  const q = { symbol: 'sh600000', code: '600000', name: 'x', price: 10,
    prevClose: 10, open: 10, high: 10, low: 10, volume: 1, amount: 1,
    bid5: [], ask5: [], date: '2026-12-17', time: '15:00:00' };
  const tbl = buildRouteTable({ quotes: [q], indexSymbols: [],
    ztPool: [{ c: '600001', n: 'y', p: null }], zbPool: [],
    klineCode: '600000',
    dayK: [{ day: '2026-12-18', open: 1, high: 1, low: 1, close: 1, volume: 1 }] });
  assert.equal(tbl['/api/intraday-strong'].count, 1);
  assert.equal(tbl['/api/kline'].rows[0].amount, null);
  assert.equal(tbl['/api/shortline'].candidates[0].price, null);
});

test('13 真实批次B:合并畸形不抛/汇总去重严格ok', () => {
  assert.ok(mergeRouteTable(null, {}, {}));
  assert.ok(mergeRouteTable({}, { payloadByRoute:
    { '/api/kline': { code: '600000' } } }, {}));
  const sum = summarize326([{ id: 'A', verdict: 'consumed', ok: 'yes' },
    { id: 'A', verdict: 'consumed', ok: true }]);
  assert.equal(sum.total, 1); assert.deepEqual(sum.ok, []);
});

test('14 真实卡B:畸形入参不抛/无provenance不抛', () => {
  assert.ok(buildRealSupplyB({ sinaText: '', tencentTexts: null,
    dailyPayload: null }));
  const v = verifyRealCardsB({ tradeDay: '2026-12-18',
    payloadByRoute: { '/api/state': { marketClock: { day: '2026-12-18' } } } },
    { role: 'edit', tradeDay: '2020-01-01' });
  assert.equal(v.cards, 40);
});
