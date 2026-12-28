// muse-real-batch-a 测试：样本为 2026-12-18 真实回包录制行
// （2026-12-19 周六抓取），只验解析/映射契约，不冒充实时。
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { parseSinaQuotes, parseTencentQuotes, quoteObservation,
  buildRouteTable, parseLedgerIds, TRADE_DAY }
  from '../public/nova/muse-real-batch-a.mjs';

const sina = 'var hq_str_sh600000="浦发银行,10.500,10.510,10.410,' +
  '10.570,10.360,10.400,10.410,49476486,516867852.000,' +
  '141400,10.400,80500,10.390,92400,10.380,171500,10.370,' +
  '276100,10.360,261848,10.410,93600,10.420,73400,10.430,' +
  '223900,10.440,137500,10.450,2026-12-18,15:34:58,00";';
const [q] = parseSinaQuotes(sina);
assert.equal(q.name, '浦发银行');
assert.equal(q.price, 10.41);
assert.equal(q.volume, 49476486); // 股
assert.equal(q.amount, 516867852); // 元
assert.equal(q.bid5.length, 5);
assert.equal(q.ask5[0].price, 10.41);
assert.equal(q.date, TRADE_DAY);

const obs = quoteObservation(q);
assert.equal(obs.key, '600000');
assert.equal(obs.priceType, 'close');
assert.equal(obs.volumeUnit, 'shares');
assert.equal(obs.amountUnit, 'CNY');
assert.equal(obs.tradeDay, TRADE_DAY);
assert.equal(obs.date, TRADE_DAY);
assert.ok(Number.isFinite(obs.at));

// 腾讯量为手、额为万，解析保留原始单位字段不混算
const [t] = parseTencentQuotes('v_sh600000="1~浦发银行~600000~10.41~' +
  '10.51~10.50~494765~265285~229480~10.40~1414~10.39~805~10.38~924~' +
  '10.37~1715~10.36~2761~10.41~2618~10.42~936~10.43~734~10.44~2239~' +
  '10.45~1375~~20261218161449~-0.10~-0.95~10.57~10.36~' +
  '10.41/494765/516867852~494765~51687~0.15~6.70";');
assert.equal(t.price, 10.41);
assert.equal(t.volumeLots, 494765);
assert.equal(t.amountWan, 51687);

// K线成交额：仅末行真实 reported，其余 null 不填零不估算
const table = buildRouteTable({
  quotes: [q], indexSymbols: [], klineCode: '600000',
  dayK: [
    { day: '2026-12-17', open: '10.350', high: '10.590',
      low: '10.300', close: '10.510', volume: '58511701' },
    { day: '2026-12-18', open: '10.500', high: '10.570',
      low: '10.360', close: '10.410', volume: '49476486' }],
  ztPool: [{ c: '002045', n: '国光电器', p: 13460, zdp: 9.967,
    amount: 916563536, hs: 12.12, lbc: 3, fbt: 92500, zbc: 0,
    hybk: '消费电子' }],
  zbPool: [] });
const rows = table['/api/kline'].rows;
assert.equal(rows[0].amount, null);
assert.equal(rows[1].amount, 516867852);
assert.equal(rows[1].amountMethod, 'reported');
assert.equal(table['/api/shortline'].candidates[0].price, 13.46);
assert.equal(table['/api/state'].opportunityRadar.items[0].type,
  'limit-up');
assert.ok(!('totalScanned' in table['/api/v6/matches']),
  '后端扫描真值不臆造');

// 台账解析唯一 326
const md = readFileSync(new URL(
  '../../docs/validation/fayo-326-central-ledger-20261219.md',
  import.meta.url), 'utf8');
assert.equal(parseLedgerIds(md).length, 326);

console.log('muse-real-batch-a: all tests passed');

// 判定真源：拒绝信封报价行不进路由表
const badTable = buildRouteTable({
  quotes: [{ ...q, symbol: 'sh600000', ok: false }],
  indexSymbols: [], klineCode: '600000', dayK: [],
  ztPool: [], zbPool: [] });
assert.equal(badTable['/api/quant-picks'].count, 0);
