'use strict';
// 数据闭环整改反例：量能单位、快照时点、广度冲突、质量门、财报时点、
// 资金陈旧零、看板缺失当零。全部为本地构造输入，不联网。
const test = require('node:test');
const assert = require('node:assert/strict');
const em = require('../em');
const { analyzeMarketBreadth } = require('../src/core/market-breadth');
const { projectBreadthDay, accumulateBreadthDays } = require('../src/core/market-breadth-daily');
const { auditMarketData } = require('../src/core/market-data-quality');
const { dashboardView } = require('../src/core/dashboard-view');

const histRows = () => Array.from({ length: 12 }, (_, i) => ({
  date: `2026-12-${String(i + 1).padStart(2, '0')}`,
  open: 10, close: 10, high: 10.2, low: 9.8,
  volume: 10000, amount: 10000000, pct: 0, turnover: 1
}));
const refBase = { price: 11, preClose: 10, open: 10.5, high: 11.2, low: 10.4, amount: 22000000, pct: 10, turnover: 2, tradeDate: '2026-12-12' };

test('rebuildDayRow: lots snapshot volume is not shrunk 100x', () => {
  const rows = histRows();
  const out = em.rebuildDayRow(rows, { ...refBase, volume: 20000, volumeUnit: 'lots', quoteSource: 'eastmoney' });
  assert.equal(out.volume, 20000);
});
test('rebuildDayRow: shares snapshot volume converts to lots', () => {
  const rows = histRows();
  const out = em.rebuildDayRow(rows, { ...refBase, volume: 2000000, volumeUnit: 'shares', quoteSource: 'sina' });
  assert.equal(out.volume, 20000);
});
test('rebuildDayRow: unknown unit/source refuses rebuild', () => {
  const rows = histRows();
  assert.equal(em.rebuildDayRow(rows, { ...refBase, volume: 20000 }), null);
});
test('rebuildDayRow: stale tradeDate ref refuses rebuild', () => {
  const rows = histRows();
  assert.equal(em.rebuildDayRow(rows, { ...refBase, tradeDate: '2026-12-01', volume: 20000, volumeUnit: 'lots' }), null);
});
test('appendDayRow: old tradeDate ref does not append today row', () => {
  const rows = histRows().slice(0, 11); // last 2026-12-11
  const k = { src: 'ths', rows };
  const now = new Date(2026, 11, 12, 16, 0, 0);
  const refMap = new Map([['600000', { ...refBase, tradeDate: '2026-12-01', volume: 20000, volumeUnit: 'lots' }]]);
  em.appendDayRow('600000', k, now, refMap);
  assert.equal(k.rows.length, 11);
});
test('appendDayRow: lots volume appended at full size', () => {
  const rows = histRows().slice(0, 11);
  const k = { src: 'ths', rows };
  const now = new Date(2026, 11, 12, 16, 0, 0);
  const refMap = new Map([['600000', { ...refBase, volume: 20000, volumeUnit: 'lots' }]]);
  em.appendDayRow('600000', k, now, refMap);
  assert.equal(k.rows.length, 12);
  assert.equal(k.rows[11].volume, 20000);
});

const breadthSnap = stocks => ({ date: '2026-12-11', source: 'eastmoney-clist', universeSize: stocks.length, stocks });
test('breadth decision excludes conflict/simulated rows', () => {
  // Display counters retain first-seen rows for audit (D69 contract);
  // conflict/simulated/non-tradable rows never qualify for decisions.
  const stocks = Array.from({ length: 10 }, (_, i) => ({
    code: `60000${i}`, pctChange: 1, conflict: true, simulated: true, tradable: false
  }));
  const out = analyzeMarketBreadth(breadthSnap(stocks), { asOf: Date.parse('2026-12-11T15:00:00+08:00') });
  assert.equal(out.qualifiedObserved, 0);
  assert.equal(out.decisionUsable, false);
  assert.equal(out.decisionBreadthScore, null);
});
test('breadth contradictory duplicate enters no decision numerator', () => {
  const stocks = [
    { code: '600000', pctChange: 1 }, { code: '600000', pctChange: -9 },
    ...Array.from({ length: 8 }, (_, i) => ({ code: `60001${i}`, pctChange: 1 }))
  ];
  const out = analyzeMarketBreadth({ ...breadthSnap(stocks), universeSize: 9 },
    { asOf: Date.parse('2026-12-11T15:00:00+08:00'), minCoverage: 0.8 });
  assert.equal(out.observed, 9);
  assert.equal(out.qualifiedObserved, 8);
  assert.equal(out.decisionBreadthScore, 100);
});
test('breadth daily digest separates clean vs conflict capture', () => {
  const clean = Array.from({ length: 10 }, (_, i) => ({ code: `60000${i}`, pctChange: 1, vendorQuoteAt: 1000 }));
  const conf = clean.map(s => ({ ...s, vendorQuoteAt: 2000 }));
  const acc = accumulateBreadthDays([
    { ...breadthSnap(clean), retrievedAt: '2026-12-11T15:10:00+08:00' },
    { ...breadthSnap(conf), retrievedAt: '2026-12-11T15:11:00+08:00' }
  ]);
  assert.deepEqual(acc.conflicts, ['2026-12-11']);
  assert.equal(acc.duplicates, 0);
});

test('market data quality: stale zero-volume dataset is not reviewReady', () => {
  const bars = Array.from({ length: 40 }, (_, i) => ({
    date: new Date(Date.UTC(2020, 0, i + 1)).toISOString().slice(0, 10), open: 10, high: 10, low: 10, close: 10, volume: 0
  }));
  const out = auditMarketData({
    source: 'imported', provider: 'test-provider', datasetId: 'stale-fixture', asOf: '2026-12-14',
    priceAdjustment: { mode: 'unadjusted', provider: 'test-provider' },
    stocks: [{ symbol: '600000', bars, corporateActionsVerified: true }]
  });
  assert.equal(out.reviewReady, false);
});

test('dashboard: missing flat count does not fabricate upRatio denominator', () => {
  const state = { candidatePool: [], stocksAt: Date.now(), sectors: [{ name: '未知板块', pct: 1 }] };
  const view = dashboardView(state, { upN: 60, downN: 40 }, Date.now());
  assert.equal(view.mood.upRatio, null);
  assert.equal(view.mood.scope.sample, null);
  assert.equal(view.sectors[0].ztCount, null);
  const view2 = dashboardView(state, { upN: 60, downN: 40, flatN: 0 }, Date.now());
  assert.equal(view2.mood.upRatio, 60);
});
