// 富途 OpenD 隔离适配器测试：全部为构造回包（用户未登录，未实测），
// 只验归一/缺失/串股/自算口径，不冒充真实回包验证。
import test from 'node:test';
import assert from 'node:assert/strict';
import {FUTU_LIMITS, parseFutuCode, parseFutuTime,
  normalizeFutuCapitalFlow, normalizeFutuCapitalDistribution,
  normalizeFutuQuote, calcFutuRiseSpeed, normalizeFutuOrderBook,
  normalizeFutuTickers, summarizeFutuTickers,
  normalizeFutuPlateStocks, normalizeFutuPlateBreadth,
  planFutuUsage} from '../public/nova/muse-source-futu.mjs';

const now = Date.parse('2026-12-21T10:05:00+08:00');

test('limits: 境内LV1/订阅100/快照60每30秒,400未判定', () => {
  assert.equal(FUTU_LIMITS.aShare.level, 'LV1');
  assert.equal(FUTU_LIMITS.aShare.international, 'unsupported');
  assert.equal(FUTU_LIMITS.subscriptionQuotaBase, 100);
  assert.equal(FUTU_LIMITS.snapshot.maxRequestsPer30s, 60);
  assert.equal(FUTU_LIMITS.snapshot.batchMaxVerified, false);
  assert.equal(FUTU_LIMITS.verifiedLive, false);
  assert.equal(parseFutuCode('SH.600000').key, 'sh600000');
  assert.equal(parseFutuCode('HK.00700'), null);
  assert.equal(parseFutuTime('2026-02-30 10:00:00'), null);
  assert.equal(parseFutuTime('2026-12-21 10:00:00.123').date, '2026-12-21');
});

test('capital flow: 主力四档归一+恒等式checks,无code须请求方给', () => {
  const row = {in_flow: 1000, main_in_flow: 600, super_in_flow: 400,
    big_in_flow: 200, mid_in_flow: 300, sml_in_flow: 100,
    capital_flow_item_time: '2026-12-21 10:00:00',
    last_valid_time: 'N/A'};
  const r = normalizeFutuCapitalFlow(row,
    {expectedCode: 'SH.600000', expectedDate: '2026-12-21'});
  assert.equal(r.status, 'ok'); assert.equal(r.mainNetYuan, 600);
  assert.equal(r.checks.mainEqSuperBig, true);
  assert.equal(r.checks.netEqFourTiers, true);
  assert.equal(r.lastValidAt, null); assert.equal(r.kind, 'vendor-calculated');
  assert.equal(normalizeFutuCapitalFlow(row).status, 'invalid');
  assert.equal(normalizeFutuCapitalFlow({...row, sml_in_flow: NaN},
    {expectedCode: 'SH.600000'}).status, 'missing');
  assert.equal(normalizeFutuCapitalFlow(row,
    {expectedCode: 'SH.600000', expectedDate: '2026-12-22'}).status, 'stale');
  const bad = normalizeFutuCapitalFlow({...row, main_in_flow: 999},
    {expectedCode: 'SH.600000'});
  assert.equal(bad.checks.mainEqSuperBig, false); // 不改值不如实
  assert.equal(bad.mainNetYuan, 999);
});

test('capital distribution: 四档流入流出,净额自算,负值invalid', () => {
  const row = {capital_in_super: 500, capital_out_super: 100,
    capital_in_big: 300, capital_out_big: 200, capital_in_mid: 100,
    capital_out_mid: 150, capital_in_small: 50, capital_out_small: 80,
    update_time: '2026-12-21 10:00:00'};
  const r = normalizeFutuCapitalDistribution(row,
    {expectedCode: 'SZ.000001', expectedDate: '2026-12-21'});
  assert.equal(r.status, 'ok'); assert.equal(r.mainNetYuan, 500);
  assert.equal(r.netYuan, 420); assert.equal(r.netKind, 'calculated');
  assert.equal(normalizeFutuCapitalDistribution(
    {...row, capital_in_big: -1}, {expectedCode: 'SZ.000001'}).status,
    'invalid');
  assert.equal(normalizeFutuCapitalDistribution(
    {...row, capital_out_small: 'N/A'}, {expectedCode: 'SZ.000001'}).status,
    'missing');
});

test('quote+涨速: 快照/报价两种时点,自算涨速,串股/未来invalid', () => {
  const mk = (price, time) => normalizeFutuQuote({code: 'SH.600000',
    last_price: price, prev_close_price: 10, open_price: 10,
    high_price: 11, low_price: 9.9, volume: 100000, turnover: 1050000,
    update_time: time}, {expectedCode: 'SH.600000',
    expectedDate: '2026-12-21', now});
  const a = mk(10.2, '2026-12-21 10:00:00');
  const b = mk(10.5, '2026-12-21 10:01:00');
  assert.equal(a.status, 'ok'); assert.ok(Math.abs(a.changePct - 2) < 1e-9);
  const s = calcFutuRiseSpeed(a, b);
  assert.equal(s.status, 'ok'); assert.equal(s.dtSec, 60);
  assert.ok(Math.abs(s.riseSpeedPctPerMin - 3) < 1e-9);
  assert.equal(calcFutuRiseSpeed(b, a).status, 'missing');
  const q = normalizeFutuQuote({code: 'SH.600000', data_date: '2026-12-21',
    data_time: '10:02:00.500', last_price: 10.6, prev_close_price: 10,
    open_price: 10, high_price: 11, low_price: 9.9, volume: 1, turnover: 10},
    {now});
  assert.equal(q.status, 'ok');
  assert.equal(normalizeFutuQuote({code: 'SZ.000001', last_price: 1,
    prev_close_price: 1, open_price: 1, high_price: 1, low_price: 1,
    volume: 0, turnover: 0, update_time: '2026-12-21 10:00:00'},
    {expectedCode: 'SH.600000', now}).status, 'invalid');
  assert.equal(mk(12, '2026-12-21 10:00:00').status, 'invalid'); // 价>高
  assert.equal(mk(10.2, '2026-12-21 11:00:00').status, 'invalid'); // 未来
});

