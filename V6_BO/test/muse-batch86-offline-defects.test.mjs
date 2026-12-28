// batch86: 14 组离线缺陷原反例永久回归（行情/资金/证据链）。
// 每组修复前报 ok/verified/sample-present，修复后整组拒绝/降级；
// 正常形状仍须通过，防过度拦截。未合并、未部署、不签收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSinaFundFlow } from '../public/nova/muse-fund-flow.mjs';
import { parseTencentDailyBars } from '../public/nova/muse-daily-bars.mjs';
import { parseTencentMinute } from '../public/nova/muse-minute-series.mjs';
import { parseSinaIndexes } from '../public/nova/muse-index-quote.mjs';
import { parseTencentQuote, crossCheckQuotes }
  from '../public/nova/muse-quote-backup.mjs';
import { buildReviewPrices, toReviewInput }
  from '../public/nova/muse-review-prices.mjs';
import { derivePaperPeakEquity } from '../public/nova/muse-paper-equity.mjs';
import { classifyFreshness } from '../public/nova/muse-core-freshness.mjs';
import { parseSinaIndustryBoards } from '../public/nova/muse-sector-board.mjs';
import { parseSinaFundamentals } from '../public/nova/muse-fundamentals.mjs';
import { parseMinuteFundFlow } from '../public/nova/muse-minute-fund-flow.mjs';
import { auditOfflineSample } from '../public/nova/muse-card-evidence.mjs';

const ffRow = over => ({ opendate: '2026-12-18', trade: '10.41',
  changeratio: '-0.0095', turnover: '14.85',
  netamount: '25520048', ratioamount: '0.0493744',
  r0_net: '42711126', r0_ratio: '0.08263452', ...over });
const ff = (row, opts = {}) => parseSinaFundFlow(JSON.stringify([row]),
  { code: '600000', expectedDate: '2026-12-18', ...opts });

test('G01 主力资金: raw超域/期望值畸形关闭复算整组invalid', () => {
  assert.equal(ff(ffRow()).status, 'ok');
  assert.equal(ff(ffRow({ changeratio: '999' })).status, 'invalid');
  assert.equal(ff(ffRow({ turnover: '-5' })).status, 'invalid');
  assert.equal(ff(ffRow(), { expectedClose: '10.41' }).status, 'invalid');
  assert.equal(ff(ffRow(), { expectedAmountYuan: -1 }).status, 'invalid');
  assert.equal(ff(ffRow(), { expectedAmountYuan: null }).status, 'ok');
});

test('G02 主力资金: 主力/超大单反推成交额不一致invalid', () => {
  // r0 一路反推成交额仅约 5168 万,与期望成交额 5.17 亿差 10 倍
  assert.equal(ff(ffRow({ r0_net: '4271112.6' }),
    { expectedAmountYuan: 516870000 }).status, 'invalid');
  assert.equal(ff(ffRow(),
    { expectedAmountYuan: 516870000 }).status, 'ok');
  assert.equal(ff(ffRow({ netamount: '999999999999',
    ratioamount: '0.000001' }),
    { expectedAmountYuan: 516870000 }).status, 'invalid');
});

test('G03 日线: 零量有区间/开盘跳变/空除权标注invalid', () => {
  const payload = day => ({ code: 0, data: { sh600000: {
    day, qt: { sh600000: ['1', 'x', '600000'] } } } });
  const ok = [['2026-12-17', '10', '10.1', '10.2', '9.9', '100'],
    ['2026-12-18', '10.1', '10.2', '10.3', '10', '100']];
  assert.equal(parseTencentDailyBars(payload(ok),
    'sh600000', '2026-12-18').status, 'ok');
  assert.equal(parseTencentDailyBars(payload(
    [['2026-12-18', '10', '10.1', '10.2', '9.9', '0']]),
    'sh600000', '2026-12-18').status, 'invalid');
  assert.equal(parseTencentDailyBars(payload(
    [ok[0], ['2026-12-18', '20', '10.2', '20', '10', '100']]),
    'sh600000', '2026-12-18').status, 'invalid');
  assert.equal(parseTencentDailyBars(payload(
    [['2026-12-18', '10', '10.1', '10.2', '9.9', '100', {}]]),
    'sh600000', '2026-12-18').status, 'invalid');
  // 停牌四价一致零量仍放行
  assert.equal(parseTencentDailyBars(payload(
    [['2026-12-18', '10', '10', '10', '10', '0']]),
    'sh600000', '2026-12-18').status, 'ok');
});

