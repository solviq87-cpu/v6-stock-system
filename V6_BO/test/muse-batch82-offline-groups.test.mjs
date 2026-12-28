// batch82 离线攒批 15 组永久回归:每组原反例此前报 ok/ready/
// 透传/双计/泄漏,修复后如实 invalid/error/过滤/脱敏/归一。
import test from 'node:test';
import assert from 'node:assert/strict';
const N = '../public/nova/';
const fs = await import(N + 'muse-wiring-field-semantics.mjs');
const { isSensitiveKey, stripSensitive } =
  await import(N + 'muse-wiring-sensitive.mjs');
const b1 = await import(N + 'muse-wiring-batch1.mjs');
const boards = await import(N + 'muse-wiring-boards.mjs');
const { poolBoard, evidenceBoard } =
  await import(N + 'muse-wiring-shell.mjs');
const { extractRows } = await import(N + 'muse-wiring-cards.mjs');
const { pushLogView, reportView } =
  await import(N + 'muse-wiring-batch16.mjs');

const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const future = new Date(Date.now() + 86400000).toISOString();

test('G01 字段率类:winRate/hitRate/rsi 超 0–100 invalid', () => {
  for (const [p, v] of [['x.winRate', 150], ['x.winRate', -1],
    ['x.hitRate', 150], ['x.winRatePct', 150], ['x.hitRatePct', -1],
    ['x.rsi', 150], ['x.rsi14', -1]])
    assert.equal(fs.validateFieldValue({ path: p }, v).state, 'invalid', p);
  for (const [p, v] of [['x.winRate', 0.8], ['x.winRate', 62.5],
    ['x.rsi', 55]])
    assert.equal(fs.validateFieldValue({ path: p }, v).state, 'ok', p);
});

test('G02 字段分页/年季:page0/pageSize0/total负/year2999/quarter5 invalid', () => {
  for (const [p, v] of [['x.page', 0], ['x.page', -1], ['x.page', 1.5],
    ['x.pageSize', 0], ['x.total', -1], ['x.year', 2999],
    ['x.quarter', 5], ['x.quarter', 0]])
    assert.equal(fs.validateFieldValue({ path: p }, v).state, 'invalid', p);
  for (const [p, v] of [['x.page', 1], ['x.pageSize', 20], ['x.total', 0],
    ['x.year', 2026], ['x.quarter', 4]])
    assert.equal(fs.validateFieldValue({ path: p }, v).state, 'ok', p);
});

test('G03 字段链接:协议相对/无主机/空格主机 invalid', () => {
  for (const v of ['//evil.example/x', 'http://', 'https://exa mple.com',
    'http:evil.example', ''])
    assert.equal(fs.validateFieldValue({ path: 'x.url' }, v).state,
      'invalid', v);
  for (const v of ['https://example.com/a', '/api/state', 'api/state'])
    assert.equal(fs.validateFieldValue({ path: 'x.url' }, v).state, 'ok', v);
});

test('G04 敏感键:支付/广告标识/医保门牌补漏', () => {
  for (const k of ['alipay', 'advertisingId', 'idfa', 'gaid', 'udid',
    'motherName', 'religion', 'ethnicity', 'dna', '医保', '门牌'])
    assert.equal(isSensitiveKey(k), true, k);
  const out = stripSensitive({ alipay: 'secret-pay', code: '600000' });
  assert.equal(out.code, '600000');
  assert.ok(!JSON.stringify(out).includes('secret-pay'));
});

test('G05 状态分类:shown负/小数/tradeDate垃圾/date未来不ok', () => {
  assert.equal(b1.classifyState({ data: { ok: true, count: 5, shown: -1,
    rows: [1] } }), 'error');
  assert.equal(b1.classifyState({ data: { ok: true, count: 5, shown: 1.5,
    rows: [1] } }), 'error');
  assert.equal(b1.classifyState({ data: { ok: true, tradeDate: 'garbage',
    rows: [1] } }), 'error');
  assert.equal(b1.classifyState({ data: { ok: true, date: '2099-01-01',
    rows: [1] } }), 'error');
  assert.equal(b1.classifyState({ data: { ok: true, count: 5, shown: 1,
    tradeDate: today, rows: [1] } }), 'ok');
});

test('G06 股票池:行 pct/量额非数值不ready透传', () => {
  const pick = p => poolBoard({ '/api/quant-picks': p }, 'edit')
    .find(x => x.id === 'quant');
  assert.equal(pick({ tradeDate: today,
    rows: [{ code: '600000', pct: '999' }] }).state, 'error');
  assert.equal(pick({ tradeDate: today,
    rows: [{ code: '600000', pct: 1, volume: '1000' }] }).state, 'error');
  const ok = pick({ tradeDate: today,
    rows: [{ code: '600000', pct: 1, volume: 1000 }] });
  assert.equal(ok.state, 'ready');
  assert.equal(ok.count, 1);
});

test('G07 形态证据:回包 tradeDate 在未来不ok不计命中', () => {
  const row = { code: '600000', pattern: 'N字反转', date: today };
  const ev = evidenceBoard({ '/api/v6/matches':
    { tradeDate: '2099-01-01', rows: [row] } }, 'edit');
  assert.equal(ev.patterns[0].state, 'error');
  assert.equal(ev.patterns[0].rows.length, 0);
  const ok = evidenceBoard({ '/api/v6/matches':
    { tradeDate: today, rows: [row] } }, 'edit');
  assert.equal(ok.patterns[0].rows.length, 1);
});

