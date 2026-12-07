'use strict';
// Explicit synthetic inputs through the original private writers. Importing
// this helper has no filesystem, server, clock or browser side effects.
const S=require('../../src/core/research-workspace-store'),D=require('../../src/core/research-workspace-decision');
const W=require('../../src/core/research-workspace'),F=require('../../src/core/model-forward-evaluation');
const M=require('../../src/core/manual-decision-loop'),P=require('../../src/core/participation-plan');
const researchFixture=require('./research-workspace-fixtures');
const clock=(now,fn)=>{const original=Date.now;Date.now=()=>now;try{return fn();}finally{Date.now=original;}};
function seedMatureForecasts(workspaceRoot){
 const analysis=(index,now=researchFixture.at(index),change)=>{
  const data=D.buildWorkspaceDecision(researchFixture.fixture({index}));if(change)change(data);
  return clock(now,()=>S.appendEvent(workspaceRoot,'analysis',data,{requestId:'review_case_analysis_'+index+'_'+now,now}));
 };
 const forecastIds=[];
 for(const i of [70,72]){
  const e=analysis(i),input=F.prepareInput(e),now=e.recordedAt+2000;
  const forecast=clock(now,()=>W.saveModelForecast(workspaceRoot,{action:'freeze-forecast',runId:e.hash,requestId:'review_case_forecast_'+i,
   prediction:{schemaVersion:1,inputFingerprint:input.inputFingerprint,symbol:input.symbol,provider:input.provider,originDate:input.originDate,generatedAt:e.recordedAt+1000,
    model:{id:'M05',revision:'review-case-synthetic-baseline-v1'},forecasts:[{horizon:1,targetDate:input.targets[0].targetDate,point:100,pointKind:'point',quantiles:[]}]}},{beforeCommit:()=>true}));
  analysis(i+1);forecastIds.push(forecast.forecastId);
 }
 return {forecastIds,analysis,now:researchFixture.at(73)+5000};
}
function registerModelCounterexamples(workspaceRoot,seed,{now=seed.now,validUntil=now+86400000}={}){
 const ev=clock(now,()=>F.evaluationView(workspaceRoot,S.readEvents(workspaceRoot),{asOf:now}));
 const evidence=ev.rows.filter(r=>seed.forecastIds.includes(r.id)).map(r=>({forecastId:r.id,horizon:r.horizon,outcomeRunId:r.outcomeRunId}));
 const problem=clock(now,()=>W.saveResearchProblem(workspaceRoot,{action:'register-research-problem',requestId:'review_case_original_problem',expectedRevision:0,evidence,
  hypothesis:'核对成熟预测相对朴素参考的价格误差',validUntil},{beforeCommit:()=>true}));
 const saved=clock(now+1,()=>W.saveSettings(workspaceRoot,{action:'record-knowledge',requestId:'review_case_original_knowledge',expectedRevision:1,
  value:{sourceId:problem.problemId,previousId:null,validUntil}},{beforeCommit:()=>true}));
 return {...seed,now:now+1,expiry:validUntil,saved,problem};
}
function seedKnowledge(cfg){return registerModelCounterexamples(cfg.workspaceRoot,seedMatureForecasts(cfg.workspaceRoot));}
function freezeManualSelection(manualRoot,{at,signalId,code='600000'}={}){
 const base=require('./participation-plan-fixture').fixture(),shift=at-base.now;
 const input={...base,now:at,signal:{...base.signal,signalId,code,dataAt:base.signal.dataAt+shift,expiresAt:base.signal.expiresAt+shift,
  evidence:base.signal.evidence.map(e=>({...e,dataAt:e.dataAt+shift,availableAt:e.availableAt+shift}))},
  quote:{...base.quote,code,quoteAt:base.quote.quoteAt+shift,receivedAt:base.quote.receivedAt+shift},
  market:{...base.market,dataAt:base.market.dataAt+shift,availableAt:base.market.availableAt+shift}};
 const plan=P.createParticipationPlan(input),key=S.digest([at,signalId,code]).slice(0,24);
 const frozen=M.execute(manualRoot,{action:'freeze-participation',requestId:'case_manual_freeze_'+key,
  expectedRevision:M.view(manualRoot,{asOf:at}).revision,participationPlan:plan},{now:at});
 const recordNotExecuted=(now,reason='原本人回执：条件未满足，未执行')=>M.execute(manualRoot,{action:'not-executed',requestId:'case_manual_absence_'+key,
  expectedRevision:M.view(manualRoot,{asOf:now}).revision,planId:frozen.recordId,reason},{now});
 return {plan,frozen,recordNotExecuted};
}
module.exports={clock,seedMatureForecasts,registerModelCounterexamples,seedKnowledge,freezeManualSelection};