test('G04 分时: 零量价格翻倍invalid,stale不暴露points', () => {
  const payload = (date, lines) => ({ data: { sh600000: {
    data: { date, data: lines }, qt: { sh600000: ['1', 'x', '600000'] } } } });
  assert.equal(parseTencentMinute(payload('20261218',
    ['0930 10 100 100000', '0931 10.1 200 201000']),
    'sh600000', '2026-12-18').status, 'ok');
  assert.equal(parseTencentMinute(payload('20261218',
    ['0930 10 0 0', '0931 100 0 0']),
    'sh600000', '2026-12-18').status, 'invalid');
  const stale = parseTencentMinute(payload('20261217',
    ['0930 10 100 100000']), 'sh600000', '2026-12-18');
  assert.equal(stale.status, 'stale');
  assert.deepEqual(stale.points, []);
});

const idxLine = (key, name, time = '15:00:00', vol = '1000000',
  amt = '3000000000') => {
  const f = Array(33).fill('0');
  f[0] = name; f[1] = '3000'; f[2] = '3000'; f[3] = '3050';
  f[4] = '3100'; f[5] = '2950'; f[8] = vol; f[9] = amt;
  f[30] = '2026-12-18'; f[31] = time;
  return `var hq_str_${key}="${f.join(',')}";`;
};
const idxText = (time, vol, amt) => [
  idxLine('sh000001', '上证指数', time, vol, amt),
  idxLine('sz399001', '深证成指', time),
  idxLine('sz399006', '创业板指', time)].join('\n');

test('G05 大盘指数: 夜盘时刻/量额均价天文数字invalid', () => {
  assert.equal(parseSinaIndexes(idxText('15:00:00'),
    '2026-12-18').status, 'ok');
  assert.equal(parseSinaIndexes(idxText('23:59:59'),
    '2026-12-18').status, 'invalid');
  assert.equal(parseSinaIndexes(idxText('15:00:00', '1', '999999999999'),
    '2026-12-18').status, 'invalid');
});

const tq = (over = {}) => {
  const p = Array(80).fill('0');
  p[0] = '1'; p[1] = '浦发'; p[2] = '600000'; p[3] = '10'; p[4] = '10';
  p[5] = '10'; p[30] = '20261218150000'; p[33] = '10.5'; p[34] = '9.5';
  for (const [i, v] of Object.entries(over)) p[i] = v;
  return `v_sh600000="${p.join('~')}";`;
};

test('G06 腾讯行情: 昨收跳变>50%/高低缺失/重复行invalid', () => {
  assert.equal(parseTencentQuote(tq(), 'sh600000',
    '2026-12-18').status, 'ok');
  assert.equal(parseTencentQuote(tq({ 3: '60', 33: '60', 34: '10' }),
    'sh600000', '2026-12-18').status, 'invalid');
  assert.equal(parseTencentQuote(tq({ 33: '', 34: '' }),
    'sh600000', '2026-12-18').status, 'invalid');
  assert.equal(parseTencentQuote(tq() + tq({ 3: '10.4' }),
    'sh600000', '2026-12-18').status, 'invalid');
});

test('G07 主备交叉: 双侧无code不得verified', () => {
  assert.equal(crossCheckQuotes(
    { status: 'ok', price: 10, date: '2026-12-18' },
    { status: 'ok', price: 10, date: '2026-12-18' }).verified, false);
  assert.equal(crossCheckQuotes(
    { status: 'ok', code: '600000', price: 10, date: '2026-12-18' },
    { status: 'ok', code: '600000', price: 10, date: '2026-12-18' })
    .verified, true);
});

test('G08 复盘输入: 手造对象冒充build产物不放行', () => {
  assert.equal(toReviewInput({ reviewPrices: [10, 11],
    signalIndex: 0 }), null);
  const bars = Array.from({ length: 6 }, (_, i) => {
    const close = 10 + i * 0.5;
    return { code: '600000',
      date: new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10),
      open: close - 0.5, high: close + 0.1, low: close - 0.6,
      close, volume: 1000 };
  });
  const r = buildReviewPrices(bars, '600000', '2026-12-01', '2026-12-06');
  assert.equal(r.status, 'ok');
  assert.deepEqual(toReviewInput(r),
    { reviewPrices: r.reviewPrices, signalIndex: 0 });
  assert.equal(toReviewInput({ ...r, entryDate: '2026-12-01' }), null);
  assert.equal(toReviewInput({ ...r, status: 'pending' }), null);
});

