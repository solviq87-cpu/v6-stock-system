import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { replayPaperHistory } from '../public/nova/muse-distill15-backtest-risk.mjs';

// 真实长序列唯一来源：2026-12-19 新浪日K真实取数 60 根样本
// （sh600000 scale=240 datalen=60，经 fetchSinaKline 解析落盘）。
// 测试不抄价格、不补K；初始现金/限价为隔离模拟假设，非真实账户、
// 非策略信号。复权 sina-unverified 如实保留，不与未复权混算结论。
const sample = JSON.parse(readFileSync(new URL(
  '../../docs/validation/fayo-distill15-sina-daily60-sample-20261219.json',
  import.meta.url), 'utf8'));
const bars = sample.bars;
const batch71 = JSON.parse(readFileSync(new URL(
  '../../docs/validation/batch71-line08-sample-20261219.json',
  import.meta.url), 'utf8'));
const cent = (v) => Math.round(v * 100) / 100;
// 限价假设：确认日收盘 ±10%（涨跌停幅度内），只验撮合/对账不验策略
const limit = (i, side) => cent(bars[i].close * (side === 'buy' ? 1.1 : 0.9));

test('新浪真实60根日K：序列完整性+尾3根与腾讯双源样本逐项一致', () => {
  assert.equal(bars.length, 60);
  assert.equal(sample.adjust, 'sina-unverified');
  for (let i = 0; i < bars.length; i++) {
    assert.equal(bars[i].code, '600000');
    assert.equal(bars[i].barState, 'closed');
    const dow = new Date(bars[i].day + 'T00:00:00Z').getUTCDay();
    assert.ok(dow >= 1 && dow <= 5, bars[i].day); // 无周末K
    if (i) assert.ok(bars[i].day > bars[i - 1].day);
    assert.ok(bars[i].low <= Math.min(bars[i].open, bars[i].close));
    assert.ok(bars[i].high >= Math.max(bars[i].open, bars[i].close));
    assert.ok(Math.abs(bars[i].volumeHands * 100 - bars[i].volumeShares) < 0.01);
  }
  // 国庆长假缺口真实存在（09-30→10-08），不是缺K造假
  const gap = bars.findIndex((b) => b.day === '2026-10-08');
  assert.equal(bars[gap - 1].day, '2026-09-30');
  // 尾3根 OHLC 与 batch71 腾讯日K逐项一致，量手为股数取整
  const tencent = batch71.kline_600000_FD024_FD025.tencentDaily;
  bars.slice(-3).forEach((b, i) => {
    const [day, open, close, high, low, hands] = tencent[i];
    assert.deepEqual([b.day, b.open, b.close, b.high, b.low],
      [day, open, close, high, low]);
    assert.equal(hands, Math.round(b.volumeShares / 100));
  });
});

test('60根隔离回放对账：跨长假+多轮买卖逐笔守恒，独立复算期末账', () => {
  const plan = [
    { i: 7, side: 'buy', qty: 1000 },   // 09-30确认→10-08开盘（跨长假）
    { i: 19, side: 'sell', qty: 1000 },
    { i: 29, side: 'buy', qty: 2000 },
    { i: 44, side: 'sell', qty: 2000 },
    { i: 54, side: 'buy', qty: 1000 },
    { i: 57, side: 'sell', qty: 1000 },
  ];
  const r = replayPaperHistory({
    code: '600000', bars, initialCash: 100000,
    intents: plan.map((p) => ({ confirmedDay: bars[p.i].day,
      side: p.side, qty: p.qty, limitPrice: limit(p.i, p.side) })),
  });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.entries.length, plan.length);
  assert.equal(r.entries[0].fillDay, '2026-10-08'); // 长假后首根真实K
  // 独立复算：现金链/持仓/可卖不信模块自报
  let cash = 100000, holdings = 0;
  r.entries.forEach((e, k) => {
    const next = bars[plan[k].i + 1];
    assert.equal(e.fillDay, next.day);
    assert.equal(e.fillPrice, next.open); // 次根真实开盘，非确认日收盘
    assert.equal(e.amount, cent(e.qty * e.fillPrice));
    assert.ok(e.fee > 0);
    assert.equal(e.cashBefore, cash);
    cash = cent(e.side === 'buy' ? cash - e.amount - e.fee
      : cash + e.amount - e.fee);
    holdings += e.side === 'buy' ? e.qty : -e.qty;
    assert.equal(e.cashAfter, cash);
    assert.equal(e.holdingsAfter, holdings);
    if (e.side === 'buy') assert.equal(e.sellableAfter, 0); // T+1当日不可卖
    else assert.equal(e.sellableAfter, 0);
    assert.equal(e.checks.fillEqualsNextOpen, true);
    assert.equal(e.checks.amountConserved, true);
    assert.equal(e.checks.cashConserved, true);
    assert.ok(Math.abs(e.checks.volumeUnitDiffShares) < 0.01);
    assert.equal(e.feeBreakdown.stamp > 0, e.side === 'sell');
  });
  assert.equal(r.finalProjection.cash, cash);
  assert.equal(r.finalProjection.holdings, 0);
  assert.equal(r.finalProjection.pendingT1Qty, 0);
  assert.equal(r.finalProjection.lastBarDay, bars[59].day);
  assert.equal(r.persisted, false);
  assert.equal(r.countsAsReal, false);
});

test('长序列阻断：非法日历日/forming末根/末日确认不回放不造K', () => {
  const badDay = bars.map((b, i) => i === 10 ? { ...b, day: '2026-02-30' } : b);
  const r1 = replayPaperHistory({ code: '600000', bars: badDay,
    initialCash: 100000,
    intents: [{ confirmedDay: bars[7].day, side: 'buy', qty: 100,
      limitPrice: limit(7, 'buy') }] });
  assert.equal(r1.ok, false);
  assert.equal(r1.entries.length, 0);
  const forming = bars.map((b, i) => i === 59
    ? { ...b, barState: 'forming' } : b);
  const r2 = replayPaperHistory({ code: '600000', bars: forming,
    initialCash: 100000,
    intents: [{ confirmedDay: bars[58].day, side: 'buy', qty: 100,
      limitPrice: 99 }] });
  assert.equal(r2.ok, false); // 未完成K不作次根成交
  assert.equal(r2.entries.length, 0);
  const r3 = replayPaperHistory({ code: '600000', bars,
    initialCash: 100000,
    intents: [{ confirmedDay: bars[59].day, side: 'buy', qty: 100,
      limitPrice: 99 }] });
  assert.equal(r3.ok, false);
  assert.match(r3.reason, /no-next-bar-in-sample/);
});
