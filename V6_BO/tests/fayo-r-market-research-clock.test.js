'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {classifyObservedMarket}=require('../src/core/observed-market-regime');
const {researchLiveMarket}=require('../src/core/live-market-research');
// Isolated, declared test receipts; never a provider authorization or live feed.
const now=Date.UTC(2026,10,27,2),day='2026-11-27';
function fixture(at=now){
 const scores={indexTrendScore:65,marketVolumeScore:60,riskScore:20,volatilityScore:30,sentimentScore:70,
  asOf:at,observedAt:at,knownAt:at};
 const snapshot={date:day,source:'declared-market',universeSize:4,pages:1,
  asOf:at,observedAt:at,knownAt:at,startedAt:new Date(at).toISOString(),retrievedAt:new Date(at).toISOString(),
  stocks:[2,1,-1,0].map((pctChange,i)=>({code:'00000'+(i+1),pctChange,vendorQuoteAt:at,latestPrice:10}))};
 return {snapshot,options:{asOf:now,scores,scoreDate:day,scoreSource:'declared-index'}};
}
test('same date cannot admit independently scored facts known after the decision',()=>{
 const {snapshot,options}=fixture();options.scores.knownAt=now+1;
 const r=classifyObservedMarket(snapshot,options);
 assert.equal(r.usable,false);assert.equal(r.weights,null);assert.equal(r.regime,null);
});
test('declared score and market cutoffs must match',()=>{
 const {snapshot,options}=fixture();options.scores.asOf=now-1;
 assert.equal(classifyObservedMarket(snapshot,options).usable,false);
});
test('declared snapshot clocks cannot reverse across a missing intermediate field',()=>{
 const {snapshot,options}=fixture();delete snapshot.observedAt;snapshot.knownAt=now-1;
 assert.equal(classifyObservedMarket(snapshot,options).usable,false);
});
test('future row knowledge cannot enter a current market regime',()=>{
 const {snapshot,options}=fixture();snapshot.stocks[0].knownAt=now+1;
 assert.equal(classifyObservedMarket(snapshot,options).usable,false);
});
test('provider epoch seconds cannot masquerade as milliseconds in research',()=>{
 const {snapshot,options}=fixture();snapshot.stocks[0].vendorQuoteAt=Math.floor(now/1000);
 assert.equal(classifyObservedMarket(snapshot,options).usable,false);
});
test('invalid decision clocks never produce regime weights',()=>{
 const {snapshot,options}=fixture();options.asOf='2026-11-27';
 assert.equal(classifyObservedMarket(snapshot,options).usable,false);
});
test('a future payload receipt cannot advance the candidate or quote audit clock',async()=>{
 const {snapshot,options}=fixture(now+60000);
 const r=await researchLiveMarket({now,fetchSnapshot:async()=>snapshot,...options,now,
  candidates:[{code:'000001',name:'isolated',finalScore:90}]});
 assert.equal(r.regime.usable,false);
 assert.equal(r.riskEvidence.items[0].evidenceReady,false);
 assert.equal(r.candidateIntersection.items.some(x=>x.quoteTimeStatus==='recent-source-unverified'),false);
 assert.equal(r.riskEvidence.canTrade,false);
});
test('live research applies independent score knowledge checks after the fetch',async()=>{
 const {snapshot,options}=fixture();options.scores.knownAt=now+1;
 const r=await researchLiveMarket({now,fetchSnapshot:async()=>snapshot,...options});
 assert.equal(r.regime.usable,false);assert.equal(r.riskEvidence.canQualify,false);
});
test('a supplied monotone clock accepts facts that genuinely arrive during the fetch',async()=>{
 const {snapshot,options}=fixture(now+500);let calls=0,clockCalls=0;
 const r=await researchLiveMarket({now,...options,clock:()=>{clockCalls++;return now+1000;},
  fetchSnapshot:async input=>{calls++;assert.equal(typeof input.clock,'function');return snapshot;}});
 assert.equal(calls,1);assert.ok(clockCalls>=1);
 assert.equal(r.regime.usable,true);assert.equal(r.regime.timingEvidence.decisionAt,now+1000);
 assert.equal(r.riskEvidence.canTrade,false);assert.equal(r.rankingModified,false);
});
test('a decision clock that moves backwards cannot certify fetched research',async()=>{
 const {snapshot,options}=fixture();
 await assert.rejects(researchLiveMarket({now,...options,clock:()=>now-1,fetchSnapshot:async()=>snapshot}),/时钟/);
});
test('missing timing remains explicit unknown while retaining legacy read-only arithmetic',()=>{
 const {snapshot,options}=fixture();
 for(const k of ['asOf','observedAt','knownAt'])delete options.scores[k];
 const r=classifyObservedMarket(snapshot,options);
 assert.equal(r.usable,true);assert.equal(r.timingEvidence.status,'unknown');
 assert.equal(r.timingEvidence.certified,false);assert.equal(r.timingEvidence.canTrade,false);
});
test('aligned declarations remain research only and preserve the qualified breadth calculation',()=>{
 const {snapshot,options}=fixture();
 const r=classifyObservedMarket(snapshot,options);
 assert.equal(r.usable,true);assert.equal(r.inputs.breadth,50);
 assert.equal(r.timingEvidence.status,'declared-aligned');
 assert.equal(r.timingEvidence.certified,false);assert.equal(r.timingEvidence.canTrade,false);
});
test('unavailable future captures cannot mutate shared research baselines or describe current structure',async()=>{
 const {snapshot,options}=fixture(now+60000);let calls=0;
 const tracker={observe(){calls++;return {status:'should-not-be-consumed'};}};
 const r=await researchLiveMarket({now,...options,fetchSnapshot:async()=>snapshot,
  expansionTracker:tracker,crowdingTracker:tracker,activityTracker:tracker});
 assert.equal(calls,0);assert.equal(r.breadth.usable,false);
 assert.equal(r.snapshotTiming.status,'blocked');
 assert.equal(r.recentStructure.status,'insufficient-coverage');
 assert.equal(r.recentStructure.observed,0);assert.equal(r.recentStructure.medianReturnPct,null);
 assert.equal(r.recentStructure.turnoverHHI,null);assert.equal(r.marketExpansion.status,'unknown');
 assert.equal(r.turnoverCrowding.status,'unknown');
 assert.equal(r.turnoverCrowding.dormantActivity.status,'unknown');
});
test('future scores do not suppress independently valid market facts and baselines',async()=>{
 const {snapshot,options}=fixture();options.scores.knownAt=now+1;let calls=0;
 const tracker={observe(){calls++;return {status:'isolated-observation'};}};
 const r=await researchLiveMarket({now,...options,fetchSnapshot:async()=>snapshot,
  expansionTracker:tracker,crowdingTracker:tracker,activityTracker:tracker});
 assert.equal(calls,3);assert.equal(r.breadth.usable,true);assert.equal(r.regime.usable,false);
});

test('recent structure in the original live consumer ages quotes at the post-fetch decision cutoff',async()=>{
 const {snapshot,options}=fixture();
 const r=await researchLiveMarket({now,...options,clock:()=>now+90001,fetchSnapshot:async()=>snapshot});
 assert.equal(r.recentStructure.asOf,now);
 assert.equal(r.recentStructure.evaluatedAt,now+90001);
 assert.equal(r.recentStructure.observed,0);
 assert.equal(r.recentStructure.medianReturnPct,null);
 assert.equal(r.recentStructure.canTrade,false);
});
