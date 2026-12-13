'use strict';
// Typed research intake on the ORIGINAL workspace diagnostic chain. This is not
// a second task queue, trading-error oracle, model registry or approval path.
const S=require('./research-workspace-store');
const MODE='forecast-problem-intake-v1',OBJECTIVE='forecast-error-vs-naive-v1';
const MAX_REFS=20,MAX_PROBLEMS=100,MAX_AGE=30*86400000;
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const time=x=>Number.isSafeInteger(x)&&x>0&&x<=253402271999999;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const validDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(Date.parse(x+'T00:00:00Z')).toISOString().slice(0,10)===x;
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const only=(x,keys)=>plain(x)&&Reflect.ownKeys(x).every(k=>typeof k==='string'&&keys.includes(k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(x,k),'value'));
const MESSAGES={INPUT:'研究问题字段、期限或原档案引用无效',SOURCE:'原研究证据不足、已修订或不符合独立成熟目标合同',CONFLICT:'研究问题或档案修订已变化，请重新读取',EXPIRED:'研究问题准入期限已结束，历史记录保留',TARGET:'研究问题与当前预测输入、期限或目标不一致',CANDIDATE:'本问题已绑定研究候选版本或达到预算，不允许事后换模',ARCHIVE:'研究问题档案校验失败，原记录保留'};
function fail(code){throw Object.assign(Error(MESSAGES[code]),{code:'PROBLEM_'+code,httpStatus:code==='CONFLICT'?409:422});}
function requireAuthority(beforeCommit){let allowed=false;try{allowed=typeof beforeCommit==='function'&&beforeCommit()===true;}catch{}if(!allowed)throw Object.assign(Error('编辑授权或主实例角色已变化，研究写入取消'),{code:'WORKSPACE_AUTHORIZATION',httpStatus:403});return true;}
const refsSorted=refs=>[...refs].sort((a,b)=>a.forecastId.localeCompare(b.forecastId)||a.horizon-b.horizon);
function references(refs){
 if(!Array.isArray(refs)||refs.length<2||refs.length>MAX_REFS||Array.from({length:refs.length},(_,i)=>!Object.hasOwn(refs,i)||!Object.hasOwn(Object.getOwnPropertyDescriptor(refs,i),'value')).some(Boolean)||refs.some(r=>!only(r,['forecastId','horizon','outcomeRunId'])||!hash(r.forecastId)||!hash(r.outcomeRunId)||![1,5,20,60].includes(r.horizon))||new Set(refs.map(r=>r.forecastId+'/'+r.horizon)).size!==refs.length)fail('INPUT');
 return refsSorted(refs.map(r=>({...r})));
}
const rowKey=r=>r.id+'/'+r.horizon;
const visibleEvents=(events,asOf)=>events.filter(e=>time(e?.recordedAt)&&e.recordedAt<=asOf&&(!Number.isSafeInteger(e.data?.asOf)||e.data.asOf<=asOf));
function projectionCutoff(asOf){if(!time(asOf)||asOf>Date.now())fail('INPUT');}
function sourceEvidence(refs,rows,cutoff){
 const selected=[];
 for(const ref of refs){
  const matches=rows.filter(r=>rowKey(r)===ref.forecastId+'/'+ref.horizon),r=matches.length===1?matches[0]:null;
  if(!r||r.status!=='observed-unverified'||r.outcomeRunId!==ref.outcomeRunId||r.revisedOutcome||r.outcomeConflictSeen||
    r.corporateActionEvidence!=='declared-no-action'||r.latestCorporateActionEvidence!=='declared-no-action'||
    ![r.absoluteError,r.naiveError,r.actual].every(finite)||r.actual<=0||r.naiveError<0||r.absoluteError<=r.naiveError||!time(r.recordedAt)||!time(r.outcomeKnownAt)||r.outcomeKnownAt<=r.recordedAt||r.outcomeKnownAt>cutoff||
    !hash(r.modelKey)||!hash(r.inputFingerprint)||!['eastmoney','tencent','sina'].includes(r.provider)||!['point','mean','median'].includes(r.pointKind)||
    typeof r.symbol!=='string'||!/^\d{6}$/.test(r.symbol)||!validDay(r.originDate)||!validDay(r.targetDate)||r.originDate>=r.targetDate||r.outcomeKnownAt<Date.parse(r.targetDate+'T15:00:00+08:00'))fail('SOURCE');
  selected.push({forecastId:r.id,horizon:r.horizon,outcomeRunId:r.outcomeRunId,modelKey:r.modelKey,provider:r.provider,pointKind:r.pointKind,
   symbol:r.symbol,originDate:r.originDate,targetDate:r.targetDate,inputFingerprint:r.inputFingerprint,
   outcomeKnownAt:r.outcomeKnownAt,absoluteError:r.absoluteError,naiveError:r.naiveError});
 }
 const first=selected[0];
 if(selected.some(r=>['modelKey','provider','horizon','pointKind'].some(k=>r[k]!==first[k])))fail('SOURCE');
 const windows=selected.slice().sort((a,b)=>a.targetDate.localeCompare(b.targetDate)||a.originDate.localeCompare(b.originDate));
 let through='';for(const w of windows){if(w.originDate<=through||w.originDate>=w.targetDate)fail('SOURCE');through=w.targetDate;}
 // Separate non-overlapping observed targets are an intake minimum, not proof
 // of statistical independence, model inferiority or economic advantage.
 if(new Set(selected.map(r=>r.targetDate)).size<2)fail('SOURCE');
 return selected;
}
function validArchivedSource(e,cutoff){return e&&hash(e.forecastId)&&hash(e.outcomeRunId)&&hash(e.modelKey)&&hash(e.inputFingerprint)&&
 [1,5,20,60].includes(e.horizon)&&['eastmoney','tencent','sina'].includes(e.provider)&&['point','mean','median'].includes(e.pointKind)&&
 typeof e.symbol==='string'&&/^\d{6}$/.test(e.symbol)&&validDay(e.originDate)&&validDay(e.targetDate)&&e.originDate<e.targetDate&&
 time(e.outcomeKnownAt)&&e.outcomeKnownAt<=cutoff&&e.outcomeKnownAt>=Date.parse(e.targetDate+'T15:00:00+08:00')&&finite(e.absoluteError)&&finite(e.naiveError)&&e.naiveError>=0&&e.absoluteError>e.naiveError;}
