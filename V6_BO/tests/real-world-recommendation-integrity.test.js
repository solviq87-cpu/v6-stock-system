'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {reviewRecommendationEvidence:review,reviewQuoteSnapshotFields:copy}=require('../src/core/recommendation-evidence-review');
const now=Date.parse('2026-12-01T10:00:00+08:00');
const fact={code:'600000',factEvidence:{kind:'issuer-announcement',source:'issuer-original',tradeDate:'2026-12-01',observedAt:now-100}};
const research={code:'600000',price:10,researchEvidence:{source:'vendor-close',tradeDate:'2026-11-30',receivedAt:now-100}};
test('an explicit withdrawal or generated fact cannot pass the original fact-broadcast review',()=>{
 for(const patch of [{withdrawn:true},{revoked:true},{retracted:true},{kind:'model-generated'},{status:'invalidated'},
  {validUntil:now-1},{expiresAt:now},{retractedAt:now-1}]){
  const result=review({...fact,factEvidence:{...fact.factEvidence,...patch}},{purpose:'fact-broadcast',now});
  assert.equal(result.canBroadcast,false,JSON.stringify(patch));
 }
 assert.equal(review(fact,{purpose:'fact-broadcast',now}).canBroadcast,true);
});
test('dated evidence cannot borrow another security and current-date availability must remain explicit',()=>{
 for(const row of [fact,research]){
  const key=row===fact?'factEvidence':'researchEvidence',purpose=row===fact?'fact-broadcast':'dated-observation';
  for(const patch of [{code:'600001'},{symbol:'600001'},{code:'600000',symbol:'600001'},
   {revoked:true},{knownAt:now+1},{expiresAt:'unknown'}]){
   const result=review({...row,[key]:{...row[key],...patch}},{purpose,now});
   assert.equal(result.canBroadcast||result.canObserve,false,JSON.stringify(patch));
  }
 }
});
test('quote projection and recommendation preserve a source revocation through the normal consumer',()=>{
 const row={code:'600000',name:'正常股票',price:10,quoteAt:now-1000,receivedAt:now,
  quoteSource:'vendor-original',mode:'public-live-unverified',canNotify:true,volume:1000,revoked:true};
 const projected={...copy(row),code:row.code,name:row.name};
 assert.equal(projected.revoked,true);
 assert.equal(review(projected,{purpose:'intraday-recommendation',now}).canRecommend,false);
});
test('an invalid optional quote cannot erase a separately attributed issuer fact',()=>{
 const row={...fact,revoked:true,quoteSource:'expired-quote'};
 assert.equal(review(row,{purpose:'fact-broadcast',now}).canBroadcast,true);
});
