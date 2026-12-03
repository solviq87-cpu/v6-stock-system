'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {ohlcVolatilityResearch:study}=require('../src/core/ohlc-volatility-research');
const day=i=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10);
const options={asOf:Date.parse('2026-12-02T16:00:00+08:00'),priceBasis:'unadjusted',source:'synthetic-arithmetic-fixture'};
function bars(count=4){let previous=100;return Array.from({length:count},(_,i)=>{
 const o=i?[-.01,0,.01][(i-1)%3]:0,c=i?[.01,-.01,0][(i-1)%3]:0,open=previous*Math.exp(o),close=open*Math.exp(c);previous=close;
 return {date:day(i),open,close,high:open*Math.exp(.02),low:open*Math.exp(-.02),volume:100,complete:true};
});}
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-12,`${actual} != ${expected}`);
test('four OHLC estimators and jump decomposition match hand-computable three-return path',()=>{
 const result=study(bars(),options),n=3,k=.34/(1.34+(n+1)/(n-1)),rs=.0008;
 assert.equal(result.status,'descriptive-only');assert.equal(result.sample.returnObservations,3);
 near(result.estimates.parkinson.dailyVariance,.0004/Math.LN2);
 near(result.estimates.garmanKlass.dailyVariance,.0008-(2*Math.LN2-1)*(.0002/3));
 near(result.estimates.rogersSatchell.dailyVariance,rs);
 near(result.estimates.yangZhang.dailyVariance,.0001+k*.0001+(1-k)*rs);
 near(result.estimates.closeToClose.dailyVariance,.0001);
 near(result.decomposition.overnightSquared,.0002);near(result.decomposition.intradaySquared,.0002);
 near(result.decomposition.crossTerm,-.0002);near(result.decomposition.realizedClosePath,.0002);near(result.decomposition.reconciliationError,0);
 assert.equal(result.pathRisk.empiricalES5LossPct,null);assert.equal(result.pointInTimeCertified,false);assert.equal(result.canTrade,false);assert.equal(result.canNotify,false);
});
test('independent pairwise sample variance equals stable recurrence and scale transformation preserves estimates',()=>{
 const input=bars(103),r=study(input,options);
 const xs=input.slice(1).map((b,i)=>Math.log(b.close/input[i].close));let pairwise=0;
 for(let i=0;i<xs.length;i++)for(let j=i+1;j<xs.length;j++)pairwise+=(xs[i]-xs[j])**2;
 near(r.estimates.closeToClose.dailyVariance,pairwise/(xs.length*(xs.length-1)));
 const scaled=input.map(b=>({...b,...Object.fromEntries(['open','high','low','close'].map(k=>[k,b[k]*7]))}));
 const x=study(scaled,options);for(const key of Object.keys(r.estimates))near(r.estimates[key].dailyVariance,x.estimates[key].dailyVariance);
 const sorted=xs.map(Math.expm1).sort((a,b)=>a-b),mass=xs.length*.05,whole=Math.floor(mass);
 near(r.pathRisk.empiricalES5LossPct,-100*(sorted.slice(0,whole).reduce((a,b)=>a+b,0)+(mass-whole)*sorted[whole])/mass);
});
test('constant paths are zero while missing/zero volume, partial bars and mixed adjustment are rejected',()=>{
 const input=bars(5).map(b=>({...b,open:100,close:100,high:100,low:100}));
 const r=study(input,options);for(const x of Object.values(r.estimates))assert.equal(x.dailyVariance,0);
 assert.equal(r.pathRisk.ulcerIndexPct,0);assert.equal(r.pathRisk.maxUnderwaterObservedBars,0);
 for(const patch of [{volume:0},{volume:null},{complete:false},{suspended:true},{corporateAction:true},{priceBasis:'qfq'},{high:90},{date:'2025-02-30'},{receivedAt:options.asOf+1},{knownAt:null}]){
  const changed=structuredClone(input);Object.assign(changed[2],patch);const out=study(changed,options);
  assert.equal(out.status,'not-evaluated',JSON.stringify(patch));assert.equal(out.estimates,null);
 }
 for(const patch of [{priceBasis:null},{periodsPerYear:0},{asOf:Date.parse(day(4)+'T14:59:59+08:00')}])assert.equal(study(input,{...options,...patch}).status,'not-evaluated');
});
test('underwater durations and ulcer index describe observed path without manufacturing recovery',()=>{
 const input=[100,90,80,100,95].map((close,i)=>({date:day(i),open:close,high:close,low:close,close,volume:100,complete:true}));
 const r=study(input,options);near(r.pathRisk.ulcerIndexPct,Math.sqrt((0+100+400+0+25)/5));
 near(r.pathRisk.maxDrawdownPct,20);assert.equal(r.pathRisk.maxUnderwaterObservedBars,2);
 assert.deepEqual(r.pathRisk.completedUnderwaterObservedBars,[2]);assert.equal(r.pathRisk.ongoingUnderwaterObservedBars,1);
});
test('all prefixes preserve independent formulas, frozen inputs and source identity',()=>{
 const input=bars(40),snapshot=structuredClone(input);
 for(let end=4;end<=input.length;end++){
  const prefix=input.slice(0,end),before=study(prefix,options);study(input,options);
  assert.deepEqual(study(prefix,options),before);
  const ranges=prefix.slice(1).map(b=>Math.log(b.high/b.low)**2/(4*Math.LN2));
  near(before.estimates.parkinson.dailyVariance,ranges.reduce((a,b)=>a+b,0)/ranges.length);
 }
 assert.deepEqual(input,snapshot);const a=study(input,options);a.formulas.parkinson='tampered';assert.notEqual(study(input,options).formulas.parkinson,'tampered');
});

test('two-day high-low spread is an explicitly conditional estimate and skips gaps, locks and missing calendar days',()=>{
 const row=(date,rest={})=>({date,open:100,high:101,low:99,close:100,volume:100,limitDownPrice:90,limitUpPrice:110,...rest});
 const raw=[row('2026-11-23'),row('2026-11-24'),row('2026-11-25'),row('2026-11-26')];
 let r=study(raw,options).estimatedSpread;
 assert.ok(Math.abs(r.verifiedInsideLimitsMeanBps-200)<1e-10);
 assert.equal(r.counted.verifiedInsideLimits,3);assert.equal(r.executableQuote,false);
 const gap=raw.map(b=>({...b}));delete gap[0].limitUpPrice;Object.assign(gap[2],{open:105,low:104,high:106,close:105});gap[3].limitLocked=true;
 r=study(gap,options).estimatedSpread;
 assert.equal(r.counted.limitsUnavailable,1);assert.equal(r.counted.outsidePriorClose,1);assert.equal(r.counted.priceLimitOrFlat,1);
 const missing=raw.map((b,i)=>i>=2?{...b,date:i===2?'2026-11-27':'2026-11-30'}:b);
 assert.equal(study(missing,options).estimatedSpread.counted.dateGap,2);
 assert.equal(study(raw,{...options,priceBasis:'qfq'}).estimatedSpread.verifiedInsideLimitsMeanBps,null);
});
