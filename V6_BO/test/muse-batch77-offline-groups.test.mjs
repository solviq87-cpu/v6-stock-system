// batch77: 14 组离线缺陷原反例永久回归（数据入口/证据链）。
// 每组先有复现探针（修复前报 ok/放行），修复后整组拒绝/降级；
// 正常形状仍须通过，防过度拦截。未合并、未部署、不签收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMinuteFundFlow } from '../public/nova/muse-minute-fund-flow.mjs';
import { parseTencentMinute } from '../public/nova/muse-minute-series.mjs';
import { parseTencentDailyBars } from '../public/nova/muse-daily-bars.mjs';
import { parseSinaIndexes } from '../public/nova/muse-index-quote.mjs';
import { parseSinaIndustryBoards } from '../public/nova/muse-sector-board.mjs';
import { parseSinaFundFlow } from '../public/nova/muse-fund-flow.mjs';
import { parseTencentQuote, crossCheckQuotes }
  from '../public/nova/muse-quote-backup.mjs';
import { parseSinaQuote } from '../public/nova/muse-closure-batch4.mjs';
import { parseSinaFundamentals } from '../public/nova/muse-fundamentals.mjs';
import { classifyDataTiers } from '../public/nova/muse-data-tiers.mjs';
import { derivePaperPeakEquity } from '../public/nova/muse-paper-equity.mjs';
import { auditOfflineSample } from '../public/nova/muse-card-evidence.mjs';
import { createCandidateChain } from '../public/nova/muse-closure-batch5.mjs';

test('G01 分钟资金: 无效时刻/非法日历/空串数值/中段错位整组invalid', () => {
  const ok = { data: { code: '600000', klines: [
    '2026-12-18 09:31,100,-60,-40,60,40'] } };
  assert.equal(parseMinuteFundFlow(ok, '600000', '2026-12-18').status, 'ok');
  const bad = klines => parseMinuteFundFlow(
    { data: { code: '600000', klines } }, '600000', '2026-12-18').status;
  assert.equal(bad(['2026-12-18 99:99,100,0,0,60,40']), 'invalid');
  assert.equal(bad(['2026-12-18 12:00,100,-60,-40,60,40']), 'invalid');
  assert.equal(bad(['2026-12-18 09:31,,0,0,,']), 'invalid');
  assert.equal(bad(['2026-12-18 09:31,999999,0,0,1,1',
    '2026-12-18 09:32,100,-60,-40,60,40']), 'invalid');
  assert.equal(parseMinuteFundFlow(
    { data: { code: '600000', klines: ['2026-02-30 09:31,100,-60,-40,60,40'] } },
    '600000', '2026-02-30').status, 'invalid');
});

test('G02 腾讯分时: 非交易时段/量额不自洽整组invalid', () => {
  const payload = lines => ({ data: { sh600000: {
    data: { date: '20261218', data: lines },
    qt: { sh600000: ['1', 'x', '600000'] } } } });
  assert.equal(parseTencentMinute(
    payload(['0930 10 100 100000', '0931 10.1 200 201000']),
    'sh600000', '2026-12-18').status, 'ok');
  assert.equal(parseTencentMinute(payload(['0300 10 100 100000']),
    'sh600000', '2026-12-18').status, 'invalid');
  assert.equal(parseTencentMinute(
    payload(['0930 10 100 100000', '0931 20 200 100000']),
    'sh600000', '2026-12-18').status, 'invalid');
});

test('G03 腾讯日线: 未来bar整组invalid且不暴露bars', () => {
  const payload = day => ({ code: 0, data: { sh600000: {
    day, qt: { sh600000: ['1', 'x', '600000'] } } } });
  const future = parseTencentDailyBars(payload(
    [['2026-12-19', '10', '10.1', '10.2', '9.9', '100']]),
    'sh600000', '2026-12-18');
  assert.equal(future.status, 'invalid');
  assert.deepEqual(future.bars, []);
  assert.equal(parseTencentDailyBars(payload(
    [['2026-12-17', '10', '10.1', '10.2', '9.9', '100']]),
    'sh600000', '2026-12-18').status, 'stale');
});

