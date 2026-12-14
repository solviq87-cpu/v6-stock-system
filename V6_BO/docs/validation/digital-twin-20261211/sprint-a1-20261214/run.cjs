'use strict';
// Sprint A1 real-run: 09.b finite index-vs-stock check recomputed from the
// sealed derived pairs, plus honest gate checks for 09.c/d/e/k/s inputs.
// No new data collection, no formal strategy/weight/threshold changes.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..', '..', '..', '..', '..');
const idx = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'index-divergence-result.json'), 'utf8'));
const pairs = idx.computed.derivedPairs;
const sgn = x => (x > 0 ? 'up' : x < 0 ? 'down' : 'flat');
let mismatch = 0;
const sum = { denominator: pairs.length, oppositeIndexDirections: 0, bothIndicesUpStockDown: 0,
  bothIndicesDownStockUp: 0, stockOppositeShanghai: 0, stockOppositeShenzhen: 0, allThreeSameDirection: 0 };
for (const p of pairs) {
  for (const k of ['stock', 'shanghai', 'shenzhen']) if (sgn(p[k].priceChangePct) !== p[k].sign) mismatch++;
  const [a, b, c] = [p.stock.sign, p.shanghai.sign, p.shenzhen.sign];
  if (b !== c && b !== 'flat' && c !== 'flat') sum.oppositeIndexDirections++;
  if (b === 'up' && c === 'up' && a === 'down') sum.bothIndicesUpStockDown++;
  if (b === 'down' && c === 'down' && a === 'up') sum.bothIndicesDownStockUp++;
  if (a !== b && a !== 'flat' && b !== 'flat') sum.stockOppositeShanghai++;
  if (a !== c && a !== 'flat' && c !== 'flat') sum.stockOppositeShenzhen++;
  if (a === b && b === c && a !== 'flat') sum.allThreeSameDirection++;
}
const corr = (xs, ys) => {
  const mx = xs.reduce((s, v) => s + v, 0) / xs.length, my = ys.reduce((s, v) => s + v, 0) / ys.length;
  let num = 0, dx = 0, dy = 0;
  xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); dx += (x - mx) ** 2; dy += (ys[i] - my) ** 2; });
  return num / Math.sqrt(dx * dy);
};
const col = k => pairs.map(p => p[k].priceChangePct);
const { classifyObservedMarket } = require(path.join(root, 'V6_BO/src/core/observed-market-regime'));
const { analyzeMarketBreadth } = require(path.join(root, 'V6_BO/src/core/market-breadth'));
const dec1 = classifyObservedMarket({ date: '2026-12-01', source: 'derived-receipt', stocks: [] }, { asOf: Date.parse('2026-12-14T00:00:00Z') });
const fourStock = analyzeMarketBreadth({ date: '2026-12-11', source: 'five-stock-archive', universeSize: 3478,
  stocks: ['600000', '600050', '600276', '600519'].map(code => ({ code, changePct: 0 })) },
  { asOf: Date.parse('2026-12-14T00:00:00Z') });
const out = {
  scope: 'sprint-a1-20261214', baselineDev: 'cf82be8e',
  indexStock09b: { window: [idx.sample.from, idx.sample.through], pairs: pairs.length,
    signMismatches: mismatch, recomputedSummary: sum, sealedSummary: idx.computed.directionSummary,
    summaryMatchesSealed: JSON.stringify(sum) === JSON.stringify(Object.fromEntries(
      Object.keys(sum).map(k => [k, idx.computed.directionSummary[k]]))),
    windowPriceChangesPct: Object.fromEntries(Object.entries(idx.computed.windowPriceChanges).map(([k, v]) => [k, v.changePct])),
    correlations: { shanghaiShenzhen: corr(col('shanghai'), col('shenzhen')),
      stockShanghai: corr(col('stock'), col('shanghai')), stockShenzhen: corr(col('stock'), col('shenzhen')) },
    decemberObservations: idx.sample.decemberObservations },
  gateChecks: {
    dec1Classify09k09s: { usable: dec1.usable, regime: dec1.regime, reason: dec1.reason },
    fourStockBreadth09cde: { usable: fourStock.usable, reason: fourStock.reason,
      coverage: fourStock.coverage ?? fourStock.coverageRatio ?? null } },
  canTrade: false, executionCertified: false,
};
fs.writeFileSync(path.join(__dirname, 'result.json'), JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify(out, null, 2));
