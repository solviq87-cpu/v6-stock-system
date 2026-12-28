'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {watchQuoteBatch}=require('../src/core/quote-batch-watch');

test('input watch covers original ordering, identity and nested provider receipts',()=>{
 for(const mutate of [r=>r.reverse(),r=>r.pop(),r=>{r[0]={...r[0]};},r=>{r[0].price++;},
  r=>{r[1].feed.withdrawn=true;},r=>{r[0].quality.canNotify=false;},r=>{r[1].feed.expiresAt--;},
  r=>{r[1].fieldEvidence.speed.quoteAt++;},r=>{delete r[0].extra;r[0].expired=undefined;}]){
  const rows=[{code:'000001',price:10,extra:undefined,quality:{canNotify:true}},
    {code:'000002',price:11,feed:{expiresAt:8000},fieldEvidence:{speed:{quoteAt:7000}}}];
  const current=watchQuoteBatch(rows);
  assert.ok(current());assert.ok(current());
  mutate(rows);
  assert.equal(current(),false);
 }
 assert.equal(watchQuoteBatch(null)(),false);
});

test('original expiry, batch clock and independent veto survive the instant to base transition',()=>{
 const {baseQuoteEligibility,closePublicationWindow}=require('../src/core/quote-observation-view');
 const day='2026-12-21';
 for(const [time,check] of [['10:10:00',baseQuoteEligibility],['15:12:00',closePublicationWindow]]){
  const now=Date.parse(day+'T'+time+'+08:00');
  const row={code:'000001',price:10,quoteAt:now-16500,receivedAt:now-300,quoteSource:'tencent',
    tradeDate:day,quoteMode:'public-live-unverified',priceBasis:'unadjusted',quoteFreshness:'stale',
    quoteMissingReason:'stale',baseAnalysisAllowed:true,canTrade:false,canNotify:false};
  const accepts=x=>!!(check===baseQuoteEligibility?check(x,now,now-200).screeningEligible:check(x,now));
  assert.ok(accepts({...row,firstKnownAt:now-200,validUntil:now}));
  for(const bad of [{expiresAt:now-1},{firstKnownAt:now+1},{quality:{revoked:true}},{feed:{canNotify:false}},
   {quality:{validUntil:now-1}},{feed:{firstKnownAt:now+1}}])assert.equal(accepts({...row,...bad}),false);
  if(check===baseQuoteEligibility)assert.equal(accepts({...row,firstKnownAt:now-199}),false);
 }
});
