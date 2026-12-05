'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {attachAuctionObservation}=require('../src/research/shortline-auction-observation');
const {createFillEvidence}=require('../src/core/paper-fill-evidence');
const {evaluateLinkage}=require('../src/strategy/market-sector-pattern-linkage');
const {dashboardView}=require('../src/core/dashboard-view');
const now=Date.parse('2026-11-25T15:15:00+08:00'),day='2026-11-25',code='600000',quoteAt=Date.parse(day+'T09:25:00+08:00');
function auction(){const daily={code,date:day,role:'stock',period:'日K',priceBasis:'unadjusted',open:10.26,knownAt:now-900000,availableAt:day+' 15:00'};return {snapshot:{code,day,stock:{},latestClosed:true,bars:[daily],observedAtMs:now,evidence:[]},ticks:{tradeDate:day,quoteSource:'eastmoney-auction',preClose:10,receivedAt:quoteAt+1000,bars:[{t:'09:25',quoteAt,price:10.26,vol:120}]},daily};}
test('auction observation excludes future, ambiguous and conflicting original receipts',()=>{
 for(const change of [x=>x.snapshot.bars.push({...x.daily}),x=>x.ticks.bars[0].code='000001',x=>x.ticks.sourceConflict=true]){
  const x=auction();change(x);assert.equal(attachAuctionObservation(x.snapshot,x.ticks,now),false);assert.equal(x.snapshot.stock.auctionGap,undefined);
 }
 const x=auction();x.snapshot.latestClosed=false;x.daily.knownAt=now-1000;assert.equal(attachAuctionObservation(x.snapshot,x.ticks,now-10000),false);
 const y=auction();assert.equal(attachAuctionObservation(y.snapshot,y.ticks,now),true);assert.equal(y.snapshot.stock.auctionGap,2.6);
});
test('fill seal preserves original manual simulation but rejects conflicted or adjusted prices',()=>{
 const mark={symbol:code,tradeDate:day,timestamp:now-1000,quoteAt:now-1000,receivedAt:now-500,source:'simulated',quoteSource:'fixture-provider',suspended:false,tradable:true,volumeUnit:'shares',volume:10000,price:10,lowerLimit:9,upperLimit:11};
 const opts={executionAt:now,executionKind:'research-manual',symbol:code,tradeDate:day,price:10};
 for(const patch of [{sourceConflict:true},{quoteSourceConflict:'false'},{priceBasis:'qfq'},{vendorQuoteAt:now-10}])assert.throws(()=>createFillEvidence({...mark,...patch},opts),/冲突/);
 assert.equal(createFillEvidence(mark,opts).mode,'simulated');
});
function linkage(){return {symbol:code,quality:{usable:true},bars:[{date:day,code}],patterns:{positiveCount:1,riskCount:0},asOf:now,linkage:{market:{tradeDate:day,observedAt:now-1000,source:'eastmoney',breadthScore:72,coverage:.95},sectors:{[code]:{tradeDate:day,observedAt:now-1000,source:'eastmoney',name:'行业',relativeStrengthScore:85}}}};}
test('market breadth counts and declared sector membership must match original security and scope',()=>{
 let x=linkage();Object.assign(x.linkage.market,{upN:1,downN:9,flatN:0,sampleCount:10});assert.equal(evaluateLinkage(x).marketStatus,'stale-or-invalid');
 x=linkage();x.linkage.sectors[code].memberCodes=['000001'];assert.equal(evaluateLinkage(x).sectorStatus,'stale-or-invalid');
 assert.equal(evaluateLinkage(linkage()).multipleDomainSupport,true);
});
test('weak market remains separately visible without stock bullish pattern or sector input',()=>{
 const x=linkage();x.patterns.positiveCount=0;x.linkage.market.breadthScore=30;delete x.linkage.sectors[code];
 const r=evaluateLinkage(x);assert.equal(r.marketRiskObservation.broadWeakness,true);assert.equal(r.marketRiskObservation.canTrade,false);
});
test('queued risk evidence is invalidated by updated facts even under same event ID',()=>{
 const src=fs.readFileSync(require.resolve('../src/server/risk-workbench-runtime'),'utf8'),i=src.indexOf('function queuedRiskEvidenceMatches('),end=src.indexOf('\n}',i)+2;
 assert.ok(i>=0&&end>i);const {digest}=require('../src/core/research-workspace-store');
 const gate=new Function('digest',src.slice(i,end)+'\nreturn queuedRiskEvidenceMatches')(digest);
 const old={notificationEventId:'event',risks:[{sourceAt:now,price:10}]},reservation={eventId:'event'},hash=digest(old.risks);
 assert.equal(gate(old,reservation,hash),true);assert.equal(gate({...old,risks:[{sourceAt:now,price:9}]},reservation,hash),false);
});
test('shared dashboard current observation belongs to published market receipt',()=>{
 const row={code,price:10,quoteAt:now-1000,receivedAt:now-500,tradeDate:day,quoteSource:'tencent',quoteMode:'public-live-unverified',priceBasis:'unadjusted',canTrade:true,canNotify:true};
 const run=stocksAt=>dashboardView({stocksAt,stocks:[row],candidatePool:[{code,price:8}]},null,now).rows[0];
 assert.equal(run(now-750).currentQuote,null);assert.equal(run(now+1).currentQuote,null);
 const v=run(now);assert.equal(v.price,8);assert.equal(v.currentQuote.price,10);assert.equal(v.currentQuote.publishedAt,now);assert.equal(v.currentQuote.canTrade,false);
});
