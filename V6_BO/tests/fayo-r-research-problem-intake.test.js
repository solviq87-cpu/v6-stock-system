'use strict';
// Deterministic isolated receipts; no real market, model, risk parameter or account changes.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const S=require('../src/core/research-workspace-store'),D=require('../src/core/research-workspace-decision'),F=require('../src/core/model-forward-evaluation'),W=require('../src/core/research-workspace');
const {fixture,dates,at}=require('./helpers/research-workspace-fixtures');
const clock=(now,fn)=>{const real=Date.now;Date.now=()=>now;try{return fn();}finally{Date.now=real;}};
function observation(root,index,now=at(index),change){const data=D.buildWorkspaceDecision(fixture({index}));if(change)change(data);return clock(now,()=>S.appendEvent(root,'analysis',data,{requestId:'problem_observation_'+index+'_'+now,now}));}
function prediction(e,revision='baseline-v1',point=100){const input=F.prepareInput(e);return {schemaVersion:1,inputFingerprint:input.inputFingerprint,symbol:input.symbol,provider:input.provider,originDate:input.originDate,generatedAt:e.recordedAt+1000,model:{id:'M05',revision,weightsHash:'a'.repeat(64),trainingCutoff:dates[60],seed:0,temperature:0,sampleCount:1},forecasts:[{horizon:1,targetDate:input.targets[0].targetDate,point,pointKind:'point',quantiles:[]}]};}
function frozen(root,e,id){return clock(e.recordedAt+2000,()=>W.saveModelForecast(root,{action:'freeze-forecast',runId:e.hash,requestId:id,prediction:prediction(e)},{beforeCommit:()=>true}));}
function setup(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-problem-intake-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const root=path.join(dir,'workspace');const a=observation(root,70),fa=frozen(root,a,'problem_forecast_one');observation(root,71);const b=observation(root,72),fb=frozen(root,b,'problem_forecast_two');observation(root,73);const now=at(73)+5000,r=clock(now,()=>F.evaluationView(root,S.readEvents(root),{asOf:now})),evidence=r.rows.filter(x=>[fa.forecastId,fb.forecastId].includes(x.id)).map(x=>({forecastId:x.id,horizon:x.horizon,outcomeRunId:x.outcomeRunId}));return {root,now,evidence,request:{action:'register-research-problem',requestId:'register_problem_one',expectedRevision:0,evidence,hypothesis:'复核收盘预测误差，与相同输入朴素参考做前向对照',validUntil:now+30*86400000}};}
function register(x,patch={},guard=()=>true){return clock(x.now,()=>W.saveResearchProblem(x.root,{...x.request,...patch},{beforeCommit:guard}));}
test('F37.4 real workspace reader exposes original issue intake with no second queue',t=>{const x=setup(t);assert.equal(x.evidence.length,2);const view=clock(x.now,()=>W.workspaceView(x.root,{}, {now:x.now}));assert.equal(view.researchProblems.total,0);assert.equal(view.researchProblems.diagnosticRevision,0);});
test('F37.4 controlled writer derives stable issue identity from separate matured source receipts',t=>{const x=setup(t),saved=register(x);assert.match(saved.problemId,/^[a-f0-9]{64}$/);const p=clock(x.now,()=>S.readEvents(x.root)).find(e=>e.hash===saved.problemId);assert.equal(p.kind,'diagnostic');assert.equal(p.data.objective,'forecast-error-vs-naive-v1');assert.equal(p.data.sourceEvidence.length,2);assert.equal(p.data.evidenceIndependentTargetDays,2);assert.equal(p.data.errorMeaning,'forecast-price-error-only-not-risk-gate-or-trade-error');assert.equal(p.data.productionWeightsChanged,false);assert.equal(p.data.statisticalAdvantageVerified,false);});
test('F37.4 retries and reordered refs deduplicate without another hypothesis',t=>{const x=setup(t),a=register(x),b=register(x),c=register(x,{requestId:'register_problem_other',evidence:[...x.evidence].reverse()});assert.equal(a.problemId,b.problemId);assert.equal(a.problemId,c.problemId);assert.equal(b.reused,true);assert.equal(c.reused,true);assert.equal(clock(x.now,()=>S.readEvents(x.root)).filter(e=>e.kind==='diagnostic').length,1);});
for(const defect of ['missing-authority','rejected-authority','throwing-authority','single-day','duplicate-reference','future-expiry','expired','client-price','risk-error-label','unknown-source','conflicting-revision'])test('F37.4 refuses '+defect+' without registering',t=>{const x=setup(t);let patch={},guard=()=>true;
 if(defect==='missing-authority')guard=undefined;if(defect==='rejected-authority')guard=()=>false;if(defect==='throwing-authority')guard=()=>{throw Error('private-path');};if(defect==='single-day')patch.evidence=x.evidence.slice(0,1);if(defect==='duplicate-reference')patch.evidence=[x.evidence[0],x.evidence[0]];if(defect==='future-expiry')patch.validUntil=x.now+31*86400000;if(defect==='expired')patch.validUntil=x.now;if(defect==='client-price')patch.evidence=x.evidence.map(e=>({...e,actual:100}));if(defect==='risk-error-label')patch.objective='risk-rejection-is-wrong';if(defect==='unknown-source')patch.evidence=x.evidence.map(e=>({...e,outcomeRunId:'f'.repeat(64)}));if(defect==='conflicting-revision')observation(x.root,73,x.now,data=>{data.bars.find(b=>b.date===dates[71]).close+=.1;});
 assert.throws(()=>clock(x.now,()=>W.saveResearchProblem(x.root,{...x.request,...patch},{...(guard===undefined?{}:{beforeCommit:guard})})),e=>/^PROBLEM_|^WORKSPACE_AUTHORIZATION/.test(e.code||''));assert.equal(clock(x.now,()=>S.readEvents(x.root)).filter(e=>e.kind==='diagnostic').length,0);
});
test('F37.4 revoke at original staged publish checkpoint preserves source and no issue',t=>{const x=setup(t);let checks=0;assert.throws(()=>register(x,{},()=>++checks<4),{code:'WORKSPACE_AUTHORIZATION'});assert.equal(clock(x.now,()=>S.readEvents(x.root)).filter(e=>e.kind==='diagnostic').length,0);assert.equal(fs.readdirSync(x.root).some(n=>n.startsWith('.stage-')),false);});
test('F37.4 wrong CAS and changed hypothesis cannot create duplicate problems',t=>{const x=setup(t);assert.throws(()=>register(x,{expectedRevision:1}));register(x);assert.throws(()=>register(x,{requestId:'register_changed_hypothesis',hypothesis:'改变研究问题'}),{code:'PROBLEM_CONFLICT'});assert.equal(clock(x.now,()=>S.readEvents(x.root)).filter(e=>e.kind==='diagnostic').length,1);});
test('F37.4 forecast consumer freezes future same-target candidate and evaluator consumes it',t=>{const x=setup(t),saved=register(x),e=observation(x.root,74),now=e.recordedAt+2000,p=prediction(e,'challenger-v2',e.data.bars.at(-1).close+.01);const f=clock(now,()=>W.saveModelForecast(x.root,{action:'freeze-forecast',runId:e.hash,requestId:'problem_challenger_one',problemId:saved.problemId,prediction:p},{beforeCommit:()=>true}));const savedForecast=clock(now,()=>S.readEvents(F.rootFor(x.root))).find(r=>r.hash===f.forecastId);assert.equal(savedForecast.data.researchProblem.problemId,saved.problemId);observation(x.root,75);const view=clock(at(75)+1000,()=>W.workspaceView(x.root,{}, {now:at(75)+1000})),r=view.forecastEvaluation.problemResearch;assert.equal(r.rows[0].problemId,saved.problemId);assert.equal(r.rows[0].pairedFutureTargets,1);assert.equal(r.rows[0].meanAbsoluteErrorDeltaVsNaive<0,true);assert.equal(r.rows[0].productionApproved,false);assert.equal(r.rows[0].statisticalAdvantageVerified,false);assert.equal(view.researchProblems.rows[0].consumerForecasts,1);});
test('F37.4 consuming checks source revisions, target and frozen candidate version',t=>{const x=setup(t),saved=register(x),e=observation(x.root,74),now=e.recordedAt+2000,base={action:'freeze-forecast',runId:e.hash,requestId:'blocked_problem_candidate',problemId:saved.problemId,prediction:prediction(e,'challenger-v2')};const save=r=>clock(now,()=>W.saveModelForecast(x.root,r,{beforeCommit:()=>true}));const wrong=structuredClone(base);wrong.prediction.forecasts=[{horizon:5,targetDate:dates[79],point:20,pointKind:'point',quantiles:[]}];assert.throws(()=>save(wrong),{code:'PROBLEM_TARGET'});save(base);const switched=structuredClone(base);switched.requestId='switched_problem_candidate';switched.prediction.model.revision='chosen-after-looking';assert.throws(()=>save(switched),{code:'PROBLEM_CANDIDATE'});observation(x.root,74,now,data=>{data.bars.find(b=>b.date===dates[71]).close+=.1;});const revised=structuredClone(base);revised.requestId='revised_source_candidate';assert.throws(()=>save(revised),{code:'PROBLEM_SOURCE'});});
test('F37.4 pre-registration inputs and expired problems cannot start a fresh experiment',t=>{
 const x=setup(t),saved=register(x),old=clock(x.now,()=>S.readEvents(x.root)).filter(e=>e.kind==='analysis').at(-1),r={action:'freeze-forecast',runId:old.hash,requestId:'pre_problem_input_case',problemId:saved.problemId,prediction:prediction(old,'challenger-v2')};
 assert.throws(()=>clock(x.now+1000,()=>W.saveModelForecast(x.root,r,{beforeCommit:()=>true})),{code:'PROBLEM_TARGET'});
 const late=observation(x.root,100),now=late.recordedAt+2000;
 assert.throws(()=>clock(now,()=>W.saveModelForecast(x.root,{...r,runId:late.hash,requestId:'expired_problem_case',prediction:prediction(late,'challenger-v2')},{beforeCommit:()=>true})),{code:'PROBLEM_EXPIRED'});
});
test('F37.4 source revision arriving before the original diagnostic lock is rechecked at publication',t=>{
 const x=setup(t);let checks=0;
 assert.throws(()=>register(x,{},()=>{if(++checks===2)observation(x.root,73,x.now,data=>{data.bars.find(b=>b.date===dates[71]).close+=.1;});return true;}),{code:'PROBLEM_SOURCE'});
 assert.equal(clock(x.now,()=>S.readEvents(x.root)).filter(e=>e.kind==='diagnostic').length,0);
});
test('F37.4 source revision arriving after forecast staging cannot publish a stale bound candidate',t=>{
 const x=setup(t),saved=register(x),e=observation(x.root,74),now=e.recordedAt+2000;let checks=0;
 assert.throws(()=>clock(now,()=>W.saveModelForecast(x.root,{action:'freeze-forecast',runId:e.hash,requestId:'staging_problem_case',problemId:saved.problemId,prediction:prediction(e,'challenger-v2')},{beforeCommit:()=>{if(++checks===5)observation(x.root,74,now,data=>{data.bars.find(b=>b.date===dates[71]).close+=.1;});return true;}})),{code:'PROBLEM_SOURCE'});
 assert.equal(clock(now,()=>S.readEvents(F.rootFor(x.root))).length,2);
 assert.equal(fs.readdirSync(F.rootFor(x.root)).some(n=>n.startsWith('.stage-')),false);
});
test('F37.4 original worker consumes controlled registration and real commit authorization',async t=>{
 const x=setup(t),now=Date.now();
 const r=await require('../src/server/research-workspace-job').runWorkspaceJob({action:'research-problem',root:x.root,input:{...x.request,validUntil:now+86400000}},{authorize:()=>true});
 assert.equal(r.ok,true);assert.match(r.problemId,/^[a-f0-9]{64}$/);assert.equal(S.readEvents(x.root).find(e=>e.hash===r.problemId).kind,'diagnostic');
});
test('F37.4 full input arrays respect history cutoff for problem identities and future consumer receipts',t=>{
 const x=setup(t),saved=register(x),e=observation(x.root,74),now=e.recordedAt+2000;
 clock(now,()=>W.saveModelForecast(x.root,{action:'freeze-forecast',runId:e.hash,requestId:'historical_projection_candidate',problemId:saved.problemId,prediction:prediction(e,'challenger-v2')},{beforeCommit:()=>true}));
 const R=require('../src/core/research-problem-intake'),events=clock(now,()=>S.readEvents(x.root)),forecasts=clock(now,()=>S.readEvents(F.rootFor(x.root)));
 clock(now,()=>{
  const before=R.readResearchProblems(x.root,{asOf:x.now-1,events});assert.equal(before.total,0);assert.equal(before.diagnosticRevision,0);
  assert.equal(F.evaluateForecasts(forecasts,events,{asOf:x.now-1}).problemResearch.total,0);
  const during=R.readResearchProblems(x.root,{asOf:x.now,events});assert.equal(during.total,1);assert.equal(during.rows[0].consumerForecasts,0);
  assert.equal(R.reviewProblemConsumers([],forecasts,events,x.now).total,0);
  const withoutKnownData=events.map(v=>v.hash===saved.problemId?{...v,data:{...v.data,asOf:now+1}}:v);
  assert.equal(R.readResearchProblems(x.root,{asOf:x.now,events:withoutKnownData}).total,0);
 });
});
test('F37.4 explicit projection arrays cannot bypass invalid or future query cutoffs',t=>{
 const x=setup(t),R=require('../src/core/research-problem-intake'),events=clock(x.now,()=>S.readEvents(x.root));
 for(const asOf of [NaN,0,x.now+1])clock(x.now,()=>{
  assert.throws(()=>R.readResearchProblems(x.root,{asOf,events}),{code:'PROBLEM_INPUT'});
  assert.throws(()=>R.reviewProblemConsumers([],[],events,asOf),{code:'PROBLEM_INPUT'});
 });
});

