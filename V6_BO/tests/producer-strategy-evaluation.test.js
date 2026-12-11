'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {frozenProducerStrategyEvaluation:evaluate}=require('../src/core/strategy-health-monitor');
const {digest}=require('../src/core/research-workspace-store');
const day='2026-11-20',asOf=Date.parse('2026-11-24T16:00:00+08:00');
function row(patch={}){const value={producer:'yier',sourceDay:day,code:'600000',strategyVersion:'v1',ruleFingerprint:'a'.repeat(64),signalId:'8'.repeat(64),
 firstCapturedAt:Date.parse(day+'T15:00:00+08:00'),price:10,
 firstFreezeHash:'b'.repeat(64),canObserve:true,source:'tencent',priceBasis:'unadjusted',tasks:[{days:1,target:'2026-11-23',dueAt:Date.parse('2026-11-23T15:10:00+08:00'),receivedAt:asOf-1000,archiveHash:'e'.repeat(64),observationHash:'f'.repeat(64),source:'tencent',ohlc:{open:10,high:11,low:9,close:9.5},status:'observed',prospective:true,changePct:-5}],...patch};
 const context={producer:value.producer,sourceDay:value.sourceDay,code:value.code,originalOrdinal:0,
  signalId:value.signalId,calendarHash:'9'.repeat(64),registeredAt:value.firstCapturedAt,capturedAt:value.firstCapturedAt,prospective:true};
 value.tasks=value.tasks.map(task=>({...context,...task,id:digest({...context,days:task.days,target:task.target,status:'registered'})}));return value;}
function run(rows,historyStatus='available'){return evaluate([{day,status:'no-freeze',producerReview:{freezeCount:1,historyStatus,rows}}],{asOf,expectedDays:[day]});}
test('independent producer research retains failures, incomplete and pending in original denominators',()=>{
 const result=run([row(),row({code:'600001',firstFreezeHash:'c'.repeat(64),tasks:[{prospective:true,days:1,target:'2026-11-25',status:'pending-close',dueAt:Date.parse('2026-11-25T15:10:00+08:00')}]})]);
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
test('producer evaluation rejects a future target disguised by an earlier due clock',()=>{
 const original=row();original.tasks=original.tasks.map(t=>({...t,target:'2026-12-01'}));
 assert.equal(run([original]).groups.find(g=>g.horizon===1).observed,0);
});
test('producer evaluation rejects invented return, receipt identity and incomplete long windows',()=>{
 for(const patch of [{changePct:99},{source:'eastmoney'},{observationHash:null},{days:3},
  {dueAt:Date.parse('2026-11-23T12:00:00+08:00')},{target:day}]){
  const original=row();original.tasks=original.tasks.map(t=>({...t,...patch}));
  assert.ok(run([original]).groups.every(g=>g.observed===0),JSON.stringify(patch));
 }
});
test('producer evidence without a positive original capture clock remains unknown',()=>{
 for(const firstCapturedAt of [0,-1,asOf+1])assert.ok(run([row({firstCapturedAt})]).groups.every(g=>g.observed===0));
});
test('retargeting both the past target and due clock cannot reuse an original task identity',()=>{
 const original=row();original.tasks=original.tasks.map(t=>({...t,target:'2026-11-24',dueAt:Date.parse('2026-11-24T15:10:00+08:00')}));
 assert.equal(run([original]).groups.find(g=>g.horizon===1).observed,0);
});
test('registration identity stays bound to the original row and complete original body',()=>{
 for(const patch of [{code:'600001'},{producer:'steadyUp'},{signalId:'7'.repeat(64)}]){
  assert.ok(run([{...row(),...patch}]).groups.every(g=>g.observed===0),JSON.stringify(patch));
 }
 for(const patch of [{calendarHash:'7'.repeat(64)},{registeredAt:asOf+1},{originalOrdinal:1}]){
  const original=row();original.tasks=original.tasks.map(t=>({...t,...patch}));
  assert.ok(run([original]).groups.every(g=>g.observed===0),JSON.stringify(patch));
 }
});
