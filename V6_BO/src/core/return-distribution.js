'use strict';

// Type-7 quantiles on a caller-sorted sample of returns in percentage points.
// A singleton has an observed return but cannot describe cross-observation spread.
function returnDistribution(sortedChanges) {
  const n = sortedChanges.length;
  for (let i=0; i<n; i++) {
    if (!Number.isFinite(sortedChanges[i])) throw Error('收益样本包含非有限值');
  }
  if (n < 2) return {returnIqrPctPoints:null, returnPopulationSdPctPoints:null};
  const min=sortedChanges[0], max=sortedChanges[n-1];
  // Center near the quartiles so a large common offset does not erase the IQR.
  let origin=sortedChanges[Math.floor((n-1)/2)];
  let scale=Math.max(origin-min,max-origin);
  if (!Number.isFinite(scale)) {
    origin=0;
    scale=Math.max(Math.abs(min),Math.abs(max));
  }
  if (scale===0) return {returnIqrPctPoints:0, returnPopulationSdPctPoints:0};
  const normalized=i=>(sortedChanges[i]-origin)/scale;
  let sum=0;
  for (let i=0; i<n; i++) sum+=normalized(i);
  const mean=sum/n;
  const quantile = p => {
    const index = (n - 1) * p, lower = Math.floor(index);
    const lo=normalized(lower), hi=normalized(Math.ceil(index));
    return lo+(index-lower)*(hi-lo);
  };
  let squared=0;
  for (let i=0; i<n; i++) squared+=(normalized(i)-mean)**2;
  const returnIqrPctPoints=(quantile(.75)-quantile(.25))*scale;
  const returnPopulationSdPctPoints=Math.min(1,Math.sqrt(squared/n))*scale;
  if (!Number.isFinite(returnIqrPctPoints)) throw Error('收益分布数值超出可计算范围');
  return {returnIqrPctPoints, returnPopulationSdPctPoints};
}
module.exports = {returnDistribution};