test('consumer projection rejects duplicate outcomes, future outcome and wrong binding',t=>{
 const x=setup(t),saved=register(x),e=observation(x.root,74),now=e.recordedAt+2000,p=prediction(e,'challenger-v2',e.data.bars.at(-1).close+.01);
 const f=clock(now,()=>W.saveModelForecast(x.root,{action:'freeze-forecast',runId:e.hash,requestId:'linkage_challenger_one',problemId:saved.problemId,prediction:p},{beforeCommit:()=>true}));
 observation(x.root,75);const cutoff=at(75)+1000;
 clock(cutoff,()=>{
  const events=S.readEvents(x.root),forecasts=S.readEvents(F.rootFor(x.root)),R=require('../src/core/research-problem-intake');
  const full=F.evaluateForecasts(forecasts,events,{asOf:cutoff,limit:100}),original=full.rows.find(r=>r.id===f.forecastId);
  assert.equal(full.problemResearch.rows[0].pairedFutureTargets,1);
  assert.equal(R.reviewProblemConsumers([...full.rows,original],forecasts,events,cutoff).rows[0].pairedFutureTargets,0);
  const bad=forecasts.map(v=>v.hash===f.forecastId?{...v,data:{...v.data,researchProblem:{...v.data.researchProblem,problemKey:'f'.repeat(64)}}}:v);
  assert.equal(R.reviewProblemConsumers(full.rows,bad,events,cutoff).rows[0].pairedFutureTargets,0);
  assert.equal(R.reviewProblemConsumers(full.rows.map(r=>r.id===f.forecastId?{...r,outcomeKnownAt:cutoff+1}:r),forecasts,events,cutoff).rows[0].pairedFutureTargets,0);
  assert.equal(S.readEvents(x.root).find(v=>v.hash===saved.problemId).hash,saved.problemId);
 });
});
