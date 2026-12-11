'use strict';
// Synthetic admission controls, not market evidence or strategy performance.
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../src/core/evolution-research-statistics');
const returns=()=>Array.from({length:40},(_,i)=>i%2?1:-1);
const matrix=()=>Array.from({length:32},(_,i)=>[.02+i%4*.001,.005+i%4*.001]);
const dsr=(r,t=[-.1,0,.1])=>S.deflatedSharpe({returns:r,trialSharpes:t,independentTrials:3,completeTrialHistory:true,independentObservations:true});
const pbo=m=>S.probabilityOfBacktestOverfitting({matrix:m,blocks:4,completeTrialHistory:true,independentObservations:true});
test('bootstrap rejects a missing observation instead of counting it as zero',()=>{
 const r=returns();delete r[8];assert.throws(()=>S.blockBootstrap(r,{replications:100}),/bootstrap/);
});
test('DSR requires every return and disclosed trial observation',()=>{
 const r=returns();delete r[8];assert.throws(()=>dsr(r),/DSR/);
 const t=[-.1,0,.1];delete t[1];assert.throws(()=>dsr(returns(),t),/DSR/);
});
test('PBO rejects a missing row before constructing equal-size partitions',()=>{
 const m=matrix();delete m[8];assert.throws(()=>pbo(m),/矩阵/);
});
test('PBO rejects a missing candidate in an otherwise rectangular matrix',()=>{
 const m=matrix();delete m[8][1];assert.throws(()=>pbo(m),/矩阵/);
});
test('inherited array values cannot supply a missing observation',()=>{
 const r=returns(),proto=Object.create(Array.prototype);proto[8]=-1;
 delete r[8];Object.setPrototypeOf(r,proto);
 assert.throws(()=>S.blockBootstrap(r,{replications:100}),/bootstrap/);
});
test('complete zero observations retain their original meaning and denominator',()=>{
 const zeros=Array(40).fill(0),before=structuredClone(zeros);
 const b=S.blockBootstrap(zeros,{replications:100});
 assert.equal(b.status,'evaluated');assert.equal(b.observations,40);
 assert.equal(b.estimate,0);assert.deepEqual(b.interval,[0,0]);assert.deepEqual(zeros,before);
 assert.equal(dsr(zeros).status,'not-evaluated');
 const m=matrix(),copy=structuredClone(m),p=pbo(m);
 assert.equal(p.status,'evaluated');assert.equal(p.observations,32);assert.equal(p.totalSplits,6);assert.equal(p.probability,0);
 assert.deepEqual(m,copy);assert.equal(p.canTrade,false);assert.equal(p.autoPromotion,false);
});
