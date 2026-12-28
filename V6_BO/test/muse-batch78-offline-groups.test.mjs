// batch78 离线攒批 14 组永久回归:每组原反例此前报 ok/ready/
// 抛错/泄漏,修复后如实 invalid/unknown/blocked/脱敏。
import test from 'node:test';
import assert from 'node:assert/strict';
const N = '../public/nova/';
const { computePatterns6, patterns6Evidence } = await import(N + 'muse-patterns6.mjs');
const { recheckFourteen } = await import(N + 'muse-fourteen-recheck.mjs');
const { auditIndicatorGovernance, admitNewIndicator } =
  await import(N + 'muse-indicator-governance.mjs');
const { computeRadarOffline } = await import(N + 'muse-radar-offline.mjs');
const { readArrayField, aggregateKline, hitReasons, boardShell } =
  await import(N + 'muse-wiring-stock.mjs');
const { runPipeline } = await import(N + 'muse-pipeline.mjs');
const { analyzeView, marketOverview, classifyRole } =
  await import(N + 'muse-wiring-boards.mjs');
const { isSensitiveKey, stripSensitive } = await import(N + 'muse-wiring-sensitive.mjs');
const { computeReturns } = await import(N + 'muse-returns.mjs');
const { computeVolatility } = await import(N + 'muse-volatility.mjs');
const { computeTechnical } = await import(N + 'muse-technical.mjs');
const { computeGapStructure } = await import(N + 'muse-gap-structure.mjs');

const bars = (n, fn) => Array.from({ length: n }, (_, i) => {
  const d = new Date(Date.UTC(2026, 7, 1 + i)).toISOString().slice(0, 10);
  const c = 10 + i * 0.1;
  return { code: '600000', date: d, open: c, high: c + 0.1, low: c - 0.1,
    close: c, volume: 1000, ...(fn ? fn(i, c) : {}) };
});
const LAST = '2026-08-30';

test('G01 形态证据:伪造/重复/null行/非六位代码不产证据', () => {
  const r = computePatterns6(bars(70), '600000', '2026-10-09');
  assert.equal(r.status, 'ok');
  assert.equal(patterns6Evidence(r).length, 6);
  assert.deepEqual(patterns6Evidence({ ...r, patterns: [null] }), []);
  assert.deepEqual(patterns6Evidence({ ...r, code: 'ABC',
    patterns: Array(6).fill({ name: 'N字反转', metrics: { legUpPct: 5 } }) }), []);
  assert.deepEqual(patterns6Evidence({ ...r,
    patterns: r.patterns.map(p => ({ ...p, name: '伪造形态' })) }), []);
});

test('G02 十四复算:无时点降unknown,expect null不抛错', () => {
  const items = Array.from({ length: 14 }, (_, i) => ({
    i: i + 1, name: '条件' + (i + 1), val: 2, op: '>=', threshold: 1, ok: true }));
  const p = { code: '600000', fourteenReview: { code: '600000',
    tradeDate: LAST, status: 'available', items } };
  const r = recheckFourteen(p, { code: '600000', date: LAST });
  assert.equal(r.judged, 0); assert.equal(r.unknown, 14);
  assert.ok(r.issues.some(s => s.includes('at-missing')));
  assert.equal(recheckFourteen(p, null).status, 'invalid');
  const withAt = { ...p, fourteenReview: { ...p.fourteenReview,
    items: items.map(x => ({ ...x, at: LAST + 'T10:00:00+08:00' })) } };
  assert.equal(recheckFourteen(withAt, { code: '600000', date: LAST }).status, 'ok');
  assert.ok(recheckFourteen(withAt, { code: '600000', date: 'garbage!!' })
    .issues.includes('expect-date-invalid'));
});

test('G03 指标治理:空台账/同模块双id/非数组refs/同模块准入拒绝', () => {
  assert.equal(auditIndicatorGovernance([]).ok, false);
  assert.equal(auditIndicatorGovernance([
    { id: 'a', module: 'm.mjs', tier: 'business', taskRefs: [], mayUpgradeVerdict: false },
    { id: 'b', module: 'm.mjs', tier: 'business', taskRefs: [], mayUpgradeVerdict: false },
  ]).ok, false);
  assert.equal(auditIndicatorGovernance([
    { id: 'x', tier: 'business', taskRefs: 5, mayUpgradeVerdict: false }]).ok, false);
  assert.equal(admitNewIndicator({ id: 'newx', module: 'muse-technical.mjs',
    taskRefs: ['EV02'] }).admitted, false);
  assert.equal(admitNewIndicator({ id: '  ', taskRefs: ['EV02'] }).admitted, false);
  assert.equal(admitNewIndicator({ id: 'newy', tier: 'research',
    taskRefs: ['EV02'] }).admitted, false);
  assert.equal(admitNewIndicator({ id: 'newz', taskRefs: ['EV02'] }, null).admitted, false);
  assert.equal(auditIndicatorGovernance().ok, true);
});

test('G04 Radar分钟:夜盘时段/2分钟翻倍跳变整组invalid', () => {
  const night = Date.parse('2026-08-30T03:00:00+08:00');
  const s1 = Array.from({ length: 10 }, (_, i) => ({ code: '600000',
    price: 10 + i * 0.05, at: night + i * 60000, vol: 1000 + i * 100 }));
  assert.equal(computeRadarOffline({ code: '600000', series: s1,
    now: night + 9 * 60000 }).status, 'invalid');
  const day = Date.parse('2026-08-30T10:00:00+08:00');
  const s2 = Array.from({ length: 10 }, (_, i) => ({ code: '600000',
    price: i < 9 ? 10 : 21, at: day + i * 60000, vol: 1000 + i * 100 }));
  assert.equal(computeRadarOffline({ code: '600000', series: s2,
    now: day + 9 * 60000 }).status, 'invalid');
  const s3 = Array.from({ length: 10 }, (_, i) => ({ code: '600000',
    price: 10 + i * 0.01, at: day + i * 60000, vol: 1000 + i * 100 }));
  assert.equal(computeRadarOffline({ code: '600000', series: s3,
    now: day + 9 * 60000 }).status, 'ok');
});

