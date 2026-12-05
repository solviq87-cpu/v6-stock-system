'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {evaluateLinkage}=require('../src/strategy/market-sector-pattern-linkage');
const day='2026-11-25',now=Date.parse(day+'T15:15:00+08:00'),code='600000';
function fixture(){
 const common={tradeDate:day,observedAt:now-1000,source:'eastmoney'};
 return {symbol:code,quality:{usable:true},bars:[{date:day,code}],patterns:{positiveCount:1,riskCount:0},asOf:now,
  linkage:{market:{...common,breadthScore:72,coverage:.95,indices:{shanghai:{...common,changePct:2},shenzhen:{...common,changePct:2}}},
   sectors:{[code]:{...common,name:'行业',relativeStrengthScore:85,changePct:3}}}};
}
const invalid=[true,'false',0,null,1,'true'];
for(const value of invalid){
 const label=JSON.stringify(value);
 test('quoteSourceConflict market '+label+' is retained and blocks breadth/risk support',()=>{
  const x=fixture();x.linkage.market.quoteSourceConflict=value;const r=evaluateLinkage(x);
  assert.equal(r.marketStatus,'stale-or-invalid');assert.equal(r.marketBreadth,null);
  assert.equal(r.marketRiskObservation.status,'unknown');assert.equal(r.marketEvidence.quoteSourceConflict,value);
 });
 test('quoteSourceConflict sector '+label+' is retained and blocks strength support',()=>{
  const x=fixture();x.linkage.sectors[code].quoteSourceConflict=value;const r=evaluateLinkage(x);
  assert.equal(r.sectorStatus,'stale-or-invalid');assert.equal(r.sectorStrength,null);
  assert.equal(r.sectorEvidence.quoteSourceConflict,value);
 });
 test('quoteSourceConflict index '+label+' blocks resilience regime',()=>{
  const x=fixture();x.linkage.market.indices.shanghai.quoteSourceConflict=value;
  assert.equal(evaluateLinkage(x).resilienceResearch.marketRegime,'unknown');
 });
 test('quoteSourceConflict bar '+label+' blocks linkage',()=>{
  const x=fixture();x.bars[0].quoteSourceConflict=value;assert.equal(evaluateLinkage(x).marketStatus,'unknown');
 });
 test('quoteSourceConflict quality '+label+' blocks linkage',()=>{
  const x=fixture();x.quality.quoteSourceConflict=value;assert.equal(evaluateLinkage(x).marketStatus,'unknown');
 });
}
test('legacy inputs without declared conflict alias retain positive research support',()=>{
 assert.equal(evaluateLinkage(fixture()).multipleDomainSupport,true);
});
test('explicit boolean false retains original qualified research support, not trading authority',()=>{
 const x=fixture();
 for(const y of [x.quality,x.bars[0],x.linkage.market,x.linkage.market.indices.shanghai,x.linkage.sectors[code]])y.quoteSourceConflict=false;
 const r=evaluateLinkage(x);assert.equal(r.multipleDomainSupport,true);
 assert.equal(r.resilienceResearch.marketRegime,'broad-advance-observed');assert.equal(r.canTrade,false);
});
