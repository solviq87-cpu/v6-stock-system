'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {frozenProducerStrategyEvaluation:evaluate}=require('../src/core/strategy-health-monitor');
const day='2026-11-20',asOf=Date.parse('2026-11-24T16:00:00+08:00');
function row(patch={}){return {producer:'yier',sourceDay:day,code:'600000',strategyVersion:'v1',ruleFingerprint:'a'.repeat(64),
 firstFreezeHash:'b'.repeat(64),canObserve:true,source:'tencent',priceBasis:'unadjusted',tasks:[{id:'d'.repeat(64),days:1,target:'2026-11-23',dueAt:asOf-86400000,receivedAt:asOf-1000,archiveHash:'e'.repeat(64),status:'observed',prospective:true,changePct:-5}],...patch};}
function run(rows,historyStatus='available'){return evaluate([{day,status:'no-freeze',producerReview:{freezeCount:1,historyStatus,rows}}],{asOf,expectedDays:[day]});}
test('independent producer research retains failures, incomplete and pending in original denominators',()=>{
 const result=run([row(),row({code:'600001',firstFreezeHash:'c'.repeat(64),tasks:[{days:1,status:'pending-close',dueAt:asOf+1000}]})]);
 const h=result.groups.find(g=>g.horizon===1);
 assert.equal(h.expectedSamples,2);assert.equal(h.down,1);assert.equal(h.pending,1);assert.equal(h.meanCompleteDayGrossPct,null);
 assert.equal(result.summary.selected,2);assert.equal(result.changesProduction,false);assert.equal(result.canApprove,false);
});
test('rule and version cohorts remain separate, missing or conflicted identity never certifies observations',()=>{
 const a=run([row()]),b=run([row({strategyVersion:'v2'})]);
 assert.notEqual(a.groups[0].ruleFingerprint,b.groups[0].ruleFingerprint);
 for(const patch of [{ruleFingerprint:null},{strategyVersion:''},{ruleFingerprintConflict:true},{canObserve:false}]){
  const out=run([row(patch)]);assert.equal(out.status,'partial');assert.ok(out.groups.every(g=>g.observed===0));
 }
 for(const status of ['unavailable','not-needed'])assert.ok(run([row()],status).groups.every(g=>g.observed===0));
 assert.ok(run([row({tasks:[{days:1,status:'observed',changePct:100,prospective:false}]})]).groups.every(g=>g.observed===0));
});
test('duplicate frozen evidence cannot inflate independent producer results',()=>{
 const out=run([row(),row()]);assert.equal(out.summary.duplicateRows,1);assert.ok(out.groups.every(g=>g.observed===0));
});
test('future, late and unbound task evidence cannot enter the as-of evaluation',()=>{
 for(const patch of [{prospective:false},{receivedAt:asOf+1},{dueAt:asOf+1},{archiveHash:null},{id:null}]){
  const original=row();original.tasks=original.tasks.map(t=>({...t,...patch}));
  assert.ok(run([original]).groups.every(g=>g.observed===0));
 }
 assert.equal(run([row()],'unavailable').status,'source-unavailable');
 assert.equal(run([row()],'unavailable').sourceStatus,'unavailable');
});
test('all seven existing producers share the evaluator without sharing their cohorts or central scope',()=>{
 const names=['candidate-pool','trend-pool','ztPre','trendScan','steadyUp','yier','lianban'];
 const out=run(names.map((producer,i)=>row({producer,firstFreezeHash:String(i).repeat(64)})));
 assert.equal(out.summary.selected,7);assert.equal(out.groups.length,35);
 assert.deepEqual([...new Set(out.groups.map(g=>g.producer))].sort(),names.slice().sort());
 assert.equal(out.groups.filter(g=>g.horizon===1).reduce((sum,g)=>sum+g.down,0),7);
 assert.equal(out.rankingCertified,false);assert.equal(out.canTrade,false);
});