test('order book: 5档量股转手,交叉/超5档invalid,缺时点missing', () => {
  const row = {code: 'SH.600000',
    svr_recv_time_bid: '2026-12-21 10:00:00.100',
    svr_recv_time_ask: '2026-12-21 10:00:00.200',
    Bid: [[10.49, 10000, 3, {}], [10.48, 20000, 5, {}]],
    Ask: [[10.50, 5000, 2, {}], [10.51, 8000, 4, {}]]};
  const r = normalizeFutuOrderBook(row, {now});
  assert.equal(r.status, 'ok'); assert.equal(r.bids[0].volHands, 100);
  assert.equal(r.volUnit, 'shares');
  assert.equal(normalizeFutuOrderBook({...row,
    Ask: [[10.49, 1, 1, {}]]}, {now}).status, 'invalid');
  assert.equal(normalizeFutuOrderBook({...row,
    Bid: Array.from({length: 6}, (_, i) => [10.49 - i * 0.01, 100, 1, {}])},
    {now}).status, 'invalid');
  assert.equal(normalizeFutuOrderBook({...row, svr_recv_time_bid: 'N/A'},
    {now}).status, 'missing');
});

test('tickers: 逐笔归一+大单自算,重复序号/串股invalid,无阈值不判定', () => {
  const rows = [
    {code: 'SH.600000', sequence: 2, time: '2026-12-21 10:00:03',
     price: 10.5, volume: 1000, turnover: 10500,
     ticker_direction: 'SELL', type: 'NORMAL'},
    {code: 'SH.600000', sequence: 1, time: '2026-12-21 10:00:01',
     price: 10.5, volume: 10000, turnover: 105000,
     ticker_direction: 'BUY', type: 'NORMAL'}];
  const r = normalizeFutuTickers(rows, {expectedCode: 'SH.600000'});
  assert.equal(r.status, 'ok'); assert.equal(r.ticks[0].sequence, '1');
  const s = summarizeFutuTickers(r.ticks, {largeTurnoverYuan: 100000});
  assert.equal(s.netTurnoverYuan, 94500);
  assert.equal(s.largeNetYuan, 105000);
  assert.equal(summarizeFutuTickers(r.ticks).largeNetYuan, null);
  assert.equal(normalizeFutuTickers([rows[0], rows[0]],
    {expectedCode: 'SH.600000'}).status, 'invalid');
  assert.equal(normalizeFutuTickers(rows,
    {expectedCode: 'SZ.000001'}).status, 'invalid');
});

test('plate: 成分归一+板块宽度自算,非板块missing', () => {
  const m = normalizeFutuPlateStocks([
    {code: 'SH.600000', stock_name: '浦发银行'},
    {code: 'SZ.000001', stock_name: '平安银行'}], {plateCode: 'SH.LIST0001'});
  assert.equal(m.status, 'ok'); assert.equal(m.count, 2);
  assert.equal(normalizeFutuPlateStocks([
    {code: 'SH.600000'}, {code: 'SH.600000'}]).status, 'invalid');
  const b = normalizeFutuPlateBreadth({plate_valid: true, code: 'SH.LIST0001',
    plate_raise_count: 30, plate_fall_count: 10, plate_equal_count: 10,
    last_price: 102, prev_close_price: 100,
    update_time: '2026-12-21 10:00:00'});
  assert.equal(b.status, 'ok'); assert.equal(b.breadth, 0.6);
  assert.equal(normalizeFutuPlateBreadth({plate_valid: false}).status,
    'missing');
});

test('plan: 订阅额度100三类型只够33股,快照全市场分批限频', () => {
  const p = planFutuUsage({stockCount: 50,
    subTypes: ['QUOTE', 'TICKER', 'ORDER_BOOK']});
  assert.equal(p.subCost, 150); assert.equal(p.subWithinQuota, false);
  assert.equal(p.maxStocksByQuota, 33);
  const all = planFutuUsage({stockCount: 5500, subTypes: ['QUOTE'],
    snapshotIntervalSec: 10});
  assert.equal(all.snapshotBatches, 14); // ceil(5500/400)
  assert.equal(all.snapshotWithinLimit, true); // 14*3=42<=60
  assert.equal(planFutuUsage({stockCount: 5500,
    snapshotIntervalSec: 5}).snapshotWithinLimit, false); // 84>60
  assert.equal(planFutuUsage({stockCount: 0}).status, 'invalid');
});
