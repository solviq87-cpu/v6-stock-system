'use strict';
/**
 * Read-only status semantics for shadow research evidence and WATCH pulses.
 * This is NOT a service liveness proof, trading-calendar certification or
 * a calculation of real investment return.
 */
const {aShareCalendarAgeDays}=require('./a-share-calendar');
const {runtimeProjection}=require('./fayo-final-model-review');
const {evaluateFactorHealth}=require('./factor-health');
const MIN_INTERVAL=30000,MAX_INTERVAL=3600000;
// Reuse the ORIGINAL frozen input-quality diagnostic contract verbatim. This
// consumer never recomputes health, never invents a second learning state and
// never turns a missing/insufficient sample into a bad factor or a zero score.
const FACTOR_HEALTH_MODE='factor-health-diagnostic';
const FACTOR_HEALTH_STATUSES=['insufficient-data','watch','within-thresholds'];
const FACTOR_HEALTH_REASONS=['insufficient-samples','low-coverage','mean-shift'];
const FACTOR_HEALTH_GATE='market-shock-learning-gate';
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const seal=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const validMs=x=>Number.isSafeInteger(x)&&x>0&&Number.isFinite(new Date(x).getTime());
const validDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&
 Number.isFinite(Date.parse(x+'T00:00:00Z'))&&
 new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
