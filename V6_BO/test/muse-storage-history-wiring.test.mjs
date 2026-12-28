// 16下一波：storage-snapshot 接历史K线（KlineCache）与供数
// 日级缓存（createMarketSupply）实际调用 + 物化缓存失效。
import test from 'node:test';
import assert from 'node:assert/strict';
import {ColumnarHistoryStore, MaterializedCache}
  from '../public/nova/muse-storage-snapshot.mjs';
import {KlineCache} from '../public/nova/muse-market-scheduling.mjs';
import {createMarketSupply} from '../public/nova/muse-source-supply.mjs';
import {validateKlineBars} from '../public/nova/muse-kline-business.mjs';
import {payloadRejection} from '../public/nova/muse-wiring-state.mjs';

const bar = (code, date, close, extra = {}) => ({code, date, open: close,
  high: close * 1.01, low: close * 0.99, close, volume: 100000, ...extra});
const kbar = (date, close, extra = {}) => ({code: '600000', scale: 240,
  time: date, barEnd: `${date} 15:00:00`, open: close, high: close * 1.01,
  low: close * 0.99, close, volumeShares: 100000, volumeHands: 1000,
  barState: 'closed', source: 'sina-kline', kind: 'native',
  adjust: 'sina-unverified', ...extra});

test('精确形状快速路径钉死：真源接受精确bar，额外拒绝键整批invalid', async () => {
  assert.equal(payloadRejection(bar('600000', '2026-12-18', 10.41)), null);
  const s = new ColumnarHistoryStore();
  assert.equal((await s.append('2026-12-18',
    [bar('600000', '2026-12-18', 10.41, {ok: false})])).status, 'invalid');
  assert.equal(s.queryDate('2026-12-18').status, 'missing');
});

test('appendBars跨日分组、单日冲突partial、queryDate截面、version变化', async () => {
  const s = new ColumnarHistoryStore();
  const v0 = s.version();
  const r = await s.appendBars([bar('600000', '2026-12-17', 10.2),
    bar('600000', '2026-12-18', 10.41), bar('000001', '2026-12-18', 11.7)]);
  assert.deepEqual([r.status, r.added], ['ok', 3]);
  assert.notEqual(s.version(), v0);
  const sec = s.queryDate('2026-12-18', {columns: ['code', 'close']});
  assert.equal(sec.rows.length, 2);
  assert.deepEqual(sec.rows[0], {date: '2026-12-18', code: '600000', close: 10.41});
  const conflict = await s.appendBars([bar('600000', '2026-12-18', 99),
    bar('600000', '2026-12-16', 10)]);
  assert.equal(conflict.status, 'partial'); // 冲突日拒、其他日入
  assert.equal(s.query({code: '600000', from: '2026-12-16',
    to: '2026-12-16'}).status, 'ok');
  assert.equal(s.query({code: '600000', from: '2026-12-18',
    to: '2026-12-18', columns: ['close']}).rows[0].close, 10.41);
});

test('物化缓存LRU有界淘汰，trusted默认仍查真源', () => {
  const c = new MaterializedCache({maxEntries: 2});
  c.put('d', 'v1', {a: 1}, {x: 1}, 1000);
  c.put('d', 'v1', {a: 2}, {x: 2}, 1000);
  c.get('d', 'v1', {a: 1}, {nowMs: 2000});
  c.put('d', 'v1', {a: 3}, {x: 3}, 1000);
  assert.equal(c.size, 2);
  assert.equal(c.get('d', 'v1', {a: 2}, {nowMs: 2000}).status, 'missing');
  assert.equal(c.put('d', 'v1', {a: 9}, {ok: false}, 1000).status, 'rejected');
});