test('G09 模拟盘净值: 双历史字段冲突/currentEquity别名冲突停显', () => {
  const hist = [{ date: '2026-12-18', equity: 100000 }];
  const side = over => ({ accountId: 'a1', equityHistory: hist, ...over });
  assert.equal(derivePaperPeakEquity(side(), side(),
    '2026-12-19').status, 'ok');
  assert.equal(derivePaperPeakEquity(
    side({ history: [{ date: '2026-12-18', equity: 1 }] }), side(),
    '2026-12-19').status, 'conflict');
  assert.equal(derivePaperPeakEquity(
    side({ currentEquity: 99999 }), side(),
    '2026-12-19').status, 'conflict');
});

test('G10 新鲜度: 期望日非法/数据日垃圾后缀不判fresh', () => {
  const now = Date.parse('2026-12-18T15:00:00+08:00');
  assert.equal(classifyFreshness({ generatedAt: now - 1000, now,
    dataDay: '2026-12-18', expectDay: '2026-12-18' }).status, 'fresh');
  assert.equal(classifyFreshness({ generatedAt: now - 1000, now,
    dataDay: '2026-12-18', expectDay: '2026-02-30' }).status, 'rejected');
  assert.equal(classifyFreshness({ generatedAt: now - 1000, now,
    dataDay: '2026-12-18GARBAGE',
    expectDay: '2026-12-18' }).status, 'rejected');
});

test('G11 行业板块: 量额均价天文数字/巨型名称invalid', () => {
  const board = (i, over = {}) => {
    const f = [`new_${i}`, `板块${i}`, '10', '10', '0.099', '1',
      '1000000', '10000000', 'sh600000', '1', '10', '0.099', '浦发'];
    for (const [k, v] of Object.entries(over)) f[k] = v;
    return f.join(',');
  };
  const text = first => 'var x=' + JSON.stringify(Object.fromEntries(
    Array.from({ length: 12 }, (_, i) =>
      [`new_${i}`, i === 0 ? first : board(i)]))) + ';';
  assert.equal(parseSinaIndustryBoards(text(board(0))).status, 'ok');
  assert.equal(parseSinaIndustryBoards(
    text(board(0, { 6: '1', 7: '999999999999' }))).status, 'invalid');
  assert.equal(parseSinaIndustryBoards(
    text(board(0, { 1: '板'.repeat(100) }))).status, 'invalid');
});

test('G12 基本面: 无asOf不报ok,每股净资产超域invalid', () => {
  const payload = naps => {
    const items = [['EPSBASIC', '1.17', 0], ['NAPS', naps, 0],
      ['ROEWEIGHTED', '5.2', 0], ['BIZINCO', '1000', 0.04],
      ['NETPARECOMPPROF', '100', 0.04], ['TAGRT', '4', 0]];
    return { result: { status: { code: 0 }, data: {
      report_date: [{ date_value: '20260930' }],
      report_list: { '20260930': { rCurrency: 'CNY', is_audit: '未审计',
        publish_date: '20261031',
        data: items.map(([f, v, t]) =>
          ({ item_field: f, item_value: v, item_tongbi: t })) } } } } };
  };
  assert.equal(parseSinaFundamentals(payload('10'), 'sh600000',
    '2026-12-19').status, 'ok');
  assert.equal(parseSinaFundamentals(payload('10'),
    'sh600000').status, 'stale');
  assert.equal(parseSinaFundamentals(payload('999999'), 'sh600000',
    '2026-12-19').status, 'invalid');
});

test('G13 分钟资金: 垃圾尾巴字段整组invalid', () => {
  const payload = lines => ({ data: { code: '600000', klines: lines } });
  assert.equal(parseMinuteFundFlow(payload(
    ['2026-12-18 09:31,100,-60,-40,60,40']),
    '600000', '2026-12-18').status, 'ok');
  assert.equal(parseMinuteFundFlow(payload(
    ['2026-12-18 09:31,100,-60,-40,60,40,garbage']),
    '600000', '2026-12-18').status, 'invalid');
  assert.equal(parseMinuteFundFlow(payload(
    ['2026-12-18 09:31,100,-60,-40,60,40,1,2']),
    '600000', '2026-12-18').status, 'invalid');
});

test('G14 卡片样本: 期望code/date已给而样本缺字段不计证据', () => {
  assert.equal(auditOfflineSample('C04',
    { code: '600000', date: '2026-12-18' },
    { code: '600000', date: '2026-12-18' }).sampleState,
    'sample-present');
  assert.equal(auditOfflineSample('C04', { date: '2026-12-18' },
    { code: '600000' }).sampleState, 'rejected');
  assert.equal(auditOfflineSample('C04', { code: '600000' },
    { date: '2026-12-18' }).sampleState, 'rejected');
});
