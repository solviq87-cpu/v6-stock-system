'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {quoteUseEligibility,quoteSnapshotFields,baseQuoteEligibility}=require('../src/core/quote-observation-view');
const {watchConditionAlert}=require('../src/core/watch-condition-alert');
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

test('a fresh receipt cannot promote replay, stale or disputed evidence through a snapshot or stock watch',()=>{
 const item={code:'002197',condition:{direction:'above',price:9,approachDistance:1,expiresAt:now+60000}};
 const valid=row({stale:false,quoteAt:now-15000});
 assert.ok(watchConditionAlert(item,valid,{now}));
 assert.equal(watchConditionAlert(item,valid,{now:now+1}),null);
 assert.equal(baseQuoteEligibility(valid,now+1).screeningEligible,true);
 for(const patch of [
  {replay:true},{isSimulated:true},{demo:true},{testSample:true},{real:false},{replay:'false'},
  {status:'mock'},{state:'REPLAY'},{isSimulated:0},{testSample:1},{real:'true'},
  {quoteMode:'replay'},{mode:'REPLAY'},{mode:'cached'},{quoteMode:'cache-only'},
  {quoteSource:'eastmoney-replay'},{quoteProvider:'eastmoney-cached'},{quoteStatus:'replayed'},
  {quoteSource:'eastmoney-cache'},{quoteProvider:'eastmoney-cache'},{quoteStatus:'cache-only'},{isStale:true},
  {quoteSource:'akshare-cache'},{quoteSource:'tonghuashun-cache'},
  {stale:true},{stale:'false'},{quoteStatus:'invalid'},{quoteFreshness:'missing'},
  {quoteMissingReason:'conflicting-quote-evidence'},{quoteMissingReason:'stale'},
  {quoteMissingReason:'delayed'},{quoteMissingReason:'research-only'},
  {quoteMissingReason:'source-time-unavailable'},{quoteSource:'cache'}
 ]){
  const original=row(patch),copy={...row(),...quoteSnapshotFields(original)};
  for(const q of [original,copy]){
   const view=quoteUseEligibility(q,now),label=JSON.stringify(patch);
   assert.equal(view.canTrade,false,label);
   assert.equal(view.canNotify,false,label);
   assert.equal(view.quoteAt,original.quoteAt,label);
   assert.equal(view.quoteSource,original.quoteSource,label);
   assert.equal(watchConditionAlert(item,q,{now}),null,label);
   assert.equal(baseQuoteEligibility(q,now).eligible,false,label);
  }
 }
});

test('the base window tolerates only an expired instant timestamp, never another negative declaration',()=>{
 const projected=row({quoteAt:now-600000,quoteFreshness:'stale',quoteMissingReason:'stale',
   baseAnalysisAllowed:true,canTrade:false,canNotify:false});
 assert.equal(quoteUseEligibility(projected,now).canNotify,false);
 assert.equal(baseQuoteEligibility(projected,now).screeningEligible,true);
 for(const patch of [{mode:'replay'},{stale:true},{quoteStatus:'invalid'},{quoteMissingReason:'delayed'},
    {quoteMissingReason:'conflicting-quote-evidence'}])
  assert.equal(baseQuoteEligibility({...projected,...patch},now).eligible,false,JSON.stringify(patch));
});
