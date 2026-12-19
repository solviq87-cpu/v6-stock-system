// batch79 离线攒批 15 组永久回归:每组原反例此前报 ok/ready/
// 抛错/泄漏/计数虚增,修复后如实 invalid/partial/filtered/脱敏。
import test from 'node:test';
import assert from 'node:assert/strict';
const N = '../public/nova/';
const fs = await import(N + 'muse-wiring-field-semantics.mjs');
const { validateEnvelope } = await import(N + 'muse-wiring-envelope.mjs');
const { analyzeView, marketOverview, reviewBoard } =
  await import(N + 'muse-wiring-boards.mjs');
const { aggregateKline } = await import(N + 'muse-wiring-stock.mjs');
const { isSensitiveKey, stripSensitive } =
  await import(N + 'muse-wiring-sensitive.mjs');
const { recheckFourteen } = await import(N + 'muse-fourteen-recheck.mjs');
const { poolBoard, evidenceBoard, listView } =
  await import(N + 'muse-wiring-shell.mjs');
const { createRegistry } = await import(N + 'muse-wiring-registry.mjs');
const { planWrite } = await import(N + 'muse-wiring-write.mjs');
const { coreChainSummary } = await import(N + 'muse-core-chain.mjs');
const { computeReturns } = await import(N + 'muse-returns.mjs');
const { computeTechnical } = await import(N + 'muse-technical.mjs');
const { computeRadarOffline } = await import(N + 'muse-radar-offline.mjs');

const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const bars = (n, fn) => Array.from({ length: n }, (_, i) => {
  const d = new Date(Date.UTC(2026, 7, 1 + i)).toISOString().slice(0, 10);
  const c = 10 + i * 0.1;
  return { code: '600000', date: d, open: c, high: c + 0.1, low: c - 0.1,
    close: c, volume: 1000, ...(fn ? fn(i, c) : {}) };
});

test('G01 字段值域:price/volume/pct/date 无注册类型也校验', () => {
  assert.equal(fs.validateFieldValue({ path: 'x.price' }, -1).state, 'invalid');
  assert.equal(fs.validateFieldValue({ path: 'x.price' }, 0).state, 'invalid');
  assert.equal(fs.validateFieldValue({ path: 'x.price' }, 10).state, 'ok');
  assert.equal(fs.validateFieldValue({ path: 'x.volume' }, -5).state, 'invalid');
  assert.equal(fs.validateFieldValue({ path: 'x.pct' }, 999).state, 'invalid');
  assert.equal(fs.validateFieldValue({ path: 'x.pct' }, 9.9).state, 'ok');
  assert.equal(fs.validateFieldValue({ path: 'x.date' }, '2026-02-30').state, 'invalid');
  assert.equal(fs.validateFieldValue({ path: 'x.date' }, '2026-02-27').state, 'ok');
});

test('G02 终态:null/标量/未来或垃圾generatedAt不报success', () => {
  assert.equal(fs.payloadTerminalState(null).success, false);
  assert.equal(fs.payloadTerminalState('x').success, false);
  assert.equal(fs.payloadTerminalState([]).success, false);
  assert.equal(fs.payloadTerminalState(
    { generatedAt: new Date(Date.now() + 86400000).toISOString() }).success, false);
  assert.equal(fs.payloadTerminalState({ generatedAt: 'garbage' }).success, false);
  assert.equal(fs.payloadTerminalState({}).success, true);
  assert.equal(fs.validateFieldSet(null, [{ path: 'x.price' }]).ok, false);
  assert.equal(fs.validateFieldSet({}, null).ok, false);
});

test('G03 信封:生成时点在未来不ok,业务日期不误杀', () => {
  const future = new Date(Date.now() + 86400000).toISOString();
  assert.equal(validateEnvelope({ ok: true, generatedAt: future }).ok, false);
  assert.equal(validateEnvelope({ ok: true, data: { updatedAt: future } }).ok, false);
  assert.equal(validateEnvelope({ ok: true, tradeDate: today }).ok, true);
  assert.equal(validateEnvelope(
    { ok: true, generatedAt: new Date().toISOString() }).ok, true);
});

test('G04 个股视图:pct=999不ok', () => {
  const base = { code: '600000', price: 10, pct: 999, asOf: today };
  assert.equal(analyzeView(base, { code: '600000', date: today }).state, 'invalid');
  assert.equal(analyzeView({ ...base, pct: 9.9 },
    { code: '600000', date: today }).state, 'ok');
});

test('G05 大盘:指数明确为空仅剩mood标partial', () => {
  const m = marketOverview({ dashboard: { indices: [], mood: 'x' },
    currentQuote: { tradeDate: today } }, null);
  assert.equal(m.state, 'partial');
  assert.equal(m.mood, 'x');
});

test('G06 K线聚合:未来行/零量有额行跳过', () => {
  const row = (date, extra = {}) => ({ date, code: '600000', open: 10,
    high: 11, low: 9, close: 10, volume: 100, amount: 100000, ...extra });
  assert.equal(aggregateKline([row('2099-01-01')], 'day').skipped, 1);
  assert.equal(aggregateKline([row(today, { volume: 0 })], 'day').skipped, 1);
  assert.equal(aggregateKline([row('20990101')], 'day').skipped, 1);
  assert.equal(aggregateKline([row(today)], 'day').skipped, 0); // 手单位均价
  assert.equal(aggregateKline([row(today, { amount: 1000 })], 'day').skipped, 0); // 股单位
});

