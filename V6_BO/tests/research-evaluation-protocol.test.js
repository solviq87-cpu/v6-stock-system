'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../src/core/research-workspace-decision'),A=require('../src/core/research-workspace-analytics');
const P=require('../src/core/research-evaluation-protocol');
const {fixture,native,event,at,dates}=require('./helpers/research-workspace-fixtures');
const build=i=>D.buildWorkspaceDecision(fixture({index:i}),native(i));
function sealed(i=70,costs,recordedAt=at(i)){
 const d=build(i);d.evaluationProtocol=A.buildEvaluationProtocol(d,{recordedAt,...(costs?{costs}:{})});
 return event(d,i,recordedAt);
}
const row=(result,id)=>result.attempts.find(o=>o.runId===id&&o.system==='python'&&o.horizon===1);
test('original signal stores objective, fixed horizons, success criteria, costs, identity and registration time',()=>{
 const e=sealed(),p=e.data.evaluationProtocol;
 assert.equal(A.validateEvaluationProtocol(p,e.data,{recordedAt:e.recordedAt}),true);
 assert.deepEqual(p.specification.horizons,[1,5,20,60]);assert.deepEqual(p.specification.costs,{feeBps:8,slippageBps:10,sellTaxBps:5});
 assert.deepEqual(p.specification.successCriteria,{absolute:'netReturnPct>0',relative:'matchedCostExcessReturnPct>0'});
 assert.equal(p.preregistered,true);assert.equal(p.registeredAt,e.recordedAt);assert.equal(p.signalAt,e.data.asOf);
 assert.equal(p.freezeDeadline,at(71,'09:30'));assert.equal(p.scope.symbol,'600000');assert.equal(p.scope.systems.length,4);
 assert.equal(p.specification.autoPromotion,false);assert.equal(p.independentEffectVerified,false);assert.equal(p.canTrade,false);
});
for(const change of ['cost','horizon','success','calendar','security','provider','strategy-version','registration-time','authority'])test('changed '+change+' cannot reuse a frozen protocol',()=>{
 const e=sealed(),p=e.data.evaluationProtocol;
 if(change==='cost')p.specification.costs.feeBps=0;
 if(change==='horizon')p.specification.horizons=[1,3];
 if(change==='success')p.specification.successCriteria.absolute='netReturnPct>-100';
 if(change==='calendar')e.data.tradeDates=dates.filter(d=>d!==dates[71]);
 if(change==='security')e.data.symbol='600001';
 if(change==='provider')e.data.provider='eastmoney';
 if(change==='strategy-version')e.data.systems[0].version+='-changed';
 if(change==='registration-time')p.registeredAt--;
 if(change==='authority')p.canTrade=true;
 assert.equal(A.validateEvaluationProtocol(p,e.data,{recordedAt:e.recordedAt}),false);
});
test('insufficient original calendar or costs do not synthesize a primary protocol',()=>{
 const d=build(70);
 for(const tradeDates of [[],dates.filter(x=>x<=dates[70]),[...dates].reverse()])assert.equal(A.buildEvaluationProtocol({...d,tradeDates},{recordedAt:at(70)}),null);
 assert.equal(A.buildEvaluationProtocol(d,{recordedAt:at(70)-1}),null);
 for(const costs of [{feeBps:null,slippageBps:10,sellTaxBps:5},{feeBps:8,slippageBps:-1,sellTaxBps:5},{feeBps:8,slippageBps:10,sellTaxBps:5,extra:1}])assert.equal(A.buildEvaluationProtocol(d,{recordedAt:at(70),costs}),null);
});
test('late registration is retained but never becomes a prior permission to participate',()=>{
 const e=sealed(70,undefined,at(71,'10:00')),p=e.data.evaluationProtocol;
 assert.equal(p.preregistered,false);assert.equal(p.registrationStatus,'after-entry');assert.equal(A.validateEvaluationProtocol(p,e.data,{recordedAt:e.recordedAt}),true);
 const r=row(A.scorecards([e,sealed(140)],{asOf:at(140)}),e.hash);
 assert.equal(r.evaluationMode,'late-registration');assert.equal(r.preregistered,false);assert.equal(r.status,'signal-frozen-after-entry');assert.equal(r.netReturnPct,null);
});
test('primary assessment uses frozen costs rather than later default assumptions',()=>{
 const expensive={feeBps:32,slippageBps:50,sellTaxBps:5},e=sealed(70,expensive),last=sealed(140);
 const r=A.scorecards([e,last],{asOf:at(140)}),o=row(r,e.hash);
 assert.equal(o.evaluationMode,'preregistered-primary');assert.deepEqual(o.costs,expensive);
 const raw=build(70),legacy=event(raw),comparison=row(A.scorecards([legacy,last],{asOf:at(140),...expensive}),legacy.hash);
 assert.equal(o.netReturnPct,comparison.netReturnPct);assert.equal(o.preregistered,true);assert.equal(r.evaluation.effectVerified,false);
});
test('sensitivity costs preserve the original protocol and signal identity',()=>{
 const e=sealed(),last=sealed(140),before=JSON.stringify(e),primary=row(A.scorecards([e,last],{asOf:at(140)}),e.hash);
 const stressed=row(A.scorecards([e,last],{asOf:at(140),slippageBps:50}),e.hash);
 assert.equal(stressed.evaluationMode,'sensitivity');assert.equal(stressed.preregistered,false);assert.equal(stressed.sampleId,primary.sampleId);
 assert.equal(stressed.protocolHash,primary.protocolHash);assert.notEqual(stressed.specificationHash,primary.specificationHash);
 assert.equal(stressed.costs.feeBps,8);assert.equal(stressed.costs.slippageBps,50);assert.ok(stressed.netReturnPct<primary.netReturnPct);
 assert.equal(JSON.stringify(e),before);
});
test('legacy files are not retrospectively labeled preregistered or mutated',()=>{
 const e=event(build(70)),last=event(build(140),2),before=JSON.stringify([e,last]);
 const r=A.scorecards([e,last],{asOf:at(140)}),o=row(r,e.hash);
 assert.equal(o.evaluationMode,'legacy-descriptive');assert.equal(o.preregistered,false);assert.equal(r.evaluation.preregisteredAttempts,0);
 assert.equal(r.evaluation.legacyAttempts,r.attempts.length);assert.equal(JSON.stringify([e,last]),before);
});
test('explicitly unavailable or corrupt declared protocols never fall back to favorable legacy defaults',()=>{
 for(const p of [null,{}, {version:'unknown'}]){
  const e=event({...build(70),evaluationProtocol:p}),r=A.scorecards([e,sealed(140)],{asOf:at(140)}),o=row(r,e.hash);
  assert.equal(o.evaluationMode,'invalid-protocol');assert.equal(o.status,'invalid-evaluation-protocol');assert.equal(o.netReturnPct,null);assert.equal(o.costs,null);assert.equal(o.preregistered,false);
 }
});
test('different frozen cost assumptions and legacy assessments occupy different comparison groups',()=>{
 const a=sealed(70),b=sealed(71,{feeBps:32,slippageBps:50,sellTaxBps:5}),c=event(build(140),3),r=A.scorecards([a,b,c],{asOf:at(140)});
 const gs=r.groups.filter(g=>g.system==='python'&&g.horizon===1);
 assert.equal(gs.length,3);assert.equal(gs.filter(g=>g.evaluationMode==='preregistered-primary').length,2);
 assert.equal(new Set(gs.filter(g=>g.evaluationMode==='preregistered-primary').map(g=>g.specificationHash)).size,2);
 assert.ok(gs.every(g=>g.total===g.passed+g.rejected+g.unknown&&g.passed===g.pending+g.missing+g.blocked+g.modeledCount));
});
test('a protocol cannot be moved to a different server receipt while retaining an earlier registration',()=>{
 const e=sealed();assert.equal(A.validateEvaluationProtocol(e.data.evaluationProtocol,e.data,{recordedAt:e.recordedAt+1}),false);
});
function withBenchmark(index,symbol='000001'){
 const d=build(index);
 d.benchmarkSeries={provider:'tencent',symbol,source:'synthetic-benchmark',priceBasis:'unadjusted',frequency:'1d',bars:dates.slice(0,index+1).map((date,i)=>({date,open:100+i,knownAt:at(i)}))};
 d.evaluationProtocol=A.buildEvaluationProtocol(d,{recordedAt:at(index)});return event(d,index);
}
test('relative primary assessment freezes the original benchmark identity and uses matching future observations',()=>{
 const e=withBenchmark(70),last=withBenchmark(140),p=e.data.evaluationProtocol;
 assert.equal(p.scope.benchmark.symbol,'000001');assert.equal(p.specification.relativeEligibility,'original-protocol-benchmark-identity-required');
 const o=row(A.scorecards([e,last],{asOf:at(140)}),e.hash);
 assert.equal(o.benchmarkStatus,'matched-open-to-open');assert.ok(Number.isFinite(o.matchedCostExcessReturnPct));
 e.data.benchmarkSeries.symbol='000300';assert.equal(A.validateEvaluationProtocol(p,e.data,{recordedAt:e.recordedAt}),false);
});
test('later benchmark selection cannot become a preregistered relative success criterion',()=>{
 const e=sealed(70),last=withBenchmark(140),o=row(A.scorecards([e,last],{asOf:at(140)}),e.hash);
 assert.equal(o.status,'paper-estimate');assert.equal(o.benchmarkStatus,'benchmark-not-preregistered');assert.equal(o.matchedCostExcessReturnPct,null);
});
test('a different later benchmark remains unknown and cannot replace the original relative comparison',()=>{
 for(const field of ['symbol','source']){
  const e=withBenchmark(70),last=withBenchmark(140);last.data.benchmarkSeries[field]+='0';
  const o=row(A.scorecards([e,last],{asOf:at(140)}),e.hash);
  assert.equal(o.status,'paper-estimate');assert.equal(o.benchmarkStatus,'benchmark-identity-conflict');assert.equal(o.matchedCostExcessReturnPct,null);
 }
});
test('comparison groups retain distinct frozen benchmark scopes',()=>{
 const a=withBenchmark(70),b=withBenchmark(71,'000300'),last=withBenchmark(140),r=A.scorecards([a,b,last],{asOf:at(140)});
 const gs=r.groups.filter(g=>g.system==='python'&&g.horizon===1);
 assert.equal(gs.length,2);assert.equal(new Set(gs.map(g=>g.benchmarkScopeHash)).size,2);
});
test('a research timestamp before its signal session closes cannot register a closed-session protocol',()=>{
 const d=build(70);d.asOf=at(70,'11:00');
 assert.equal(A.buildEvaluationProtocol(d,{recordedAt:at(70)}),null);
});