const scopeOf=e=>Object.fromEntries(['modelKey','provider','horizon','pointKind'].map(k=>[k,e[k]]));
const problemKey=e=>S.digest({mode:MODE,objective:OBJECTIVE,...scopeOf(e)});
function snapshot(workspace,refs,now){
 const F=require('./model-forward-evaluation'),events=S.readEvents(workspace,{asOf:now}),forecasts=S.readEvents(F.rootFor(workspace),{asOf:now});
 const evaluation=F.evaluateForecasts(forecasts,events,{asOf:now,limit:100,evidenceIds:refs.map(r=>r.forecastId)});
 const evidence=sourceEvidence(refs,evaluation.rows,now);
 return {events,forecasts,evidence,evidenceFingerprint:S.digest(evidence),problemKey:problemKey(evidence[0])};
}
function safeHypothesis(value){
 return typeof value==='string'&&!!value.trim()&&value.length<=1000&&!/[\u0000-\u001f]|https?:\/\/|webhook|sharecode|api[_ -]?key|password|bearer\s|token\s*[:=]/i.test(value);
}
function archivedProblemIdentitySafe(d){
 if(!safeHypothesis(d.hypothesis)||d.hypothesis!==d.hypothesis.trim())return false;
 if(['canTrain','autoPromotion','statisticalIndependenceCertified','sourceLicenseVerified','marketAuthenticityVerified'].some(k=>Object.hasOwn(d,k)&&d[k]!==false))return false;
 const refs=refsSorted(d.sourceEvidence.map(e=>({forecastId:e.forecastId,horizon:e.horizon,outcomeRunId:e.outcomeRunId})));
 const windows=d.sourceEvidence.slice().sort((a,b)=>a.targetDate.localeCompare(b.targetDate)||a.originDate.localeCompare(b.originDate));
 let through='';for(const w of windows){if(w.originDate<=through)return false;through=w.targetDate;}
 return d.evidenceIndependentTargetDays===new Set(windows.map(w=>w.targetDate)).size&&d.evidenceIndependentTargetDays>=2&&
  d.requestFingerprint===S.digest({evidence:refs,hypothesis:d.hypothesis,validUntil:d.validUntil});
}
function validProblem(event){
 const d=event?.data;
 return event?.kind==='diagnostic'&&d?.mode===MODE&&d.schemaVersion===1&&d.objective===OBJECTIVE&&d.asOf===event.recordedAt&&time(d.validUntil)&&d.validUntil>d.asOf&&d.validUntil-d.asOf<=MAX_AGE&&
  hash(d.problemKey)&&hash(d.evidenceFingerprint)&&hash(d.requestFingerprint)&&Array.isArray(d.sourceEvidence)&&d.sourceEvidence.length>=2&&d.sourceEvidence.length<=MAX_REFS&&
  d.sourceEvidence.every(e=>validArchivedSource(e,event.recordedAt))&&new Set(d.sourceEvidence.map(e=>e.forecastId+'/'+e.horizon)).size===d.sourceEvidence.length&&
  d.sourceEvidence.every(e=>['modelKey','provider','horizon','pointKind'].every(k=>e[k]===d.sourceEvidence[0][k]))&&
  d.evidenceFingerprint===S.digest(d.sourceEvidence)&&d.problemKey===problemKey(d.sourceEvidence[0])&&Object.entries(S.FLAGS).every(([k,v])=>d[k]===v)&&d.statisticalAdvantageVerified===false&&
  archivedProblemIdentitySafe(d)&&d.experimentBudget===20&&d.baseline==='same-input-last-observed-close'&&d.costScope==='price-error-not-execution-return';
}
function problemEvents(events){const rows=events.filter(e=>e.kind==='diagnostic'&&e.data?.mode===MODE);if(rows.some(e=>!validProblem(e)))fail('ARCHIVE');return rows;}
function registerResearchProblem(workspace,request,{now=Date.now(),beforeCommit}={}){
 requireAuthority(beforeCommit);
 if(!only(request,['action','requestId','expectedRevision','evidence','hypothesis','validUntil'])||request.action!=='register-research-problem'||!time(now)||now>Date.now()||
  typeof request.requestId!=='string'||!(/^[A-Za-z0-9_-]{8,100}$/).test(request.requestId)||!Number.isSafeInteger(request.expectedRevision)||request.expectedRevision<0||
  !safeHypothesis(request.hypothesis)||
  !time(request.validUntil)||request.validUntil<=now||request.validUntil-now>MAX_AGE)fail('INPUT');
 const refs=references(request.evidence),fingerprint=S.digest({evidence:refs,hypothesis:request.hypothesis.trim(),validUntil:request.validUntil});
 const current=snapshot(workspace,refs,now),problems=problemEvents(current.events);
 const old=current.events.find(e=>e.requestId===request.requestId)||problems.find(e=>e.data.problemKey===current.problemKey);
 if(old){
  if(!validProblem(old)||old.data.requestFingerprint!==fingerprint)fail('CONFLICT');
  // Equivalent requests keep the original issue ID; they still confirm its
  // durable commit under the existing writer lock and live authority guard.
  const confirmed=S.appendEvent(workspace,'diagnostic',old.data,{requestId:old.requestId,now,
   beforeCommit:()=>requireAuthority(beforeCommit),beforeCommitLocked:context=>context.reused&&context.existing?.hash===old.hash});
  return {ok:true,problemId:confirmed.hash,problemKey:confirmed.data.problemKey,revision:confirmed.revision,reused:true,...S.FLAGS};
 }
 if(problems.length>=MAX_PROBLEMS)fail('INPUT');
 const data={schemaVersion:1,mode:MODE,asOf:now,objective:OBJECTIVE,hypothesis:request.hypothesis.trim(),validUntil:request.validUntil,
  problemKey:current.problemKey,evidenceFingerprint:current.evidenceFingerprint,requestFingerprint:fingerprint,sourceEvidence:current.evidence,
  evidenceIndependentTargetDays:new Set(current.evidence.map(r=>r.targetDate)).size,
  errorMeaning:'forecast-price-error-only-not-risk-gate-or-trade-error',sourceLicenseVerified:false,marketAuthenticityVerified:false,
  statisticalAdvantageVerified:false,statisticalIndependenceCertified:false,experimentBudget:20,baseline:'same-input-last-observed-close',costScope:'price-error-not-execution-return',canTrain:false,autoPromotion:false,...S.FLAGS};
 const beforeCommitLocked=()=>{
  const clockNow=Date.now();if(!time(clockNow)||clockNow<now)fail('SOURCE');
  const fresh=snapshot(workspace,refs,clockNow);
  if(fresh.evidenceFingerprint!==current.evidenceFingerprint)fail('SOURCE');
  if(problemEvents(fresh.events).some(e=>e.data.problemKey===current.problemKey))fail('CONFLICT');
  if(clockNow>=request.validUntil)fail('EXPIRED');return true;
 };
 const saved=S.appendEvent(workspace,'diagnostic',data,{requestId:request.requestId,expectedRevision:request.expectedRevision,now,beforeCommit:()=>requireAuthority(beforeCommit),beforeCommitLocked});
 return {ok:true,problemId:saved.hash,problemKey:data.problemKey,revision:saved.revision,reused:saved.reused,...S.FLAGS};
}
function bindProblem(workspace,problemId,{input,modelKey,forecasts,now,beforeCommit}={}){
 requireAuthority(beforeCommit);
 if(!hash(problemId))fail('TARGET');
 const events=S.readEvents(workspace,{asOf:now}),problem=problemEvents(events).find(e=>e.hash===problemId);if(!problem)fail('SOURCE');
 const d=problem.data;if(now>=d.validUntil)fail('EXPIRED');
 const refs=references(d.sourceEvidence.map(r=>({forecastId:r.forecastId,horizon:r.horizon,outcomeRunId:r.outcomeRunId}))),fresh=snapshot(workspace,refs,now);
 if(fresh.evidenceFingerprint!==d.evidenceFingerprint)fail('SOURCE');
 const first=d.sourceEvidence[0];
 if(input.inputRecordedAt<=problem.recordedAt||input.asOf<=problem.recordedAt||input.provider!==first.provider||forecasts.length!==1||forecasts[0].horizon!==first.horizon||forecasts[0].pointKind!==first.pointKind)fail('TARGET');
 const prior=fresh.forecasts.filter(e=>e.data?.researchProblem?.problemId===problemId);
 if(prior.length>=d.experimentBudget||prior.some(e=>e.data.researchProblem.candidateModelKey!==modelKey))fail('CANDIDATE');
 const body={problemId,problemKey:d.problemKey,objective:OBJECTIVE,evidenceFingerprint:d.evidenceFingerprint,sourceModelKey:first.modelKey,candidateModelKey:modelKey,
  provider:first.provider,horizon:first.horizon,pointKind:first.pointKind,registeredAt:problem.recordedAt,validUntil:d.validUntil,inputFingerprint:input.inputFingerprint};
 return {...body,bindingHash:S.digest(body)};
}
function validateBinding(binding,{modelKey,inputFingerprint,provider,forecasts}={}){
 const keys=['problemId','problemKey','objective','evidenceFingerprint','sourceModelKey','candidateModelKey','provider','horizon','pointKind','registeredAt','validUntil','inputFingerprint','bindingHash'];
 if(!only(binding,keys)||Object.keys(binding).length!==keys.length)fail('ARCHIVE');const {bindingHash,...body}=binding;
 if(bindingHash!==S.digest(body)||!['problemId','problemKey','evidenceFingerprint','sourceModelKey','candidateModelKey','inputFingerprint'].every(k=>hash(body[k]))||body.objective!==OBJECTIVE||!time(body.registeredAt)||!time(body.validUntil)||body.registeredAt>=body.validUntil||body.candidateModelKey!==modelKey||body.inputFingerprint!==inputFingerprint||body.provider!==provider||forecasts.length!==1||forecasts[0].horizon!==body.horizon||forecasts[0].pointKind!==body.pointKind)fail('ARCHIVE');
 return true;
}
function readResearchProblems(workspace,{asOf=Date.now(),events}={}){
 projectionCutoff(asOf);
 const F=require('./model-forward-evaluation'),all=visibleEvents(events||S.readEvents(workspace,{asOf}),asOf),problems=problemEvents(all),forecasts=visibleEvents(S.readEvents(F.rootFor(workspace),{asOf}),asOf);
 return {mode:MODE,total:problems.length,diagnosticRevision:all.filter(e=>e.kind==='diagnostic').length,rows:problems.slice(-50).reverse().map(e=>({problemId:e.hash,problemKey:e.data.problemKey,objective:e.data.objective,hypothesis:e.data.hypothesis,registeredAt:e.recordedAt,validUntil:e.data.validUntil,
  status:asOf>=e.data.validUntil?'expired-for-new-research':'registered-requires-source-recheck',consumerForecasts:forecasts.filter(f=>f.data?.researchProblem?.problemId===e.hash).length,
  sourceEvidence:e.data.sourceEvidence,evidenceFingerprint:e.data.evidenceFingerprint,requiresSourceRecheck:true,productionApproved:false,...S.FLAGS})),omittedRows:Math.max(0,problems.length-50),...S.FLAGS};
}
// The knowledge index consumes the same original mature-outcome gate as intake
// and forecast binding. An archived hypothesis alone is not a current failure.
function reviewProblemEvidence(workspace,problemId,{asOf=Date.now(),events}={}){
 projectionCutoff(asOf);
 const all=visibleEvents(events||S.readEvents(workspace,{asOf}),asOf),problem=problemEvents(all).find(e=>e.hash===problemId);
 if(!problem)fail('SOURCE');
 const d=problem.data,refs=references(d.sourceEvidence.map(r=>({forecastId:r.forecastId,horizon:r.horizon,outcomeRunId:r.outcomeRunId})));
 const F=require('./model-forward-evaluation'),forecasts=S.readEvents(F.rootFor(workspace),{asOf});let current=false;
 try{const evaluation=F.evaluateForecasts(forecasts,all,{asOf,limit:100,evidenceIds:refs.map(r=>r.forecastId)});
  current=S.digest(sourceEvidence(refs,evaluation.rows,asOf))===d.evidenceFingerprint;}catch{}
 return {problemId,problemKey:d.problemKey,hypothesis:d.hypothesis,objective:d.objective,validUntil:d.validUntil,sourceEvidence:d.sourceEvidence,
  evidenceFingerprint:d.evidenceFingerprint,status:current?'source-current':'source-changed',...S.FLAGS};
}
function reviewProblemConsumers(rows,forecasts,events,asOf){
 projectionCutoff(asOf);
 const problems=problemEvents(visibleEvents(events,asOf)),knownForecasts=visibleEvents(forecasts,asOf),knownRows=rows.filter(r=>time(r.recordedAt)&&r.recordedAt<=asOf),out=[];
 for(const p of problems){
  const bound=knownForecasts.filter(f=>f.data?.researchProblem?.problemId===p.hash),ids=new Set(bound.map(f=>f.hash));if(!bound.length)continue;
  const sourceVisible=p.data.sourceEvidence.every(ref=>knownRows.some(r=>r.id===ref.forecastId&&r.horizon===ref.horizon));
  let sourceCurrent=false;try{const refs=references(p.data.sourceEvidence.map(r=>({forecastId:r.forecastId,horizon:r.horizon,outcomeRunId:r.outcomeRunId})));sourceCurrent=S.digest(sourceEvidence(refs,knownRows,asOf))===p.data.evidenceFingerprint;}catch{}
  const all=knownRows.filter(r=>ids.has(r.id)),counts=new Map(),byId=new Map(bound.map(f=>[f.hash,f]));
  for(const row of all)counts.set(rowKey(row),(counts.get(rowKey(row))||0)+1);
  const models=new Set(bound.map(f=>f.data?.researchProblem?.candidateModelKey));
  const valid=all.filter(r=>{
   const f=byId.get(r.id),b=f?.data?.researchProblem,d=f?.data,first=p.data.sourceEvidence[0];
   if(!sourceCurrent||models.size!==1||bound.length>p.data.experimentBudget||counts.get(rowKey(r))!==1||!b||
    b.problemKey!==p.data.problemKey||b.evidenceFingerprint!==p.data.evidenceFingerprint||b.sourceModelKey!==first.modelKey||
    b.registeredAt!==p.recordedAt||b.validUntil!==p.data.validUntil||b.provider!==first.provider||b.horizon!==first.horizon||b.pointKind!==first.pointKind||
    !time(d.asOf)||d.asOf<=p.recordedAt||f.recordedAt>=b.validUntil||f.recordedAt!==r.recordedAt||
    d.symbol!==r.symbol||d.originDate!==r.originDate||d.provider!==r.provider||d.inputFingerprint!==r.inputFingerprint||
    d.forecasts?.length!==1||d.forecasts[0]?.targetDate!==r.targetDate||r.horizon!==b.horizon||r.pointKind!==b.pointKind)return false;
   try{validateBinding(b,{modelKey:r.modelKey,inputFingerprint:r.inputFingerprint,provider:r.provider,forecasts:d.forecasts});}catch{return false;}
   return r.status==='observed-unverified'&&!r.revisedOutcome&&!r.outcomeConflictSeen&&r.corporateActionEvidence==='declared-no-action'&&r.latestCorporateActionEvidence==='declared-no-action'&&
    validDay(r.originDate)&&validDay(r.targetDate)&&r.originDate<r.targetDate&&time(r.outcomeKnownAt)&&r.outcomeKnownAt>r.recordedAt&&r.outcomeKnownAt<=asOf&&r.outcomeKnownAt>=Date.parse(r.targetDate+'T15:00:00+08:00')&&
    finite(r.absoluteError)&&r.absoluteError>=0&&finite(r.naiveError)&&r.naiveError>=0;
  });
  let through='';const paired=[];for(const r of valid.slice().sort((a,b)=>a.targetDate.localeCompare(b.targetDate))){if(r.originDate>through){paired.push(r);through=r.targetDate;}}
  const deltas=paired.map(r=>r.absoluteError-r.naiveError);
  out.push({problemId:p.hash,problemKey:p.data.problemKey,objective:OBJECTIVE,status:!sourceVisible?'source-evidence-not-in-view':!sourceCurrent?'source-evidence-changed':paired.length?'paired-future-research':'pending-future-evidence',
   sourceEvidenceCurrent:sourceCurrent,registeredAt:p.recordedAt,asOf,consumerForecasts:bound.length,pairedFutureTargets:paired.length,pendingTargets:all.filter(r=>r.status==='pending').length,
   unavailableOrRepeatedTargets:all.length-paired.length-all.filter(r=>r.status==='pending').length,
   meanAbsoluteErrorDeltaVsNaive:deltas.length?deltas.reduce((a,b)=>a+b,0)/deltas.length:null,
   baseline:'same-input-last-observed-close',costScope:'price-error-not-execution-return',statisticalAdvantageVerified:false,productionApproved:false,autoPromotion:false,...S.FLAGS});
 }
 return {mode:MODE,total:out.length,rows:out.slice(0,50),omittedRows:Math.max(0,out.length-50),...S.FLAGS};
}
// 消费侧兼容：四类案例/退化/重复错误检测结果的只读投影（pending-owner-ruling，
// 不改变本入口 forecast-error 准入语义，采纳待 QS/C 裁定）。
const {projectDetectionSignals}=require('./research-problem-signal-projection');
/**
 * Detection-signal intake readiness (read-only consumer): project signals
 * with eligibility re-verification, cross-check already-registered
 * forecast-error problems by hypothesis text (duplicate disclosure only,
 * never merges objectives), and state per-signal blockers. Writes
 * nothing; registration stays pending QS/C ruling on objective/evidence
 * schema (see projection.adoption.requiredRulings).
 */