test('G05 K线聚合:混股行/负成交额跳过不聚合', () => {
  const row = (date, code, c = 10) => ({ date, code, open: c, high: c + 1,
    low: c - 1, close: c, volume: 100, amount: 100000 });
  const mixed = aggregateKline([row('2026-08-03', '600000', 10),
    row('2026-08-04', '000001', 20)], 'week');
  assert.equal(mixed.skipped, 1); assert.equal(mixed.rows[0].close, 10);
  assert.equal(aggregateKline([{ ...row('2026-08-03', '600000'),
    amount: -500 }], 'day').skipped, 1);
  assert.equal(aggregateKline([{ ...row('2026-08-03', '600000'),
    amount: 0 }], 'day').skipped, 1);
});

test('G06 板块壳:行异股/旧日不ready,expect null不抛错', () => {
  assert.equal(boardShell('radar', { code: '600000', tradeDate: LAST,
    rows: [{ code: '000001', date: LAST }] },
    { code: '600000', date: LAST }).state, 'identity_mismatch');
  assert.equal(boardShell('radar', { code: '600000', tradeDate: LAST,
    rows: [{ code: '600000', date: '2020-01-01' }] },
    { code: '600000', date: LAST }).state, 'stale');
  assert.equal(boardShell('radar', { rows: [{ code: '600000' }] }, null).state, 'ready');
});

test('G07 命中原因:对象形态pattern敏感键脱敏', () => {
  const hr = hitReasons({ code: '600000',
    pattern: { name: 'x', apiKey: 'SECRET123' }, reason: 'r' }, { code: '600000' });
  assert.ok(!JSON.stringify(hr).includes('SECRET123'));
});

test('G08 流水线:null/数组输入blocked不抛错', () => {
  assert.equal(runPipeline(null).verdict.status, 'blocked');
  assert.equal(runPipeline([]).verdict.status, 'blocked');
  assert.equal(runPipeline('x', null).verdict.status, 'blocked');
});

test('G09 个股视图:均线负值/字符串/数量级不符不ok', () => {
  const base = { code: '600000', price: 10, pct: 1, asOf: '2026-12-18' };
  const exp = { code: '600000', date: '2026-12-18' };
  assert.notEqual(analyzeView({ ...base, ma: { ma5: -3 } }, exp).state, 'ok');
  assert.notEqual(analyzeView({ ...base, ma: { ma10: 'x' } }, exp).state, 'ok');
  assert.notEqual(analyzeView({ ...base, ma: { ma5: 9999 } }, exp).state, 'ok');
  assert.equal(analyzeView({ ...base, ma: { ma5: 9.8, ma20: 10.2 } }, exp).state, 'ok');
  assert.equal(analyzeView(base, null).state, 'ok');
});

test('G10 大盘总览:指数负价/999%/重复行过滤标partial', () => {
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  const m = marketOverview({ dashboard: { indices: [
    { code: '000001', price: -5, pct: 999 },
    { code: '000001', price: 3000, pct: 1 },
    { code: '000001', price: 3001, pct: 1 },
    { code: '399001', price: 10000, pct: 0.5 }], mood: 'x' },
    currentQuote: { tradeDate: today } }, null);
  assert.equal(m.state, 'partial');
  assert.deepEqual(m.indices.map(r => r.code), ['000001', '399001']);
  assert.ok(m.indices.every(r => r.price > 0 && Math.abs(r.pct) <= 35));
});

test('G11 日线物理不可能:开盘跳变>50%/高低比>2整组invalid', () => {
  const gap = bars(30, (i, c) => i === 29 ? { open: c * 3, high: c * 3.1 } : {});
  assert.equal(computeReturns(gap, '600000', LAST).status, 'invalid');
  assert.equal(computeTechnical(gap, '600000', LAST).status, 'invalid');
  const range = bars(30, (i, c) => i === 29 ? { high: c * 5, low: c / 5 } : {});
  assert.equal(computeVolatility(range, '600000', LAST).status, 'invalid');
  assert.equal(computeGapStructure(range, '600000', LAST).status, 'invalid');
  assert.equal(computeReturns(bars(30), '600000', LAST).status, 'ok');
});

test('G12 敏感键:地址/资金账号/登录/证件缩写键脱敏', () => {
  for (const k of ['homeAddr', 'bankAcct', 'fundAccount', 'securitiesAccount',
    'loginId', 'idNo', 'certNo'])
    assert.equal(isSensitiveKey(k), true, k);
  const out = stripSensitive({ homeAddr: '某路1号', fundAccount: '123456',
    code: '600000' });
  assert.equal(out.code, '600000');
  assert.ok(!JSON.stringify(out).includes('123456'));
});

test('G13 字段路径:原型链键不返回原型对象', () => {
  assert.equal(readArrayField({}, 'constructor'), undefined);
  assert.equal(readArrayField({ a: {} }, 'a.__proto__'), undefined);
  assert.deepEqual(readArrayField({ rows: [{ volume: 0 }] }, 'rows[].volume'), [0]);
});

test('G14 角色分类:已退潮龙头不是当前龙头', () => {
  assert.equal(classifyRole({ role: '龙头（已退潮）' }), '未分类');
  assert.equal(classifyRole({ role: '龙头已退潮' }), '未分类');
  assert.equal(classifyRole({ role: '龙头' }), '龙头');
});
