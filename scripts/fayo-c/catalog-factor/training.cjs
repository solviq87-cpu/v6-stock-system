'use strict';
// Descriptive reuse of existing columns only. No selection, orientation fit, trial or holdout.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const E = require('../../../V6_BO/src/core/wb129-research-evidence.cjs');
const { priceToTickCents } = require('../../../V6_BO/src/core/a-share-price-limit');
const { featuresAt } = require('../../../V6_BO/src/strategy/model-features');
const { momentumSplit } = require('../../../V6_BO/src/core/research-momentum-split');
const { riskAdjustedStrength } = require('../../../V6_BO/src/core/research-risk-adjusted-strength');
const { assessFactorRedundancy } = require('../../../V6_BO/src/core/factor-redundancy');
const root = path.resolve(__dirname, '../../..');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const file = 'docs/validation/fayo-wb122-real-market-input-20261225.json';
const digest = '0f46bfe8afa7c0b72eb5c8e6a05e205039d5fbe149c3a897b36566f8bb40ebe6';
const warmup = 60;
const ids = ['qlib_cord20', 'qlib_vsumd20', 'qlib_wvma20', 'qlib_sumd20',
  'momentum60Skip5', 'return5', 'return20', 'volumeRatio20', 'closeLocation', 'volatility20', 'downsideDeviation'];
