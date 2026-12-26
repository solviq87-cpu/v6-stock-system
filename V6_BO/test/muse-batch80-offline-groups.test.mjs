// batch80 离线攒批 15 组永久回归:每组原反例此前报 ok/ready/
// 抛错/泄漏/计数虚增,修复后如实 invalid/partial/filtered/脱敏。
import test from 'node:test';
import assert from 'node:assert/strict';
const N = '../public/nova/';
const fs = await import(N + 'muse-wiring-field-semantics.mjs');
const { isSensitiveKey, stripSensitive } =
  await import(N + 'muse-wiring-sensitive.mjs');
const boards = await import(N + 'muse-wiring-boards.mjs');
const { poolBoard, evidenceBoard } = await import(N + 'muse-wiring-shell.mjs');
const b1 = await import(N + 'muse-wiring-batch1.mjs');
const { aggregateKline } = await import(N + 'muse-wiring-stock.mjs');
const { registry } = await import(N + 'muse-wiring-registry.mjs');

const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const future = new Date(Date.now() + 86400000).toISOString();

test('G01 字段值域:市值/排名/月时分秒/time/未来时点/changePct', () => {
  for (const [p, v] of [['x.marketCap', -1], ['x.shares', -1],
    ['x.rank', 0], ['x.rank', 1.5], ['x.month', 13], ['x.hour', 24],
    ['x.minute', 60], ['x.second', 60], ['x.time', '99:99'],
    ['x.changePct', 999], ['x.updatedAt', future],
    ['x.timestamp', Date.now() + 86400000]])
    assert.equal(fs.validateFieldValue({ path: p }, v).state, 'invalid', p);
  for (const [p, v] of [['x.marketCap', 1e10], ['x.rank', 1],
    ['x.month', 12], ['x.hour', 23], ['x.time', '09:31'],
    ['x.changePct', 9.9], ['x.updatedAt', new Date().toISOString()]])
    assert.equal(fs.validateFieldValue({ path: p }, v).state, 'ok', p);
});

test('G02 敏感键:定位/生物识别/车辆标识补漏', () => {
  for (const k of ['vin', 'location', 'preciseLocation', 'biometric',
    'faceId', 'voiceprint', '定位', '经纬度', '人脸'])
    assert.equal(isSensitiveKey(k), true, k);
  const out = stripSensitive({ location: 'secret-place', code: '600000' });
  assert.equal(out.code, '600000');
  assert.ok(!JSON.stringify(out).includes('secret-place'));
});

test('G03 路由板块行:pct999/负量/非法日历/同股同日重复过滤', () => {
  const defs = [{ key: 'k', label: 'L', route: '/api/auction-log' }];
  const wrap = rows => ({ '/api/auction-log': { ok: true, rows } });
  const good = { code: '600000', date: today, pct: 1, volume: 100 };
  const r = boards.boardFromRoutes(defs, wrap([good,
    { code: '000001', date: today, pct: 999 },
    { code: '000002', date: today, volume: -1 },
    { code: '000003', date: '2026-02-30' },
    { ...good }]), 'view')[0];
  assert.equal(r.state, 'partial');
  assert.equal(r.rows.length, 1);
  assert.equal(boards.boardFromRoutes(defs, wrap([good]), 'view')[0].state, 'ok');
});

test('G04 路由板块:载荷生成时点在未来不ok不透传行', () => {
  const defs = [{ key: 'k', label: 'L', route: '/api/auction-log' }];
  const r = boards.boardFromRoutes(defs, { '/api/auction-log':
    { ok: true, generatedAt: future,
      rows: [{ code: '600000', date: today }] } }, 'view')[0];
  assert.equal(r.state, 'error');
  assert.equal(r.rows.length, 0);
});

test('G05 股票池行:pct999/负量/非法日历过滤不ready虚增', () => {
  const pool = poolBoard({ '/api/quant-picks': { tradeDate: today, rows: [
    { code: '600000', pct: 999 }, { code: '000001', volume: -1 },
    { code: '000002', date: '2026-02-30' },
    { code: '300001', pct: 1, volume: 10 }] } }, 'edit')
    .find(p => p.id === 'quant');
  assert.equal(pool.count, 1);
  assert.equal(pool.rows[0].code, '300001');
});

