'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {returnDistribution}=require('../src/core/return-distribution');
const {performanceStatistics}=require('../src/core/performance-statistics');
const {highLowSpreadReview,logRatio}=require('../src/core/high-low-spread-review');
const {ohlcVolatilityResearch}=require('../src/core/ohlc-volatility-research');
const {responseReplay}=require('../src/core/close-response-replay');
const {readResearchCalendar}=require('../src/core/research-calendar-source');

const near=(actual,expected,tol=1e-10)=>{
  assert.ok(Number.isFinite(actual), 'expected a finite value');
  assert.ok(Math.abs(actual-expected)<=tol*Math.max(1,Math.abs(expected)), actual+' != '+expected);
};
const opts={asOf:Date.parse('2026-12-02T17:00:00+08:00'),priceBasis:'unadjusted',symbol:'600000',source:'fixture',sampleSet:'test'};
const days=readResearchCalendar(opts).tradeDates.filter(d=>d>='2026-08-01');
const bars=closes=>closes.map((close,i)=>({date:days[i],open:close,high:close,low:close,close,volume:100,knownAt:opts.asOf}));

test('Type-7 quartiles preserve small middle gaps even with extreme tails',()=>{
  const m=Number.MAX_VALUE;
  assert.equal(returnDistribution([-m,-1e-20,0,1e-20,m]).returnIqrPctPoints,2e-20);
  const pair=returnDistribution([-m,m]);
  assert.equal(pair.returnIqrPctPoints,m);
  assert.equal(pair.returnPopulationSdPctPoints,m);
  near(returnDistribution([1,3,5,9]).returnIqrPctPoints,3.5);
  assert.deepEqual(returnDistribution([4,4,4]),{returnIqrPctPoints:0,returnPopulationSdPctPoints:0});
  assert.throws(()=>returnDistribution([2,1]),/升序/);
  assert.throws(()=>returnDistribution([1,NaN]),/非有限/);
});

test('performance statistics retain ordinary return, drawdown and sample variance definitions',()=>{
  const r=performanceStatistics([{value:110},{value:99},{value:108.9}],{
    initialCash:100,periodsPerYear:3,trades:[{netPnl:1},{netPnl:-1},{netPnl:0}]
  });
  near(r.returnPct,8.9);near(r.maxDrawdownPct,10);
  near(r.annualizedReturnPct,8.9);near(r.annualizedVolatilityPct,20);
  near(r.sharpe,.5);near(r.winRatePct,100/3);
  assert.equal(r.closedTrades,3);
});

test('known one-sided price limit touch is excluded even without the opposite bound',()=>{
  const a={date:'2026-11-23',high:11,low:9,close:10,limitUpPrice:11};
  const b={date:'2026-11-24',high:11,low:9,close:10,limitUpPrice:12,limitDownPrice:8};
  const excluded=highLowSpreadReview([a,b],'unadjusted');
  assert.equal(excluded.counted.priceLimitOrFlat,1);
  assert.equal(excluded.limitsUnavailableMeanBps,null);
  const included=highLowSpreadReview([{...a,limitUpPrice:12,limitDownPrice:8},b],'unadjusted');
  assert.equal(included.counted.verifiedInsideLimits,1);
  near(included.verifiedInsideLimitsMeanBps,2000);
});

test('recovery rates stay finite for synthetic multi-session prices with extreme endpoint ratios',()=>{
  const closes=[1e300,1e200,1e100,1,1e-100,1,1e100,1e200,1e300];
  const r=ohlcVolatilityResearch(bars(closes),opts).sequenceResearch;
  assert.equal(r.status,'descriptive-only');
  assert.equal(r.completedRecoveries,1);
  assert.equal(r.latestRecovery.declineSessions,4);
  assert.equal(r.latestRecovery.recoverySessions,4);
  near(r.latestRecovery.declineLogPerSession,-100*Math.LN10);
  near(r.latestRecovery.recoveryLogPerSession,100*Math.LN10);
});

test('sign-flip groups do not vanish when products of two tiny moves underflow',()=>{
  const closes=Array.from({length:22},(_,i)=>i%2?2e-200:1e-200);
  const input=bars(closes);
  const returns=closes.slice(1).map((v,i)=>logRatio(v,closes[i]));
  const r=responseReplay(input,returns,{clocks:input.map(b=>b.knownAt),calendarAt:opts.asOf,source:'fixture'});
  const groups=r.withinStockStrengthControl.groups;
  assert.equal(groups['above-2pct/multiple-flips'].pending,1);
  assert.equal(groups['above-2pct/at-most-one-flip'],undefined);
  assert.equal(r.canTrade,false);
});
