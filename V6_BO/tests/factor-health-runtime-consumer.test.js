'use strict';
// 第五章「内部自主学习与净化」：冻结输入质量诊断接入既有真实健康消费者
// (factor-shadow-runtime-health#assessShadowRuntimeHealth, 由运维 health 命令消费)。
const test=require('node:test'),assert=require('node:assert/strict');
const {freezeHealthBaseline,evaluateFactorHealth}=require('../src/core/factor-health');
const {assessShadowRuntimeHealth}=require('../src/core/factor-shadow-runtime-health');

const clock=Date.parse('2026-11-10T08:00:00Z');       // 2026-11-10 16:00 +08
const observedAt=Date.parse('2026-11-10T07:10:00Z'); // 2026-11-10 15:10 +08
const feed={source:'imported',provider:'factor-source',datasetId:'historical-test-fixture'};
const policy={maxAgeMs:3600000,minValidSamples:2,minValidFraction:1,maxMeanShift:10};
const rows=(value,t)=>['600000','000001'].map(symbol=>({symbol,
 sectorHeatScore:value,factorEvidence:{sectorHeatScore:{source:feed.provider,timestamp:t}}}));
const baselineAt=observedAt-30*60000;
const frozen=freezeHealthBaseline({schemaVersion:1,feed,factorIds:['sector_heat'],policy,
 baseline:{schemaVersion:1,feed,asOf:baselineAt,rows:rows(40,baselineAt)}},{now:baselineAt+1000});
const market=()=>({schemaVersion:1,source:'imported',provider:'market-source',
 tradeDate:'2026-11-10',observedAt,coverage:0.9,
 breadth:{upPct:18,source:'market-source',observedAt},
 indices:{shanghai:{changePct:-3.5,source:'market-source',observedAt},
  shenzhen:{changePct:-4.1,source:'market-source',observedAt},
  chinext:{changePct:-4.8,source:'market-source',observedAt}}});
const diagnostic=(value,context)=>evaluateFactorHealth(frozen,
 {schemaVersion:1,feed,asOf:clock,rows:rows(value,clock)},
 {now:clock+1000,...(context===undefined?{}:{marketContext:context})});
const calendar=Array.from({length:36},(_,i)=>
 new Date(Date.parse('2026-10-06T00:00:00Z')+i*86400000).toISOString().slice(0,10));
const pulse={schemaVersion:1,mode:'v6-shadow-watch-heartbeat-v1',observedAt:clock-30000,
 intervalMs:60000,outcome:'tick-success',lastStatus:'skipped-awaiting-post-prereg-signals'};
const runtime=(factorHealth)=>assessShadowRuntimeHealth({now:clock+1000,signalDays:calendar,
 reportFilesPresent:calendar.map(()=>true),budget:{status:'budget-available',remainingTrials:5},
 accepted:{version:2,lastObservationDay:calendar[30]},pulse,factorHealth});

test('原冻结诊断确为输入质量 watch 且市场冲击要求延后学习更新',()=>{
 const d=diagnostic(75,market());
 assert.equal(d.mode,'factor-health-diagnostic');
 assert.equal(d.factors[0].status,'watch');
 assert.deepEqual(d.factors[0].reasons,['mean-shift']);
 assert.equal(d.learningGate.deferLearningUpdate,true);
 assert.equal(d.weightsChanged,false);
 assert.equal(d.canTrade,false);
});

test('反例：真实健康消费者原先静默丢弃输入质量 watch 与市场冲击延后状态',()=>{
 const d=diagnostic(75,market()),r=runtime(d);
 assert.equal(r.status,'recent-heartbeat-only-not-live-certified');
 assert.ok(r.issues.includes('factor-input-watch'),'输入质量 watch 必须进入真实健康回执的 issues');
 assert.ok(r.issues.includes('market-shock-learning-deferred'),'延后学习状态必须进入 issues');
 assert.equal(r.factorInputHealth.mode,'factor-health-diagnostic');
 assert.equal(r.factorInputHealth.watchCount,1);
 assert.equal(r.factorInputHealth.insufficientDataCount,0);
 assert.deepEqual(r.factorInputHealth.reasons,['mean-shift']);
 assert.equal(r.factorInputHealth.learningDeferred,true);
 assert.equal(r.factorInputHealth.baselineFingerprint,frozen.fingerprint);
 assert.equal(r.factorInputHealth.inputQualityVerified,false);
 assert.equal(r.factorInputHealth.canTrade,false);
 assert.equal(r.factorInputHealth.weightsChanged,false);
});