test('KlineCache日K闭合根入历史库读回过正式校验，forming转闭合补入', async () => {
  const cache = new KlineCache();
  const m1 = cache.merge('600000', 240,
    [kbar('2026-12-17', 10.2), kbar('2026-12-18', 10.41)],
    {now: '2026-12-19 10:00:00'});
  assert.equal(m1.history.queued, 2);
  await cache.flushHistory();
  const hist = cache.historyBars('600000', '2026-12-17', '2026-12-18');
  assert.equal(hist.status, 'ok');
  assert.equal(validateKlineBars(hist.bars, '600000', 240,
    '2026-12-19 10:00:00').status, 'ok');
  // forming 不入库，转闭合（同值）补入
  cache.merge('600000', 240,
    [kbar('2026-12-19', 10.5, {barState: 'forming'})],
    {now: '2026-12-19 10:00:00'});
  await cache.flushHistory();
  assert.equal(cache.historyBars('600000', '2026-12-19', '2026-12-19').status,
    'missing');
  cache.merge('600000', 240, [kbar('2026-12-19', 10.5)],
    {now: '2026-12-19 15:01:00'});
  await cache.flushHistory();
  assert.equal(cache.historyBars('600000', '2026-12-19', '2026-12-19').status,
    'ok');
  // 非 sina-kline 来源不入库、如实计数
  const m2 = cache.merge('000001', 240,
    [{...kbar('2026-12-18', 11.7), code: '000001', source: 'other'}],
    {now: '2026-12-19 10:00:00'});
  assert.deepEqual([m2.history.queued, m2.history.skippedSource], [0, 1]);
  assert.equal(cache.historyPartitions().length, 3);
});

test('KlineCache计划物化缓存命中，merge后数据版本失效不借旧计划', () => {
  const cache = new KlineCache();
  const args = [['600000', '000001'], {now: '2026-12-19 10:41'}];
  const first = cache.plan(...args);
  const second = cache.plan(...args);
  assert.equal(second.cacheHit, true);
  assert.deepEqual(second.plan, first.plan);
  cache.merge('600000', 240, [kbar('2026-12-18', 10.41)],
    {now: '2026-12-19 10:41:00'});
  const third = cache.plan(...args);
  assert.notEqual(third.cacheHit, true);
});

const NOW = Date.parse('2026-12-19T10:00:00+08:00');
const textRes = text => ({ok: true, status: 200,
  headers: {get: () => null}, text: async () => text,
  json: async () => JSON.parse(text)});
const jsonRes = obj => textRes(JSON.stringify(obj));

test('供数日级缓存：历史主力同日命中不重取，当日不缓存，日级序列命中不烧额度', async () => {
  const calls = [];
  const fetchImpl = async url => {
    const u = String(url); calls.push(u);
    if (u.includes('MoneyFlow')) {
      return textRes(JSON.stringify([
        {opendate: '2026-12-19', trade: '10.50', netamount: '1000000',
         ratioamount: '0.01', r0_net: '600000', r0_ratio: '0.006'},
        {opendate: '2026-12-18', trade: '10.41', netamount: '25520048',
         ratioamount: '0.0494', r0_net: '20000000', r0_ratio: '0.0387'}]));
    }
    if (u.includes('api.ashareapi.com/v1/quote')) return jsonRes({ok: true,
      source: 'multi', data: [{date: '2026-12-18', open: 10, last: 10.41,
        high: 10.5, low: 9.9, volume: 10000, amount: 104100000,
        turnover: 0.08}]});
    throw new Error(`unexpected:${u}`);
  };
  const s = createMarketSupply({fetchImpl, now: () => NOW,
    sleep: async () => {}});
  const a = await s.mainForceSinaDaily({code: '600000', market: 'sh',
    targetDay: '2026-12-18'});
  const b = await s.mainForceSinaDaily({code: '600000', market: 'sh',
    targetDay: '2026-12-18'});
  assert.equal(a.mainNet, 25520048);
  assert.equal(b.cached, true);
  assert.equal(calls.filter(u => u.includes('MoneyFlow')).length, 1);
  // 当日目标日不缓存：两次真取
  await s.mainForceSinaDaily({code: '600000', market: 'sh',
    targetDay: '2026-12-19'});
  await s.mainForceSinaDaily({code: '600000', market: 'sh',
    targetDay: '2026-12-19'});
  assert.equal(calls.filter(u => u.includes('MoneyFlow')).length, 3);
  const d1 = await s.dailyAshare({code: '600000', market: 'sh'});
  const d2 = await s.dailyAshare({code: '600000', market: 'sh'});
  assert.equal(d1.granularity, 'daily');
  assert.equal(d2.cached, true);
  assert.equal(calls.filter(u => u.includes('ashareapi')).length, 1);
  assert.ok(s.materializedCacheSize() >= 2);
});
