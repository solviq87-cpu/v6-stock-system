// 离线测试：fixture 均为 2026-12-19 实测回包原文（2026-12-18 收盘快照）节选。
// LIVE=1 时额外跑 3 个小量公开请求（批量报价含北交所/板块、北交所分时、沪市 m1）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCode, parseQuotesText, chunk, fetchQuotesBatch,
         parseMkline, parseMinuteQuery, derivedSurgePct, derivedAnomalyScan,
         CAPABILITIES } from '../public/nova/muse-source-tencent-extra.mjs';

const QUOTES = [
 'v_sh600519="1~XD贵州茅~600519~1516.44~1486.40~1490.00~33470~18639~14831~1516.44~1~1516.42~7~1516.27~1~1516.01~2~1516.00~4~1517.34~7~1518.00~39~1518.11~1~1519.00~2~1519.10~3~~20261218161453~30.04~2.02~1522.00~1486.60~1516.44/33470/5044425977~33470~504443~0.27~23.07~~1522.00~1486.60~2.38~18956.74~18956.74~7.92~1635.04~1337.76~1.01~-37~1507.15~22.05~23.03~~~-0.10~504442.5977~197.1372~13~   A~GP-A~14.57~0.00~3.54~30.29~26.74~1533.13~1125.41~1.95~3.86~22.16~1250081601~1250081601~-55.22~12.53~1250081601~~~12.05~-0.22~~CNY~0~__RD__F__N~1519.19~-3~";',
 'v_bj835185="62~贝特瑞~835185~45.91~45.91~45.91~0~0~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~0.00~0~~20261218090000~0.00~0.00~0.00~0.00~45.91/0/0~0~0.00~0.00~72.04~C~0.00~0.00~0.00~509.22~517.56~4.04~-1~-1~0.00~0~0.00~63.51~59.14~~~~~0.0000~0.0000~0~ ~GP~140.52~140.52~0.00~5.56~2.74~~~140.52~140.52~140.52~1109172997~1127338649~~140.52~1109172997~~~140.52~0.00~~CNY~9~~0.00~0";',
 'v_pt01801081="2~半导体~01801081~7516.33~7523.03~7629.32~30705000.0000~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~~20261218150223~-6.70~-0.09~7753.32~7436.69~~30705000.0000~18096648.0000~3.27~44.54~~7753.32~7436.69~4.21~66312.4~117989.81~5.78~-1~-1~1.0~8.14~0.52~10.99~-0.74~-21.95~15072.12~6239.93~5.85~BK-HY-2~0.13~-23.79~12.32~94036821871.0";',
].join('\n');

test('normalizeCode: 北交所新/旧号段与显式前缀', () => {
  assert.equal(normalizeCode('920002').code, 'bj920002');
  assert.equal(normalizeCode('899050').code, 'bj899050');
  assert.equal(normalizeCode('835185').legacyBse, true);
  assert.equal(normalizeCode('sh000001').code, 'sh000001'); // 指数/股票同号靠显式前缀消歧
  assert.equal(normalizeCode('000001').code, 'sz000001');
  assert.equal(normalizeCode('pt01801081').market, 'pt');
});

test('parseQuotesText: 报价/五档/主力proxy/板块/僵尸行', () => {
  const m = parseQuotesText(QUOTES);
  const q = m.get('sh600519');
  assert.equal(q.price, 1516.44); assert.equal(q.quoteTime, '20261218161453');
  assert.equal(q.bids[0].price, 1516.44); assert.equal(q.asks[4].price, 1519.10);
  assert.ok(Math.abs(q.proxy.activeBuyRatio - 18639 / 33470) < 1e-9);
  assert.equal(q.proxy.kind, 'proxy-not-main-force-net-inflow');
  assert.equal(q.stale, false);
  assert.equal(m.get('bj835185').stale, true); // 旧北交所僵尸行必须剔除
  const pt = m.get('pt01801081');
  assert.equal(pt.kind, 'plate'); assert.equal(pt.name, '半导体');
  assert.equal(pt.changePct, -0.09); assert.ok(pt.raw.includes('BK-HY-2'));
});

