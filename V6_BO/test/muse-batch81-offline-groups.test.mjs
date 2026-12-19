// batch81 离线攒批 15 组永久回归:每组原反例此前报 ok/ready/
// 透传/建空上下文,修复后如实 invalid/error/partial/脱敏/钳制。
import test from 'node:test';
import assert from 'node:assert/strict';
const N = '../public/nova/';
const fs = await import(N + 'muse-wiring-field-semantics.mjs');
const { isSensitiveKey, stripSensitive } =
  await import(N + 'muse-wiring-sensitive.mjs');
const b1 = await import(N + 'muse-wiring-batch1.mjs');
const boards = await import(N + 'muse-wiring-boards.mjs');
const { poolBoard, evidenceBoard, listView } =
  await import(N + 'muse-wiring-shell.mjs');
const { extractRows } = await import(N + 'muse-wiring-cards.mjs');
const { pushLogView } = await import(N + 'muse-wiring-batch16.mjs');

const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const future = new Date(Date.now() + 86400000).toISOString();

test('G01 字段价类:OHLC/前收/涨跌停非正invalid', () => {
  for (const p of ['x.open', 'x.close', 'x.high', 'x.low',
    'x.prevClose', 'x.limitUp', 'x.limitDown'])
    for (const v of [0, -3])
      assert.equal(fs.validateFieldValue({ path: p }, v).state, 'invalid', p);
  assert.equal(fs.validateFieldValue({ path: 'x.close' }, 10.5).state, 'ok');
});

test('G02 字段值域:振幅999/量比负/weekday8 invalid', () => {
  for (const [p, v] of [['x.amplitude', 999], ['x.amplitude', -1],
    ['x.volumeRatio', -1], ['x.weekday', 8], ['x.weekday', 1.5]])
    assert.equal(fs.validateFieldValue({ path: p }, v).state, 'invalid', p);
  for (const [p, v] of [['x.amplitude', 5.2], ['x.volumeRatio', 1.8],
    ['x.weekday', 5]])
    assert.equal(fs.validateFieldValue({ path: p }, v).state, 'ok', p);
});

test('G03 字段日期:date/tradeDate在未来invalid', () => {
  for (const p of ['x.date', 'x.tradeDate'])
    assert.equal(fs.validateFieldValue({ path: p }, '2099-01-01').state,
      'invalid', p);
  assert.equal(fs.validateFieldValue({ path: 'x.tradeDate' }, today).state, 'ok');
});

test('G04 字段链接:javascript/data协议invalid', () => {
  for (const v of ['javascript:alert(1)', ' data:text/html,x',
    'vbscript:x', 'java\tscript:alert(1)', 'JaVaScRiPt:alert(1)'])
    assert.equal(fs.validateFieldValue({ path: 'x.url' }, v).state, 'invalid', v);
  assert.equal(fs.validateFieldValue({ path: 'x.url' },
    'https://example.com/a').state, 'ok');
  assert.equal(fs.validateFieldValue({ path: 'x.url' }, '/api/state').state, 'ok');
});

test('G05 敏感键:医疗/血型/助记词补漏', () => {
  for (const k of ['medical', 'diagnosis', 'healthRecord', 'bloodType',
    '病历', '指纹', '助记词', '血型'])
    assert.equal(isSensitiveKey(k), true, k);
  const out = stripSensitive({ diagnosis: 'secret-diag', code: '600000' });
  assert.equal(out.code, '600000');
  assert.ok(!JSON.stringify(out).includes('secret-diag'));
});

test('G06 状态分类:行载体非数组不ok', () => {
  assert.equal(b1.classifyState({ data: { ok: true, rows: 'garbage' } }), 'error');
  assert.equal(b1.classifyState({ data: { ok: true, items: { a: 1 } } }), 'error');
  assert.equal(b1.classifyState({ data: { ok: true, rows: [1] } }), 'ok');
});

test('G07 状态分类:asOf/tradeDate在未来不ok', () => {
  assert.equal(b1.classifyState({ data: { ok: true, asOf: future,
    rows: [1] } }), 'error');
  assert.equal(b1.classifyState({ data: { ok: true, tradeDate: '2099-01-01',
    rows: [1] } }), 'error');
  assert.equal(b1.classifyState({ data: { ok: true, tradeDate: today,
    rows: [1] } }), 'ok');
});

