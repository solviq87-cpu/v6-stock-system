import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { replayPaperHistory } from '../public/nova/muse-distill15-backtest-risk.mjs';

// 真实样本为唯一行情来源：batch71 双源 2026-12-16/17/18 日K
// （腾讯 [date,open,close,high,low,volumeHands] + 新浪量股数），
// 测试不抄价格数字、不补K；账户初始现金为隔离模拟假设，非真实账户。
const sample = JSON.parse(readFileSync(new URL(
  '../../docs/validation/batch71-line08-sample-20261219.json',
  import.meta.url), 'utf8'));
const k = sample.kline_600000_FD024_FD025;
const bars = k.tencentDaily.map(([day, open, close, high, low, volumeHands], i) => ({
  code: '600000', day, open, close, high, low, volumeHands,
  volumeShares: k.sinaDailyVolumeShares[i],
}));
const quote = sample.stocks_quote_FD182_FD200_FD229_name_FD160_price_FD157
  .find((s) => s.code === '600000');

test('真实K回放对账：12-16确认买→12-17开盘成交，12-17确认卖→12-18开盘，逐笔守恒', () => {
  assert.equal(bars.length, 3);
  assert.equal(bars[2].close, quote.price); // 末根收盘与双源报价一致
  const r = replayPaperHistory({
    code: '600000', bars, initialCash: 100000,
    intents: [
      { confirmedDay: bars[0].day, side: 'buy', qty: 1000, limitPrice: 10.60 },
      { confirmedDay: bars[1].day, side: 'sell', qty: 1000, limitPrice: 10.00 },
    ],
  });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.entries.length, 2);
  const [buy, sell] = r.entries;
  // 次根撮合：成交价=次根真实开盘，非确认日收盘
  assert.equal(buy.fillDay, bars[1].day);
  assert.equal(buy.fillPrice, bars[1].open);
  assert.notEqual(buy.fillPrice, bars[0].close);
  assert.equal(sell.fillDay, bars[2].day);
  assert.equal(sell.fillPrice, bars[2].open);
  // 逐笔金额/费用/现金守恒（独立复算，不信模块自报）
  for (const e of r.entries) {
    assert.equal(e.amount, Math.round(e.qty * e.fillPrice * 100) / 100);
    assert.ok(e.fee > 0);
    assert.equal(e.cashAfter, Math.round((e.side === 'buy'
      ? e.cashBefore - e.amount - e.fee
      : e.cashBefore + e.amount - e.fee) * 100) / 100);
    assert.equal(e.checks.fillEqualsNextOpen, true);
    assert.equal(e.checks.amountConserved, true);
    assert.equal(e.checks.cashConserved, true);
    assert.equal(e.checks.barOhlcConsistent, true);
  }
  // 卖出含印花税、买入不含；量手/股口径差如实披露（手取整）
  assert.equal(buy.feeBreakdown.stamp, 0);
  assert.ok(sell.feeBreakdown.stamp > 0);
  assert.equal(sell.checks.volumeUnitDiffShares,
    bars[2].volumeHands * 100 - bars[2].volumeShares);
  assert.ok(Math.abs(sell.checks.volumeUnitDiffShares) <= 50);
  // T+1：12-17买入当日不可卖，12-18卖出后持仓/可卖归零
  assert.equal(buy.sellableAfter, 0);
  assert.equal(buy.holdingsAfter, 1000);
  assert.equal(sell.holdingsAfter, 0);
  assert.equal(sell.sellableAfter, 0);
  assert.equal(r.finalProjection.cash, sell.cashAfter);
  assert.equal(r.finalProjection.lastClose, quote.price);
  assert.equal(r.persisted, false);
  assert.equal(r.countsAsReal, false);
});

test('回放阻断不造数据：末日确认无次根/T+1当日卖/限价未达/量口径冲突', () => {
  const lastDay = replayPaperHistory({ code: '600000', bars,
    initialCash: 100000,
    intents: [{ confirmedDay: bars[2].day, side: 'buy', qty: 100, limitPrice: 99 }] });
  assert.equal(lastDay.ok, false);
  assert.equal(lastDay.verdict, 'undetermined');
  assert.match(lastDay.reason, /no-next-bar-in-sample/);
  assert.equal(lastDay.entries.length, 0); // 不虚构下一交易日
  // 12-16确认买、12-16再确认卖：卖的次根是12-17，与买入同日成交，
  // 可卖尚未解锁（T+1）→ 风控阻断，第二笔不成交
  const t1 = replayPaperHistory({ code: '600000', bars, initialCash: 100000,
    intents: [
      { confirmedDay: bars[0].day, side: 'buy', qty: 1000, limitPrice: 10.60 },
      { confirmedDay: bars[0].day, side: 'sell', qty: 1000, limitPrice: 10.00 },
    ] });
  assert.equal(t1.ok, false);
  assert.equal(t1.entries.length, 1);
  assert.match(t1.reason, /t1-sellable-exceeded/);
  const limit = replayPaperHistory({ code: '600000', bars, initialCash: 100000,
    intents: [{ confirmedDay: bars[0].day, side: 'buy', qty: 100,
      limitPrice: bars[1].open - 0.01 }] });
  assert.equal(limit.ok, false);
  assert.match(limit.reason, /limit-not-met/);
  const badVol = bars.map((b, i) => i === 2
    ? { ...b, volumeShares: b.volumeShares + 100000 } : b);
  const conflict = replayPaperHistory({ code: '600000', bars: badVol,
    initialCash: 100000,
    intents: [{ confirmedDay: bars[0].day, side: 'buy', qty: 100, limitPrice: 10.60 }] });
  assert.equal(conflict.ok, false);
  assert.match(conflict.reason, /bar-volume-unit-conflict/);
  const cross = replayPaperHistory({ code: '000001', bars, initialCash: 100000,
    intents: [{ confirmedDay: bars[0].day, side: 'buy', qty: 100, limitPrice: 10.60 }] });
  assert.equal(cross.ok, false); // 串股K不回放
});
