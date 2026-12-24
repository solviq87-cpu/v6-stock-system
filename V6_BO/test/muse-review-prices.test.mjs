import test from 'node:test';
import assert from 'node:assert/strict';
import {buildReviewPrices, toReviewInput}
  from '../public/nova/muse-review-prices.mjs';
import {reviewWindows} from '../public/nova/takeover-05.mjs';

// 信号日 2026-12-01 收盘 10;T+1 开 10.5 收 11,其后每日收盘 +0.5。
const bars = (n = 25, code = '600000') => Array.from({length: n}, (_, i) => {
  const close = 10 + i * 0.5;
  const open = i === 0 ? 9.9 : close - 0.5;
  const d = new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10);
  return {code, date: d, open, high: close + 0.1, low: open - 0.1,
    close, volume: 1000 + i};
});
const SIG = '2026-12-01';

test('review-prices: 入场=T+1开盘非信号日收盘,T+n=信号后第n根收盘', () => {
  const b = bars();
  const r = buildReviewPrices(b, '600000', SIG, b[24].date);
  assert.equal(r.status, 'ok');
  assert.equal(r.entryDate, '2026-12-02');
  assert.equal(r.entryPrice, 10); // T+1 open = 10.5-0.5
  assert.equal(r.signalIndex, 0);
  assert.equal(r.reviewPrices[0], r.entryPrice);
  assert.ok(!r.reviewPrices.includes(9.9)); // 信号日开盘不进数组
  assert.equal(r.reviewPrices[1], 10.5); // T+1 收盘
  assert.equal(r.reviewPrices[5], 12.5); // T+5 收盘
  assert.equal(r.reviewPrices.length, 21); // 只到 T+20,不多带
  assert.deepEqual(r.completeWindows, [1, 3, 5, 10, 20]);
  assert.equal(r.horizons['T+20'].date, '2026-12-21');
  assert.equal(r.horizons['T+20'].price, 20);
  // 下游 reviewWindows 以入场价为买入价:T+1 收益=(10.5/10-1)*100
  const w = reviewWindows(r.reviewPrices, r.signalIndex, [1, 5], 0);
  assert.ok(Math.abs(w['T+1'].value - 5) < 1e-9);
  assert.ok(Math.abs(w['T+5'].value - 25) < 1e-9);
  assert.deepEqual(toReviewInput(r),
    {reviewPrices: r.reviewPrices, signalIndex: 0});
});

test('review-prices: 防未来函数,asOf后bar整组invalid不暴露价格', () => {
  const b = bars();
  // 截止日=信号日却带入未来日线:不得截断冒充当时可得
  const future = buildReviewPrices(b, '600000', SIG, SIG);
  assert.equal(future.status, 'invalid');
  assert.equal(future.reason, 'future-bar');
  assert.deepEqual(future.reviewPrices, []);
  assert.equal(toReviewInput(future), null);
  // asOf 缺失/早于信号日/非法窗口一律 invalid
  assert.equal(buildReviewPrices(b, '600000', SIG).status, 'invalid');
  assert.equal(buildReviewPrices(b, '600000', SIG, '2026-11-30').status,
    'invalid');
  assert.equal(buildReviewPrices(b, '600000', SIG, b[24].date, [0]).status,
    'invalid');
  assert.equal(buildReviewPrices(b, '600000', SIG, b[24].date, [5, 5]).status,
    'invalid');
});

