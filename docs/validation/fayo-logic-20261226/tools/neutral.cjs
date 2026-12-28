'use strict';
// Only assert gate semantics from typed, synthetic probes. No order, broker or notification path.
const R=require(require('node:path').resolve('src/core/overnight-gap-risk-evaluation')),assert=require('node:assert/strict');
const tradeDate='2026-12-25',t=Date.parse(tradeDate+'T09:25:12+08:00'),code='600000';
function risk(gap,raw=true){
 const quote={code,quoteAt:t-500,receivedAt:t,price:(100+gap)/10,open:(100+gap)/10,volume:10000,amount:(100+gap)*1000,preClose:10,auctionEvidenceKind:'provider-opening-field-before-continuous',quoteSource:'tencent'};
 return R.evaluateOvernightGapRisk({code,phase:'auction-0925',knownAt:t,asOf:t,tradeDate,prevClose:10,openGapUnit:'percent',openGapPct:gap,auctionEvidence:raw?quote:undefined});
}
const cases=[null,risk(-6,false),risk(-5),risk(-3),risk(-1)];
const rows=cases.map(r=>({level:r?.level,upgrade:r?.allowOpportunityUpgrade,gate:R.gateOpportunity(92,r),veto:R.riskOverridesOpportunity(r)}));
console.log(JSON.stringify({fixture:'synthetic gaps in percent',rows},null,1));
assert.deepEqual(rows.map(r=>r.gate.allowed),[true,true,false,true,true]);
assert.deepEqual(rows.map(r=>r.veto),[false,false,true,false,false]);
assert.deepEqual(rows.map(r=>r.gate.riskLevel),['unknown','unknown','high','elevated','low']);
assert.deepEqual(rows.map(r=>r.gate.allowOpportunityUpgrade),[false,false,false,true,true]);
assert.equal(rows[1].upgrade,false);
for(const r of rows)assert.equal(r.gate.opportunityScore,92);
for(const r of cases.slice(1))assert(r.researchOnly&&!r.canTrade&&!r.canNotify&&!r.weightsChanged&&r.probability===null);
