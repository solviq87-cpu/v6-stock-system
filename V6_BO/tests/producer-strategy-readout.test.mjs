import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readProducerStrategyEvaluation as read} from '../public/nova/producer-strategy-evaluation.mjs';
const require=createRequire(import.meta.url);
const {frozenProducerStrategyEvaluation:evaluate}=require('../src/core/strategy-health-monitor');
const day='2026-11-20',asOf=Date.parse('2026-11-24T16:00:00+08:00');
const capturedAt=Date.parse(day+'T18:45:00+08:00');
const row=(patch={})=>({producer:'yier',sourceDay:day,code:'600000',strategyVersion:'v1',ruleFingerprint:'a'.repeat(64),
 price:10,quoteAt:capturedAt-1000,sourceReceivedAt:capturedAt-500,firstCapturedAt:capturedAt,firstRecordedAt:capturedAt,at:capturedAt,
 firstFreezeHash:'b'.repeat(64),canObserve:true,source:'tencent',priceBasis:'unadjusted',tasks:[{id:'d'.repeat(64),days:1,target:'2026-11-23',dueAt:Date.parse('2026-11-23T15:10:00+08:00'),receivedAt:asOf-1000,archiveHash:'e'.repeat(64),observationHash:'f'.repeat(64),source:'tencent',ohlc:{open:10,high:11,low:9,close:9.5},status:'observed',prospective:true,changePct:-5}],...patch});
const result=(rows=[row()],historyStatus='available')=>evaluate([{day,status:'no-freeze',producerReview:{freezeCount:1,historyStatus,rows}}],{asOf,expectedDays:[day]});

test('real evaluator output reaches a separate frontend contract without changing original cohorts or denominators',()=>{
 const original=result(),before=structuredClone(original),out=read(original,{asOf});
 assert.ok(out);assert.equal(out.groups.length,5);assert.equal(out.groups.find(g=>g.raw.horizon===1).mean,-5);
 assert.equal(out.groups.find(g=>g.raw.horizon===3).mean,null);assert.deepEqual(original,before);
 assert.equal(out.raw.summary.selected,1);assert.equal(out.raw.rankingCertified,false);
});
test('zero, loss, unknown, incomplete and source-unavailable are distinct',()=>{
 for(const value of [0,-5,10]){
  const r=row();r.tasks[0].changePct=value;r.tasks[0].ohlc.close=10*(1+value/100);assert.equal(read(result([r]),{asOf}).groups.find(g=>g.raw.horizon===1).mean,value);
 }
 const pending=row({code:'600001',firstFreezeHash:'c'.repeat(64),tasks:[{days:1,target:'2026-11-25',status:'pending-close',dueAt:Date.parse('2026-11-25T15:10:00+08:00')}]});
 const out=read(result([row(),pending]),{asOf}),group=out.groups.find(g=>g.raw.horizon===1);
 assert.equal(group.raw.expectedSamples,2);assert.equal(group.raw.down,1);assert.equal(group.raw.pending,1);assert.equal(group.mean,null);
 assert.ok(read(result([row()],'unavailable'),{asOf}).groups.every(g=>g.mean===null));
});
test('missing, central, future, contradictory authority and unsupported versions stay unavailable',()=>{
 const r=result();assert.equal(read(undefined,{asOf}),null);assert.equal(read(r),null);
 for(const patch of [{schemaVersion:2},{mode:'original-frozen-strategy-evidence-v1'},{canTrade:true},{canNotify:true},{canApprove:true},{changesWeights:true},
  {changesProduction:true},{rankingCertified:true},{independentEffect:0},{comparisonEffect:0},{asOf:asOf+1},{evidenceFingerprint:null},{totalGroups:999}])
  assert.equal(read({...r,...patch},{asOf}),null,JSON.stringify(patch));
});
test('seven producers, original versions, rules, source and horizon remain separate rather than ranked',()=>{
 const names=['candidate-pool','trend-pool','ztPre','trendScan','steadyUp','yier','lianban'];
 const r=result(names.map((producer,i)=>row({producer,firstFreezeHash:String(i).repeat(64)})));
 const out=read(r,{asOf});assert.equal(out.groups.length,35);assert.deepEqual(out.groups.map(x=>x.raw.id),r.groups.map(x=>x.id));
 const versions=read(result([row(),row({code:'600001',strategyVersion:'v2',firstFreezeHash:'c'.repeat(64)})]),{asOf});
 assert.equal(versions.groups.length,10);assert.equal(new Set(versions.groups.map(g=>g.raw.originalRuleFingerprint)).size,1);
 assert.equal(new Set(versions.groups.map(g=>g.raw.ruleFingerprint)).size,2);
});
test('invalid original identity and tampered counts never acquire a mean',()=>{
 for(const patch of [{ruleFingerprint:null},{strategyVersion:''},{ruleFingerprintConflict:true},{canObserve:false}]){
  const out=read(result([row(patch)]),{asOf});assert.ok(out);assert.ok(out.groups.every(g=>g.mean===null));
 }
 for(const patch of [{observed:100},{up:100},{completeDays:100},{netStrategyReturnPct:10},{verifiedEffective:true}]){
  const r=result();r.groups=r.groups.map(g=>({...g,...patch}));
  assert.ok(read(r,{asOf}).groups.every(g=>!g.valid&&g.mean===null));
 }
});