function archive() {
  const bytes = fs.readFileSync(path.join(root, file));
  assert.equal(sha(bytes), digest);
  return JSON.parse(bytes);
}
function prefix(input) {
  const {splitDay, stocks} = input;
  assert.equal(splitDay, 280);
  assert.equal(stocks.length, 24);
  const tradeDates = input.tradeDates.slice(0, splitDay);
  assert.equal(tradeDates.length, splitDay);
  assert.equal(tradeDates.at(-1), '2026-07-17');
  return {...input, tradeDates, stocks: stocks.map(stock => {
    const bars = stock.bars.slice(0, splitDay);
    assert.deepEqual(bars.map(b => b.date), tradeDates);
    return {...stock, bars};
  })};
}
function existingFeatures(bars) {
  assert.equal(bars.length, warmup + 1);
  const {momentum60Skip5, return5, return20, volumeRatio20, closeLocation, volatility20} = featuresAt(bars, warmup);
  const series = bars.map(b => ({day:b.date, close:b.close}));
  const split = momentumSplit(series, {longWindow:60, skipWindow:5});
  assert.equal(split.status, 'ok');
  assert.equal(split.midMomentumPct, 100 * momentum60Skip5);
  assert.equal(split.nearReversalPct, 100 * return5);
  const {downsideDeviation} = riskAdjustedStrength(series, {window:60});
  assert.ok(Number.isFinite(downsideDeviation));
  const last = bars.at(-1);
  // Project signed close location into [0,1] on the exchange tick grid. Equal fractions
  // must tie, including when binary subtraction in the original signed value drifts slightly.
  const [hi, lo, c] = [last.high, last.low, last.close].map(priceToTickCents);
  assert.ok([hi, lo, c].every(Number.isSafeInteger));
  const location = hi > lo ? (c - lo) / (hi - lo) : null;
  if (location !== null) assert.ok(Math.abs(location - (1 + closeLocation) / 2) < 1e-9);
  return {momentum60Skip5, return5, return20, volumeRatio20, volatility20, downsideDeviation,
    closeLocation: location};
}
function frameFor(input) {
  const archives = {root, wb122:prefix(input)};
  const defs = E.factorFormulaRegistry(archives);
  assert.deepEqual(defs.missingRealAmountFactors, ['amihud_illiq20_rmb']);
  const frame = E.buildFrozenPanels(archives, defs);
  for (const bars of frame.bySym.values()) {
    assert.ok(frame.dates.every(d => bars.get(d)), 'invalid, late or mismatched daily bar');
  }
  for (const [i, panel] of frame.panels.entries()) {
    if (i < warmup) continue;
    assert.deepEqual(panel.rows.map(row => row.symbol), frame.syms);
    for (const row of panel.rows) {
      const bars = frame.dates.slice(i - warmup, i + 1).map(d => frame.bySym.get(row.symbol).get(d));
      assert.equal(row.values.amihud_illiq20_rmb, null);
      Object.assign(row.values, existingFeatures(bars));
    }
  }
  return frame;
}
function summarize(frame) {
  const panels = frame.panels.slice(warmup);
  const daily = E.dailyCrossSectionRankIC({...frame, panels}, ids, {minRows:frame.syms.length});
  const metrics = {};
  for (const id of ids) {
    metrics[id] = {};
    for (const h of daily.horizons) {
      const {days, evaluatedDays, insufficientDays, missingLabelDays, undefinedCorrelationDays,
        meanIC, icStd, icir, positiveDayPct} = daily.byFactor[id][h];
      const matureDays = panels.length - h;
      assert.equal(missingLabelDays, h);
      const last = days.filter(d => d.status === 'evaluated').at(-1);
      assert.ok(last?.targetDate <= frame.dates.at(-1));
      metrics[id][h] = {matureDays, evaluatedDays, insufficientDays, undefinedCorrelationDays,
        validPct:+(evaluatedDays * 100 / matureDays).toFixed(4), lastTarget:last.targetDate,
        meanIC, icStd, icir, positiveDayPct};
    }
  }
  // Retain the time axis. Only the matched rows for the rank audit lose zero-range bars.
  const ranked = panels.map(({day, rows}) => {
    const complete = rows.filter(r => ids.every(id => Number.isFinite(r.values[id])));
    const columns = Object.fromEntries(ids.map(id => [id, E.percentileScore(complete.map(r => r.values[id]))]));
    return {day, rows:complete.map(({symbol}, i) => ({symbol,
      values:Object.fromEntries(ids.map(id => [id, 100 * columns[id][i]]))}))};
  });
  const redundancy = assessFactorRedundancy(ranked, ids, {});
  assert.deepEqual(redundancy.suppressedFactorIds, []);
  const warnings = fs.readFileSync(path.join(root, 'docs/validation/fayo-c/factors/action-days.json'));
  assert.equal(sha(warnings), '6f4442b58ead64fcef61e6a8fe7c85010dfd6982e91692808c4a58c006ee3df4');
  const actionWarnings = JSON.parse(warnings).days.filter(([s,d]) => frame.syms.includes(s) && frame.dates.includes(d));
  return {mode:'training-only-descriptive', file, sha256:digest, trainingSessions:frame.dates.length,
    from:frame.dates[0], through:frame.dates.at(-1), symbols:frame.syms.length, firstSignalDay:panels[0].day,
    featureDays:panels.length, matureHorizonSessions:daily.horizons, independentCrossChecks: {
      fields:['momentum60Skip5','return5'], comparedSymbolDays:panels.length * frame.syms.length,
      mismatches:0, zeroRangeExcluded:panels.flatMap(p => p.rows).filter(r => r.values.closeLocation === null).length},
    postHocActionWarnings:actionWarnings.length, warningsUsedAsInputs:false,
    missing:['amihud_illiq20_rmb'], metrics, redundancyBasis:'same-day percentile ranks on common valid rows, no reliability assumed',
    matchedRows:ranked.reduce((n,p) => n+p.rows.length,0), suppressedFactorIds:redundancy.suppressedFactorIds,
    pairs:redundancy.pairs.map(({exactValueEvidence, ...p}) => p),
    pointInTimeCertified:false, performanceCertified:false, canTrade:false, productionWeightsChanged:false, newLockedTrials:0};
}
if (require.main === module) console.log(JSON.stringify(summarize(frameFor(archive())), null, 2));
module.exports = {archive, prefix, existingFeatures, frameFor, summarize};
