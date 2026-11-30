'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../analysis');
const B = require('../bazi');

const bar = (patch = {}) => ({close: 10, volume: 1000, pct: 1, ...patch});
const normal = () => Array.from({length: 20}, (_, index) => bar({pct: index % 2 ? -1 : 1}));
function belowPricePeaks() {
  return [...Array.from({length: 35}, () => bar({close: 10})),
    ...Array.from({length: 24}, () => bar({close: 11})), bar({close: 12, volume: 1})];
}

test('legacy very short history stays null; 12 to 19 rows cannot claim a 20-session average', () => {
  assert.equal(A.volTenOf([bar()]), null);
  for (const length of [12, 15, 19]) {
    const result = A.volTenOf(normal().slice(0, length));
    assert.equal(result.usable, false); assert.equal(result.verdict, 'unknown');
    assert.equal(result.v5v20, null); assert.equal(result.samples.available, length);
    assert.match(result.text, /20/);
  }
});

test('twenty complete rows provide the original 5 over 20 comparison without padding', () => {
  const result = A.volTenOf(normal());
  assert.equal(result.usable, true); assert.equal(result.v5v20, 1);
  assert.equal(result.samples.valid, 20); assert.equal(result.samples.upDays, 5); assert.equal(result.samples.downDays, 5);
});

test('missing, malformed and impossible volumes cannot become observed zero or healthy evidence', () => {
  for (const volume of [null, undefined, NaN, Infinity, -1, '1000', '', false]) {
    const rows = normal(); rows[5].volume = volume;
    const result = A.volTenOf(rows);
    assert.equal(result.usable, false, String(volume)); assert.equal(result.verdict, 'unknown');
    assert.equal(result.upDnRatio, null); assert.equal(result.v5v20, null);
  }
});

test('unknown daily direction and zero trading volume never become neutral healthy sessions', () => {
  for (const pct of [null, undefined, NaN, Infinity, -101, '1', false]) {
    const rows = normal(); rows[15].pct = pct;
    const result = A.volTenOf(rows);
    assert.equal(result.usable, false); assert.equal(result.verdict, 'unknown');
  }
  const zero = A.volTenOf(normal().map(row => ({...row, volume: 0})));
  assert.equal(zero.usable, false); assert.equal(zero.verdict, 'unknown');
  assert.equal(zero.upDnRatio, null); assert.equal(zero.v5v20, null);
});

test('unequal up and down day counts use daily means and retain the separate total-volume ratio', () => {
  const rows = normal();
  for (let index = 10; index < 20; index++) rows[index] = bar({pct: index === 19 ? -1 : 1, volume: index === 19 ? 2000 : 1000});
  const result = A.volTenOf(rows);
  assert.equal(result.upDnRatio, .5, 'nine up days cannot outvote a heavier down day by summing volume');
  assert.equal(result.upDownTotalRatio, 4.5);
  assert.equal(result.upDayMeanVolume, 1000); assert.equal(result.downDayMeanVolume, 2000);
  assert.equal(result.samples.upDays, 9); assert.equal(result.samples.downDays, 1);
  assert.equal(result.verdict, 'bad'); assert.match(result.text, /日均/);
});

test('equal daily means remain equal when one direction occurred nine times as often', () => {
  const rows = normal();
  for (let index = 10; index < 20; index++) rows[index] = bar({pct: index === 19 ? -1 : 1});
  const result = A.volTenOf(rows);
  assert.equal(result.upDnRatio, 1); assert.equal(result.upDownTotalRatio, 9);
  assert.doesNotMatch(result.text, /资金在持续进|主力买入|洗盘成功/);
});

test('a missing comparison side has no artificial ratio of 99 and cannot certify healthy volume', () => {
  for (const pct of [1, -1, 0]) {
    const result = A.volTenOf(normal().map(row => ({...row, pct})));
    assert.equal(result.upDnRatio, null); assert.equal(result.verdict, 'unknown');
    assert.equal(result.usable, false);
  }
});

test('historical volume peaks below the current reference cannot appear as overhead pressure', () => {
  const result = A.chipPeakOf(belowPricePeaks());
  assert.equal(result.usable, true); assert.equal(result.referencePrice, 12);
  assert.equal(result.abovePeak, null); assert.equal(result.aboveGapPct, null);
  assert.equal(result.method, 'historical-volume-at-close-profile'); assert.equal(result.approximate, true);
});

test('the dominant historical peak is overhead when the reference price is below it', () => {
  const rows = [...Array.from({length: 50}, () => bar({close: 10})),
    ...Array.from({length: 9}, () => bar({close: 11})), bar({close: 9})];
  const result = A.chipPeakOf(rows);
  assert.ok(result.abovePeak > 9 && result.abovePeak < 10.1);
  assert.ok(result.aboveGapPct > 0);
});

test('an explicit comparable reference price changes pressure selection without changing the profile', () => {
  const rows = belowPricePeaks();
  const reference = price => ({price, priceBasis: 'unadjusted', historicalPriceBasis: 'unadjusted'});
  const low = A.chipPeakOf(rows, reference(9)), high = A.chipPeakOf(rows, reference(12));
  assert.equal(low.usable, true); assert.equal(high.usable, true);
  assert.ok(low.abovePeak > 9); assert.equal(high.abovePeak, null);
  assert.equal(low.mainPeak, high.mainPeak); assert.equal(low.peakRatio, high.peakRatio);
  assert.equal(high.referencePrice, 12);
  assert.equal(high.referenceKind, 'explicit-price'); assert.equal(high.priceBasisUnknown, false);
});

