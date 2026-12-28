'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {assessCandidateEvidence}=require('../src/core/research-risk-gate');
const {researchLiveMarket}=require('../src/core/live-market-research');
const snapshot={date:'2026-11-05',source:'eastmoney-clist-unverified-live',universeSize:2,stocks:[{code:'000001',pctChange:1},{code:'000002',pctChange:-1}]};
const scores={indexTrendScore:65,marketVolumeScore:60,riskScore:20,volatilityScore:30,sentimentScore:70};
test('missing independent regime and missing quote remain unknown and non-tradable',()=>{
 const x=assessCandidateEvidence(snapshot,{usable:true},{usable:false},[{code:'000001',finalScore:70},{code:'000003',finalScore:88}],{items:[{code:'000001'}]});
 assert.equal(x.canTrade,false);assert.equal(x.counts.unknown,2);assert.equal(x.items[0].evidenceReady,false);
});
test('explicit ST risk remains blocked even with complete research evidence',()=>{
 const x=assessCandidateEvidence(snapshot,{usable:true},{usable:true},[{code:'000001',isST:true,finalScore:90}],{items:[{code:'000001'}]});
 assert.equal(x.items[0].riskStatus,'blocked');assert.equal(x.items[0].canTrade,false);
});
test('complete research evidence is not a buy signal',()=>{
 const x=assessCandidateEvidence(snapshot,{usable:true},{usable:true},[{code:'000001',finalScore:75}],{items:[{code:'000001'}]});
 assert.equal(x.items[0].riskStatus,'research-only');assert.equal(x.items[0].canTrade,false);
});
test('live market research integrates risk evidence without altering candidate rank',async()=>{
 const candidates=[{code:'000001',finalScore:75},{code:'000002',finalScore:85}];
 const r=await researchLiveMarket({fetchSnapshot:async()=>snapshot,now:Date.UTC(2026,10,5),scores,scoreSource:'independent',scoreDate:'2026-11-05',candidates});
 assert.equal(r.rankingModified,false);assert.equal(r.riskEvidence.items[0].code,'000001');
 assert.deepEqual(candidates.map(x=>x.finalScore),[75,85]);
});
test('research page exposes read-only evidence table',()=>{
 const fs=require('fs'),path=require('path');const html=fs.readFileSync(path.join(__dirname,'../public/research.html'),'utf8');
 assert.match(html,/id="liveMarketRisk"/);const js=fs.readFileSync(path.join(__dirname,'../public/assets/research-workbench.js'),'utf8');assert.match(js,/riskEvidence/);
});

test('blocked candidate never counts as evidence-ready even with full matching data',()=>{
 const r=assessCandidateEvidence(snapshot,{usable:true},{usable:true},[{code:'000001',isST:true,finalScore:99}],{items:[{code:'000001'}]});
 assert.equal(r.items[0].evidenceReady,false);assert.equal(r.counts.evidenceReady,0);assert.equal(r.counts.blocked,1);
});
test('malformed candidates and intersections are rejected without crashing or suppressing later valid candidates',()=>{
 const r=assessCandidateEvidence(snapshot,{usable:true},{usable:true},[null,42,{code:'x',finalScore:5},{code:'000001',finalScore:60}],{items:[null,{code:'000001'}]});
 assert.equal(r.items.length,1);assert.equal(r.items[0].evidenceReady,true);
});
test('candidate cap counts accepted unique codes, not invalid input positions',()=>{
 const candidates=Array.from({length:55},(_,i)=>i<10?null:{code:String(i).padStart(6,'0'),finalScore:70});
 const r=assessCandidateEvidence(snapshot,{usable:false},{usable:false},candidates,{});
 assert.equal(r.items.length,45);
});

