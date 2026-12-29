'use strict';
// Synthetic contract fixtures only. No provider, queue or recipient.
const test=require('node:test');
const assert=require('node:assert/strict');
const {admission,reviewPacket}=require('../src/selection/admission');
const {reviewLive,liveProof,liveEligible}=require('../src/selection/admission-live');
const {qualification}=require('../src/selection/qualification');
const {restrictions}=require('../src/selection/directory');
const day='2026-12-25',tick=Date.parse(day+'T09:40:00+08:00'),now=tick+1000;
function fixture(){
 const quote={code:'600000',name:'浦发银行',quoteSource:'tencent',quoteAt:tick,receivedAt:now,
  price:10,priceBasis:'unadjusted',volume:100,amount:1000,quoteMode:'public-live-unverified',canNotify:true,
  fundsSource:'eastmoney',fundsMethod:'vendor-order-size-estimate',fundsSourceTimestamp:tick,
  mainInflow:10,mainPct:1,fundsRetrievedAt:now,fundsUnit:'CNY'};
 const sector={...quote,code:'BK001',name:'板块甲',quoteSource:'eastmoney'};
 const row={...quote,sector:sector.name,ztP:7,prob:52};
 const item={day,code:row.code,name:row.name,signalId:'a'.repeat(64),strategyVersion:'f70ee237/pre',
  sourceAt:tick,receivedAt:now,selectedAt:now,entry:{price:row.price},reasons:['量价确认'],risks:['回落'],
  invalidation:['形态失效'],newsStatus:'available',riskReviewedAt:now,...restrictions};
 const view={day,pools:[{id:'pre',day,status:'complete',missing:[],items:[item],count:1}]};
 const state={day,stocks:[quote],sectors:[sector]},results={pre:{status:'complete',items:[row]}};
 const build=(at=now)=>{
  const trace=new Map();
  const packets=admission(view,results,null,state,at,trace);
  const audit=qualification(state,view,packets,at,trace);
  return {packets,audit,signal:audit.signals[0]};
 };
 return {quote,sector,row,item,state,view,build};
}
test('a fresh public research page lacks authenticated permission and a separate flow clock',()=>{
 const {quote,row,state,view,build}=fixture();
 Object.assign(quote,{quoteSource:'eastmoney',researchOnly:true,verifiedLive:false,fundsSourceTimestamp:null});
 delete quote.canNotify;
 row.canNotify=false;
 const before=structuredClone({view,state});
 const {packets,audit,signal}=build();
 assert.deepEqual({view,state},before);
 assert.deepEqual(packets,[]);
 assert.equal(audit.quotes.fresh,1);
 assert.equal(audit.quotes.fundsEligible,0);
 assert.equal(audit.quotes.sourceEligible,0);
 for(const reason of ['research-only','source-unverified','MISSING_NOTIFICATION_PERMISSION','funds-source-time-missing']){
  assert.equal(audit.quotes.blocked[reason],1);
  assert.ok(signal.reasons.includes(reason));
 }
 assert.ok(signal.reasons.includes('producer-use-denied'));
 assert.equal(audit.pools[0].admitted,0);
 assert.equal(signal.stage,'not-nominated');
 assert.doesNotMatch(JSON.stringify(audit),/mainInflow|sourceReceipt|canNotify|checksum/);
});
test('an observation nomination is not a formal source or a delivery decision',()=>{
 const {view,item,quote,build}=fixture();
 quote.verifiedLive=true; // Untrusted self-assertion cannot certify its own source.
 const {packets,audit,signal}=build();
 assert.equal(audit.quotes.sourceEligible,0);
 assert.equal(audit.quotes.fundsEligible,1);
 assert.equal(signal.signalId,item.signalId);
 assert.equal(signal.stage,'observation-review');
 assert.equal(audit.pools[0].admitted,1);
 assert.equal(reviewPacket(view,packets[0],now),null);
 view.completedAt=now;
 assert.equal(reviewPacket(view,packets[0],now).kind,'dated-stock-observation');
 assert.equal(build(tick+15000).packets.length,1);
 assert.equal(build(tick+15001).audit.quotes.blocked['stale-original-time'],1);
 assert.equal(reviewPacket(view,packets[0],tick+15001),null);
 item.newsStatus='blocked';
 assert.equal(build().signal.stage,'news-review-blocked');
 assert.equal(reviewPacket(view,packets[0],now),null);
 assert.equal(item.canNotify,false);
});
test('the producer, original quotes, nested receipts and sector cannot erase a denial',()=>{
 for(const patch of [{verifiedLive:false},{researchOnly:true},{sourceReceipt:{authorized:false}},
   {quality:{providerAuthenticated:false}},{provenance:{feed:{decisionUsable:false}}}]){
  const {row,quote,sector,build}=fixture();
  assert.equal(liveEligible('pre',{...row,...patch},day,now),false);
  assert.equal(liveProof(row,quote,[{...sector,...patch}],now),null);
  Object.assign(quote,patch);
  assert.deepEqual(build().packets,[]);
 }
});
test('risk overrides the original nomination and is rechecked at transport time',()=>{
 const {view,item,row,quote,sector,build}=fixture();
 view.completedAt=now;
 const packet=build().packets[0];
 const approved=reviewPacket(view,packet,now).rows[0];
 const recheck={quote,sectors:[sector],lastPx:new Map()};
 const riskReview={blocked:true};
 assert.equal(reviewLive('pre',approved,recheck,now),true);
 for(const patch of [{marketRisk:riskReview},{riskReview},{quote:{...quote,riskReview}},
  {lastPx:new Map([[row.code,{riskReview}]])},{signal:{riskReview}}])
  assert.equal(reviewLive('pre',approved,{...recheck,...patch},now),false);
 view.marketRisk=riskReview;
 assert.ok(build().signal.reasons.includes('market-risk-blocked'));
 assert.equal(reviewPacket(view,packet,now),null);
 delete view.marketRisk;
 item.riskReview=riskReview;
 assert.ok(build().signal.reasons.includes('stock-risk-blocked'));
 assert.equal(reviewPacket(view,packet,now),null);
 delete item.riskReview;
 row.riskReview=riskReview;
 assert.deepEqual(build().packets,[]);
});
test('mismatches, partial coverage, and missing sectors have distinct reasons',()=>{
 const {quote,state,build,view}=fixture();
 quote.price++;
 assert.ok(build().signal.reasons.includes('quote-record-mismatch'));
 quote.price--;
 state.sectors=[];
 assert.ok(build().signal.reasons.includes('sector-missing'));
 state.stocks.push({...quote});
 assert.ok(build().signal.reasons.includes('duplicate-quote'));
 view.pools[0].status='partial';
 assert.ok(build().signal.reasons.includes('pool-partial'));
 view.pools[0].status='retained';
 assert.deepEqual(build().signal.reasons,['pool-retained']);
});
