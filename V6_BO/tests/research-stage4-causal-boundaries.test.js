'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {causalBandpass,causalCycleSeries,assessWarmup}=require('../src/core/research-causal-cycle');
const {kalmanLocalTrend,emaSeries}=require('../src/core/research-kalman-trend');
const bars=values=>values.map((close,i)=>({day:new Date(Date.UTC(2024,0,i+1)).toISOString().slice(0,10),close}));
const sine=Array.from({length:200},(_,i)=>50+5*Math.sin(2*Math.PI*i/20));
test('S4-A05-001 appending valid future observations never changes previous cycle values or availability',()=>{
 const previous=bars(sine.slice(0,80));
 const a=causalCycleSeries(previous,{tolerance:1e-3});
 const future=bars([...sine.slice(0,80),...Array.from({length:120},(_,i)=>50000+10000*Math.sin(i))]);
 const b=causalCycleSeries(future,{tolerance:1e-3});
 assert.deepEqual(a.points,b.points.slice(0,80));
 const full=causalCycleSeries(bars(sine),{tolerance:1e-3});
 for(const n of [1,2,10,79,80,120,200])assert.deepEqual(causalCycleSeries(bars(sine.slice(0,n)),{tolerance:1e-3}).points,full.points.slice(0,n));
});
test('S4-A05-001 a short sample cannot certify its last point by comparing the full input with itself',()=>{
 const r=causalCycleSeries(bars(sine.slice(0,20)),{tolerance:1e-3});
 assert.ok(r.points.every(p=>p.status==='warmup'));
 assert.equal(r.warmup.sampleFitted,false);assert.equal(r.warmup.certificate,'initial-state-assumption-only');
 assert.equal(r.warmup.stable,false);assert.ok(r.warmup.warmupEnd>20);
});
test('S4-A05-001 initialization memory budget is fixed by parameters, not financial performance or later volatility',()=>{
 const r=causalCycleSeries(bars(sine),{tolerance:1e-3}),flat=causalCycleSeries(bars(Array(200).fill(50)),{tolerance:1e-3});
 assert.equal(r.warmup.warmupEnd,flat.warmup.warmupEnd);
 assert.ok(r.warmup.warmupEnd>3&&r.warmup.warmupEnd<200);
 assert.ok(r.points.slice(0,r.warmup.warmupEnd-1).every(p=>p.status==='warmup'));
 assert.ok(r.points.slice(r.warmup.warmupEnd-1).every(p=>p.status==='ok'));
 assert.ok(causalBandpass(Array(20).fill(0)).every(x=>x===0));
 const offline=assessWarmup(sine,v=>causalBandpass(v),{tolerance:1e-3});
 assert.equal(offline.retrospective,true);assert.equal(offline.canTrain,false);
});
test('S4-A03-001 a missing-observation prefix exists before the first future observed price',()=>{
 const prefix=bars([null,null]);const frozen=kalmanLocalTrend(prefix),later=kalmanLocalTrend(bars([null,null,100,101]));
 assert.equal(frozen.reason,'no-observations');assert.equal(frozen.points.length,2);
 assert.deepEqual(frozen.points,later.points.slice(0,2));
 assert.ok(frozen.points.every(p=>p.level===null&&p.slope===null&&p.ema===null&&p.observed===false));
});
test('A03 all valid prefixes retain complete point values, suspension flags and EMA baseline',()=>{
 const series=bars(Array.from({length:70},(_,i)=>i<3||i%11===0?null:100+Math.sin(i)*2));
 const full=kalmanLocalTrend(series);
 for(let n=1;n<=series.length;n++)assert.deepEqual(kalmanLocalTrend(series.slice(0,n)).points,full.points.slice(0,n));
 assert.ok(Math.abs(kalmanLocalTrend(bars(Array(30).fill(50))).points.at(-1).slope)<1e-12);
 assert.deepEqual(emaSeries([null,null,10,null,10],3),[null,null,10,10,10]);
});
test('A03/A05 reject impossible dates instead of accepting lexically ordered date strings',()=>{
 for(const compute of [kalmanLocalTrend,causalCycleSeries]){
  for(const day of ['2026-02-30','2026-13-01'])assert.equal(compute([{day,close:50}]).status,'unknown');
 }
});
test('A03/A05 price fields reject nonpositive or nonfinite observations',()=>{
 for(const compute of [kalmanLocalTrend,causalCycleSeries])for(const close of [0,-1,NaN,Infinity])assert.equal(compute(bars([close])).status,'unknown');
});
test('A03/A05 numerical overflow and invalid tolerance never produce ready NaNs',()=>{
 assert.equal(causalBandpass([Number.MAX_VALUE,Number.MAX_VALUE,-Number.MAX_VALUE]),null);
 const r=kalmanLocalTrend(bars([10,11,12]),{qLevel:Number.MAX_VALUE,qSlope:Number.MAX_VALUE,obsVar:Number.MAX_VALUE});
 assert.equal(r.status,'unknown');assert.equal(r.reason,'numerical-instability');
 assert.ok(r.points.every(p=>[p.level,p.slope,p.ema].every(x=>x===null||Number.isFinite(x))));
 assert.equal(causalCycleSeries(bars(sine),{tolerance:0}).status,'unknown');
});
test('A05 the declared initialization-error envelope bounds independent homogeneous recurrences',()=>{
 for(const period of [4,20,100,500])for(const bandwidth of [.1,.3,.8]){
  const tolerance=1e-3,initialStateBound=2;
  const r=causalCycleSeries(bars([50]),{period,bandwidth,tolerance,initialStateBound});
  const {alpha,warmupEnd}=r.warmup,theta=2*Math.PI/period;
  const envelope=n=>initialStateBound*alpha**n*(1+alpha)/Math.abs(Math.sin(theta));
  assert.ok(envelope(warmupEnd)<=tolerance*(1+1e-12));
  if(warmupEnd>3)assert.ok(envelope(warmupEnd-1)>tolerance*(1-1e-12));
  for(const e1 of [-2,2])for(const e2 of [-2,2]){
   let last=e1,previous=e2;
   for(let n=1;n<=warmupEnd+10;n++){
    const next=2*alpha*Math.cos(theta)*last-alpha*alpha*previous;previous=last;last=next;
    assert.ok(Math.abs(next)<=envelope(n)+1e-10);
    if(n>=warmupEnd)assert.ok(Math.abs(next)<=tolerance+1e-10);
   }
  }
 }
 const a=causalCycleSeries(bars(sine),{tolerance:.001,initialStateBound:1});
 const b=causalCycleSeries(bars(sine.map(x=>4*x)),{tolerance:.004,initialStateBound:4});
 assert.equal(a.warmup.warmupEnd,b.warmup.warmupEnd,'changing units scales the declared error budget as well');
});