test('unverified or mismatched price bases cannot label an external quote as current overhead pressure', () => {
  const rows = belowPricePeaks();
  for (const reference of [9, {price: 9}, {price: 9, priceBasis: 'unadjusted', historicalPriceBasis: 'qfq'},
    {price: 9, priceBasis: 'unknown', historicalPriceBasis: 'unknown'}]) {
    const result = A.chipPeakOf(rows, reference);
    assert.equal(result.usable, false); assert.equal(result.status, 'price-basis-unverified');
    assert.equal(result.abovePeak, null); assert.equal(result.priceBasisUnknown, true);
    assert.equal(result.referenceKind, 'explicit-price');
  }
  const internal = A.chipPeakOf(rows);
  assert.equal(internal.usable, true); assert.equal(internal.referenceKind, 'last-bar-close');
  assert.equal(internal.priceBasisUnknown, true); assert.match(internal.chipText, /末收盘/);
});

test('invalid volume-profile rows invalidate the result rather than disappear from its denominator', () => {
  for (const patch of [{close: null}, {close: NaN}, {close: 0}, {close: -1}, {volume: null}, {volume: NaN}, {volume: -1}, {volume: '1000'}]) {
    const rows = belowPricePeaks(); Object.assign(rows[10], patch);
    const result = A.chipPeakOf(rows);
    assert.equal(result.usable, false); assert.equal(result.mainPeak, null);
    assert.equal(result.aboveGapPct, null); assert.equal(result.dense, null);
  }
});

test('zero volume and flat price windows disclose unavailable profile geometry without holding claims', () => {
  const zero = A.chipPeakOf(belowPricePeaks().map(row => ({...row, volume: 0})));
  const flat = A.chipPeakOf(Array.from({length: 60}, () => bar()));
  for (const result of [zero, flat]) {
    assert.equal(result.usable, false); assert.equal(result.dense, null);
    assert.match(result.chipText, /近似|不可用/);
  }
  const normalProfile = A.chipPeakOf(belowPricePeaks());
  assert.match(normalProfile.chipText, /近似/); assert.match(normalProfile.chipText, /不代表/);
  assert.doesNotMatch(normalProfile.chipText, /上方套牢轻|主力成本区支撑有效/);
  assert.equal(A.chipPeakOf([bar()]), null);
});

function consolidation() {
  return Array.from({length: 60}, (_, index) => {
    const close = index < 40 ? 10 + index / 40 : index < 50 ? 11 + (index - 40) * .2 : 13;
    return {close, open: close, high: close * 1.005, low: close * .995,
      volume: index < 50 ? 100000 : 50000, pct: index % 2 ? -.6 : .6};
  });
}

test('bazi missing down-day volume is not evidence of exhausted selling', () => {
  const rows = consolidation();
  for (let index = 50; index < 60; index++) if (rows[index].pct < 0) rows[index].volume = null;
  const result = B.dimSupport({rows, price: 13, ctx: {ma20: 12.5}});
  assert.ok(result.miss.includes('涨跌量能'));
  assert.doesNotMatch(result.why, /抛压衰竭|下跌缩量/);
  assert.equal(result.volumeEvidence.usable, false);
});

test('legacy wash-position score stays a hypothesis and cannot authorize an unconfirmed participation', () => {
  const result = B.evaluate({code: '600001', name: '样本', rows: consolidation(), price: 13,
    mainInflow: 1e8, fundDays: [{main: 1e8}, {main: 1e8}, {main: 1e8}],
    sectorInfo: {secZT: 3, streak: 3, leaderPct: 8}});
  assert.equal(result.stage, '洗盘位'); assert.equal(result.total, 72.6, 'preserve the legacy research score');
  assert.equal(result.verdict, '观察'); assert.equal(result.actionable, false);
  assert.equal(result.hypothesisOnly, true); assert.equal(result.dims.position.confirmationRequired, true);
  assert.match(result.advise, /确认/);
  assert.doesNotMatch(result.advise + result.dims.position.why, /二次上车|分批低吸|顺势加/);
});

test('malformed or zero volume cannot establish legacy wash-position contraction', () => {
  for (const volume of [null, NaN, -1, 0, '50000']) {
    const rows = consolidation(); rows.at(-1).volume = volume;
    const result = B.dimPosition({rows, price: 13, code: '600001', name: '样本',
      ctx: {r20: 18.5, ma20: 12.45, dd60: .5, aboveMa20: true, ma20up: true}});
    assert.notEqual(result.stage, '洗盘位', String(volume));
    assert.ok(result.miss.includes('量价形态'));
  }
});

test('position hypotheses never soften existing broken-trend or high-acceleration vetoes', () => {
  const base = {code: '600001', name: '样本', mainInflow: 1e8,
    fundDays: [{main: 1e8}, {main: 1e8}, {main: 1e8}], sectorInfo: {secZT: 3, streak: 3, leaderPct: 8}};
  const falling = Array.from({length: 60}, (_, index) => {
    const close = 20 - index * .1;
    return {close, open: close, high: close * 1.01, low: close * .99, volume: 10000, pct: -.7};
  });
  const broken = B.evaluate({...base, rows: falling, price: falling.at(-1).close});
  assert.equal(broken.stage, '破位整理'); assert.equal(broken.verdict, '回避'); assert.equal(broken.actionable, false);
  const accelerating = consolidation();
  for (let index = 55; index < 60; index++) {
    const close = 13 + (index - 54) * .8;
    accelerating[index] = {...accelerating[index], close, open: close, high: close * 1.005, low: close * .995};
  }
  const high = B.evaluate({...base, rows: accelerating, price: accelerating.at(-1).close});
  assert.equal(high.stage, '高位加速'); assert.equal(high.verdict, '回避'); assert.equal(high.actionable, false);
});
