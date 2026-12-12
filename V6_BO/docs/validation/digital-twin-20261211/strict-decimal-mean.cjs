'use strict';

// Exact arithmetic for isolated DTL research. Inputs must retain their decimal
// text; accepting Numbers here would conceal precision already lost upstream.
const MAX_TEXT_LENGTH = 64;
const MAX_PLACES = 18;
const PERIODS = [5, 10, 20];

function decimal(value) {
  if (typeof value !== 'string' || value.length > MAX_TEXT_LENGTH ||
      !/^\d+(?:\.\d+)?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  if (fraction.length > MAX_PLACES) return null;
  const coefficient = BigInt(whole + fraction);
  if (coefficient <= 0n) return null;
  return { coefficient, places: fraction.length };
}

/** Compare a positive decimal close with an exact, nonempty mean of up to 20 values.
 * Returns -1/0/1, or null when any required price is unavailable/invalid.
 */
function compareDecimalMean(close, values) {
  if (!Array.isArray(values) || values.length === 0 || values.length > 20) return null;
  const price = decimal(close);
  if (price === null) return null;
  const window = [];
  let places = price.places;
  for (const value of values) {
    const parsed = decimal(value);
    if (parsed === null) return null;
    window.push(parsed);
    places = Math.max(places, parsed.places);
  }
  const scaled = value => value.coefficient * 10n ** BigInt(places - value.places);
  // Compare close * count with the sum. No rounded mean is ever constructed.
  const left = scaled(price) * BigInt(window.length);
  const right = window.reduce((sum, value) => sum + scaled(value), 0n);
  return left > right ? 1 : left < right ? -1 : 0;
}

/** Strictly above all three complete 5/10/20-close windows; null wins over false.
 * This predicate grants no signal, trading, notification, or promotion authority.
 */
function strictlyAboveMeans(close, windows) {
  if (!Array.isArray(windows) || windows.length !== PERIODS.length ||
      !PERIODS.every((period, i) => Array.isArray(windows[i]) && windows[i].length === period)) return null;
  const comparisons = windows.map(values => compareDecimalMean(close, values));
  if (comparisons.some(value => value === null)) return null;
  return comparisons.every(value => value === 1);
}

module.exports = Object.freeze({ compareDecimalMean, strictlyAboveMeans });
