'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {indexForecast,runAdaptiveResearch}=require('../src/core/adaptive-market-lab');
const {fixture}=require('./helpers/adaptive-fixture');
function series(n=230) {
 return Array.from({length:n},(_,i)=>{
  const date=new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10);
  return {date,close:100+i*.3+Math.sin(i)*.1,knownAt:date+'T15:05:00+08:00'};
 });
}
test('residual intervals use the finite-sample rank on errors of prior frozen points only',()=>{
 const bars=series(),r=indexForecast(bars);
 for(let i=0;i<r.history.length;i++){
  const h=r.history[i],interval=h.returnInterval;
  const residuals=r.history.slice(0,i).flatMap(p=>{
   const at=bars.findIndex(b=>b.date===p.date),next=bars[at+1];
   if(p.expectedReturnPct===null||!next||next.date>h.date)return [];
   return [Math.abs((next.close/bars[at].close-1)*100-p.expectedReturnPct)];
  }).slice(-100).sort((a,b)=>a-b);
  assert.equal(interval.calibrationSamples,residuals.length);
  if(interval.status!=='available-descriptive')continue;
  const q=residuals[Math.ceil((residuals.length+1)*.9)-1];
  assert.equal(interval.lowerPct,h.expectedReturnPct-q);
  assert.equal(interval.upperPct,h.expectedReturnPct+q);
  assert.ok(interval.calibrationThrough<=h.date);
 }
 const review=r.outOfSample.returnIntervalReview;
 assert.ok(review.evaluated>100);
 assert.equal(review.evaluated,review.feedback.length);
 assert.equal(review.empiricalCoverage,review.feedback.filter(x=>x.covered).length/review.evaluated);
 assert.equal(review.policy.coverageGuaranteed,false);
 assert.ok(review.feedback.every(x=>x.forecastDate<x.outcomeDate));
});
test('seeded future perturbations leave the entire earlier prediction history unchanged',()=>{
 let seed=684512;
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
 for(let k=0;k<40;k++){
  const cut=90+Math.floor(random()*60),bars=series(),before=indexForecast(bars.slice(0,cut));
  const after=bars.map((b,i)=>i<cut?b:{...b,close:b.close*(.8+random()*.4)});
  assert.deepEqual(indexForecast(after).history.slice(0,before.history.length),before.history,'seed 684512 round '+k);
 }
});
test('late observations and too few mature residuals cannot produce an interval',()=>{
 const bars=series();
 bars[50].knownAt=bars[75].knownAt;
 const r=indexForecast(bars);
 for(const h of r.history.filter(h=>h.date>=bars[50].date&&h.date<bars[75].date)){
  assert.equal(h.returnInterval.status,'input-unavailable');
  assert.equal(h.returnInterval.lowerPct,null);
 }
 assert.equal(indexForecast(series(45)).latest.returnInterval.status,'insufficient-mature-residuals');
});
test('interval width exposes a volatility shock without changing the forecast rule',()=>{
 const bars=series(),base=indexForecast(bars),shocked=structuredClone(bars);
 for(let i=170;i<shocked.length;i++)shocked[i].close*=i%2?1.05:.95;
 const after=indexForecast(shocked);
 const width=r=>r.latest.returnInterval.upperPct-r.latest.returnInterval.lowerPct;
 assert.ok(width(after)>width(base)*10);
 assert.deepEqual(after.history.filter(h=>h.date<bars[170].date),base.history.filter(h=>h.date<bars[170].date));
 assert.equal(after.outOfSample.returnIntervalReview.coverageGuaranteed,false);
});
test('normal research entry exposes intervals and paired zero-return error baseline',()=>{
 const r=runAdaptiveResearch(fixture(110));
 for(const index of Object.values(r.indexModels)){
  assert.ok(index.outOfSample.returnIntervalReview);
  assert.equal(index.outOfSample.pointComparison.pairedSameOutcomes,true);
 }
 assert.equal(r.canTrade,false);
 assert.equal(r.learning.liveRulesChanged,false);
});