test('fetchQuotesBatch: 分片/missing 差集/空片熔断计数', async () => {
  const fake = async (url) => ({ text: async () =>
    url.includes('sh600519') ? QUOTES.split('\n')[0] + '\n' : '' }); // 第二片空=疑似限频
  const r = await fetchQuotesBatch(['sh600519', 'sz000001', 'bj920002'],
    { shardSize: 1, concurrency: 1, intervalMs: 0, fetchImpl: fake });
  assert.equal(r.requests, 3); assert.equal(r.emptyShards, 2);
  assert.deepEqual(r.missing.sort(), ['bj920002', 'sz000001']); // 整行缺席靠差集
  assert.equal(chunk(Array(5582), 200).length, 28); // 全市场分片数
});

test('parseMkline: 无成交额/换手基点/北交所空', () => {
  const j = { data: { sh600519: { m1: [['202612181500', '1520.98', '1516.44', '1520.98', '1516.44', '2283.00', {}, '1.83']] },
                      bj920002: { m1: [] } } };
  const r = parseMkline(j, 'sh600519', 'm1');
  assert.equal(r.bars[0].amount, null); assert.equal(r.bars[0].turnoverBp, 1.83);
  assert.equal(parseMkline(j, 'bj920002', 'm1').empty, true);
});

test('parseMinuteQuery: 北交所无累计额不填零', () => {
  const bj = parseMinuteQuery({ data: { bj920002: { data: { date: '20261218', data: ['0930 46.12 59'] } } } }, 'bj920002');
  assert.equal(bj.date, '20261218'); assert.equal(bj.points[0].cumAmountYuan, null);
  const sh = parseMinuteQuery({ data: { sh600519: { data: { data: ['0930 1490.00 358 53342000.00'] } } } }, 'sh600519');
  assert.equal(sh.points[0].cumAmountYuan, 53342000);
});

test('derived: 涨速与异动均为派生并带时点', () => {
  const bars = Array.from({ length: 6 }, (_, i) =>
    ({ tsLabel: '20261218145' + i, close: 100 + i }));
  const s = derivedSurgePct(bars, 5);
  assert.ok(Math.abs(s.pct - 5) < 1e-9); assert.equal(s.kind, 'derived-from-m1');
  const prev = new Map([['sh600519', { price: 100, quoteTime: 't1' }]]);
  const cur = new Map([['sh600519', { price: 103, quoteTime: 't2' }]]);
  const hits = derivedAnomalyScan(prev, cur);
  assert.equal(hits.length, 1); assert.equal(hits[0].kind, 'derived-snapshot-diff');
});

test('CAPABILITIES: 证伪项不冒充', () => {
  assert.match(CAPABILITIES.fundFlowFF, /falsified/);
  assert.match(CAPABILITIES.bseMinuteKline, /falsified/);
  assert.equal(CAPABILITIES.plateRank, 'unverified');
});

test('LIVE 小量公开请求', { skip: !process.env.LIVE }, async () => {
  const r = await fetchQuotesBatch(['sh600519', 'bj920002', 'bj899050', 'pt01801081', 'ff_sh600519'.slice(3)],
    { shardSize: 200, intervalMs: 0 });
  assert.ok(r.quotes.get('bj920002')?.price > 0);
  assert.equal(r.quotes.get('pt01801081')?.kind, 'plate');
  const res = await fetch('https://ifzq.gtimg.cn/appstock/app/kline/mkline?param=bj920002,m1,,5',
    { headers: { Referer: 'https://gu.qq.com/' } });
  assert.equal(parseMkline(await res.json(), 'bj920002', 'm1').empty, true); // 北交所分钟K为空
});