test('G08 行提取:tradeDate/date/asOf 在未来不透传行', () => {
  assert.deepEqual(extractRows({ tradeDate: '2099-01-01',
    rows: [{ code: '600000' }] }), []);
  assert.deepEqual(extractRows({ date: '2099-01-01',
    rows: [{ code: '600000' }] }), []);
  assert.deepEqual(extractRows({ asOf: future,
    rows: [{ code: '600000' }] }), []);
  assert.deepEqual(extractRows({ asOf: 'garbage',
    rows: [{ code: '600000' }] }), []);
  assert.equal(extractRows({ tradeDate: today,
    rows: [{ code: '600000' }] }).length, 1);
});

test('G09 个股视图:开收越界/涨跌停价与现价矛盾 invalid', () => {
  const exp = { code: '600000', date: today };
  const base = { code: '600000', price: 10, pct: 1, asOf: today };
  assert.equal(boards.analyzeView({ ...base, open: 20, high: 11, low: 9 },
    exp).state, 'invalid');
  assert.equal(boards.analyzeView({ ...base, close: 5, high: 11, low: 9 },
    exp).state, 'invalid');
  assert.equal(boards.analyzeView({ ...base, limitUp: 9, limitDown: 8 },
    exp).state, 'invalid');
  assert.equal(boards.analyzeView({ ...base, limitUp: 11, limitDown: 10.5 },
    exp).state, 'invalid');
  assert.equal(boards.analyzeView({ ...base, open: 10.2, close: 10,
    high: 11, low: 9, limitUp: 11, limitDown: 9 }, exp).state, 'ok');
});

test('G10 个股视图:零量有额/均价出高低外 invalid', () => {
  const exp = { code: '600000', date: today };
  const base = { code: '600000', price: 10, pct: 1, asOf: today };
  assert.equal(boards.analyzeView({ ...base, volume: 0, amount: 100000 },
    exp).state, 'invalid');
  assert.equal(boards.analyzeView({ ...base, high: 11, low: 9,
    volume: 1000, amount: 100000 }, exp).state, 'invalid');
  // 手单位:1000 手=100000 股,额 1000000 均价 10 在高低内不误杀
  assert.equal(boards.analyzeView({ ...base, high: 11, low: 9,
    volume: 1000, amount: 1000000 }, exp).state, 'ok');
  assert.equal(boards.analyzeView({ ...base, volume: 0, amount: 0 },
    exp).state, 'ok');
});

test('G11 个股/搜索:name 非字符串不显 [object Object]', () => {
  const exp = { code: '600000', date: today };
  assert.equal(boards.analyzeView({ code: '600000', price: 10, pct: 1,
    name: { token: 'secret1' }, asOf: today }, exp).state, 'invalid');
  const s = boards.createSearchSession();
  s.begin('x');
  assert.equal(s.select({ code: '600000', name: { token: 'secret1' } },
    'c').name, null);
  assert.equal(boards.analyzeView({ code: '600000', price: 10, pct: 1,
    name: '浦发银行', asOf: today }, exp).state, 'ok');
});

test('G12 推送日志:计数负/行时点未来/坏代码不ready', () => {
  const log = [{ id: 1, status: 'accepted', code: '600000' }];
  const pl = p => pushLogView(p, { role: 'edit' }).state;
  assert.equal(pl({ log, count: 1, shown: 1, sentToday: -5 }), 'error');
  assert.equal(pl({ log, count: 1.5, shown: 1 }), 'error');
  assert.equal(pl({ log: [{ ...log[0], ts: future }], count: 1, shown: 1 }),
    'error');
  assert.equal(pl({ log: [{ ...log[0], code: 'ABC' }], count: 1, shown: 1 }),
    'error');
  assert.equal(pl({ log, count: 1, shown: 1, sentToday: 1 }), 'ready');
});

test('G13 验收报告:同 id 重复不双计', () => {
  const v = reportView([{ id: 'A', state: 'done-view' },
    { id: 'A', state: 'done-view' }, { id: 'B', state: 'pending-verify' }]);
  assert.equal(v.total, 2);
  assert.equal(v.counts['done-view'], 1);
  assert.equal(v.remaining, 1);
});

test('G14 行搜索:嵌套敏感值不可被搜索命中', () => {
  const rows = [{ code: '600000', meta: { token: 'secret1' } }];
  assert.deepEqual(b1.filterRows(rows, { query: 'secret1' }), []);
  assert.equal(b1.filterRows(rows, { query: '600000' }).length, 1);
});

test('G15 字段格式化:负零不显 -0.00', () => {
  assert.equal(b1.formatField(-0, { digits: 2 }), '0.00');
  assert.equal(b1.formatField(-0.001, { digits: 2 }), '0.00');
  assert.equal(b1.formatField(-0.01, { digits: 2 }), '-0.01');
  assert.equal(b1.formatField(1.5, { digits: 2 }), '1.50');
});
