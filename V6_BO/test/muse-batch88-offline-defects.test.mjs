// batch88: 14 组离线缺陷原反例永久回归（含 wave13 三文件攒批）。
// 每组修复前报 usable/ok/hit/证据，修复后整组拒绝/降级；
// 正常形状仍须通过，防过度拦截。未合并、未部署、不签收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { tencentMainflowGuard, futuMainflow, calcSpeed,
  sectorAnomalyGuard, batchPlan } from '../public/nova/muse-source-wave13.mjs';
import { computePatterns6, patterns6Evidence }
  from '../public/nova/muse-patterns6.mjs';
import { PATTERNS6 } from '../public/nova/muse-wiring-batch1.mjs';
import { classifyDataTiers } from '../public/nova/muse-data-tiers.mjs';
import { recheckFourteen } from '../public/nova/muse-fourteen-recheck.mjs';
import { derivePaperOrder } from '../public/nova/muse-core-order.mjs';
import { computeRadarOffline } from '../public/nova/muse-radar-offline.mjs';
import { normalizeStockCode } from '../public/nova/muse-code-normalize.mjs';
import { formatEvidenceDisplay }
  from '../public/nova/muse-card-evidence-display.mjs';
import { computeTechnical } from '../public/nova/muse-technical.mjs';
import { computeAccumulation } from '../public/nova/muse-accumulation.mjs';
import { computeOscillators } from '../public/nova/muse-oscillators.mjs';

const bar = (date, over = {}) => ({ code: '600000', date, open: 10,
  high: 10.2, low: 9.9, close: 10.1, volume: 100, ...over });
const bars = n => Array.from({ length: n }, (_, i) =>
  bar(new Date(Date.UTC(2026, 7, 1 + i)).toISOString().slice(0, 10)));

test('G01 wave13腾讯主力: 字符串/布尔强转/垃圾fetchTime不usable', () => {
  assert.equal(tencentMainflowGuard(
    { unit: 'yuan', mainNetIn: 300, superFlow: 200, bigFlow: 100 }).usable, true);
  assert.equal(tencentMainflowGuard(
    { unit: 'yuan', mainNetIn: '300', superFlow: true, bigFlow: 299 }).usable, false);
  assert.equal(tencentMainflowGuard({ unit: 'yuan', mainNetIn: 300,
    superFlow: 200, bigFlow: 100, fetchTime: 'x' }).usable, false);
});

test('G02 wave13富途主力: 强转/拒绝信封/非交易时刻不usable', () => {
  assert.equal(futuMainflow(
    { super_in_flow: 5, big_in_flow: 3, time: '10:00' }).mainNetIn, 8);
  assert.equal(futuMainflow(
    { super_in_flow: true, big_in_flow: '3', time: 123 }).usable, false);
  assert.equal(futuMainflow({ super_in_flow: 5, big_in_flow: 3,
    time: '10:00', ok: false }).usable, false);
  assert.equal(futuMainflow({ super_in_flow: 5, big_in_flow: 3,
    time: '03:00' }).usable, false);
});

test('G03 wave13涨速: 负窗口/末点负价/同刻冲突不产涨速', () => {
  const s = [{ t: 0, price: 10 }, { t: 180000, price: 10.3 }];
  assert.equal(calcSpeed(s, 180000, 180).usable, true);
  assert.equal(calcSpeed(s, 180000, -5).usable, false);
  assert.equal(calcSpeed([{ t: 0, price: 10 },
    { t: 180000, price: -5 }], 180000, 180).usable, false);
  assert.equal(calcSpeed([{ t: 0, price: 10 }, { t: 0, price: 20 },
    { t: 180000, price: 10.3 }], 180000, 180).usable, false);
});

test('G04 wave13板块/批量: 对象代码/小数成分/小数批不usable', () => {
  assert.equal(sectorAnomalyGuard(
    { sectorCode: 'BK1', constituentCount: 10 }).usable, true);
  assert.equal(sectorAnomalyGuard(
    { sectorCode: {}, constituentCount: 0.5 }).usable, false);
  assert.equal(batchPlan(5583, 400).requests, 14);
  assert.equal(batchPlan(10.5, 3.5).usable, false);
  assert.equal(batchPlan(1e15, 400).usable, false);
});

test('G05 patterns6证据: 手造ok/域外指标不转证据,真产物可转', () => {
  const forged = { status: 'ok', code: '600000', date: '2099-12-31',
    bars: 1, kind: 'native',
    patterns: PATTERNS6.map(name => ({ name,
      metrics: { legUpPct: 999, efficiency20: 99 } })) };
  assert.deepEqual(patterns6Evidence(forged,
    { 'N字反转': { metric: 'legUpPct', op: '>=', threshold: 10 } }), []);
  const real = computePatterns6(bars(70), '600000');
  assert.equal(real.status, 'ok');
  assert.equal(patterns6Evidence(real).length, 6);
  const tampered = structuredClone(real);
  tampered.patterns[5].metrics.efficiency20 = 99;
  assert.deepEqual(patterns6Evidence(tampered), []);
});

test('G06 数据分层: 原型链id不污染tier/异日实时不进白名单', () => {
  const r = classifyDataTiers([
    { id: 'constructor', granularity: 'realtime', at: 1000 },
    { id: 'quote', granularity: 'realtime', at: 100000, date: '2020-01-01' },
  ], 101000, '2026-12-19');
  assert.equal(r.items[0].tier, 'undated');
  assert.equal(r.items[0].canUseForResearch, false);
  assert.deepEqual(r.intradayReady, []);
  assert.equal(r.counts.undated, 1);
});