const idxLine = (key, name, time, vol = '100', amt = '1000') => {
  const f = Array(33).fill('0');
  f[0] = name; f[1] = '100'; f[2] = '100'; f[3] = '101';
  f[4] = '102'; f[5] = '99'; f[8] = vol; f[9] = amt;
  f[30] = '2026-12-18'; f[31] = time; f[32] = '00';
  return `var hq_str_${key}="${f.join(',')}";`;
};
const idxText = (t1 = '15:00:00', vol, amt) => [
  idxLine('sh000001', '上证指数', t1, vol, amt),
  idxLine('sz399001', '深证成指', '15:00:00'),
  idxLine('sz399006', '创业板指', '15:00:00')].join('\n');

test('G04 大盘指数: 非法期望日/三指数时刻拼包/量额矛盾invalid', () => {
  assert.equal(parseSinaIndexes(idxText(), '2026-12-18').status, 'ok');
  assert.equal(parseSinaIndexes(idxText(), '2026-02-30').status, 'invalid');
  assert.equal(parseSinaIndexes(idxText('09:30:00'), '2026-12-18').status,
    'invalid');
  assert.equal(parseSinaIndexes(idxText('15:00:00', '100', '0'),
    '2026-12-18').status, 'invalid');
});

test('G05 行业板块: 超合理域涨幅/量额矛盾/重名整组invalid', () => {
  const board = (i, pct = 1, vol = '100', amt = '1000', name) => {
    const chg = 10 * pct / (100 + pct);
    const lchg = 10 / 101;
    return [`new_${i}`, name ?? `板块${i}`, '10', '10', String(chg),
      String(pct), vol, amt, 'sh600000', '1', '10', String(lchg), '浦发']
      .join(',');
  };
  const text = (first) => 'var x=' + JSON.stringify(Object.fromEntries(
    Array.from({ length: 12 }, (_, i) =>
      [`new_${i}`, i === 0 ? first : board(i)]))) + ';';
  assert.equal(parseSinaIndustryBoards(text(board(0))).status, 'ok');
  assert.equal(parseSinaIndustryBoards(text(board(0, 500))).status, 'invalid');
  assert.equal(parseSinaIndustryBoards(text(board(0, 1, '100', '0'))).status,
    'invalid');
  assert.equal(parseSinaIndustryBoards(text(board(0, 1, '100', '1000', '板块1')))
    .status, 'invalid');
});

test('G06 主力资金日级: 非法日历日期/超量行整组invalid', () => {
  const row = d => ({ opendate: d, trade: '10', netamount: '100',
    ratioamount: '0.01', r0_net: '60', r0_ratio: '0.006' });
  assert.equal(parseSinaFundFlow(JSON.stringify([row('2026-12-18')]),
    { code: '600000', expectedDate: '2026-12-18' }).status, 'ok');
  assert.equal(parseSinaFundFlow(JSON.stringify([row('2026-02-30')]),
    { code: '600000', expectedDate: '2026-02-30' }).status, 'invalid');
  const many = Array.from({ length: 101 }, (_, i) =>
    row(`20${99 - Math.floor(i / 28)}-${String(12 - (i % 12)).padStart(2, '0')}-01`));
  assert.equal(parseSinaFundFlow(JSON.stringify(many),
    { code: '600000', expectedDate: '2099-12-01' }).status, 'invalid');
});

const tq = (over = {}) => {
  const p = Array(80).fill('0');
  p[0] = '1'; p[1] = '浦发'; p[2] = '600000'; p[3] = '10'; p[4] = '10';
  p[5] = '10'; p[30] = '20261218150000'; p[33] = '10.5'; p[34] = '9.5';
  for (const [i, v] of Object.entries(over)) p[i] = v;
  return `v_sh600000="${p.join('~')}";`;
};

