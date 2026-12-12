'use strict';

// Type-7 quantiles on a caller-sorted sample of returns in percentage points.
// A singleton has an observed return but cannot describe cross-observation spread.
function returnDistribution(sortedChanges) {
  const n = sortedChanges.length;
  for (let i=0; i<n; i++) {
    if (!Number.isFinite(sortedChanges[i])) throw Error('收益样本包含非有限值');
    if (i && sortedChanges[i]<sortedChanges[i-1]) throw Error('收益样本必须按升序排列');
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
  // Type-7 IQR is the sum of the weighted adjacent gaps between the
  // two quartile indices. Do not normalize quartiles by the entire range:
  // extreme tail values could erase representable differences in the middle.
  const lower=(n-1)*.25, upper=(n-1)*.75;
  let iqr=0;
  for (let i=Math.floor(lower); i<Math.ceil(upper); i++) {
    const weight=Math.min(upper,i+1)-Math.max(lower,i);
    const left=sortedChanges[i], right=sortedChanges[i+1];
    const gap=right-left;
    iqr+=Number.isFinite(gap)?weight*gap:right*weight-left*weight;
  }
  let squared=0;
  for (let i=0; i<n; i++) squared+=(normalized(i)-mean)**2;
  const returnIqrPctPoints=iqr;
  const returnPopulationSdPctPoints=Math.min(1,Math.sqrt(squared/n))*scale;
  if (!Number.isFinite(returnIqrPctPoints)) throw Error('收益分布数值超出可计算范围');
  return {returnIqrPctPoints, returnPopulationSdPctPoints};
}
// Equal-weight complete session means (or individual observations when
// explicitly labelled by the consumer). No independence or precision claim.
function describeGrossChanges(values){
  if(!Array.isArray(values)||values.length===0)return null;
  const sorted=Array.from(values).sort((a,b)=>a-b),n=sorted.length,i=Math.floor(n/2);
  if(sorted.some(x=>!Number.isFinite(x)||x< -100))return null;
  let spread;
  try{spread=returnDistribution(sorted);}catch{return null;}
  const medianPct=n%2?sorted[i]:sorted[i-1]/2+sorted[i]/2;
  return {method:'gross-change-type7-v1',n,minPct:sorted[0],medianPct,maxPct:sorted.at(-1),...spread};
}
module.exports = {returnDistribution,describeGrossChanges};
