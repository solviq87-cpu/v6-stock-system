import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readProducerStrategyEvaluation as read} from '../public/nova/producer-strategy-evaluation.mjs';
// An isolated, persisted output of the ORIGINAL workspace worker. These tests
// exercise only the frontend contract; the browser suite regenerates journals
// and checks the current worker, including its original task identity guards.
const original=JSON.parse(readFileSync(new URL('../../docs/design/fayo-terminal-20261210/evidence/producer-evidence/original-worker-evaluation.json',import.meta.url),'utf8'));
const asOf=original.asOf,result=()=>structuredClone(original);
const t1=out=>out.groups.find(g=>g.raw.producer==='candidate-pool'&&g.raw.horizon===1);

test('original worker contract reaches the frontend without changing cohorts or denominators',()=>{
 const value=result(),before=structuredClone(value),out=read(value,{asOf});
 assert.ok(out);assert.equal(out.groups.length,35);assert.ok(Math.abs(t1(out).mean+5)<1e-8);
 assert.equal(out.groups.find(g=>g.raw.horizon===3).mean,null);assert.deepEqual(value,before);
 assert.equal(out.raw.summary.selected,8);assert.equal(out.raw.rankingCertified,false);
});
test('actual zero, loss, unknown and incomplete original cohorts remain distinct',()=>{
 const out=read(result(),{asOf});
 assert.equal(out.groups.find(g=>g.raw.producer==='trend-pool'&&g.raw.horizon===1).mean,0);
 const group=out.groups.find(g=>g.raw.producer==='yier'&&g.raw.horizon===1);
 assert.equal(group.raw.expectedSamples,2);assert.equal(group.raw.down,1);assert.equal(group.raw.unknown,1);assert.equal(group.mean,null);
 assert.equal(out.groups.find(g=>g.raw.horizon===20).raw.pending,1);
 const unavailable=result();Object.assign(unavailable,{status:'source-unavailable',sourceStatus:'unavailable',sourceUnavailableDays:1});
 assert.ok(read(unavailable,{asOf}).groups.every(g=>g.mean===null));
});
test('missing, central, future, contradictory authority and unsupported versions stay unavailable',()=>{
 const r=result();assert.equal(read(undefined,{asOf}),null);assert.equal(read(r),null);
 for(const patch of [{schemaVersion:2},{mode:'original-frozen-strategy-evidence-v1'},{canTrade:true},{canNotify:true},{canApprove:true},{changesWeights:true},
  {changesProduction:true},{rankingCertified:true},{independentEffect:0},{comparisonEffect:0},{asOf:asOf+1},{evidenceFingerprint:null},{totalGroups:999}])
  assert.equal(read({...r,...patch},{asOf}),null,JSON.stringify(patch));
});
test('seven producers and supplied version/rule/source/horizon groups are preserved without ranking or pooling',()=>{
 const r=result(),out=read(r,{asOf});assert.equal(new Set(out.groups.map(g=>g.raw.producer)).size,7);
 assert.deepEqual(out.groups.map(x=>x.raw.id),r.groups.map(x=>x.id));
 // A second versioned contract group is a boundary input, not newly calculated
 // market evidence. The UI must retain the supplied identity and ordering.
 const g=r.groups.find(g=>g.producer==='candidate-pool'&&g.horizon===1);
 r.groups.push({...g,id:'f'.repeat(64),strategyVersion:'contract-v2',ruleFingerprint:'e'.repeat(64)});r.totalGroups++;r.referenceCount+=g.referenceCount;
 const versions=read(r,{asOf}).groups.filter(g=>g.raw.producer==='candidate-pool'&&g.raw.horizon===1);
 assert.equal(versions.length,2);assert.equal(new Set(versions.map(g=>g.raw.originalRuleFingerprint)).size,1);
 assert.equal(new Set(versions.map(g=>g.raw.ruleFingerprint)).size,2);
});
test('unknown identities and contradictory counts cannot acquire a mean',()=>{
 for(const patch of [{originalRuleFingerprint:null},{strategyVersion:''},{versionVerified:false},{priceBasis:'qfq'}]){
  const r=result();r.groups=r.groups.map(g=>({...g,...patch}));assert.ok(read(r,{asOf}).groups.every(g=>g.mean===null));
 }
 for(const patch of [{observed:100},{up:100},{completeDays:100},{netStrategyReturnPct:10},{verifiedEffective:true}]){
  const r=result();r.groups=r.groups.map(g=>({...g,...patch}));assert.ok(read(r,{asOf}).groups.every(g=>!g.valid&&g.mean===null));
 }
});

test('daily spread needs the exact complete denominator, accepts genuine zero and rejects invalid ranges',async()=>{
 const {completeDaySpread}=await import('../public/nova/producer-strategy-evaluation.mjs');
 const d={method:'gross-change-type7-v1',n:2,minPct:0,maxPct:0,medianPct:0,returnIqrPctPoints:0,returnPopulationSdPctPoints:0};
 const text=(patch,mean=0)=>completeDaySpread({completeDays:2,completeDayDistribution:{...d,...patch}},mean);
 assert.match(text({}),/完整日中位数 0.00%/);
 assert.equal(text({},null),'');
 for(const patch of [{n:1},{minPct:1},{returnPopulationSdPctPoints:null},{returnIqrPctPoints:1},{medianPct:1}])assert.equal(text(patch),'');
});
