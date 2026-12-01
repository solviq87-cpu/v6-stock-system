'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {evaluateLinkage}=require('../src/strategy/market-sector-pattern-linkage');
const {evaluateMarketSectorResilience}=require('../src/strategy/market-sector-resilience');
const {candidateRationale}=require('../src/strategy/candidate-rationale');
const day='2026-11-27',at=Date.parse(day+'T15:00:00+08:00'),obs=at-1000,max=1200000;
function fixture(){
 const core=()=>({source:'market',tradeDate:day,observedAt:obs,changePct:-4});
 const market={...core(),breadthScore:72,coverage:.92,indices:{shanghai:core(),shenzhen:core(),chinext:core()}};
 const sector={source:'sector',tradeDate:day,observedAt:obs,name:'样本板块',relativeStrengthScore:80,changePct:3};
 return {market,sector,tradeDate:day,asOf:at};
}
function linkage(x){return evaluateLinkage({symbol:'600001',bars:[{date:day,close:10}],patterns:{positiveCount:1,riskCount:0},quality:{usable:true,fresh:true},linkage:{market:x.market,sectors:{'600001':x.sector}},asOf:x.asOf});}
for(const [label,stamp] of [['cross-day',Date.parse('2026-11-26T15:00:00+08:00')],['expired by 1ms',at-max-1],['future',at+1],['invalid','2026-11-99T15:00:00+08:00']]){
 test('market original clock: '+label,()=>{const x=fixture();x.market.sourceTimestamp=stamp;assert.equal(linkage(x).marketStatus,'stale-or-invalid');assert.equal(evaluateMarketSectorResilience(x).marketRegime,'unknown');});
 test('sector original clock: '+label,()=>{const x=fixture();x.sector.sourceTimestamp=stamp;assert.equal(linkage(x).sectorStatus,'stale-or-invalid');assert.equal(evaluateMarketSectorResilience(x).sectorRegime,'unknown');});
 test('index original clock: '+label,()=>{const x=fixture();x.market.indices.shenzhen.sourceTimestamp=stamp;assert.equal(evaluateMarketSectorResilience(x).marketRegime,'unknown');});
}
for(const [label,stamp] of [['inclusive boundary',at-max],['ISO boundary',new Date(at-max).toISOString()],['legacy omitted',undefined],['legacy null',null]]){
 test(label,()=>{const x=fixture();x.market.sourceTimestamp=stamp;x.sector.sourceTimestamp=stamp;x.market.indices.shanghai.sourceTimestamp=stamp;assert.equal(linkage(x).positiveContextCount,2);assert.equal(evaluateMarketSectorResilience(x).status,'market-sector-observed-unverified');});
}
test('previous-day evaluation',()=>{const x=fixture();x.asOf+=86400000;assert.equal(linkage(x).positiveContextCount,0);assert.equal(evaluateMarketSectorResilience(x).marketRegime,'unknown');});
test('out-of-range decision clock does not throw',()=>{const x=fixture();x.asOf=Number.MAX_VALUE;assert.equal(evaluateMarketSectorResilience(x).reason,'clock-or-date-invalid');assert.equal(linkage(x).positiveContextCount,0);});
test('late receipt remains rejected',()=>{const x=fixture();x.market.receivedAt=at+1;assert.equal(linkage(x).marketStatus,'stale-or-invalid');assert.equal(evaluateMarketSectorResilience(x).marketRegime,'unknown');});
test('original clock preserved and no authority granted',()=>{const x=fixture();x.market.sourceTimestamp=at-max-1;const l=linkage(x);assert.equal(l.marketEvidence.sourceTimestamp,at-max-1);assert.equal(l.scoreBonus,0);assert.equal(l.canTrade,false);});
function rationale(l){return candidateRationale({symbol:'600001',score:70,tradable:true,quality:{usable:true,fresh:true,simulated:false,source:'market',timestamp:at},patterns:{matched:[]},linkageResearch:l},{stock:{symbol:'600001',bars:[{date:day,close:10}]},asOf:at});}
test('direct explanation rechecks stale legacy positive market context',()=>{const l=linkage(fixture());l.marketEvidence.sourceTimestamp=at-max-1;assert.equal(rationale(l).market.status,'unknown');});
test('valid original explanation remains compatible',()=>{assert.equal(rationale(linkage(fixture())).market.status,'imported-unverified');});
