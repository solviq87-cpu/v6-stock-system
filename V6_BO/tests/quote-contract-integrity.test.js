'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {quoteUseEligibility,quoteSnapshotFields}=require('../src/core/quote-observation-view');
const now=Date.parse('2026-12-04T10:45:00+08:00');
const row=extra=>({code:'002197',price:10,pct:0,quoteSource:'eastmoney',quoteAt:now-1000,receivedAt:now,
 quoteMode:'public-live-unverified',canTrade:true,canNotify:true,...extra});
for(const [label,extra] of Object.entries({vendorClock:{vendorQuoteAt:now-86400000},aliasClock:{quoteTimestamp:now-86400000},
 identity:{symbol:'600000'},qfq:{priceBasis:'qfq'},hfq:{priceBasis:'hfq'},unknownBasis:{priceBasis:null},
 adjustment:{adjustment:'qfq'},adjust:{adjust:'qfq'},adjustmentEnvelope:{priceAdjustment:{mode:'qfq'}},halt:{halt:true},malformedHalt:{halt:'true'}}))
 test(label+' cannot pass the original gate or become eligible after snapshot projection',()=>{
  const r=row(extra),q=quoteUseEligibility(r,now);assert.equal(q.canTrade,false);assert.equal(q.canNotify,false);
  const copied={code:r.code,price:r.price,...quoteSnapshotFields(r)};
  assert.equal(quoteUseEligibility(copied,now).canTrade,false);assert.equal(quoteUseEligibility(copied,now).canNotify,false);
 });
test('a matching original clock and explicitly unadjusted zero-return quote retain the existing gate',()=>{
 const r=row({priceBasis:'unadjusted',vendorQuoteAt:now-1000,quoteTimestamp:now-1000,symbol:'002197'});
 assert.equal(quoteUseEligibility(r,now).canTrade,true);assert.equal(quoteUseEligibility(r,now+14001).canTrade,false);
});

test('missing source use permission cannot certify decision breadth',()=>{
 const {currentMarketRows}=require('../src/core/market-breadth');
 const sample=row({volume:100});delete sample.canTrade;
 assert.equal(currentMarketRows([sample],now).quality.decisionEligible,false);
});
