// 交易所官方公开数据适配器离线测试: 回包形态取自 2026-12-19
// 周末低频探活实测(数值已替换为样本), 盘中延迟未验收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSseSnap, parseSzseHistory, parseSzseStockListMeta,
  parseCninfoAnnouncements, parseCsindexPerf, limitRatio,
  calcLimitPrices, fetchExchange, EXCHANGE_LIMITS }
  from '../public/nova/muse-source-exchange.mjs';

const NOW = Date.parse('2026-12-19T19:32:00+08:00');
const sseSnap = { code: '600519', date: 20261218, time: 162906,
  snap: ['XD贵州茅', 1486.4, 1490, 1522, 1486.6, 1516.44, 30.04, 2.02,
    3347004, 5044425977, 0, 0, 0,
    [[1516.44, 117], [1516.42, 700]], [[1517.34, 700], [1518, 3900]]] };

test('上交所snap: 位置字段/五档/时点,周末旧值stale不冒充实时', () => {
  const r = parseSseSnap(sseSnap, { expectedCode: '600519', now: NOW,
    maxAgeMs: 15000 });
  assert.equal(r.status, 'stale');
  assert.equal(r.row.prevClose, 1486.4); assert.equal(r.row.last, 1516.44);
  assert.equal(r.row.bids[0].price, 1516.44);
  assert.equal(r.row.kind, 'exchange-webpage-snapshot');
  assert.equal(parseSseSnap(sseSnap, { expectedCode: '000001', now: NOW })
    .status, 'invalid'); // 串股
  assert.equal(parseSseSnap({ ...sseSnap, date: null }, { now: NOW })
    .status, 'undetermined'); // 无时点未判定
});

test('深交所历史日K: 开收低高顺序校验,串股invalid', () => {
  const p = { code: '0', data: { code: '000001', name: '平安银行',
    picupdata: [['2026-12-18', '11.00', '11.10', '10.90', '11.20',
      '0.10', '0.91', 1000, 1100000]] } };
  const r = parseSzseHistory(p, { expectedCode: '000001' });
  assert.equal(r.status, 'ok'); assert.equal(r.rows[0].close, 11.1);
  assert.equal(r.rows[0].low, 10.9); assert.equal(r.rows[0].high, 11.2);
  assert.equal(parseSzseHistory(p, { expectedCode: '600519' }).status,
    'invalid');
});

test('深交所A股列表元数据: 名册计数与日期', () => {
  const r = parseSzseStockListMeta([{ metadata: { catalogid: '1110',
    subname: '2026-12-18 ', recordcount: 2905, pagecount: 146,
    pagesize: 20 } }]);
  assert.equal(r.status, 'ok'); assert.equal(r.recordCount, 2905);
  assert.equal(r.asOf, '2026-12-18');
});

test('巨潮公告: 停牌仅线索标记,不做停牌状态断言', () => {
  const r = parseCninfoAnnouncements({ totalAnnouncement: 1,
    announcements: [{ secCode: '301073', secName: '示例',
      announcementId: '1', announcementTitle: '关于筹划事项暨<em>停牌</em>的公告',
      adjunctUrl: 'finalpage/2026-12-19/1.PDF',
      announcementTime: 1797609600000 }] });
  assert.equal(r.status, 'ok'); assert.equal(r.rows[0].suspensionClue, true);
  assert.match(r.rows[0].title, /停牌/); assert.ok(!r.rows[0].title.includes('<em>'));
});

test('中证指数日行情: 字段原样,串指数invalid', () => {
  const p = { code: '200', data: [{ tradeDate: '20261218',
    indexCode: '000300', open: 4008.44, high: 4018.04, low: 3974.1,
    close: 3990.7, change: -1.85, changePct: -0.05,
    tradingVol: 1.39700159e10, tradingValue: 3656.53, consNumber: 300,
    peg: 13.17 }] };
  const r = parseCsindexPerf(p, { expectedCode: '000300' });
  assert.equal(r.status, 'ok'); assert.equal(r.rows[0].close, 3990.7);
  assert.equal(parseCsindexPerf(p, { expectedCode: '000001' }).status,
    'invalid');
});

test('涨跌幅比例: 主板10/双创20/北交30,特殊情形未判定', () => {
  const d = '2026-12-19';
  assert.equal(limitRatio({ board: 'sse-main', tradeDate: d }), 0.1);
  assert.equal(limitRatio({ board: 'chinext', tradeDate: d }), 0.2);
  assert.equal(limitRatio({ board: 'bse', tradeDate: d }), 0.3);
  assert.equal(limitRatio({ board: 'sse-main', tradeDate: d,
    special: 'ipo-first5' }), null);
  assert.deepEqual(calcLimitPrices(10, 0.1),
    { up: 11, down: 9, kind: 'self-calculated' });
  assert.equal(calcLimitPrices(null, 0.1).up, null); // 不填零
});

test('fetch白名单+本地限频: 未知kind不发,同主机2秒内拒绝', async () => {
  let calls = 0;
  const fake = async () => { calls++;
    return { ok: true, status: 200, text: async () => '{}' }; };
  assert.equal((await fetchExchange('bse-quote', { code: '920001' },
    { fetchImpl: fake, now: NOW })).status, 'undetermined');
  assert.equal(calls, 0); // 北交所不绕反爬,无抓取器
  assert.equal((await fetchExchange('sse-snap', { code: '600519' },
    { fetchImpl: fake, now: NOW })).status, 'ok');
  assert.equal((await fetchExchange('sse-snap', { code: '600519' },
    { fetchImpl: fake, now: NOW + 1000 })).status, 'undetermined');
  assert.equal(calls, 1);
  assert.equal(EXCHANGE_LIMITS.intradayPrimary, false);
  assert.equal(EXCHANGE_LIMITS.officialRateLimit, null);
});
