'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../src/core/research-workspace-decision');
const {fixture,native,at,dates}=require('./helpers/research-workspace-fixtures');
test('actual archived decision rejects explicit bad source bars without silently shortening its window',()=>{
 for(const patch of [{retracted:true},{simulated:true},{sourceConflict:true},{synthetic:true},{closed:false},{status:'withdrawn'},
  {source:'eastmoney'},{provider:'eastmoney'},{symbol:'600999'},{priceBasis:'forward-adjusted'},{receivedAt:at(140)+1}]){
  const input=fixture({index:140});Object.assign(input.stock.bars[72],patch);const before=JSON.stringify(input);
  assert.throws(()=>D.buildWorkspaceDecision(input,native(140)),/归档K线/,JSON.stringify(patch));assert.equal(JSON.stringify(input),before);
 }
 const input=fixture({index:140});input.stock.retracted=true;assert.throws(()=>D.buildWorkspaceDecision(input),/归档K线/);
});
test('benchmark parent and child negative evidence remain unavailable before protocol freezing',()=>{
 const input=fixture({index:140}),base={symbol:'000001',provider:'tencent',source:'declared-index-source',priceBasis:'unadjusted',frequency:'1d',bars:[{date:dates[72],open:100,knownAt:at(72)}]};
 for(const patch of [{retracted:true},{sourceConflict:true},{simulated:true},{closed:false},{status:'withdrawn'},{receivedAt:at(140)+1},{priceBasis:'forward-adjusted'}]){
  const benchmark=structuredClone(base);Object.assign(benchmark.bars[0],patch);
  assert.throws(()=>D.buildWorkspaceDecision(input,{benchmarkEvidence:benchmark}),/基准/,JSON.stringify(patch));
 }
 assert.throws(()=>D.buildWorkspaceDecision(input,{benchmarkEvidence:{...base,retracted:true}}),/基准/);
});
test('accepted declarations and original child clocks survive the existing archive projection',()=>{
 const input=fixture({index:140}),bar=input.stock.bars[72];Object.assign(bar,{provider:'tencent',source:'tencent',symbol:'600000',priceBasis:'unadjusted',retracted:false,sourceConflict:false,receivedAt:at(72)});
 const out=D.buildWorkspaceDecision(input,native(140)).bars[72];
 for(const key of ['provider','source','symbol','priceBasis','retracted','sourceConflict','receivedAt'])assert.equal(out[key],bar[key]);
});