test('G07 日线计算器:amount矛盾整组invalid', () => {
  const neg = bars(30, () => ({ amount: -5 }));
  assert.equal(computeReturns(neg, '600000', '2026-08-30').status, 'invalid');
  assert.equal(computeTechnical(neg, '600000', '2026-08-30').status, 'invalid');
  const avg = bars(30, () => ({ amount: 1000 * 999 }));
  assert.equal(computeReturns(avg, '600000', '2026-08-30').status, 'invalid');
  const good = bars(30, (i, c) => ({ amount: 1000 * 100 * c }));
  assert.equal(computeReturns(good, '600000', '2026-08-30').status, 'ok');
  const radar = computeRadarOffline({ code: '600000', bars: neg,
    expectedDate: '2026-08-30', now: Date.parse('2026-08-30T10:00:00+08:00') });
  assert.equal(radar.status, 'invalid');
});

test('G08 敏感键:财务/设备类补漏', () => {
  for (const k of ['salary', 'annualSalary', 'monthlyIncome', 'accountBalance',
    'totalAssets', 'netWorth', 'creditLimit', 'loanAmount', 'macAddr',
    'deviceMac', '工资', '账户余额', '净资产', '信用卡号', '公积金'])
    assert.equal(isSensitiveKey(k), true, k);
  const out = stripSensitive({ salary: 12345, code: '600000' });
  assert.equal(out.code, '600000');
  assert.ok(!JSON.stringify(out).includes('12345'));
  assert.equal(isSensitiveKey('rzBalance'), false); // 两融业务字段不误杀
});

test('G09 十四复算:结构invalid时judged/hit清零', () => {
  const items = Array.from({ length: 14 }, (_, i) => ({
    i: 1, name: '条件' + (i + 1), val: 2, op: '>=', threshold: 1, ok: true,
    at: today + 'T10:00:00+08:00' }));
  const r = recheckFourteen({ code: '600000', fourteenReview: {
    code: '600000', tradeDate: today, status: 'available', items } },
    { code: '600000', date: today });
  assert.equal(r.status, 'invalid');
  assert.equal(r.judged, 0); assert.equal(r.hit, 0); assert.equal(r.unknown, 14);
});

test('G10 形态证据板:未来/坏代码行不计命中', () => {
  const ev = evidenceBoard({ '/api/v6/matches': { rows: [
    { code: '600000', pattern: 'N字反转', date: '2099-01-01' },
    { code: 'ABC', pattern: 'N字反转' },
    { code: '000001', pattern: 'N字反转', date: today }] } }, 'edit');
  assert.equal(ev.patterns[0].rows.length, 1);
  assert.equal(ev.patterns[0].rows[0].code, '000001');
});

test('G11 股票池板:坏代码/未来/重复行过滤count不虚增', () => {
  const pool = poolBoard({ '/api/quant-picks': { tradeDate: today, rows: [
    { code: 'ABC' }, { code: '600000', date: '2099-01-01' },
    { code: '000001' }, { code: '000001' }] } }, 'edit')
    .find(p => p.id === 'quant');
  assert.equal(pool.state, 'ready');
  assert.equal(pool.count, 1);
  assert.equal(pool.rows[0].code, '000001');
});

test('G12 复盘板:坏代码/未来行不整板ok', () => {
  const board = reviewBoard({ '/api/auction-log': { rows: [
    { code: 'ABC', date: '2099-01-01' }] } }, 'edit')[0];
  assert.notEqual(board.state, 'ok');
  assert.equal(board.rows.length, 0);
  const good = reviewBoard({ '/api/auction-log': { rows: [
    { code: '600000', date: today }] } }, 'edit')[0];
  assert.equal(good.state, 'ok');
  assert.equal(good.rows.length, 1);
});

test('G13 注册表:重复card/field id不双计', () => {
  const r = createRegistry({
    cards: [{ id: 'C01', routes: ['/a'] }, { id: 'C01', routes: ['/b'] }],
    fields: [{ id: 'f1', path: '/a', field: 'x' },
             { id: 'f1', path: '/a', field: 'y' }] });
  assert.equal(r.stats().cards, 1);
  assert.equal(r.stats().fields, 1);
  assert.equal(createRegistry(null).stats().cards, 0);
});

test('G14 null入参:池板/列表/写计划/核心摘要/字段不抛错', () => {
  assert.ok(Array.isArray(poolBoard(null)));
  assert.equal(listView(null, null).total, 0);
  assert.equal(planWrite(null).ok, false);
  assert.equal(typeof coreChainSummary(null), 'string');
  assert.equal(fs.validateFieldValue(null, 1).state, 'ok');
  assert.equal(fs.fieldSemanticSummary(null).total, 0);
  assert.ok(Array.isArray(evidenceBoard(null).patterns));
});

test('G15 分页:size负数回落默认不虚增页数', () => {
  const rows = [{ code: '600000' }, { code: '000001' }, { code: '300001' }];
  const lv = listView(rows, { page: 1, size: -5 });
  assert.equal(lv.rows.length, 3);
  assert.equal(lv.pages, 1);
  assert.equal(listView(rows, { page: -1, size: 2 }).rows.length, 2);
});
