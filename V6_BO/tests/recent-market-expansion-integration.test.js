'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {researchLiveMarket}=require('../src/core/live-market-research');
const {createRecentMarketExpansion}=require('../src/core/recent-market-expansion');
const t=Date.parse('2026-11-05T10:00:00+08:00');
const snap=(at,changes)=>({date:'2026-11-05',source:'eastmoney-clist-unverified-live',universeSize:4,pages:1,
 startedAt:new Date(at-1000).toISOString(),retrievedAt:new Date(at).toISOString(),
 stocks:changes.map((pctChange,i)=>({code:String(i+1).padStart(6,'0'),pctChange,vendorQuoteAt:at-2000,amount:100}))});
test('original research entry consumes two existing captures once each without ranking or execution changes',async()=>{
 const expansionTracker=createRecentMarketExpansion();let calls=0;
 const read=(at,changes)=>researchLiveMarket({now:at,expansionTracker,fetchSnapshot:async()=>{calls++;return snap(at,changes);}});
 const a=await read(t,[1,-1,0,-1]),b=await read(t+60000,[1,1,1,-1]);
 assert.equal(calls,2);assert.equal(a.marketExpansion.status,'baseline-required');
 assert.equal(b.marketExpansion.status,'observed-unverified');assert.equal(b.marketExpansion.upShareDeltaPctPoints,50);
 assert.equal(b.recentStructure.upShare,0.75);assert.equal(b.rankingModified,false);assert.equal(b.verifiedLive,false);
 assert.equal(b.marketExpansion.canTrade,false);assert.equal(b.marketExpansion.canNotify,false);
});
test('injected readers do not share the live baseline and cannot lower comparison coverage',async()=>{
 const read=(at,changes,opts={})=>researchLiveMarket({now:at,fetchSnapshot:async()=>snap(at,changes),...opts});
 assert.equal((await read(t,[1,-1,0,-1])).marketExpansion.status,'baseline-required');
 assert.equal((await read(t+60000,[1,1,1,-1])).marketExpansion.status,'baseline-required');
 const q=await read(t,[1,-1,0],{minCoverage:0.5});
 assert.equal(q.marketExpansion.status,'invalid-snapshot');assert.equal(q.marketExpansion.minCoverage,0.8);
});

test('original research consumer keeps scenario evidence on its real decision clock and does not reuse expired captures',async()=>{
 const expansionTracker=createRecentMarketExpansion();
 const read=(at,changes,decisionAt)=>researchLiveMarket({now:at,clock:()=>decisionAt,expansionTracker,fetchSnapshot:async()=>snap(at,changes)});
 assert.equal((await read(t,[1,-1,0,-1],t)).marketExpansion.status,'baseline-required');
 const good=await read(t+60000,[1,1,1,-1],t+60000+2000);
 assert.equal(good.marketExpansion.scenarioResearch.decisionAt,t+62000);
 assert.equal(good.marketExpansion.scenarioResearch.canTrade,false);
 const expired=await read(t+120000,[1,1,1,1],t+120000+90001);
 assert.equal(expired.marketExpansion.status,'invalid-snapshot');
 assert.equal(expired.marketExpansion.scenarioResearch,null);
 assert.equal(expired.rankingModified,false);
});

test('failed collection breaks counter continuity; a delayed older failure cannot reset newer counters', async () => {
 const tracker = createRecentMarketExpansion();
 const read = (at, fetchSnapshot) => researchLiveMarket({now:at,expansionTracker:tracker,fetchSnapshot:fetchSnapshot??(async()=>{
  const snapshot=snap(at,[1,-1,1,-1]);
  snapshot.sourceCoverage={monetaryUnit:'provider-CNY-unverified',volumeUnit:'provider-lots-not-shares'};
  snapshot.stocks.forEach(row=>Object.assign(row,{latestPrice:10,amount:1000+(at-t)/6000,volumeLots:100+(at-t)/60000}));
  return snapshot;
 })});
 await read(t);
 let reject;
 const oldRequest=read(t+30000,()=>new Promise((resolve,rejectRequest)=>{reject=rejectRequest;}));
 await assert.rejects(read(t+60000,async()=>{throw Error('provider unavailable');}),/provider unavailable/);
 const resumed=await read(t+120000);
 assert.equal(resumed.marketExpansion.status,'observed-unverified');
 assert.equal(resumed.marketExpansion.priceTurnoverPath.turnoverDeltaCny,null);
 assert.equal(resumed.marketExpansion.priceTurnoverPath.reason,'counter-baseline-required-after-gap');
 assert.equal(resumed.marketExpansion.priceTurnoverPath.volume.deltaLots,null);
 reject(Error('late older failure'));
 await assert.rejects(oldRequest,/late older failure/);
 const next=await read(t+180000);
 assert.equal(next.marketExpansion.priceTurnoverPath.turnoverDeltaCny,40);
 assert.equal(next.marketExpansion.priceTurnoverPath.volume.deltaLots,4);
});