test('正例：覆盖不足与正常阈值分别使用原状态枚举，不把缺证据写成坏因子',()=>{
 const low=diagnostic(40);
 const lowReport=runtime({...low,factors:[{...low.factors[0],status:'insufficient-data',
  reasons:['low-coverage']}]});
 assert.ok(lowReport.issues.includes('factor-input-insufficient-data'));
 assert.equal(lowReport.issues.includes('factor-input-watch'),false);
 assert.equal(lowReport.factorInputHealth.insufficientDataCount,1);
 assert.equal(lowReport.factorInputHealth.watchCount,0);
 assert.deepEqual(lowReport.factorInputHealth.reasons,['low-coverage']);
 const good=runtime(diagnostic(40));
 assert.equal(good.factors,undefined);
 assert.equal(good.issues.includes('factor-input-watch'),false);
 assert.equal(good.issues.includes('factor-input-insufficient-data'),false);
 assert.equal(good.issues.includes('market-shock-learning-deferred'),false);
 assert.equal(good.factorInputHealth.withinThresholdsCount,1);
 assert.equal(good.factorInputHealth.learningGateStatus,'not-supplied');
});

test('消费者端到端：运维健康回执直接复用原冻结基线与当前快照重算诊断',()=>{
 const r=assessShadowRuntimeHealth({now:clock+1000,signalDays:calendar,
  reportFilesPresent:calendar.map(()=>true),budget:{status:'budget-available',remainingTrials:5},
  accepted:{version:2,lastObservationDay:calendar[30]},pulse,
  factorHealth:{frozen,snapshot:{schemaVersion:1,feed,asOf:clock,rows:rows(75,clock)},
   marketContext:market()}});
 assert.equal(r.factorInputHealth.mode,'factor-health-diagnostic');
 assert.equal(r.factorInputHealth.watchCount,1);
 assert.equal(r.factorInputHealth.learningDeferred,true);
 assert.equal(r.factorInputHealth.baselineFingerprint,frozen.fingerprint);
 assert.ok(r.issues.includes('factor-input-watch'));
 assert.ok(r.issues.includes('factor-input-mean-shift'));
 assert.ok(r.issues.includes('market-shock-learning-deferred'));
 assert.equal(r.researchState,'research-history-present');
 assert.equal(r.budgetState,'trial-budget-available');
 assert.equal(r.verifiedLive,false);
 assert.equal(r.productionWeightsChanged,false);
 assert.throws(()=>assessShadowRuntimeHealth({now:clock+1000,signalDays:calendar,
  reportFilesPresent:calendar.map(()=>true),pulse,
  factorHealth:{frozen,snapshot:{schemaVersion:1,
   feed:{...feed,provider:'unrelated-vendor'},asOf:clock,rows:rows(75,clock)}}}),
  /因子快照来源/);
});

test('边界：未提供诊断保持原回执；伪造/越权诊断 fail-closed',()=>{
 const base=runtime(undefined);
 assert.equal(base.factorInputHealth,null);
 assert.equal(base.issues.some(x=>x.startsWith('factor-input')),false);
 const d=diagnostic(75,market());
 assert.throws(()=>runtime({...d,mode:'invented'}),/因子健康诊断/);
 assert.throws(()=>runtime({...d,canTrade:true}),/因子健康诊断/);
 assert.throws(()=>runtime({...d,factors:[{...d.factors[0],status:'bad-factor'}]}),/因子健康诊断/);
 assert.throws(()=>runtime({...d,factors:[{...d.factors[0],reasons:['invented-reason']}]}),/因子健康诊断/);
 assert.throws(()=>runtime({...d,learningGate:{...d.learningGate,canTrade:true}}),/因子健康诊断/);
 assert.equal(runtime(d).canTrade,false);
 assert.equal(runtime(d).productionWeightsChanged,false);
 assert.equal(runtime(d).readOnly,true);
});