function reviewDetectionSignalIntake(workspace,input={},{asOf=Date.now(),events}={}){
 const projection=projectDetectionSignals({...input,asOf});
 let registered=[],registeredStatus='read';try{registered=readResearchProblems(workspace,{asOf,events}).rows;}catch{registeredStatus='unreadable-archive-fail-closed';}
 const knownHypotheses=new Set(registered.map(r=>r.hypothesis));
 const signals=projection.signals.map(s=>({signalId:s.signalId,signalKind:s.signalKind,
  objectiveProposed:s.objectiveProposed,status:s.status,learningEligible:s.learningEligible,
  hypothesis:s.hypothesis,evidenceRefs:s.evidenceRefs,discoveryRefs:s.discoveryRefs,
  alreadyRegisteredHypothesis:knownHypotheses.has(s.hypothesis),
  intakeCompatible:false,submittable:false,
  blockers:s.intakeRequestPreview.blockers,
  requiredReceiptFields:['objective','evidenceRefSchema','validUntil','experimentBudget','hypothesisSignoff']}));
 return {schemaVersion:1,kind:'dtl-detection-signal-intake-readiness',asOf,
  status:signals.length?'pending-owner-ruling':'no-eligible-signal',
  signals,rejected:projection.rejected,retained:projection.retained,
  counts:projection.counts,adoption:projection.adoption,
  registeredForecastProblems:registered.length,registeredProblemsStatus:registeredStatus,writesPerformed:false,...S.FLAGS,
  canTrain:false,autoPromotion:false};
}
module.exports={registerResearchProblem,readResearchProblems,bindProblem,validateBinding,reviewProblemConsumers,reviewProblemEvidence,projectDetectionSignals,reviewDetectionSignalIntake};
