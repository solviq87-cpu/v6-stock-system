'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {aShareCalendarDate,MAX_MARKET_INSTANT}=require('../src/core/a-share-calendar');
const {quoteObservationView,quoteUseEligibility,fundsObservationView,klineObservation}=require('../src/core/quote-observation-view');
const {classifyQuoteTime}=require('../src/core/market-snapshot-quote-time');
const at=Date.parse('2026-11-06T10:00:00+08:00');
const quote={price:10,quoteSource:'tencent',quoteAt:at-15000,receivedAt:at,canTrade:true,canNotify:true};
test('common date helper does not merge the distinct execution and research freshness contracts',()=>{
 assert.equal(quoteUseEligibility(quote,at).canTrade,true);
 assert.equal(quoteUseEligibility({...quote,quoteAt:at-15001},at).canTrade,false);
 for(const [age,status] of [[90000,'recent-source-unverified'],[90001,'stale-source-time']]){
  const research=classifyQuoteTime({vendorQuoteAt:at-age},{requestDate:aShareCalendarDate(at),retrievedAt:at});
  assert.equal(research.quoteTimeStatus,status);assert.equal(research.canTrade,false);
 }
 assert.equal(quoteObservationView(quote,at).canTrade,false);
});
test('China market date rolls over identically for quote, funds, and research without authorizing yesterday price',()=>{
 const midnight=Date.parse('2026-11-07T00:00:00+08:00'),before=midnight-1000;
 const q={...quote,quoteAt:before,receivedAt:midnight};
 assert.equal(aShareCalendarDate(before),'2026-11-06');assert.equal(aShareCalendarDate(midnight),'2026-11-07');
 assert.equal(quoteObservationView(q,midnight).tradeDate,'2026-11-06');
 assert.equal(quoteUseEligibility(q,midnight).canTrade,false);
 const f=fundsObservationView({mainInflow:0,fundsSource:'tencent',fundsUnit:'CNY',fundsMethod:'vendor-order-size-estimate',fundsSourceTimestamp:before,fundsRetrievedAt:midnight},midnight);
 assert.equal(f.value,0);assert.equal(f.tradeDate,'2026-11-06');assert.equal(f.analysisEligible,false);
 assert.equal(classifyQuoteTime({vendorQuoteAt:before},{requestDate:'2026-11-07',retrievedAt:midnight}).quoteTimeStatus,'historical-snapshot');
});
test('non-integral, malformed or out-of-range observation clocks fail closed',()=>{
 for(const bad of [NaN,Infinity,0,-1,at+0.5,String(at),MAX_MARKET_INSTANT+1,8e15+1]){
  assert.throws(()=>quoteObservationView(quote,bad),/时钟/);
  assert.throws(()=>quoteUseEligibility(quote,bad),/时钟/);
  assert.throws(()=>fundsObservationView({},bad),/时钟/);
  assert.throws(()=>klineObservation({},[],{now:bad}),/时钟/);
 }
});
