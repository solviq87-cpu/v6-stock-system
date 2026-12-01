'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {researchLiveMarket}=require('../src/core/live-market-research');
const {createRecentMarketExpansion}=require('../src/core/recent-market-expansion');
const start=Date.parse('2026-11-05T10:00:00+08:00');
const snap=(at,changes)=>({date:'2026-11-05',source:'eastmoney-clist-unverified-live',universeSize:4,pages:1,
 startedAt:new Date(at-1000).toISOString(),retrievedAt:new Date(at).toISOString(),
 stocks:changes.map((pctChange,i)=>({code:String(i+1).padStart(6,'0'),pctChange,vendorQuoteAt:at-2000,amount:100}))});
const run=async(delay)=>{
 const expansionTracker=createRecentMarketExpansion();let calls=0;
 const read=(at,lag,changes)=>researchLiveMarket({now:at,clock:()=>at+lag,expansionTracker,fetchSnapshot:async()=>{calls++;return snap(at,changes);}});
 await read(start,0,[-1,-2,0,1]);
 const out=await read(start+60000,delay,[1,2,3,-1]);
 assert.equal(calls,2);assert.equal(out.verifiedLive,false);assert.equal(out.rankingModified,false);
 assert.equal(out.marketExpansion.canTrade,false);assert.equal(out.marketExpansion.canNotify,false);
 return out;
};
test('original entry propagates the independent decision cutoff into expansion',async()=>{
 const out=await run(88000);assert.equal(out.marketExpansion.status,'observed-unverified');
 assert.equal(out.marketExpansion.asOf,start+60000);assert.equal(out.marketExpansion.evaluatedAt,start+148000);
 assert.equal(out.marketExpansion.freshnessBasis,'decision-cutoff');assert.equal(out.marketExpansion.sampleElapsedMs,60000);
});
test('actual expansion entry must reject data that became stale after receipt',async()=>{
 const out=await run(88001);assert.equal(out.marketExpansion.status,'invalid-snapshot');
 assert.equal(out.marketExpansion.upShareDeltaPctPoints,null);assert.equal(out.quoteTimeAudit.recentSourceTimeCount,0);
});
test('the original research response exposes same-capture phenomena without extra requests or authority',async()=>{
 const at=start+60000,s=snap(at,[-2,-1,-1,10]);
 s.sourceCoverage={monetaryUnit:'provider-CNY-unverified'};
 for(const [i,r] of s.stocks.entries()){r.mainNetInflow=[10,0,-10,-20][i];r.mainNetInflowPct=[10,0,-10,-20][i];}
 let calls=0;const out=await researchLiveMarket({now:at,clock:()=>at,fetchSnapshot:async()=>{calls++;return s;}});
 assert.equal(calls,1);assert.equal(out.phenomena.status,'descriptive-unverified');
 assert.equal(out.phenomena.observations.find(r=>r.type==='cross-section-divergence').pattern,'positive-mean-negative-median');
 assert.equal(out.phenomena.canTrade,false);assert.equal(out.phenomena.canNotify,false);assert.equal(out.rankingModified,false);
 assert.ok(out.phenomena.unknown.some(r=>r.type==='persistent-research-loop'));
});
