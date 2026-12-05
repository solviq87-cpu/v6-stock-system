'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {riskAdjustedStrength}=require(process.env.FAYO_STRENGTH_MODULE||'../src/core/research-risk-adjusted-strength');
const options={window:20,minSamples:5};
const bars=closes=>closes.map((close,i)=>({day:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),close}));
const normal=()=>bars(Array.from({length:21},(_,i)=>100+0.5*i+Math.sin(i)));
test('nonrepresentable return and percent never serialize from ok Infinity to null',()=>{
 for(const closes of [[Number.MIN_VALUE,...Array(20).fill(1e308)],[1,...Array(20).fill(1e307)]]){
  const input=bars(closes),before=structuredClone(input),r=riskAdjustedStrength(input,options);
  assert.equal(r.status,'unknown');assert.equal(r.reason,'numeric-range-unavailable');
  assert.equal(r.totalReturnPct,null);assert.equal(r.scores,null);assert.deepEqual(input,before);
 }
});
test('impossible calendar dates do not become an observed risk time',()=>{
 for(const day of ['2026-02-30','2026-13-01','2026-00-01']){
  const input=normal();input.at(-1).day=day;
  assert.equal(riskAdjustedStrength(input,options).reason,'invalid-bars');
 }
});
test('market residual is invariant to finite market scale even when raw squares overflow',()=>{
 const input=normal(),market=Array.from({length:20},(_,i)=>Math.sin(i/2));
 const a=riskAdjustedStrength(input,{...options,marketReturns:market});
 const b=riskAdjustedStrength(input,{...options,marketReturns:market.map(x=>x*1e200)});
 assert.equal(a.status,'ok');assert.equal(b.status,'ok');
 assert.ok(Number.isFinite(b.residualRisk));assert.ok(b.residualRisk>0);
 assert.ok(Math.abs(a.residualRisk-b.residualRisk)<1e-14);
 assert.ok(Math.abs(a.scores.byResidual-b.scores.byResidual)<1e-10);
});
test('constant huge market remains unidentified without erasing valid other risk measures',()=>{
 const r=riskAdjustedStrength(normal(),{...options,marketReturns:Array(20).fill(1e308)});
 assert.equal(r.status,'ok');assert.equal(r.residualRisk,null);assert.equal(r.scores.byResidual,null);
 assert.ok(Number.isFinite(r.downsideDeviation));assert.ok(Number.isFinite(r.robustVol));
});
test('missing market samples are not silently treated as a constant unidentified series',()=>{
 const marketReturns=Array(20);marketReturns[0]=0.01;
 const r=riskAdjustedStrength(normal(),{...options,marketReturns});
 assert.equal(r.status,'unknown');assert.equal(r.reason,'invalid-market-returns');assert.equal(r.scores,null);
});
