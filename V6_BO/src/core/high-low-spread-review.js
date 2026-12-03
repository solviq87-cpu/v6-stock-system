'use strict';

// Corwin & Schultz (2012), two-day high/low estimator, Table I.
// Called after the existing complete-bar, corporate-action and as-of checks.
function highLowSpreadReview(bars, priceBasis) {
  const counted = { verifiedInsideLimits: 0, limitsUnavailable: 0, priceLimitOrFlat: 0, outsidePriorClose: 0, dateGap: 0 };
  const sums = { verifiedInsideLimits: 0, limitsUnavailable: 0 };
  let negativeEstimates = 0;
  const result = { mode: 'two-day-high-low-estimate', priceBasis, statisticUnit: 'bps',
    counted, verifiedInsideLimitsMeanBps: null, limitsUnavailableMeanBps: null,
    negativeEstimates, executableQuote: false, continuousCalendarCertified: false };
  if (priceBasis !== 'unadjusted') return result;
  const denominator = 3 - 2 * Math.SQRT2;
  function bands(bar) {
    if (bar.high === bar.low || bar.limitLocked === true || bar.limitUp === true || bar.limitDown === true) return 'priceLimitOrFlat';
    const {limitDownPrice: low, limitUpPrice: high} = bar;
    if (!Number.isFinite(low) || !Number.isFinite(high) || low <= 0 || high <= low) return 'limitsUnavailable';
    return bar.low <= low || bar.high >= high ? 'priceLimitOrFlat' : 'verifiedInsideLimits';
  }
  for (let i = 1; i < bars.length; i++) {
    const a = bars[i - 1], b = bars[i], from = Date.parse(a.date), to = Date.parse(b.date);
    // Consecutive observed weekdays one civil day apart. Without an exchange
    // calendar the Friday-to-Monday (and longer) gap is deliberately omitted.
    const left = new Date(from).getUTCDay(), right = new Date(to).getUTCDay();
    if (to - from !== 86400000 || left < 1 || left > 5 || right < 1 || right > 5) { counted.dateGap++; continue; }
    const first = bands(a), second = bands(b);
    if (first === 'priceLimitOrFlat' || second === 'priceLimitOrFlat') { counted.priceLimitOrFlat++; continue; }
    if (a.close < b.low || a.close > b.high) { counted.outsidePriorClose++; continue; }
    const logRange = (h, l) => Math.log(h) - Math.log(l);
    const beta = logRange(a.high,a.low) ** 2 + logRange(b.high,b.low) ** 2;
    const joint = logRange(Math.max(a.high,b.high),Math.min(a.low,b.low));
    const alpha = (Math.sqrt(2 * beta) - Math.sqrt(beta)) / denominator - joint / Math.sqrt(denominator);
    const group = first === 'verifiedInsideLimits' && second === first ? first : 'limitsUnavailable';
    counted[group]++;
    if (alpha < 0) negativeEstimates++;
    sums[group] += 20000 * Math.tanh(Math.max(0,alpha) / 2);
  }
  for (const group of Object.keys(sums)) if (counted[group]) result[group+'MeanBps'] = sums[group] / counted[group];
  result.negativeEstimates = negativeEstimates;
  return result;
}

module.exports = { highLowSpreadReview };