test('duplicate candidates retain original explicit IDs, strategy versions and ranks; any hard risk vetoes the group',()=>{
 const candidates=[{code:'000001',candidateId:'first',strategyId:'fourteen',strategyVersion:'v1',rank:3,finalScore:75},
  {code:'000001',candidateId:'second',strategyId:'eight',strategyVersion:'v2',originalRank:1,finalScore:90,isST:true},
  {code:'000002',finalScore:67}];
 const before=JSON.stringify(candidates);
 const r=assessCandidateEvidence(snapshot,{usable:true},{usable:true},candidates,{items:[{code:'000001'},{code:'000002'}]});
 assert.equal(r.items[0].originalScore,75);
 assert.equal(r.items[0].riskStatus,'blocked');
 assert.equal(r.items[0].evidenceReady,false);
 assert.deepEqual(r.items[0].origins.map(x=>[x.candidateId,x.strategyId,x.strategyVersion,x.originalRank]),[['first','fourteen','v1',3],['second','eight','v2',1]]);
 assert.equal(r.items[1].origins[0].originalRank,null);
 assert.equal(r.candidateCoverage.duplicateOriginCount,1);
 assert.equal(r.tradingValueStatus,'not-assessed');
 assert.equal(r.canQualify,false);
 assert.equal(JSON.stringify(candidates),before);
});
test('late duplicate after the display cap cannot bypass the hard-risk veto',()=>{
 const candidates=Array.from({length:55},(_,i)=>({code:String(i+1).padStart(6,'0'),finalScore:75}));
 candidates.push({code:'000001',tradable:false,finalScore:90});
 const r=assessCandidateEvidence(snapshot,{usable:true},{usable:true},candidates,{items:[{code:'000001'}]});
 assert.equal(r.items.length,50);
 assert.equal(r.items[0].riskStatus,'blocked');
 assert.equal(r.items[0].originCount,2);
 assert.equal(r.candidateCoverage.omittedCodeCount,5);
 assert.equal(r.candidateCoverage.omittedOriginCount,5);
});
test('conflicting quote-time evidence remains unknown in the strict live consumer',()=>{
 const r=assessCandidateEvidence(snapshot,{usable:true},{usable:true},[{code:'000001',finalScore:75}],{items:[{code:'000001',quoteTimeStatus:'recent-source-unverified'},{code:'000001',quoteTimeStatus:'unknown'}]},{requireOriginalQuoteTime:true});
 assert.equal(r.items[0].quoteTimeStatus,'conflicting');
 assert.equal(r.items[0].riskStatus,'unknown');
 assert.equal(r.canTrade,false);
});

test('a fresh majority cannot qualify an expired constituent at decision time',()=>{
 const at=Date.parse('2026-11-05T10:00:00+08:00');
 const {analyzeMarketBreadth}=require('../src/core/market-breadth');
 const {joinObservedCandidates}=require('../src/core/live-candidate-bridge');
 const {candidateOpportunityReview}=require('../src/core/research-opportunity-review');
 const candidates=[{code:'000001',finalScore:77}];
 for(const age of [15000,15001,40000]){
  const s={...snapshot,retrievedAt:new Date(at).toISOString(),universeSize:5,
   stocks:Array.from({length:5},(_,i)=>({code:'00000'+(i+1),latestPrice:10,pctChange:1,vendorQuoteAt:at-(i?100:age)}))};
  const b=analyzeMarketBreadth(s,{asOf:at});assert.equal(b.decisionUsable,true);
  const join=joinObservedCandidates(s,b,candidates,{asOf:at});
  const [r]=assessCandidateEvidence(s,b,{usable:true},candidates,join,{requireOriginalQuoteTime:true,asOf:at}).items;
  assert.equal(r.evidenceReady,age<=15000,String(age));
  const v=candidateOpportunityReview(candidates[0],r,join,at);
  assert.equal(v.quote.ageMs,age);assert.equal(v.canTrade,false);assert.equal(v.canNotify,false);
  assert.equal(v.quoteStatus,age<=15000?'recent-source-unverified':'stale-for-15s-gate');
 }
});
