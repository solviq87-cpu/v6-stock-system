'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fromAlignedArchiveWindows,matrixDiagnostics}=require('../src/core/portfolio-covariance-diagnostics');
function input(){
 const dates=Array.from({length:21},(_,i)=>new Date(Date.UTC(2026,8,1+i)).toISOString().slice(0,10));
 return {symbols:['600000','000001'],horizonDays:1,source:'explicit-aligned-test-archive',priceBasis:'unadjusted-with-explicit-entitlements',knownAt:Date.parse('2026-09-22T16:00:00+08:00'),asOf:Date.parse('2026-09-23T10:00:00+08:00'),
  windows:dates.slice(1).map((end,i)=>({start:dates[i],end,values:i%2?[.01,.02]:[-.01,-.02]}))};
}
test('G06 exact independent moments distinguish singular PSD from PD and register fixed shrinkage comparisons',()=>{
 const value=input(),before=structuredClone(value),r=fromAlignedArchiveWindows(value),variance=.002/19;
 assert.equal(r.status,'descriptive-aligned-history');assert.deepEqual(value,before);
 assert.ok(Math.abs(r.covariance[0][0]-variance)<1e-16);assert.ok(Math.abs(r.covariance[0][1]-2*variance)<1e-16);assert.ok(Math.abs(r.covariance[1][1]-4*variance)<1e-16);
 assert.equal(r.diagnostics.psd,true);assert.equal(r.diagnostics.positiveDefinite,false);assert.equal(r.diagnostics.numericalRank,1);
 assert.ok(Math.abs(r.downsideSemicovariance[0][0]-.00005)<1e-16);assert.equal(r.downsideBenchmark,0);
 const half=r.comparisons.find(x=>x.intensity===.5);assert.ok(Math.abs(half.matrix[0][0]-1.75*variance)<1e-16);assert.ok(Math.abs(half.matrix[1][1]-3.25*variance)<1e-16);assert.equal(half.diagnostics.positiveDefinite,true);
 assert.equal(r.annualized,false);assert.equal(r.canTrade,false);assert.equal(r.weightsChanged,false);assert.match(r.shrinkageEstimator,/not-Ledoit-Wolf/);
});
test('G06 zero covariance is legal PSD, tiny positive scale remains PD and an indefinite matrix fails PSD',()=>{
 const flat=input();flat.windows.forEach(w=>{w.values=[.01,.01];});const r=fromAlignedArchiveWindows(flat);
 assert.equal(r.status,'descriptive-aligned-history');assert.equal(r.diagnostics.psd,true);assert.equal(r.diagnostics.positiveDefinite,false);
 assert.ok(r.comparisons.every(x=>x.diagnostics.psd));assert.equal(matrixDiagnostics([[1e-18,0],[0,1e-18]]).positiveDefinite,true);
 assert.equal(matrixDiagnostics([[1,2],[2,1]]).psd,false);assert.equal(matrixDiagnostics([[1,0],[1,1]]),null);
});
test('G06 rejects missing, revised-order, overlapping, future and over-budget windows instead of filling zeros or choosing a better sample',()=>{
 for(const change of [x=>{x.windows[0].values[0]=null;},x=>{x.windows[1].start=x.windows[0].start;},x=>{x.windows.reverse();},x=>{x.symbols.reverse();x.windows[0].values.pop();},x=>{x.knownAt=x.asOf+1;},x=>{x.knownAt=Date.parse(x.windows.at(-1).end+'T09:00:00+08:00');},x=>{x.priceBasis='qfq';},x=>{x.windows.length=19;},x=>{x.windows.push(...x.windows,...x.windows,...x.windows);},x=>{x.windows[0].values[0]=1e200;}]){
  const value=input();change(value);const r=fromAlignedArchiveWindows(value);assert.equal(r.status,'unknown');assert.equal(r.covariance,null);assert.deepEqual(r.comparisons,[]);
 }
});
