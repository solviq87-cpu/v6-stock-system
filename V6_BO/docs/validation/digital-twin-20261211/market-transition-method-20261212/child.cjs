'use strict';
// 人工数值方法实验；不是实际行情、来源认证、收益或正式权重变更。
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=process.argv[2],fixturePath=process.argv[3];
const bytes=fs.readFileSync(fixturePath),fixture=JSON.parse(bytes);
assert.equal(fixture.synthetic,true);
const {prepareStrategyResearch,compareStrategyEnsemble}=require(path.join(root,'V6_BO/src/core/strategy-ensemble-research.js'));
const {evaluateMultiStrategy}=require(path.join(root,'V6_BO/src/core/multi-strategy-engine.js'));
const clone=x=>JSON.parse(JSON.stringify(x));
function evidence(date,profile){
 const at=Date.parse(date+'T15:00:00+08:00'),timing={asOf:at-1000,observedAt:at-500,knownAt:at-100};
 const v=fixture.profiles[profile];
 return {snapshot:{date,source:'declared-market',universeSize:5,...timing,
  stocks:v.pctChange.map((pctChange,i)=>({code:String(600001+i),pctChange,vendorQuoteAt:at-1000}))},
  scores:{...timing,...v.scores},scoreDate:date,scoreSource:'declared-index'};
}
const asOf=Date.parse(fixture.tradeDates[1]+'T15:00:00+08:00'),priorAt=Date.parse(fixture.tradeDates[0]+'T15:00:00+08:00');
const original=JSON.stringify(fixture),results=[];
for(const control of fixture.controls){
 const input=evidence(fixture.tradeDates[1],control.current),previous=evidence(fixture.tradeDates[0],control.previous);
 input.adaptivePolicy=true;input.tradeDates=clone(fixture.tradeDates);input.previousMarketEvidence={...previous,decisionAt:priorAt};
 if(control.mutation==='previous-missing-risk')delete input.previousMarketEvidence.scores.riskScore;
 if(control.mutation==='previous-known-after-prior')input.previousMarketEvidence.scores.knownAt=priorAt+1;
 if(control.mutation==='current-known-after-cutoff')input.scores.knownAt=asOf+1;
 if(control.mutation==='explicit-simulated')input.snapshot.simulated=true;
 const before=JSON.stringify(input),prepared=prepareStrategyResearch(input,asOf),expect=control.expect;
 assert.equal(prepared.status,expect.status,control.id+' status');
 if(expect.transitionStatus)assert.equal(prepared.transition.status,expect.transitionStatus,control.id+' transition');
 if(expect.from)assert.equal(prepared.transition.from,expect.from,control.id+' from');
 if(expect.to)assert.equal(prepared.transition.to,expect.to,control.id+' to');
 if(Object.hasOwn(expect,'reversalRecovery'))assert.equal(prepared.transition.reversalRecovery,expect.reversalRecovery,control.id+' recovery');
 if(expect.policyState)assert.equal(prepared.policyState,expect.policyState,control.id+' policy');
 for(const [key,value] of Object.entries(expect.caps||{}))assert.equal(prepared.adaptiveCaps[key],value,control.id+' cap '+key);
 const comparison=compareStrategyEnsemble({raw:fixture.raw,strategies:fixture.strategies,prepared});
 const baseline=evaluateMultiStrategy({snapshot:fixture.raw,strategies:fixture.strategies});
 const {strategyResearch,...withResearch}=evaluateMultiStrategy({snapshot:fixture.raw,strategies:fixture.strategies,rawSnapshot:fixture.raw,researchContext:prepared});
 assert.deepEqual(withResearch,baseline,control.id+' original ensemble unchanged');
 assert.deepEqual(strategyResearch,comparison,control.id+' actual prepared consumer');
 assert.equal(comparison.status,expect.status==='unknown'?'unknown':'research-comparison');
 for(const value of [prepared,comparison]){
  assert.equal(value.researchOnly,true);assert.equal(value.canTrade,false);assert.equal(value.canNotify,false);
  assert.equal(value.effectVerified,false);assert.equal(value.productionWeightsChanged,false);
 }
 assert.equal(JSON.stringify(input),before,control.id+' input unchanged');
 results.push({id:control.id,synthetic:true,input,prepared,comparison,officialResultUnchanged:true});
}
assert.equal(JSON.stringify(fixture),original);
const loaded=Object.keys(require.cache).filter(p=>p.startsWith(root+path.sep)).sort().map(p=>({path:path.relative(root,p),sha256:crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')}));
process.stdout.write(JSON.stringify({schemaVersion:1,synthetic:true,sourceCertified:false,marketEffectVerified:false,
 runId:fixture.runId,controls:results,loadedSources:loaded,fixtureSha256:crypto.createHash('sha256').update(bytes).digest('hex')})+'\n');
