'use strict';

// For positive finite prices, preserve small moves without rounding a/b to a
// less accurate value near 1. The log difference handles ratio overflow/underflow.
function logRatio(a, b) {
  const delta = a - b;
  if (Math.abs(delta) <= b / 2) return Math.log1p(delta / b);
  const ratio = a / b;
  return ratio > 0 && Number.isFinite(ratio) ? Math.log(ratio) : Math.log(a) - Math.log(b);
}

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
  const alphaScale = 1 + Math.SQRT2;
  function bands(bar) {
    if (bar.high === bar.low || bar.limitLocked === true || bar.limitUp === true || bar.limitDown === true) return 'priceLimitOrFlat';
    const {limitDownPrice: low, limitUpPrice: high} = bar;
    const lowKnown = Number.isFinite(low) && low > 0;
    const highKnown = Number.isFinite(high) && high > 0;
    if (lowKnown && highKnown && high <= low) return 'limitsUnavailable';
    // A known limit touch is still observable when the opposite limit is missing.
    if ((lowKnown && bar.low <= low) || (highKnown && bar.high >= high)) return 'priceLimitOrFlat';
    return lowKnown && highKnown ? 'verifiedInsideLimits' : 'limitsUnavailable';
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
    const rootBeta = Math.hypot(logRatio(a.high, a.low), logRatio(b.high, b.low));
    const joint = logRatio(Math.max(a.high, b.high), Math.min(a.low, b.low));
    const alpha = (rootBeta - joint) * alphaScale;
    const group = first === 'verifiedInsideLimits' && second === first ? first : 'limitsUnavailable';
    counted[group]++;
    if (alpha < 0) negativeEstimates++;
    sums[group] += 20000 * Math.tanh(Math.max(0,alpha) / 2);
  }
  for (const group of Object.keys(sums)) if (counted[group]) result[group+'MeanBps'] = sums[group] / counted[group];
  result.negativeEstimates = negativeEstimates;
  return result;
}

module.exports = { highLowSpreadReview, logRatio };
