// 样本取自 2026-12-19 实测公开请求（2026-12-18 收盘后快照），小量请求未绕限制。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuoteText, normalizeNodeRow, detectSortFallback, parseIndustryText,
         inferSectorAsOf, normalizeMoneyFlowSnapshot, normalizeMoneyFlowDaily,
         derivedRiseSpeedPct, chunkCodes, assertSupportedSort, buildNodeUrl,
         toSinaSymbol, SINA_META } from '../public/nova/muse-source-sina-extra.mjs';

const QUOTE = [
  'var hq_str_sh600519="XD贵州茅,1490.000,1486.400,1516.440,1522.000,1486.600,1516.440,1517.340,3347004,5044425977.000,117,1516.440,700,1516.420,100,1516.270,200,1516.010,400,1516.000,700,1517.340,3900,1518.000,100,1518.110,200,1519.000,300,1519.100,2026-12-18,15:34:58,00,D|1300|1971372.00";',
  'var hq_str_sh600001="";',
  'var hq_str_sh600599="退市熊猫,0.000,0.430,0.430,0.000,0.000,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2026-12-18,15:00:00,00,";',
].join('\n');

test('quote: 五档量为股、日期时刻、空串不填零、停牌价null', () => {
  const [m, empty, delisted] = parseQuoteText(QUOTE);
  assert.equal(m.price, 1516.44); assert.equal(m.volumeShares, 3347004);
  assert.equal(m.bids[0].volumeShares, 117); assert.equal(m.bids[0].price, 1516.44);
  assert.equal(m.asks[4].price, 1519.1); assert.equal(m.date, '2026-12-18');
  assert.equal(empty.price, null); assert.deepEqual(empty.missing, ['payload']);
  assert.equal(delisted.suspendedOrDelisted, true); assert.equal(delisted.price, null);
  assert.equal(delisted.prevClose, 0.43);
});

test('batch: chunk自设500非官方上限；代码归一含bj', () => {
  assert.equal(SINA_META.quoteBatchProvenAtLeast, 600);
  assert.equal(SINA_META.quoteBatchOfficialLimit, null);
  const { chunks, invalid, chunkSizeIsOfficialLimit } =
    chunkCodes(['600519.SH', 'sz000001', '920097.BJ', 'bad'], 2);
  assert.deepEqual(chunks, [['sh600519', 'sz000001'], ['bj920097']]);
  assert.deepEqual(invalid, ['bad']); assert.equal(chunkSizeIsOfficialLimit, false);
  assert.equal(toSinaSymbol('300750'), 'sz300750');
});

const NODE = { symbol: 'sz300308', code: '300308', name: '中际旭创', trade: '452.000',
  pricechange: -5.99, changepercent: -1.308, buy: '452.000', sell: '452.010',
  settlement: '457.990', open: '467.980', high: '471.000', low: '448.430',
  volume: 35828358, amount: 16467075100, ticktime: '16:29:00', per: 46.122, pb: 5.615,
  mktcap: 52985997.3256, nmc: 49913634.088, turnoverratio: 3.24449 };

test('node: 万元->元、百分点、无日期不拼asOf、涨速量比null不填零', () => {
  const r = normalizeNodeRow(NODE);
  assert.equal(r.marketCapYuan, 529859973256);
  assert.equal(r.changePct, -1.308); assert.equal(r.turnoverPct, 3.24449);
  assert.equal(r.asOf, null); assert.ok(r.missing.includes('date'));
  assert.equal(r.riseSpeedPct, null); assert.equal(r.volumeRatio, null);
  const dated = normalizeNodeRow(NODE, { tradeDate: '2026-12-18' });
  assert.equal(dated.asOf, '2026-12-18T16:29:00+08:00'); assert.equal(dated.asOfDateInferred, true);
});

test('榜单: num封顶100；涨速/量比sort抛错；静默回退可检出', () => {
  assert.ok(buildNodeUrl({ num: 500, sort: 'changepercent' }).includes('num=100'));
  assert.throws(() => assertSupportedSort('speed'), /静默回退/);
  assert.throws(() => assertSupportedSort('volumeratio'), /静默回退/);
  const fallbackRows = [{ symbol: 'bj920000' }, { symbol: 'bj920001' }]; // 实测 speed 回退样本
  assert.equal(detectSortFallback(fallbackRows, 'speed', 0).fallbackSuspected, true);
  const okRows = [{ changepercent: 22.239 }, { changepercent: 20.175 }];
  assert.equal(detectSortFallback(okRows, 'changepercent', 0).fallbackSuspected, false);
});

