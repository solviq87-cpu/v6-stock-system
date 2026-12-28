#!/usr/bin/env node
// #168 C32. Original preflight and the C32 live reader; no model, network
// connection, real identity or modification of research records.
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
const req=createRequire(path.resolve('server.js'));
const {inspectLearningRuntime}=req('./src/core/learning-runtime-preflight');
const {learningCardFacts}=await import(pathToFileURL(path.resolve('public/nova/learning-readout.mjs')));
const checkedAt=Date.now()-60000,clock=t=>new Date(t).toISOString();
const capacity={scope:'declared-worker-v8-old-generation-only',active:1,maxWorkers:1,declaredOldGenerationSizeMb:192,
 hostCapacityCertified:false,paused:false};
const legacy=await inspectLearningRuntime({env:{},now:checkedAt});
assert.equal(legacy.overall,'unconfigured');
const facts=(result,card='C32')=>learningCardFacts(card,{'/api/research/learning-runtime':{ok:true,result}},clock).join('\n');
const prior={checkedAt:checkedAt-1,kind:'research-preflight'};
const current={...legacy,lastSuccessfulCheck:prior,capacity};
const ready={...current,overall:'ready-for-research',configuration:{status:'configured'},
 current:{status:'preview-ready',sourceDay:new Date(checkedAt+28800000).toISOString().slice(0,10),captureDays:1},nextAction:'run-capture-research-cycle'};

const refused=lastSuccessfulCheck=>({ok:false,httpStatus:503,reason:'capacity-unavailable',lastSuccessfulCheck,capacity});
const refusal=(input,card)=>learningCardFacts(card,{'/api/research/learning-runtime':input},clock).join('\n');
const checks={},missing=[];
for(const card of ['C32','C21']){
 const positive=facts(current,card);
 assert.match(positive,/私有研究任务未配置/);
 assert.ok(positive.includes(clock(prior.checkedAt)));
 assert.match(positive,/推理验证 · 未验证/);
 assert.match(positive,/生产就绪 · 未验证/);
 const readyLabel=facts(ready,card);
 assert.match(readyLabel,/当前具备研究预检条件/);
 const rejected=refusal(refused(prior),card);
 assert.match(rejected,/容量/);assert.ok(rejected.includes(clock(prior.checkedAt)));
 assert.match(rejected,/准入上限/);
 const atCutoff=facts({...current,lastSuccessfulCheck:{...prior,checkedAt}},card);
 assert.ok(atCutoff.split('\n').some(s=>s.includes('上次')&&s.includes(clock(checkedAt))));
 const stale=[];
 for(const [k,t] of Object.entries({afterRead:checkedAt+1,future:checkedAt+3600000})){
  const seen=facts({...current,lastSuccessfulCheck:{...prior,checkedAt:t}},card);
  if(seen.includes(clock(t)))stale.push(k);
 }
 const t=checkedAt+3600000;
 if(refusal(refused({...prior,checkedAt:t}),card).includes(clock(t)))stale.push('futureRefusal');
 const states={};
 for(const status of ['digest-mismatch','invalid-config','not-probed','unavailable'])
  states['model.'+status]={model:{...ready.model,status}};
 for(const status of ['invalid','unconfigured','memory-mismatch'])
  states['configuration.'+status]={configuration:{status}};
 for(const status of ['blocked','needs-data','not-checked','unconfigured'])
  states['current.'+status]={current:{...ready.current,status}};
 for(const [label,patch] of Object.entries(states)){
  const seen=facts({...ready,...patch},card);
  if(seen.includes('当前具备研究预检条件'))stale.push(label);
 }
 checks[card]={controls:4,negative:3+Object.keys(states).length,affected:stale.length,keys:stale};
 if(stale.length)missing.push(card);
}
console.log(JSON.stringify({isolated:true,checks}));
if(missing.length)process.exitCode=1;
