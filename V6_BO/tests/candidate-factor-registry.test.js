'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {defineCandidateFactor,evaluateCandidateFactor}=require('../src/core/candidate-factor-registry');

const spec={taskRef:'DTL-22.b',rationale:'缩量回调-承接研究，复用原22池口径',
 reusedModules:['src/core/market-regime.js'],inputs:['volume','avgVolume20'],
 formula:'volumeRatio = volume / avgVolume20',boundaries:['avgVolume20 必须为正','仅用于影子研究'],
 consumer:'V6_BO/tests/candidate-factor-registry.test.js',explainableBy:['量能相对20日均量'],
 version:'0.1.0',compute:s=>s.volume/s.avgVolume20};
const sample={symbol:'000001',firstKnownAt:'2026-12-22T15:00:00+08:00',volume:100,avgVolume20:50};
const decisionAt='2026-12-23T09:30:00+08:00';

test('a candidate must name its original task, rationale, inputs, formula, boundaries, consumer and version',()=>{
 for(const k of ['taskRef','rationale','inputs','formula','boundaries','consumer','explainableBy','version']){
  const bad={...spec};delete bad[k];
  assert.equal(defineCandidateFactor(bad).ok,false,k);
 }
 assert.equal(defineCandidateFactor(null).ok,false);
 assert.equal(defineCandidateFactor({...spec,inputs:[]}).ok,false);
 assert.equal(defineCandidateFactor({...spec,reusedModules:'none'}).ok,false);
});

test('an invalid version or a missing compute implementation is rejected',()=>{
 assert.equal(defineCandidateFactor({...spec,version:'v1'}).reason,'INVALID_VERSION');
 assert.equal(defineCandidateFactor({...spec,compute:undefined}).reason,'MISSING_COMPUTE');
});

test('a registered candidate is shadow research with no promotion, LLM, notification or trading',()=>{
 const r=defineCandidateFactor(spec);
 assert.equal(r.ok,true);
 assert.equal(r.factor.id,'DTL-22.b:0.1.0');
 assert.equal(r.factor.status,'shadow-candidate');
 assert.equal(r.factor.promoted,false);
 assert.equal(r.factor.llmDependency,'none');
 assert.equal(r.factor.canTrade,false);
 assert.equal(r.factor.canNotify,false);
 assert.equal(r.factor.formula,spec.formula);
});

test('a sample whose first-known clock is after the decision clock is a rejected future leak',()=>{
 const f=defineCandidateFactor(spec).factor;
 const r=evaluateCandidateFactor(f,{decisionAt,samples:[
  {...sample,symbol:'000002',firstKnownAt:'2026-12-23T10:00:00+08:00'},
  {...sample,symbol:'000003',firstKnownAt:'not-a-clock'}]});
 assert.equal(r.rejected.length,2);
 assert.equal(r.rejected[0].reason,'FUTURE_LEAK');
 assert.equal(r.status,'insufficient-evidence');
 assert.equal(r.evaluated,0);
});

test('a missing input stays unknown and is never filled with zero',()=>{
 const f=defineCandidateFactor(spec).factor;
 const r=evaluateCandidateFactor(f,{decisionAt,samples:[{...sample,avgVolume20:null}]});
 assert.equal(r.unknown,1);
 assert.equal(r.results[0].state,'unknown');
 assert.equal(r.results[0].value,null);
 assert.deepEqual(r.results[0].missing,['avgVolume20']);
 assert.equal(r.imputed,false);
});

test('a legally knowable sample is evaluated with the declared formula',()=>{
 const f=defineCandidateFactor(spec).factor;
 const r=evaluateCandidateFactor(f,{decisionAt,samples:[sample]});
 assert.equal(r.status,'evaluated');
 assert.equal(r.evaluated,1);
 assert.equal(r.results[0].value,2);
 assert.equal(r.results[0].state,'observed');
 assert.equal(r.promoted,false);
 assert.equal(r.canTrade,false);
});

test('a non-finite compute result is reported as unknown, not as a score',()=>{
 const f=defineCandidateFactor({...spec,compute:()=>NaN}).factor;
 const r=evaluateCandidateFactor(f,{decisionAt,samples:[sample]});
 assert.equal(r.results[0].state,'unknown');
 assert.equal(r.results[0].value,null);
 assert.equal(r.status,'insufficient-evidence');
});

test('an invalid decision clock or a non-shadow factor cannot be evaluated',()=>{
 const f=defineCandidateFactor(spec).factor;
 assert.equal(evaluateCandidateFactor(f,{decisionAt:'bad',samples:[sample]}).status,'invalid-decision-clock');
 assert.equal(evaluateCandidateFactor({...f,status:'formal'},{decisionAt,samples:[sample]}).status,'invalid-factor');
 assert.equal(evaluateCandidateFactor(null,{decisionAt,samples:[sample]}).status,'invalid-factor');
});
