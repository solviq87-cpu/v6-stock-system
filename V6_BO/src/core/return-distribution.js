'use strict';

// Type-7 quantiles on a caller-sorted sample of returns in percentage points.
// A singleton has an observed return but cannot describe cross-observation spread.
function returnDistribution(sortedChanges) {
  const n = sortedChanges.length;
  if (n < 2) return {returnIqrPctPoints:null, returnPopulationSdPctPoints:null};
  const mean = sortedChanges.reduce((sum, value) => sum + value, 0) / n;
  const quantile = p => {
    const index = (n - 1) * p, lower = Math.floor(index);
    return sortedChanges[lower] + (index - lower) * (sortedChanges[Math.ceil(index)] - sortedChanges[lower]);
  };
  return {
    returnIqrPctPoints:quantile(.75)-quantile(.25),
    returnPopulationSdPctPoints:Math.sqrt(sortedChanges.reduce((sum, r) => sum+(r-mean)**2, 0)/n)
  };
}
module.exports = {returnDistribution};
