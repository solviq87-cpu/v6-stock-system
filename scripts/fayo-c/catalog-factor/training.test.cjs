'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {archive, prefix, existingFeatures, frameFor, summarize} = require('./training.cjs');
const source = archive();
const frame = frameFor(source);
const result = summarize(frame);
test('锁定折首行设置读取陷阱，归档前缀及全部统计应完全不变', () => {
  const input = archive();
  for (const array of [input.tradeDates, ...input.stocks.map(s => s.bars)]) {
    Object.defineProperty(array, input.splitDay, {get() { throw Error('holdout read'); }});
  }
  assert.deepEqual(summarize(frameFor(input)), result);
  input.splitDay++;
  assert.throws(() => prefix(input));
});
test('拒绝错位日期、异股回填及训练截止后的观测', () => {
  const input = archive();
  const bars = input.stocks[0].bars;
  const b = bars[input.splitDay-1];
  bars[input.splitDay-1] = {...b, date:bars[10].date};
  assert.throws(() => prefix(input));
  bars[input.splitDay-1] = {...b, symbol:input.stocks[1].symbol};
  assert.throws(() => frameFor(input), /invalid, late or mismatched/);
  bars[input.splitDay-1] = {...b, observedAt:'2026-07-18T15:00:00+08:00'};
  assert.throws(() => frameFor(input), /invalid, late or mismatched/);
});
test('两份动量实现逐股日一致，收盘位置按分对齐，不用零波幅冒充中性值', () => {
  const bars = source.stocks[0].bars.slice(0,61);
  const values = existingFeatures(bars);
  assert.equal(values.momentum60Skip5, bars[55].close / bars[0].close - 1);
  assert.equal(values.return5, bars[60].close / bars[55].close - 1);
  assert.equal(result.independentCrossChecks.comparedSymbolDays, 5280);
  assert.equal(result.independentCrossChecks.mismatches, 0);
  assert.equal(result.independentCrossChecks.zeroRangeExcluded, 5);
  const replace = (low, high, close) => existingFeatures([...bars.slice(0,-1),
    {...bars.at(-1), high, low, close, open:close}]).closeLocation;
  assert.equal(replace(12,12,12), null);
  assert.equal(replace(12,12.03,12.01), replace(12,12.09,12.03));
  assert.throws(() => replace(12,12.03,12.005));
});
test('五个期限按训练折末回收成熟标签，未知金额和不足 24 只的收盘位置不补齐', () => {
  assert.equal(result.through, '2026-07-17');
  assert.deepEqual(result.missing, ['amihud_illiq20_rmb']);
  assert.deepEqual(result.matureHorizonSessions, [1,3,5,10,20]);
  for (const h of result.matureHorizonSessions) {
    for (const [id, values] of Object.entries(result.metrics)) {
      assert.equal(values[h].matureDays, 220 - h);
      assert.equal(values[h].evaluatedDays, 220 - h - (id === 'closeLocation' ? 5 : 0));
      assert.equal(values[h].lastTarget, result.through);
    }
    for (const p of frame.panels.slice(-h)) {
      assert.equal(p.targetDates[h], null);
      assert.ok(p.rows.every(r => r.labels[h] === null));
    }
  }
});
test('原冗余门识别高相关，缺独立可靠度不启用抑制、不扩试验预算', () => {
  assert.equal(result.matchedRows, 5275);
  assert.equal(result.pairs.length, 55);
  const hits = result.pairs.filter(p => p.relationship !== 'not-established');
  assert.deepEqual(hits.map(p => [p.factorA, p.factorB, p.medianRankCorrelation]),
    [['qlib_sumd20', 'return20', 0.947391]]);
  assert.ok(hits.every(p => !p.eligibleForSuppression));
  assert.deepEqual(result.suppressedFactorIds, []);
  assert.equal(result.newLockedTrials, 0);
  assert.equal(result.productionWeightsChanged, false);
  assert.equal(result.canTrade, false);
  assert.equal(result.postHocActionWarnings, 16);
});
