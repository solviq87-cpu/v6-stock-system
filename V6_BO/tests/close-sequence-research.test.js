'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {ohlcVolatilityResearch:study}=require('../src/core/ohlc-volatility-research');
const {researchLiveMarket}=require('../src/core/live-market-research');
const {readResearchCalendar}=require('../src/core/research-calendar-source');
const opts={asOf:Date.parse('2026-12-02T17:00:00+08:00'),priceBasis:'unadjusted',symbol:'600000',source:'fixture',sampleSet:'test'};
const days=readResearchCalendar(opts).tradeDates.filter(d=>d>='2026-08-01');
const bars=closes=>closes.map((close,i)=>({date:days[i],open:close,high:close,low:close,close,volume:100,knownAt:opts.asOf}));
const project=xs=>study(bars(xs),opts).sequenceResearch;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} != ${b}`);
test('path diagnostics keep zero returns as run boundaries, and only recognize a recovery on its actual close',()=>{
 const prefix=[10,11,12,11,11,10,11,12], r=project(prefix);
 assert.equal(r.longestPositive,2);assert.equal(r.longestNegative,1);assert.equal(r.flips,2);assert.equal(r.comparablePairs,4);
 assert.equal(r.latestRecovery.peak,days[2]);assert.equal(r.latestRecovery.trough,days[5]);
 assert.equal(r.latestRecovery.confirmedAtClose,days[7]);assert.equal(r.latestRecovery.newClosingHigh,false);
 assert.equal(project(prefix.slice(0,-1)).completedRecoveries,0);
 const continued=project([...prefix,11,10]);assert.equal(continued.ongoingDrawdown.sessions,2);assert.deepEqual(r.latestRecovery,continued.latestRecovery);
 near(r.logReturnExcludingLargestGain,Math.log(12/10)-Math.log(11/10));assert.equal(r.firstAvailableAt,opts.asOf);
});
test('constant and tied samples disclose effective entropy count and preserve undefined denominators',()=>{
 const flat=project(Array(42).fill(10));assert.equal(flat.permutationEntropy.usableTriplets,0);
 assert.equal(flat.permutationEntropy.tiedTriplets,40);assert.equal(flat.permutationEntropy.normalized,null);
 assert.equal(flat.varianceRatios[0].ratio,null);assert.equal(flat.serial[0].ljungBoxQ,null);assert.equal(flat.flipFraction,null);
 const monotone=project(Array.from({length:40},(_,i)=>10+i));near(monotone.permutationEntropy.normalized,0);
 assert.equal(project([10,11,12,13]).permutationEntropy.normalized,null);
});
test('same-symbol known-at/calendar gate rejects gaps, holidays, subject mixing, future or unfinished closes',()=>{
 const b=bars([10,11,10,12,10]);
 for(const variant of [b.filter((_,i)=>i!==2),b.map((r,i)=>i===2?{...r,date:'2026-08-08'}:r),
  b.map((r,i)=>i===2?{...r,code:'000001'}:r),b.map((r,i)=>i===4?{...r,provider:'other'}:r),
  b.map((r,i)=>i===2?{...r,knownAt:Date.parse(r.date+'T13:00:00+08:00')}:r),
  b.map((r,i)=>i===2?{...r,knownAt:opts.asOf+1}:r),b.map((r,i)=>i===3?{...r,volume:0}:r)]){
  assert.notEqual(study(variant,opts).sequenceResearch?.status,'descriptive-only');
 }
 assert.notEqual(study(b,{...opts,symbol:'920001'}).sequenceResearch?.status,'descriptive-only');
});
test('lag statistics and debiased overlapping variance ratio independently match direct block-return calculation',()=>{
 const closes=Array.from({length:55},(_,i)=>100+10*Math.sin(i)+i/3);
 const seq=project(closes),r=closes.slice(1).map((x,i)=>Math.log(x/closes[i])),n=r.length,mean=r.reduce((s,x)=>s+x,0)/n;
 const denom=r.reduce((s,x)=>s+(x-mean)**2,0);let qsum=0;
 for(const a of seq.serial){const lag=a.lag, corr=r.slice(lag).reduce((s,x,i)=>s+(x-mean)*(r[i]-mean),0)/denom;
  qsum+=corr*corr/(n-lag);near(a.autocorrelation,corr);near(a.ljungBoxQ,n*(n+2)*qsum);}
 for(const {q,ratio} of seq.varianceRatios){
  const blocks=closes.slice(q).map((p,i)=>Math.log(p/closes[i])-q*mean);
  const variance=blocks.reduce((s,r)=>s+r*r,0)/(q*blocks.length*(1-q/n));
  near(ratio,variance/(denom/(n-1)));
 }
});
test('single market fetch derives dispersion and local HHI from eligible original quote times only',async()=>{
 const now=Date.parse('2026-11-27T10:00:00+08:00'), changes=[-2,-1,0,1,8];
 const snapshot={date:'2026-11-27',source:'eastmoney-clist-unverified-live',universeSize:5,retrievedAt:new Date(now).toISOString(),
  stocks:changes.map((pctChange,i)=>({code:String(i+1).padStart(6,'0'),pctChange,amount:i===0?null:5,vendorQuoteAt:now}))};
 let fetches=0;
 const study=await researchLiveMarket({now,fetchSnapshot:async()=>{fetches++;return snapshot;}});
 assert.equal(fetches,1);assert.equal(study.recentStructure.returnIqrPctPoints,2);
 near(study.recentStructure.returnPopulationSdPctPoints,Math.sqrt(12.56));
 assert.equal(study.recentStructure.observedAmountHHI,.25);assert.equal(study.recentStructure.turnoverHHI,null);
 const stale=await researchLiveMarket({now:now+90001,fetchSnapshot:async()=>snapshot});
 assert.equal(stale.recentStructure.returnIqrPctPoints,null);assert.equal(stale.recentStructure.observedAmountHHI,null);
});
test('frozen positive-run starts use only available prior sessions; forward labels mature separately',()=>{
 const closes=[...Array(21).fill(10),11,12,13,14,15,14,13,14,15,16];
 const r=project(closes).responseReplay, partial=project(closes.slice(0,24)).responseReplay;
 assert.equal(partial.rules.positiveRun3.starts,1);
 assert.equal(partial.rules.positiveRun3.horizons[1].pending,1);
 assert.deepEqual(partial.rules.positiveRun3.firstStart,r.rules.positiveRun3.firstStart);
 assert.equal(r.rules.positiveRun3.firstStart.session,days[23]);
 assert.equal(r.rules.positiveRun3.availableAtOriginalDecision,0);
 assert.equal(r.rules.positiveRun3.starts,2);
 assert.equal(r.rules.positiveRun3.completeEpisodes,1);assert.equal(r.rules.positiveRun3.completedSessionTotal,3);
 for(const h of [1,3,5])assert.equal(r.rules.positiveRun3.horizons[h].mature+r.rules.positiveRun3.horizons[h].pending,2);
 assert.equal(r.canTrain,false);assert.equal(r.canTrade,false);
});
test('conditional response excludes ambiguous or future amount and preserves distinct volume and missing labels',()=>{
 const xs=Array.from({length:32},(_,i)=>10+(i%5));
 const input=bars(xs).map((bar,i)=>({...bar,amount:100+i,amountUnit:'CNY',volumeUnit:'shares'}));
 const replay=rows=>study(rows,opts).sequenceResearch.responseReplay;
 const r=replay(input);assert.equal(r.fiveSessionConditionalResponse.amountPairs,11);
 assert.equal(r.fiveSessionConditionalResponse.volumePairs,11);
 const drop=replay(input.map((b,i)=>i===25?{...b,amountKnownAt:opts.asOf+1}:b));
 assert.equal(drop.fiveSessionConditionalResponse.amountPairs,9);
 assert.equal(drop.fiveSessionConditionalResponse.volumePairs,11);
 assert.equal(replay(input.map(b=>({...b,amountUnit:'USD',volumeUnit:undefined}))).fiveSessionConditionalResponse.amountPairs,0);
 const g=Object.values(r.withinStockStrengthControl.groups);
 assert.equal(g.reduce((a,v)=>a+v.mature,0),6);
 assert.equal(g.reduce((a,v)=>a+v.pending,0),5);
});
