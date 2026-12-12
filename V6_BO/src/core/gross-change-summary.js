'use strict';
// Original research receipts bind the full return-distribution.js file.
const {returnDistribution}=require('./return-distribution');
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
module.exports = {describeGrossChanges};