test('G07 腾讯行情: 开盘在高低外/十六进制价/非法期望日invalid', () => {
  const ok = parseTencentQuote(tq(), 'sh600000', '2026-12-18');
  assert.equal(ok.status, 'ok'); assert.equal(ok.code, '600000');
  assert.equal(parseTencentQuote(tq({ 5: '20' }), 'sh600000',
    '2026-12-18').status, 'invalid');
  assert.equal(parseTencentQuote(tq({ 3: '0xa' }), 'sh600000',
    '2026-12-18').status, 'invalid');
  assert.equal(parseTencentQuote(tq(), 'sh600000', '2026-02-30').status,
    'invalid');
});

test('G08 主备交叉: 同价同日异股不得verified', () => {
  assert.equal(crossCheckQuotes(
    { status: 'ok', code: '000001', date: '2026-12-18', price: 10 },
    { status: 'ok', code: '600000', date: '2026-12-18', price: 10 }).state,
    'code-mismatch');
  assert.equal(crossCheckQuotes(
    { status: 'ok', code: '600000', date: '2026-12-18', price: 10 },
    { status: 'ok', code: '600000', date: '2026-12-18', price: 10 }).verified,
    true);
  assert.equal(crossCheckQuotes(
    { status: 'ok', code: '600000', date: '2026-12-18', price: 10 },
    { status: 'ok', date: '2026-12-18', price: 10 }).verified, false);
});

test('G09 新浪行情: 十六进制价/均价在高低外/异形代码键invalid', () => {
  const sq = (over = {}, key = 'sh600000') => {
    const p = Array(33).fill('0');
    p[0] = '浦发'; p[1] = '10'; p[2] = '10'; p[3] = '10'; p[4] = '10.5';
    p[5] = '9.5'; p[8] = '10000'; p[9] = '100000';
    p[30] = '2026-12-18'; p[31] = '15:00:00'; p[32] = '00';
    for (const [i, v] of Object.entries(over)) p[i] = v;
    return `hq_str_${key}="${p.join(',')}"`;
  };
  const ok = parseSinaQuote(sq(), '2026-12-18').sh600000;
  assert.equal(ok.status, 'ok'); assert.equal(ok.code, '600000');
  assert.equal(parseSinaQuote(sq({ 3: '0xa' }), '2026-12-18')
    .sh600000.status, 'invalid');
  assert.equal(parseSinaQuote(sq({ 9: '300000' }), '2026-12-18')
    .sh600000.status, 'invalid');
  assert.equal(parseSinaQuote(sq({}, 'foo'), '2026-12-18')
    .foo.status, 'invalid');
});

test('G10 基本面: 营收非正/同比超域/发布日不晚于报告期末invalid', () => {
  const payload = (rev = '1000', tongbi = 0.04, publish = '20261031') => {
    const items = [['EPSBASIC', '1.17', 0], ['ROEWEIGHTED', '5.2', 0],
      ['BIZINCO', rev, tongbi], ['NETPARECOMPPROF', '100', 0.04],
      ['TAGRT', '4', 0]];
    return { result: { status: { code: 0 }, data: {
      report_date: [{ date_value: '20260930' }],
      report_list: { '20260930': { rCurrency: 'CNY', is_audit: '未审计',
        publish_date: publish,
        data: items.map(([f, v, t]) =>
          ({ item_field: f, item_value: v, item_tongbi: t })) } } } } };
  };
  assert.equal(parseSinaFundamentals(payload(), 'sh600000',
    '2026-12-19').status, 'ok');
  assert.equal(parseSinaFundamentals(payload('-100'), 'sh600000',
    '2026-12-19').status, 'invalid');
  assert.equal(parseSinaFundamentals(payload('1000', 999), 'sh600000',
    '2026-12-19').status, 'invalid');
  assert.equal(parseSinaFundamentals(payload('1000', 0.04, '20260930'),
    'sh600000', '2026-12-19').status, 'invalid');
});

