'use strict';
// Offline clock and arithmetic fixtures. No collector, delivery or disk
// publication and no authorization changes.
const test=require('node:test');
const assert=require('node:assert/strict');
const {createOpeningSession}=require('../src/selection/auction-session');
const {evaluateAuction}=require('../src/selection/auction');
const {priceBook}=require('../src/selection/prices');
const {preseal}=require('../src/selection/preseal');
const {fixture,day,stamp,now:close}=require('./fixtures/personal-relay.cjs');
const code='600000',name=fixture([1]).ztPool[0].name;
const start=stamp('09:25'),cutoff=stamp('09:30');
function row(t){
 return {code,name,tradeDate:day,price:10.4,open:10.4,preClose:10,pct:4,volume:38461538,amount:4e8,
  turnover:3,floatCap:1e10,priceBasis:'unadjusted',listedDate:'2000-01-01',quoteAt:t-2000,receivedAt:t-100,
  speed:0.33,speedStatus:'reported',quoteSource:'eastmoney',quoteMode:'public-live-unverified',
  eastmoneyMarketId:1,baseAnalysisAllowed:true,verifiedLive:false,researchOnly:true};
}
function page(t=start+25000,n=1){
 return {day,recovered:true,auctionObservationRoot:'/isolated',stocksAt:t-100,stocksVersion:'c'.repeat(64),
  stocks:Array.from({length:n},(_,i)=>({...row(t),code:String(+code+i)})),
  round:{active:true,pages:1,received:n,total:n+2,complete:false,disputed:0,startedAt:t-500,receivedAt:t-100},
  sectors:[],klines:new Map(),ztPool:[]};
}
test('matched opening uses source receipts in the common price book, never pre-match indications or post-open reuse',()=>{
 const t=start+25000,S=page(t);
 const [q]=priceBook(S,t);
 assert.equal(q.status,'base');assert.equal(q.price,10.4);assert.equal(q.changePct,4);
 assert.equal(q.expiresAt,cutoff);assert.equal(q.quoteAt,S.stocks[0].quoteAt);
 assert.equal(priceBook(S,cutoff)[0].price,undefined);
 for(const change of [{amount:null},{volume:0},{open:9},{quoteAt:start-1},{eastmoneyMarketId:0},{revoked:true}]){
  const f=page(t); Object.assign(f.stocks[0],change);
  assert.equal(priceBook(f,t)[0]?.price,undefined);
 }
 const prior={day:'2026-12-24',prices:[{code,name,day:'2026-12-24',status:'close',price:10,quoteAt:stamp('15:10')-86400000}]};
 assert.deepEqual(priceBook(page(start-1),start-1,[],prior),prior.prices);
});
test('one original opening feeds auction, preseal and same-day comparison without recapturing intraday totals',()=>{
 const prepare=createOpeningSession(),t=start+25000;
 const first=page(t),seen=prepare(first,t);
 assert.equal(first.auction,undefined);assert.equal(first.recovered,true);
 assert.equal(seen.auction.strong[0].auctionAmount,4e8);
 assert.equal(seen.auctionLog[0].auctionSignalEvidence.recordedAt,t);
 const next=page(t+5000);
 next.stocks[0].amount=5e8;
 const later=prepare(next,t+5000);
 assert.equal(later.auctionLog[0].auctionSignalEvidence.recordedAt,t);
 const regular=page(stamp('10:00'));regular.stocks[0].amount=9e8;
 const continued=prepare(regular,stamp('10:00'));
 const result=evaluateAuction(continued,stamp('10:00'));
 const hit=result.auction.items[0];
 assert.equal(hit.openingEvidence.amount,5e8);assert.equal(hit.canNotify,false);assert.equal(result.auction.count,null);
 assert.equal(result.intraday.items[0].speedObservation.value,.33);
 const history=preseal({...fixture([1]),auctionLog:continued.auctionLog},close);
 assert.equal(history.status,'partial');assert.equal(history.count,null);
 assert.equal(history.items[0].priorAt,t);assert.equal(history.items[0].selectedAt,t);
 assert.equal(history.items[0].price,10.4);assert.equal(history.items[0].canNotify,false);
 assert.equal(prepare({...regular,auctionObservationRoot:'/other'},stamp('10:00')).auction,null);
 assert.equal(createOpeningSession()(regular,stamp('10:00')).auction,null);
});
test('digest uses the original 200-row floor, refresh and late window, independent of stock eligibility',()=>{
 const t=start+25000;
 for(const [at,n,window,met] of [[start+19999,1,undefined,undefined],[t,199,'main',false],[t,200,'main',true],
   [start+60000,200,'late',true],[cutoff,1,undefined,undefined]]){
  const S=page(at,n);
  const a=createOpeningSession()(S,at);
  assert.equal(a.auctionDigest?.window,window);
  assert.equal(a.auctionDigest?.scopeMet,met);
  if(window)assert.equal(a.auctionDigest.canNotify,false);
 }
 const previous=page(t,200);previous.round.startedAt=start+10000;
 assert.equal(createOpeningSession()(previous,t).auctionDigest.scopeMet,false);
});
test('old files, revoked marks, cross-phase batches and stale rows cannot originate a new opening',()=>{
 const t=start+25000;
 for(const change of [s=>s.round.active=false,s=>s.round.startedAt=start-1,s=>s.round.receivedAt=t+1,
  s=>s.stocks[0].receivedAt=t-1000,s=>s.stocks[0].revoked=true,s=>s.stocks[0].quoteAt=t+1]){
  const s=page(t);change(s);
  const p=createOpeningSession()(s,t);
  assert.equal(p.auction,null);
  assert.equal(p.auctionLog,undefined);
  assert.equal(p.auctionDigest.scopeMet,false);
 }
});