test('G06 形态证据:同股重复/pct999/非法日历不计命中', () => {
  const row = { code: '600000', pattern: 'N字反转', date: today };
  const ev = evidenceBoard({ '/api/v6/matches': { rows: [row, { ...row },
    { code: '000001', pattern: 'N字反转', date: today, pct: 999 },
    { code: '000002', pattern: 'N字反转', date: '2026-02-30' }] } }, 'edit');
  assert.equal(ev.patterns[0].rows.length, 1);
  assert.equal(ev.patterns[0].rows[0].code, '600000');
});

test('G07 大盘:指数行垃圾代码/未来日期过滤,sessionRole脱敏', () => {
  const m = boards.marketOverview({ dashboard: { indices: [
    { code: 'ABC', price: 3000, pct: 1 },
    { code: '000001', price: 3000, pct: 1, date: '2099-01-01' },
    { code: '399001', price: 10000, pct: 1 }] },
    currentQuote: { tradeDate: today },
    sessionRole: { token: 'secret123', role: 'view' } }, null);
  assert.equal(m.state, 'partial');
  assert.equal(m.indices.length, 1);
  assert.ok(!JSON.stringify(m).includes('secret123'));
});

test('G08 个股视图:量额负/高低倒挂/涨跌停倒挂invalid', () => {
  const base = { code: '600000', price: 10, pct: 1, asOf: today };
  const exp = { code: '600000', date: today };
  for (const extra of [{ volume: -1 }, { amount: -1 },
    { high: 5, low: 20 }, { open: 0 }, { prevClose: 0 },
    { limitUp: 5, limitDown: 20 }])
    assert.equal(boards.analyzeView({ ...base, ...extra }, exp).state,
      'invalid', JSON.stringify(extra));
  assert.equal(boards.analyzeView({ ...base, volume: 100, high: 11,
    low: 9, open: 10, prevClose: 9.9 }, exp).state, 'ok');
});

test('G09 搜索会话:已invalidate后select不复活上下文', () => {
  const s = boards.createSearchSession();
  s.begin('600000');
  assert.equal(s.select({ code: '600000' }, 'c').code, '600000');
  s.invalidate();
  assert.equal(s.select({ code: '000001' }, 'c'), null);
  assert.equal(s.context(), null);
});

test('G10 状态分类:生成时点未来/垃圾不ok', () => {
  assert.equal(b1.classifyState({ data: { ok: true, generatedAt: future,
    rows: [1] } }), 'error');
  assert.equal(b1.classifyState({ data: { ok: true,
    updatedAt: 'garbage', rows: [1] } }), 'error');
  assert.equal(b1.classifyState({ data: { ok: true,
    generatedAt: new Date().toISOString(), rows: [1] } }), 'ok');
});

test('G11 行过滤:敏感字段值不命中且返回脱敏', () => {
  const rows = [{ code: '600000', token: 'secret123' },
    { code: '000001', name: '平安' }];
  assert.equal(b1.filterRows(rows, { query: 'secret' }).length, 0);
  const hit = b1.filterRows(rows, { query: '600000' });
  assert.equal(hit.length, 1);
  assert.ok(!JSON.stringify(hit).includes('secret123'));
  assert.ok(!JSON.stringify(b1.filterRows(rows, {})).includes('secret123'));
});

test('G12 字段格式化:digits超限不抛错', () => {
  assert.equal(typeof b1.formatField(1.234, { digits: 999 }), 'string');
  assert.equal(b1.formatField(1.5, { digits: 2 }), '1.50');
});

test('G13 K线聚合:未知周期不抛错,小数成交量跳过', () => {
  const row = { date: today, code: '600000', open: 10, high: 11,
    low: 9, close: 10, volume: 100, amount: 100000 };
  assert.deepEqual(aggregateKline([row], 'year'), { rows: [], skipped: 1 });
  assert.equal(aggregateKline([{ ...row, volume: 1.5 }], 'day').skipped, 1);
  assert.equal(aggregateKline([row], 'day').skipped, 0);
});

test('G14 联动总线:坏监听器不中断其余监听器', () => {
  const l = b1.createLinkage();
  let n = 0;
  l.on('x', () => { throw new Error('boom'); });
  l.on('x', () => { n += 1; });
  assert.equal(l.emit('x', {}), 1);
  assert.equal(n, 1);
});

test('G15 注册表搜索:字符串关键词真过滤,null不抛错', () => {
  const hits = registry.searchCards('雷达');
  assert.ok(hits.length > 0 && hits.length < 40);
  assert.ok(hits.some(c => c.id === 'C38'));
  assert.equal(registry.searchCards(null).length, 40);
  assert.equal(registry.searchCards({ keyword: 'zzzzqq' }).length, 0);
});