// A sealed factor-health-input diagnostic (or its frozen baseline + current
// snapshot) is projected read-only into this existing operator health receipt.
function projectFactorHealth(input,now){
 if(input===null||input===undefined)return null;
 let d=input;
 if(record(input)&&record(input.frozen)&&record(input.snapshot))
  d=evaluateFactorHealth(input.frozen,input.snapshot,
   {now:input.now??now,...(Object.hasOwn(input,'marketContext')?{marketContext:input.marketContext}:{})});
 const bad=()=>{throw Error('因子健康诊断协议或权限无效，拒绝推断输入质量');};
 if(!record(d)||d.schemaVersion!==1||d.mode!==FACTOR_HEALTH_MODE||
    d.canTrade!==false||d.weightsChanged!==false||d.verifiedLive!==false||
    d.prospectiveCertified!==false||!validMs(d.generatedAt)||d.generatedAt>now||
    !validMs(d.asOf)||d.asOf>d.generatedAt||!seal(d.baselineFingerprint)||
    !seal(d.snapshotFingerprint)||!Array.isArray(d.factors)||
    !d.factors.length||d.factors.length>100)bad();
 const counts=Object.fromEntries(FACTOR_HEALTH_STATUSES.map(s=>[s,0])),reasons=new Set();
 for(const f of d.factors){
  if(!record(f)||!FACTOR_HEALTH_STATUSES.includes(f.status)||
     !Array.isArray(f.reasons)||f.reasons.some(r=>!FACTOR_HEALTH_REASONS.includes(r)))bad();
  counts[f.status]++;for(const r of f.reasons)reasons.add(r);
 }
 const gate=d.learningGate;
 if(gate!==undefined&&(!record(gate)||gate.schemaVersion!==1||gate.mode!==FACTOR_HEALTH_GATE||
    typeof gate.deferLearningUpdate!=='boolean'||gate.weightsChanged!==false||
    gate.canTrade!==false||!['unverified','observed-unverified'].includes(gate.status)))bad();
 return Object.freeze({mode:d.mode,asOf:d.asOf,generatedAt:d.generatedAt,
  baselineFingerprint:d.baselineFingerprint,snapshotFingerprint:d.snapshotFingerprint,
  factorCount:d.factors.length,insufficientDataCount:counts['insufficient-data'],
  watchCount:counts.watch,withinThresholdsCount:counts['within-thresholds'],
  reasons:Object.freeze([...reasons]),
  learningGateStatus:gate?.status??'not-supplied',
  learningDeferred:gate?.deferLearningUpdate===true,
  inputQualityVerified:false,weightsChanged:false,canTrade:false,readOnly:true});
}
function assessShadowRuntimeHealth({now=Date.now(),signalDays=[],
 reportFilesPresent=[],pulse=null,budget=null,accepted=null,trial=null,
 registration=null,cooldown=null,manifestFingerprint=null,factorHealth=null}={}){
 if(!validMs(now)||!Array.isArray(signalDays)||signalDays.length<36||
    signalDays.length>400||!Array.isArray(reportFilesPresent)||
    reportFilesPresent.length!==signalDays.length||
    reportFilesPresent.some(x=>typeof x!=='boolean')||
    signalDays.some((day,i)=>!validDay(day)||(i&&signalDays[i-1]>=day)))
  throw Error('影子学习健康诊断日历或证据参数无效');
 const lastManifestSignalDay=signalDays.at(-1);
 const calendarAgeDays=aShareCalendarAgeDays(lastManifestSignalDay,now);
 if(calendarAgeDays<0)throw Error('研究冻结日位于诊断时钟未来');
 const missingReportCount=reportFilesPresent.filter(x=>!x).length;
 const sealedReportFileCount=signalDays.length-missingReportCount;
 let heartbeat={status:'not-observed',ageMs:null,lastStatus:null,
  watchPeriodMs:null,readOnly:true};
 if(pulse!==null){
  if(pulse?.schemaVersion!==1||
     pulse.mode!=='v6-shadow-watch-heartbeat-v1'||
     !validMs(pulse.observedAt)||pulse.observedAt>now||
     !Number.isSafeInteger(pulse.intervalMs)||
     pulse.intervalMs<MIN_INTERVAL||pulse.intervalMs>MAX_INTERVAL||
     !['tick-success','tick-error'].includes(pulse.outcome)||
     typeof pulse.lastStatus!=='string'||pulse.lastStatus.length>90)
   throw Error('研究心跳无效，不能推断后台健康');
  const age=now-pulse.observedAt;
  heartbeat={status:age>Math.max(120000,3*pulse.intervalMs)?
   'heartbeat-stale':pulse.outcome==='tick-error'?'recent-tick-failure':
   'recent-heartbeat-observed',
   ageMs:age,lastStatus:pulse.lastStatus,watchPeriodMs:pulse.intervalMs,
   readOnly:true};
 }
 const budgetState=budget?.status==='budget-exhausted'?'trial-budget-exhausted':
  budget?.status==='budget-available'?'trial-budget-available':'budget-unverified';
 const researchState=cooldown&&
   ['paused-shadow-decay','paused-shadow-cooldown'].includes(cooldown.status)?
   'research-decay-cooldown':
  budgetState==='trial-budget-exhausted'?'research-budget-paused':
  !accepted&&!trial?'no-sealed-research-version':
  registration?'candidate-registration-present':'research-history-present';
 const factorInputHealth=projectFactorHealth(factorHealth,now);
 const runtimeReceipt=runtimeProjection(pulse,manifestFingerprint,now);
 const issues=[];
 if(factorInputHealth){
  if(factorInputHealth.insufficientDataCount)issues.push('factor-input-insufficient-data');
  if(factorInputHealth.watchCount)issues.push('factor-input-watch');
  for(const reason of factorInputHealth.reasons)issues.push('factor-input-'+reason);
  if(factorInputHealth.learningDeferred)issues.push('market-shock-learning-deferred');
 }
 if(heartbeat.status==='not-observed')issues.push('no-observed-watch-heartbeat');
 if(heartbeat.status==='heartbeat-stale')issues.push('watch-heartbeat-stale');
 if(heartbeat.status==='recent-tick-failure')issues.push('watch-tick-error');
 if(missingReportCount)issues.push('missing-research-H5-files');
 if(calendarAgeDays>=7)issues.push('latest-manifest-calendar-age-needs-review');
 if(budgetState==='trial-budget-exhausted')issues.push('trial-budget-exhausted');
 if(researchState==='research-decay-cooldown')issues.push('research-decay-cooldown');
 if(!accepted&&!trial)issues.push('no-sealed-research-version');
 if(registration&&registration.latestFrozenSignalDay===lastManifestSignalDay)
  issues.push('candidate-awaits-post-registration-signals');
 if(runtimeReceipt.status==='invalid-runtime-receipt')
  issues.push('invalid-runtime-receipt');
 if(runtimeReceipt.status==='manifest-unmatched-or-unknown')
  issues.push('runtime-manifest-unmatched');
 const status=missingReportCount?'missing-research-evidence':
  budgetState==='trial-budget-exhausted'?'research-budget-paused':
  researchState==='research-decay-cooldown'?'research-decay-paused':
  heartbeat.status==='heartbeat-stale'?'watch-heartbeat-stale':
  heartbeat.status==='recent-tick-failure'?'watch-tick-failed':
  heartbeat.status==='not-observed'?'watch-not-confirmed':
  runtimeReceipt.status==='invalid-runtime-receipt'||
  runtimeReceipt.status==='manifest-unmatched-or-unknown'?'watch-not-confirmed':
  calendarAgeDays>=7?'research-calendar-age-needs-review':
  'recent-heartbeat-only-not-live-certified';
 return {schemaVersion:1,mode:'v6-factor-shadow-runtime-health-v1',
  status,checkedAt:now,marketCalendar:'Asia/Shanghai-calendar-days-not-trading-session-certified',
  totalManifestSignalDays:signalDays.length,lastManifestSignalDay,
  lastManifestCalendarAgeDays:calendarAgeDays,
  sealedReportFileCount,missingReportCount,
  reportPresenceNotMaturityProof:true,
  acceptedVersion:accepted?.version??null,
  lastAcceptedObservationDay:accepted?.lastObservationDay??null,
  latestTrialHoldoutDay:trial?.trialAudit?.lastHoldoutDay??
   trial?.lastObservationDay??null,
  registrationStatus:registration?'sealed-candidate-present':'none',
  researchState,budgetState,remainingTrialBudget:budget?.remainingTrials??null,
  heartbeat,runtimeReceipt,issues,
  factorInputHealth,readOnly:true,verifiedLive:false,
  trainingProgressCertified:false,canTrain:false,canTrade:false,
  productionWeightsChanged:false};
}
module.exports={assessShadowRuntimeHealth};
