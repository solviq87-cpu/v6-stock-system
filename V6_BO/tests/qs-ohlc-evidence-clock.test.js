'use strict';
// Synthetic clock controls, never historical market or profitability evidence.
const test=require('node:test'),assert=require('node:assert/strict');
const {ohlcVolatilityResearch:study}=require('../src/core/ohlc-volatility-research');
const asOf=Date.parse('2026-12-02T16:00:00+08:00');
const options={asOf,priceBasis:'unadjusted',source:'synthetic-arithmetic-fixture'};
const bars=()=>Array.from({length:5},(_,i)=>({date:'2026-11-'+(23+i),open:100,high:101,low:99,close:100,volume:100,complete:true}));
for(const [name,patch] of [
 ['first receipt is later than cutoff',{firstKnownAt:asOf+1}],
 ['retrieval is later than cutoff',{retrievedAt:asOf+1}],
 ['revision is later than cutoff and receipt',{revisedAt:asOf+1,receivedAt:asOf-1}],
 ['revision predates cutoff but not its payload receipt',{revisedAt:asOf-1,receivedAt:asOf-2}],
 ['explicit unfinished close',{closed:false}],
 ['explicit unfinished final version',{final:false}],
 ['invalid first-known receipt',{firstKnownAt:null}],
 ['withdrawn version',{withdrawn:true}]
])test('OHLC refuses '+name,()=>{
 const input=bars();Object.assign(input[2],patch);const before=structuredClone(input),result=study(input,options);
 assert.equal(result.status,'not-evaluated');assert.equal(result.estimates,null);assert.equal(result.pathRisk,null);
 assert.equal(result.canTrade,false);assert.equal(result.canNotify,false);assert.deepEqual(input,before);
});
test('unclocked legacy observations remain explicitly uncertified descriptive research',()=>{
 const r=study(bars(),options);assert.equal(r.status,'descriptive-only');assert.equal(r.sample.returnObservations,4);
 assert.equal(r.sample.availabilityClocksProvidedForEveryBar,false);assert.equal(r.pointInTimeCertified,false);
 assert.equal(r.samplePurpose,'synthetic-arithmetic');assert.equal(r.canTrade,false);
});
test('a revision only becomes usable after the actual revised payload receipt',()=>{
 const input=bars().map(b=>({...b,firstKnownAt:asOf-100,knownAt:asOf-100,revisedAt:asOf-50,receivedAt:asOf,retrievedAt:asOf,recordedAt:asOf}));
 assert.equal(study(input,{...options,asOf:asOf-1}).status,'not-evaluated');
 const result=study(input,options);assert.equal(result.status,'descriptive-only');assert.equal(result.sample.availabilityClocksProvidedForEveryBar,true);
 assert.equal(result.sample.returnObservations,4);assert.equal(result.pointInTimeCertified,false);
});
test('first-known and retrieval aliases count as declared local clocks without certification',()=>{
 for(const field of ['firstKnownAt','retrievedAt']){
  const result=study(bars().map(b=>({...b,[field]:asOf})),options);
  assert.equal(result.status,'descriptive-only');assert.equal(result.sample.availabilityClocksProvidedForEveryBar,true);
  assert.equal(result.pointInTimeCertified,false);
 }
});
for(const [name,patch] of [
 ['synthetic flag',{synthetic:true}],
 ['synthetic status',{status:'synthetic'}],
 ['simulated quality',{quality:{simulated:true}}]
])test('real-source OHLC rejects unclocked '+name,()=>{
 const input=bars();Object.assign(input[2],patch);const before=structuredClone(input);
 const result=study(input,{...options,source:'tencent'});
 assert.equal(result.status,'not-evaluated');assert.equal(result.estimates,null);
 assert.equal(result.samplePurpose,'source-observation-unverified');assert.deepEqual(input,before);
});