test('G11 数据分层: 未知来源自报实时降级/分钟错日/日级无日期不进白名单', () => {
  const now = Date.parse('2026-12-18T10:00:00+08:00');
  const r = classifyDataTiers([
    { id: 'quoteX', granularity: 'realtime', at: now - 1000 },
    { id: 'quote', granularity: 'realtime', at: now - 1000,
      date: '2026-12-18' },
    { id: 'series', date: '2020-01-01' },
    { id: 'returns' },
  ], now, '2026-12-18');
  assert.deepEqual(r.intradayReady, ['quote']);
  assert.equal(r.items[0].tier, 'undated');
  assert.equal(r.items[2].canUseForResearch, false);
  assert.equal(r.items[3].canUseForResearch, false);
});

test('G12 模拟盘净值: 亚分NaN/对象账户标识invalid,陈旧末点stale', () => {
  const side = rows => ({ accountId: 'a1',
    equityHistory: rows.map(([date, equity]) => ({ date, equity })) });
  assert.equal(derivePaperPeakEquity(
    side([['2026-12-18', 100]]), side([['2026-12-18', 100]]),
    '2026-12-19').status, 'ok');
  assert.equal(derivePaperPeakEquity(
    side([['2026-12-18', 0.001]]), side([['2026-12-18', 0.001]]),
    '2026-12-19').status, 'invalid');
  const objSide = x => ({ accountId: x,
    equityHistory: [{ date: '2026-12-18', equity: 100 }] });
  assert.equal(derivePaperPeakEquity(objSide({ x: 1 }), objSide({ y: 2 }),
    '2026-12-19').status, 'invalid');
  const stale = derivePaperPeakEquity(
    side([['2020-01-01', 100]]), side([['2020-01-01', 100]]),
    '2026-12-19');
  assert.equal(stale.status, 'stale');
  assert.equal(stale.currentDate, '2020-01-01');
});

test('G13 卡片离线样本: 空样本/零交集/串股旧样本不计证据', () => {
  assert.equal(auditOfflineSample('C04', {}).sampleState, 'missing');
  assert.equal(auditOfflineSample('C04', { unrelated: 'x' }).sampleState,
    'unmatched');
  assert.equal(auditOfflineSample('C04',
    { code: '000001', date: '2026-12-18' },
    { code: '600000', date: '2026-12-18' }).sampleState, 'rejected');
  assert.equal(auditOfflineSample('C04',
    { code: '600000', date: '2020-01-01' },
    { code: '600000', date: '2026-12-18' }).sampleState, 'rejected');
  assert.equal(auditOfflineSample('C04',
    { code: '600000', date: '2026-12-18' },
    { code: '600000', date: '2026-12-18' }).sampleState, 'sample-present');
});

test('G14 候选链: 池成员行旧日期不得冒充当日成员', async () => {
  const bar = { code: '600000', date: '2026-12-18', open: 10, high: 10.5,
    low: 9.5, close: 10.2, volume: 1000 };
  const make = member => createCandidateChain({
    role: 'view', expectedDate: '2026-12-18', fetchers: {
      market: async () => ({ date: '2026-12-18', summary: 'm', index: 3000 }),
      pool: async () => ({ date: '2026-12-18', poolId: 'p1',
        members: [member] }),
      stock: async () => ({ code: '600000', date: '2026-12-18',
        bars: [bar] }),
      evidence: async () => ({ code: '600000', date: '2026-12-18',
        bars: [bar], basis: [{ rule: 'x', verdict: 'pass' }] }) } });
  const stale = await make({ code: '600000', date: '2020-01-01' })
    .run({ poolId: 'p1', code: '600000' });
  assert.equal(stale.status, 'not-in-pool');
  const ok = await make({ code: '600000', date: '2026-12-18' })
    .run({ poolId: 'p1', code: '600000' });
  assert.equal(ok.status, 'partial-ok');
});