test('review-prices: 期限未到截断不填零,pending/stale如实', () => {
  const b = bars(4); // 信号日+T+1..T+3
  const r = buildReviewPrices(b, '600000', SIG, b[3].date);
  assert.equal(r.status, 'ok');
  assert.equal(r.reviewPrices.length, 4);
  assert.deepEqual(r.completeWindows, [1, 3]);
  assert.equal(r.horizons['T+5'].available, false);
  assert.equal(r.horizons['T+5'].price, null);
  const w = reviewWindows(r.reviewPrices, r.signalIndex, [3, 5], 0);
  assert.ok(w['T+3'].value != null);
  assert.equal(w['T+5'].value, null); // 不足窗口 missing,不借旧价
  // 只有信号日:截止日=信号日 pending,截止日已过 stale,均无入场价
  const only = bars(1);
  const p = buildReviewPrices(only, '600000', SIG, SIG);
  assert.equal(p.status, 'pending');
  assert.deepEqual(p.reviewPrices, []);
  assert.equal(p.signalIndex, null);
  assert.equal(toReviewInput(p), null);
  assert.equal(buildReviewPrices(only, '600000', SIG, '2026-12-10').status,
    'stale');
  // 数据落后于 asOf 且最长窗口未齐:stale 但已得期限价保留
  const s = buildReviewPrices(b, '600000', SIG, '2026-12-20');
  assert.equal(s.status, 'stale');
  assert.equal(s.reviewPrices.length, 4);
  // 最长窗口已齐时数据日早于 asOf 不误报 stale(调用方只取所需段)
  const full = buildReviewPrices(bars(21), '600000', SIG, '2026-12-31');
  assert.equal(full.status, 'ok');
  assert.deepEqual(full.completeWindows, [1, 3, 5, 10, 20]);
});

test('review-prices: 信号日不吸附/异股/乱序/投毒整组拒绝', () => {
  const b = bars();
  // 信号日不在日线中(非交易日):missing,不吸附到次日
  const miss = buildReviewPrices(b, '600000', '2026-11-29', b[24].date);
  assert.equal(miss.status, 'missing');
  assert.equal(miss.reason, 'signal-bar-not-found');
  assert.deepEqual(miss.reviewPrices, []);
  assert.equal(buildReviewPrices([], '600000', SIG, SIG).status, 'missing');
  assert.equal(buildReviewPrices(bars(5, '000001'), '600000', SIG,
    '2026-12-05').status, 'invalid'); // 串股
  const dup = bars(5); dup[3] = {...dup[3], date: dup[2].date};
  assert.equal(buildReviewPrices(dup, '600000', SIG, '2026-12-05').status,
    'invalid'); // 日期不严格递增
  const poison = bars(5); poison[2] = {...poison[2], close: 99, high: 99.1};
  assert.equal(buildReviewPrices(poison, '600000', SIG, '2026-12-05').status,
    'invalid'); // 中段跳变投毒
  const sim = bars(5); sim[1] = {...sim[1], simulated: true};
  assert.equal(buildReviewPrices(sim, '600000', SIG, '2026-12-05').status,
    'invalid');
  const bad = bars(5); bad[1] = {...bad[1], open: 0};
  assert.equal(buildReviewPrices(bad, '600000', SIG, '2026-12-05').status,
    'invalid');
});

test('review-prices: 除权/长停牌只标记,跳空暴露不判可成交', () => {
  const b = bars(8);
  b[3] = {...b[3], dividendNote: {note: '10派1元'}};
  const r = buildReviewPrices(b, '600000', SIG, b[7].date);
  assert.equal(r.status, 'ok');
  assert.equal(r.dividendInWindow, true);
  assert.equal(r.adjust, 'none');
  assert.equal(r.longGap, false);
  assert.ok(Math.abs(r.entryGapPct - 0) < 1e-9); // T+1开10 vs 信号收10
  // 信号后隔 30 天才有 bar:期限按 bar 序计但 longGap 标记供核对
  const g = [bars(1)[0],
    {code: '600000', date: '2026-12-31', open: 10.2, high: 10.6,
     low: 10.1, close: 10.5, volume: 1000}];
  const gr = buildReviewPrices(g, '600000', SIG, '2026-12-31');
  assert.equal(gr.status, 'ok');
  assert.equal(gr.longGap, true);
  assert.equal(gr.horizons['T+1'].date, '2026-12-31');
  assert.ok(Math.abs(gr.entryGapPct - 2) < 1e-9);
});
