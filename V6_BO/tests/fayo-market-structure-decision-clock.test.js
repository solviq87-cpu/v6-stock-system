'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {summarizeRecentStructure,analyzeMarketBreadth}=require('../src/core/market-breadth');
const t=Date.parse('2026-11-27T10:00:00+08:00'),day='2026-11-27';
const snapshot={date:day,source:'declared-research-fixture',universeSize:4,retrievedAt:new Date(t).toISOString(),
 stocks:[-2,-1,0,2].map((pctChange,i)=>({code:String(i+1).padStart(6,'0'),pctChange,vendorQuoteAt:t}))};
test('fresh at the actual decision cutoff, with no change of original receipt',()=>{
 const r=summarizeRecentStructure(snapshot,.8,{asOf:t+90000});
 assert.equal(r.observed,4);assert.equal(r.asOf,t);assert.equal(r.evaluatedAt,t+90000);assert.equal(r.freshnessBasis,'decision-cutoff');assert.equal(r.canTrade,false);
});
test('a market snapshot valid on receipt becomes stale at the decision cutoff',()=>{
 const r=summarizeRecentStructure(snapshot,.8,{asOf:t+90001});
 assert.equal(r.observed,0);assert.equal(r.medianReturnPct,null);assert.equal(r.upShare,null);
});
test('no future receipt or cross-day carryover is current evidence',()=>{
 for(const asOf of [t-1,t+86400000,null,Infinity]){
  const r=summarizeRecentStructure(snapshot,.8,{asOf});assert.equal(r.observed,0);assert.equal(r.equalWeightReturnPct,null);
 }
});
test('a quote that was future at receipt cannot be repaired by later evaluation',()=>{
 const future={...snapshot,stocks:snapshot.stocks.map(x=>({...x,vendorQuoteAt:t+1000}))};
 assert.equal(summarizeRecentStructure(future,.8,{asOf:t+2000}).observed,0);
});
test('all unknown market amounts are not observed zero turnover',()=>{
 const r=analyzeMarketBreadth(snapshot,{asOf:t});assert.equal(r.usable,true);assert.equal(r.observedAmount,null);assert.equal(r.amountObserved,0);assert.equal(r.amountMissing,4);
});
test('partial amount coverage preserves genuine zero and missing observations separately',()=>{
 const stocks=snapshot.stocks.map((x,i)=>i===0?{...x,amount:0}:x);
 const r=analyzeMarketBreadth({...snapshot,stocks},{asOf:t});assert.equal(r.observedAmount,0);assert.equal(r.amountObserved,1);assert.equal(r.amountMissing,3);
});
test('capture-time research remains a separately labelled compatibility view',()=>{
 const r=summarizeRecentStructure(snapshot);assert.equal(r.observed,4);assert.equal(r.freshnessBasis,'historical-capture-cutoff');assert.equal(r.evaluatedAt,t);
});