const HY = 'var S_Finance_bankuai_sinaindustry = {"new_blhy":"new_blhy,玻璃行业,19,12.802105263158,-0.020526315789474,-0.16007880802857,297110230,4753638232,sz002571,3.397,10.350,0.340,德力股份"};';

test('板块: 行业聚合无时点；成分ticktime推断标inferred+盘后戳', () => {
  const [hy] = parseIndustryText(HY);
  assert.equal(hy.constituentCount, 19); assert.equal(hy.leader.symbol, 'sz002571');
  assert.equal(hy.asOf, null); assert.deepEqual(hy.missing, ['date', 'time']);
  const s = inferSectorAsOf([{ ticktime: '15:00:01' }, { ticktime: '16:29:30' }]);
  assert.equal(s.asOf, null); assert.equal(s.maxTickTime, '16:29:30');
  assert.equal(s.inferred, true); assert.equal(s.afterHoursStamp, true);
  assert.equal(inferSectorAsOf([{ ticktime: '14:59:00' }], { tradeDate: '2026-12-18' }).asOf,
    '2026-12-18T14:59:00+08:00');
});

const MF = { r0_in: '1947467763.5100', r0_out: '1137535435.3200', r0: '3599744074.0300',
  r1_in: '378622155.4600', r1_out: '415048213.2000', r1: '980459191.5800',
  r2_in: '38982302.0000', r2_out: '51637632.0000', r2: '118146802.9500',
  r3_in: '0.0000', r3_out: '0.0000', r3: '0.0000', curr_capital: '125008',
  name: 'XD贵州茅', trade: '1520.9800', changeratio: '0.0232643', volume: '3118721.0000',
  turnover: '24.9481', r0x_ratio: '82.3143', netamount: '760850940.4500' };

test('moneyflow快照: 无时点、changeratio小数->百分点、净额勾稽、滞后检出', () => {
  const quote = parseQuoteText(QUOTE)[0];
  const r = normalizeMoneyFlowSnapshot(MF, { quote });
  assert.equal(r.asOf, null); assert.equal(r.granularity, 'snapshot-unknown-time');
  assert.ok(Math.abs(r.changePct - 2.32643) < 1e-9);
  assert.equal(r.netCheckOk, true); // netamount = r0+r1+r2 净额
  assert.equal(r.floatShares, 1250080000);
  assert.equal(r.turnoverUnit, null);
  assert.equal(r.staleSuspected, true); // 1520.98/3118721 vs 报价 1516.44/3347004
  assert.equal(SINA_META.minuteMoneyFlow, false);
  assert.equal(normalizeMoneyFlowSnapshot({ __ERROR: 3, __ERRORMSG: 'Service not found' }).error,
    'Service not found');
});

test('moneyflow日级: 截取limit、日期保留；派生涨速标derived', () => {
  const rows = [{ opendate: '2026-12-18', trade: '1520.9800', changeratio: '0.0232643',
    netamount: '760850940.4500', ratioamount: '0.161944', r0_net: '809932328.1900',
    r0x_ratio: '82.3143', turnover: '24.9481' },
    { opendate: '2026-12-17', trade: '1512.0000', changeratio: '-0.0013342', netamount: '30936209.9000' }];
  const d = normalizeMoneyFlowDaily(rows, { limit: 1 });
  assert.equal(d.length, 1); assert.equal(d[0].date, '2026-12-18');
  assert.equal(d[0].granularity, 'daily'); assert.equal(d[0].tierNetYuan.r0, 809932328.19);
  const s = derivedRiseSpeedPct(100, 101);
  assert.equal(s.riseSpeedPct, 1); assert.equal(s.derived, true);
  assert.equal(derivedRiseSpeedPct(0, 101).riseSpeedPct, null);
  assert.equal(SINA_META.abnormalFeed, false);
});
