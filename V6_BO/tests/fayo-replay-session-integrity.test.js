'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const R = require('../src/core/taskbook-real-verification-runtime.cjs');
const input = require('../../docs/validation/fayo-wb122-real-market-input-20261225.json');
const root = path.resolve(__dirname, '../..');
const dates = input.tradeDates;
const code = '688981', buyDay = '2026-07-20', i = dates.indexOf(buyDay);
const syms = [code, input.stocks.find(s => s.symbol !== code).symbol];
const stocks = new Map(input.stocks.filter(s => syms.includes(s.symbol))
  .map(s => [s.symbol, new Map(s.bars.map(b => [b.date, b]))]));
const cohort = R.freezeDailyCohorts(dates, syms, stocks, input.splitDay);
const fill = { id: 'B-688981-280', code, side: 'BUY', tradingDay: buyDay, price: 145, simulated: true };
function review(data, trade = fill) {
  const business = { candidate: { fillsDetail: [trade], reviewCount: 0 } };
  return R.nextSessionReview(root, business, dates, data, syms).horizonDetail[0].windows;
}
function cloneAt(index, patch) {
  const bars = new Map(stocks.get(code)), day = dates[i + index];
  if (patch === null) bars.delete(day);
  else bars.set(day, { ...bars.get(day), ...patch });
  return new Map(stocks).set(code, bars);
}
function labels(data, h) {
  const { labels } = R.maturedLabelsForDay(i + h, dates, syms, data, cohort);
  const rows = labels.filter(l => l.symbol === code && l.horizon === h);
  assert.deepEqual(rows.map(l => l.horizonKind).sort(), ['original', 'research']);
  return rows;
}
test('非法买入日或证券不能回看档案首日，正常模拟成交以买入价核算', () => {
  const w = review(stocks)[1];
  assert.equal(w.targetDay, '2026-07-21');
  assert.equal(w.targetClose, 160);
  assert.equal(w.changePct, 10.344828);
  for (const patch of [{ tradingDay: '2026-07-19' }, { code: '000000' }]) {
    const windows = review(stocks, { ...fill, ...patch });
    for (const h of [1, 3, 5, 10, 20]) {
      assert.equal(windows[h].status, 'invalid-fill-session');
      assert.equal(windows[h].targetDay, null);
      assert.equal(windows[h].changePct, null);
    }
  }
});
test('模拟复盘与两种学习期限均拒绝缺档、停牌、迟到及非最终日线', () => {
  const late = '2026-07-21T19:00:00+08:00';
  for (const patch of [null, { suspended: true }, { closed: false }, { priceBasis: 'qfq' },
    { knownAt: late, observedAt: late }, { observedAt: '2026-07-21T14:00:00+08:00' }]) {
    const data = cloneAt(1, patch), windows = review(data);
    for (const h of [1, 5]) {
      assert.equal(windows[h].status, 'unavailable-archive-window');
      assert.equal(windows[h].changePct, null);
      for (const row of labels(data, h)) assert.equal(row.returnPct, null);
    }
  }
});
test('第3交易日缺档或公司行动仅影响跨过该日的窗口，保留已成熟的第一日结果', () => {
  const day = dates[i + 3];
  const corporateAction = { type: 'cash-and-shares', source: 'isolated', netCashPerShare: 0.5,
    shareMultiplier: 1, referenceClose: 140, publishedAt: day + 'T09:00:00+08:00',
    cashDate: day, sharesAvailableDate: day };
  for (const patch of [null, { corporateAction }]) {
    const data = cloneAt(3, patch), windows = review(data);
    assert.deepEqual(windows[1], review(stocks)[1]);
    assert.deepEqual(labels(data, 1), labels(stocks, 1));
    for (const h of [3, 5, 10, 20]) assert.equal(windows[h].changePct, null);
    for (const row of labels(data, 5)) assert.equal(row.returnPct, null);
  }
});

test('STR13 mature label audits retain raw returns without assuming no corporate action',()=>{
 const day=dates[i+1],at=Date.parse(day+'T15:00:00+08:00');
 const check=patch=>R.maturedLabelsForDay(i+1,dates,syms,cloneAt(1,patch),cohort)
   .engineChecks.find(x=>x.symbol===code&&x.horizon===1);
 const declared=check({corporateAction:false,corporateActionKnownAt:at});
 assert.equal(declared.status,'observed');
 assert.equal(declared.changePct,declared.rawChangePct);
 assert.ok(Number.isFinite(declared.changePct));
 for(const patch of [{},{corporateAction:false},{corporateAction:false,corporateActionKnownAt:at+1001}]){
  const row=check(patch);
  assert.equal(row.status,'corporate-action-unknown');
  assert.equal(row.changePct,null);
  assert.equal(row.rawChangePct,declared.rawChangePct);
  assert.equal(row.arithmeticConsistent,true);
 }
});
