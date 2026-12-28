import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeStockCode, marketForCode, quoteKeyForCode }
  from '../public/nova/muse-code-normalize.mjs';
import { parseSinaQuote } from '../public/nova/muse-closure-batch4.mjs';

// C6 原反例：候选页旧规则 /^[69]/->sh 否则 sz 把北交所股判错市场。
test('C6原反例:920北交所不再误判sh,4/8旧码不再误判sz', () => {
  const old = c => /^[69]/.test(c) ? 'sh' : 'sz';
  assert.equal(old('920001'), 'sh'); // 旧规则确为错判
  assert.equal(old('830001'), 'sz');
  assert.equal(marketForCode('920001'), 'bj');
  assert.equal(marketForCode('830001'), 'bj');
  assert.equal(quoteKeyForCode('920001'), 'bj920001');
});

test('裸六位无歧义段判定 sh/sz/bj', () => {
  for (const [code, market] of [
    ['600000', 'sh'], ['601001', 'sh'], ['603001', 'sh'],
    ['605001', 'sh'], ['688001', 'sh'], ['689001', 'sh'],
    ['000001', 'sz'], ['001001', 'sz'], ['002001', 'sz'],
    ['003001', 'sz'], ['300001', 'sz'], ['301001', 'sz'],
    ['920001', 'bj'], ['920999', 'bj'],
  ]) {
    const r = normalizeStockCode(code);
    assert.equal(r.status, 'ok', code);
    assert.equal(r.market, market, code);
    assert.equal(r.key, market + code);
    assert.match(r.key, /^(sh|sz|bj)\d{6}$/); // 与既有报价模块 key 格式一致
    assert.equal(r.marketLabel, market.toUpperCase());
    assert.equal(r.legacy, false);
    assert.equal(r.segmentVerified, true);
  }
});

test('北交所旧码段判bj并标legacy,880指数段不判', () => {
  for (const code of ['430001', '830001', '870001', '881001', '889001']) {
    const r = normalizeStockCode(code);
    assert.equal(r.status, 'ok', code);
    assert.equal(r.market, 'bj', code);
    assert.equal(r.legacy, true, code);
    assert.equal(r.basis, 'legacy-segment');
  }
  assert.equal(normalizeStockCode('880001').status, 'unknown');
});

test('显式前缀/后缀/market入参归一(大小写与BSE别名)', () => {
  assert.equal(normalizeStockCode('bj920001').key, 'bj920001');
  assert.equal(normalizeStockCode('BJ920001').basis, 'explicit-prefix');
  assert.equal(normalizeStockCode('920001.BJ').key, 'bj920001');
  assert.equal(normalizeStockCode('920001.BSE').market, 'bj');
  assert.equal(normalizeStockCode('600000.SH').key, 'sh600000');
  assert.equal(normalizeStockCode('000001.SZSE').key, 'sz000001');
  const hinted = normalizeStockCode('920001', { market: 'BSE' });
  assert.equal(hinted.key, 'bj920001');
  assert.equal(hinted.basis, 'market-hint');
  assert.equal(normalizeStockCode(' bj920001 ').status, 'ok'); // 仅裁首尾空白
});

test('显式市场与代码段冲突invalid,不偏信', () => {
  for (const bad of ['sh920001', 'sz920001', 'bj600000', 'bj000001',
    'sh000001', '920001.SH', '600000.BJ'])
    assert.equal(normalizeStockCode(bad).status, 'invalid', bad);
  assert.equal(normalizeStockCode('920001', { market: 'sh' }).status, 'invalid');
  assert.equal(normalizeStockCode('bj920001', { market: 'sz' }).status, 'invalid');
  assert.equal(normalizeStockCode('920001', { market: 'xx' }).status, 'invalid');
  assert.equal(marketForCode('sh920001'), null);
});

test('未知段unknown不猜,key为null不回退默认市场', () => {
  for (const code of ['921001', '929001', '810001', '820001', '840001',
    '900001', '200001', '510001', '159001', '123456', '700001',
    '602001', '302001', '910001']) {
    const r = normalizeStockCode(code);
    assert.equal(r.status, 'unknown', code);
    assert.equal(r.market, null, code);
    assert.equal(r.key, null, code);
    assert.equal(marketForCode(code), null, code);
    assert.equal(quoteKeyForCode(code), null, code);
  }
});

test('显式市场+未知段:信显式证据但segmentVerified=false如实标', () => {
  const r = normalizeStockCode('bj921001');
  assert.equal(r.status, 'ok');
  assert.equal(r.key, 'bj921001');
  assert.equal(r.segmentVerified, false);
});

test('399指数段invalid,显式sz也不冒充个股', () => {
  assert.equal(normalizeStockCode('399001').status, 'invalid');
  assert.equal(normalizeStockCode('sz399001').status, 'invalid');
});

test('畸形输入invalid:数字型/空/长度/内部空格/全角/非法前缀', () => {
  for (const bad of [920001, 1, null, undefined, '', '92001', '9200011',
    'bj 920001', '９２０００１', 'xx920001', '920001.XX', 'bj92001',
    {}, ['920001']])
    assert.equal(normalizeStockCode(bad).status, 'invalid', String(bad));
});

// 与既有新浪解析器的格式衔接（离线夹具，非真实回包）：
// 归一出的 bj key 能被 parseSinaQuote 识别为合法代码键。
test('bj key与既有新浪解析格式衔接(离线夹具)', () => {
  const key = quoteKeyForCode('920001');
  const line = `var hq_str_${key}="样本,10.5,10.51,10.41,10.57,10.36,10.4,10.41,49476486,516867852,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2026-12-18,15:34:58,00";`;
  const q = parseSinaQuote(line, '2026-12-18')[key];
  assert.equal(q.status, 'ok');
  assert.equal(q.code, '920001');
});