test('G08 状态分类:shown>count标partial', () => {
  assert.equal(b1.classifyState({ data: { ok: true, count: 1, shown: 5,
    rows: [{ code: '600000' }] } }), 'partial');
  assert.equal(b1.classifyState({ data: { ok: true, count: 5, shown: 1,
    rows: [{ code: '600000' }] } }), 'ok');
});

test('G09 股票池:回包生成时点/交易日未来不ready', () => {
  const pick = p => poolBoard({ '/api/quant-picks': p }, 'edit')
    .find(x => x.id === 'quant');
  const row = { code: '600000', pct: 1 };
  assert.equal(pick({ generatedAt: future, tradeDate: today,
    rows: [row] }).state, 'error');
  assert.equal(pick({ generatedAt: 'garbage', tradeDate: today,
    rows: [row] }).state, 'error');
  assert.equal(pick({ tradeDate: '2099-01-01', rows: [row] }).state, 'error');
  assert.equal(pick({ tradeDate: today, rows: [row] }).state, 'ready');
});

test('G10 形态证据:回包生成时点未来不ok不计命中', () => {
  const row = { code: '600000', pattern: 'N字反转', date: today };
  const ev = evidenceBoard({ '/api/v6/matches':
    { generatedAt: future, rows: [row] } }, 'edit');
  assert.equal(ev.patterns[0].state, 'error');
  assert.equal(ev.patterns[0].rows.length, 0);
  const ok = evidenceBoard({ '/api/v6/matches': { rows: [row] } }, 'edit');
  assert.equal(ok.patterns[0].rows.length, 1);
});

test('G11 行提取:生成时点未来/垃圾不透传行', () => {
  assert.deepEqual(extractRows({ generatedAt: future,
    rows: [{ code: '600000' }] }), []);
  assert.deepEqual(extractRows({ updatedAt: 'garbage',
    rows: [{ code: '600000' }] }), []);
  assert.equal(extractRows({ generatedAt: new Date().toISOString(),
    rows: [{ code: '600000' }] }).length, 1);
});

test('G12 个股视图:pct不一致/现价越界高低invalid', () => {
  const exp = { code: '600000', date: today };
  assert.equal(boards.analyzeView({ code: '600000', price: 20,
    prevClose: 10, pct: 1, asOf: today }, exp).state, 'invalid');
  assert.equal(boards.analyzeView({ code: '600000', price: 20, high: 15,
    low: 9, pct: 1, asOf: today }, exp).state, 'invalid');
  assert.equal(boards.analyzeView({ code: '600000', price: 5, high: 15,
    low: 9, pct: 1, asOf: today }, exp).state, 'invalid');
  assert.equal(boards.analyzeView({ code: '600000', price: 10.1,
    prevClose: 10, pct: 1, high: 10.5, low: 9.8, asOf: today },
    exp).state, 'ok');
});

test('G13 搜索会话:垃圾代码不建空上下文', () => {
  const s = boards.createSearchSession();
  s.begin('x');
  assert.equal(s.select({ code: 'ABC' }, 'c'), null);
  assert.equal(s.context(), null);
  assert.equal(s.select({ code: '600000' }, 'c').code, '600000');
});

test('G14 列表视图:页码越界钳到末页', () => {
  const v = listView([{ code: '600000' }], { page: 999, size: 20 });
  assert.equal(v.page, 1);
  assert.equal(v.pages, 1);
  assert.equal(v.rows.length, 1);
  const v2 = listView([{ code: '600000' }, { code: '000001' },
    { code: '300001' }], { page: 2, size: 2 });
  assert.equal(v2.page, 2);
  assert.equal(v2.rows.length, 1);
});

test('G15 推送日志:生成时点未来不ready', () => {
  const log = [{ id: 1, status: 'accepted', code: '600000' }];
  assert.equal(pushLogView({ generatedAt: future, log, count: 1, shown: 1 },
    { role: 'edit' }).state, 'error');
  assert.equal(pushLogView({ generatedAt: 'garbage', log, count: 1, shown: 1 },
    { role: 'edit' }).state, 'error');
  assert.equal(pushLogView({ log, count: 1, shown: 1 },
    { role: 'edit' }).state, 'ready');
});