test('G07 十四条件: op原型链不判hit不抛错/ok非布尔降unknown', () => {
  const mk = over => ({ code: '600000', fourteenReview: {
    code: '600000', tradeDate: '2026-12-18', status: 'available',
    items: Array.from({ length: 14 }, (_, i) => ({ i: i + 1,
      name: 'c' + i, val: 2, threshold: 1, op: '>=', ok: true,
      at: Date.parse('2026-12-18T10:00:00+08:00'), ...over(i) })) } });
  const expect = { code: '600000', date: '2026-12-18' };
  assert.equal(recheckFourteen(mk(() => ({})), expect).status, 'ok');
  const ctor = recheckFourteen(mk(i => i ? {} : { op: 'constructor' }), expect);
  assert.equal(ctor.hit, 13); assert.equal(ctor.unknown, 1);
  const proto = recheckFourteen(mk(i => i ? {} : { op: '__proto__' }), expect);
  assert.equal(proto.unknown, 1);
  const okStr = recheckFourteen(mk(i => i ? {} : { ok: 1 }), expect);
  assert.equal(okStr.unknown, 1); assert.equal(okStr.hit, 13);
});

test('G08 模拟订单: 别名冲突/mode大小写/真实标记非布尔拒绝', () => {
  const today = new Intl.DateTimeFormat('en-CA',
    { timeZone: 'Asia/Shanghai' }).format(new Date());
  const run = intent => derivePaperOrder({ code: '600000', intent,
    targetDay: today, paperPayload: { paper: {} },
    ledgerPayload: { paper: {} } });
  assert.equal(run({ side: 'buy', qty: 100, shares: 200, price: 10 }).status,
    'conflict');
  assert.equal(run({ side: 'buy', qty: 100, price: 10, limitPrice: 11 }).status,
    'conflict');
  assert.equal(run({ side: 'buy', qty: 100, price: 10, mode: 'REAL' }).status,
    'invalid');
  assert.equal(run({ side: 'buy', qty: 100, price: 10, realTrading: 1 }).status,
    'invalid');
  assert.equal(derivePaperOrder({ code: 600000, targetDay: today,
    intent: { side: 'buy', qty: 100, price: 10 } }).status, 'invalid');
});

test('G09 雷达: 间隔>2分钟翻倍不产事件/旧量不报量能放大', () => {
  const t0 = Date.parse('2026-12-18T09:30:00+08:00');
  const jump = computeRadarOffline({ code: '600000', now: t0 + 180000,
    series: [{ code: '600000', price: 10, at: t0 },
      { code: '600000', price: 20, at: t0 + 180000 }] });
  assert.equal(jump.status, 'invalid');
  assert.deepEqual(jump.events, []);
});

test('G10 日线首根: 高低比>2首根即invalid(此前prev=null漏检)', () => {
  assert.equal(computeTechnical([bar('2026-12-18')], '600000').status, 'ok');
  assert.equal(computeTechnical(
    [bar('2026-12-18', { high: 30, low: 10, open: 10, close: 10 })],
    '600000').status, 'invalid');
});

test('G11 代码归一: 880指数段显式sh不生成个股key', () => {
  assert.equal(normalizeStockCode('sh600000').status, 'ok');
  assert.equal(normalizeStockCode('sh880001').status, 'invalid');
  assert.equal(normalizeStockCode('880001').status, 'unknown');
});

test('G12 卡片展示: 手造畸形对象不抛错/limit畸形归一', () => {
  const d = { verdict: 'x', tier: 'y', evidenceLevel: 'z',
    missingFields: 'no', invalidFields: [], rejectedFields: [],
    noteFieldsAbsent: [], routesWithoutFields: [], skippedRoutes: [],
    extraRoutes: [], contractFieldCount: 1 };
  assert.match(formatEvidenceDisplay(d), /responseVerified=false/);
  const d2 = { ...d, missingFields: [{ route: '/a', field: 'f',
    state: 'missing' }] };
  assert.match(formatEvidenceDisplay(d2, { limit: -1 }), /\/a f/);
});

test('G13 指标组补物理校验: 开盘跳变/高低比>2整组invalid', () => {
  const ok = bars(30);
  assert.equal(computeAccumulation(ok, '600000').status, 'ok');
  const jump = bars(30);
  jump[29] = { ...jump[29], open: 20, high: 20, low: 10, close: 10.1 };
  assert.equal(computeAccumulation(jump, '600000').status, 'invalid');
  const range = bars(30);
  range[0] = { ...range[0], high: 30, low: 10, open: 10, close: 10 };
  assert.equal(computeOscillators(range, '600000').status, 'invalid');
});

test('G14 指标组补amount校验: 均价出高低外/零量有额invalid', () => {
  const bad = bars(30).map(b => ({ ...b, amount: 1e9 }));
  assert.equal(computeAccumulation(bad, '600000').status, 'invalid');
  const zeroVol = bars(30).map(b => ({ ...b, volume: 0, amount: 100 }));
  assert.equal(computeOscillators(zeroVol, '600000').status, 'invalid');
  const good = bars(30).map(b => ({ ...b, amount: b.close * b.volume }));
  assert.equal(computeAccumulation(good, '600000').status, 'ok');
});
