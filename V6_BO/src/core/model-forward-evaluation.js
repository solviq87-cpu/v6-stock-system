'use strict';
// Forecast quality uses observations received after a frozen prediction. It never
// treats a model-generated candle as a price, a fill, or a realized return.
const path=require('node:path');
const {forwardScopeReport}=require('./fayo-model-evidence-audit');
const {horizonPairs}=require('./fayo-final-model-review');
const S=require('./research-workspace-store');
const {declaredObservationProblem}=require('./research-workspace-decision');
const {compareFoundationWindows}=require('./factor-model-comparison');
const VERSION='frozen-close-forecast-v1',HORIZONS=[1,5,20,60];
const MODEL_IDENTITY_FIELDS=['id','revision','weightsHash','tokenizerRevision','trainingCutoff','seed','temperature','topP','sampleCount'];
const modelIdentity=model=>Object.fromEntries(MODEL_IDENTITY_FIELDS.map(k=>[k,model[k]??null]));
const array=x=>Array.isArray(x)?x:[],finite=x=>typeof x==='number'&&Number.isFinite(x);
const stamp=x=>Number.isSafeInteger(x)&&x>0&&x<=253402271999999;
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const close=d=>Date.parse(d+'T15:10:00+08:00'),open=d=>Date.parse(d+'T09:30:00+08:00');
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const price=x=>finite(x)&&x>=0&&x<=1e9;
const mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
const round=x=>finite(x)?+x.toFixed(6):null;
const errors={INPUT:'缺少有效的封存股票与闭合日K',CALENDAR:'缺少可核对的交易日历与下一交易日',IDENTITY:'预测与股票、来源、输入指纹或观察日期不一致',
 TIME:'预测生成时点无效，或早于输入封存/晚于接收时间',LATE:'已超过下一交易日开盘，不能补存为前向预测',MODEL:'模型版本、训练截止期或运行参数无效',
 OUTPUT:'预测周期、目标日期、点值或分位数无效',ARCHIVE:'预测档案不可用或保存失败，原研究保留',REQUEST:'预测请求ID或字段无效'};
function fail(code){const e=Error(errors[code]);e.code='FORECAST_'+code;throw e;}
const own=(o,k)=>Object.hasOwn(o,k);
const readOnlyEvidence=o=>Object.entries(S.FLAGS).every(([k,v])=>!own(o,k)||o[k]===v);
// Explicit negative declarations are not eligible frozen inputs or forward observations.
const declaredInvalid=o=>!!o&&(
 ['simulated','synthetic','mock','fixture','testSample','retracted','withdrawn','revoked','superseded','invalidated','sourceConflict','quoteSourceConflict','conflict','stale','expired'].some(k=>[true,1,'true','1','是'].includes(o[k]))||
 ['retractedAt','revokedAt','invalidatedAt','supersededAt'].some(k=>o[k]!=null)||
 ['mode','status','evidenceStatus','quoteStatus'].some(k=>typeof o[k]==='string'&&/^(?:simulation|simulated|synthetic|mock|fixture|retracted|withdrawn|revoked|superseded|invalidated|conflict|conflicting|stale|expired)$/i.test(o[k].trim())));
// Optional declarations retain the original source cutoff. The enclosing
// archive receipt may be later, so its clocks use its own recordedAt instead.
function observationProblem(row,d,at){
 const identity={symbol:d.symbol,provider:d.provider,source:d.provider,priceBasis:d.priceBasis,currency:'CNY'};
 return declaredObservationProblem(row,identity,at)||
  row.quality!=null&&declaredObservationProblem(row.quality,identity,at);
}
const finalityInvalid=b=>b.closed===false||b.isClosed===false||own(b,'final')&&b.final!==true;
const barIdentity=(b,d)=>['symbol','provider','priceBasis'].every(k=>!own(b,k)||b[k]===d[k]);
const record=o=>o!==null&&typeof o==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(o))&&
 Reflect.ownKeys(o).every(k=>{const d=Object.getOwnPropertyDescriptor(o,k);return typeof k==='string'&&d.enumerable&&own(d,'value');});
const dense=a=>Array.isArray(a)&&Array.from({length:a.length},(_,i)=>{const d=Object.getOwnPropertyDescriptor(a,i);return !!d&&own(d,'value');}).every(Boolean);
const fields=(o,keys)=>record(o)&&Object.keys(o).every(k=>keys.includes(k));
const predictionKeys=['schemaVersion','inputFingerprint','symbol','provider','originDate','generatedAt','model','forecasts'];
const forecastKeys=['horizon','targetDate','point','pointKind','quantiles'];
function predictionStructure(p){
 if(!fields(p,predictionKeys)||!record(p.model)||!Array.isArray(p.forecasts)||!p.forecasts.length||p.forecasts.length>4||!dense(p.forecasts)||
  p.forecasts.some(f=>!fields(f,forecastKeys)||f.quantiles!==undefined&&(!Array.isArray(f.quantiles)||f.quantiles.length>19||!dense(f.quantiles)||f.quantiles.some(q=>!fields(q,['level','value'])))))fail('OUTPUT');
}
const rootFor=workspace=>{const root=S.privateRoot(workspace);return path.join(path.dirname(root),path.basename(root)+'-forecasts');};
function prepareInput(event){
 if(!record(event)||!record(event.data)||!readOnlyEvidence(event)||!readOnlyEvidence(event.data)||declaredInvalid(event)||declaredInvalid(event.data)||
  observationProblem(event,event.data,event.recordedAt)||observationProblem(event.data,event.data,event.data.asOf))fail('INPUT');
 const d=event.data,bars=array(d.bars),dates=array(d.tradeDates);
 if(event.kind!=='analysis'||!sha(event.hash)||typeof d.symbol!=='string'||!/^\d{6}$/.test(d.symbol)||!['tencent','eastmoney'].includes(d.provider)||d.priceBasis!=='unadjusted'||
  !stamp(d.asOf)||!stamp(event.recordedAt)||event.recordedAt<d.asOf||!sha(d.observationHash)||!bars.length||bars.length>500||!dense(bars)||bars.some(b=>!record(b)||!barIdentity(b,d)||declaredInvalid(b)||finalityInvalid(b)||observationProblem(b,d,d.asOf))||bars.at(-1).date!==d.tradeDate||
  bars.some((b,i)=>!date(b.date)||i&&bars[i-1].date>=b.date||!stamp(b.knownAt)||b.knownAt>d.asOf||b.knownAt<close(b.date)||
   !['open','high','low','close'].every(k=>price(b[k])&&b[k]>0)||!finite(b.volume)||b.volume<0||b.high<Math.max(b.open,b.close,b.low)||b.low>Math.min(b.open,b.close,b.high)))fail('INPUT');
 if(!dates.length||dates.length>1000||!dense(dates)||dates.some((v,i)=>!date(v)||i&&dates[i-1]>=v)||!dates.includes(d.tradeDate)||bars.some(b=>!dates.includes(b.date))||!dates[dates.indexOf(d.tradeDate)+1])fail('CALENDAR');
 const i=dates.indexOf(d.tradeDate),targets=HORIZONS.filter(h=>dates[i+h]).map(h=>({horizon:h,targetDate:dates[i+h]}));
 const body={schemaVersion:1,mode:'frozen-close-forecast-input',runId:event.hash,symbol:d.symbol,provider:d.provider,priceBasis:d.priceBasis,currency:'CNY',
  asOf:d.asOf,inputRecordedAt:event.recordedAt,originDate:d.tradeDate,observationHash:d.observationHash,calendarHash:S.digest(dates),tradeDates:dates.slice(),targets,
  bars:bars.map(b=>Object.fromEntries(['date','open','high','low','close','volume','amount','knownAt'].filter(k=>b[k]!==undefined).map(k=>[k,b[k]])))};
 return {...body,inputFingerprint:S.digest(body),freezeDeadline:open(dates[i+1]),...S.FLAGS};
}
function cleanModel(model,originDate){
 const keys=['id','revision','weightsHash','tokenizerRevision','trainingCutoff','seed','temperature','topP','sampleCount','latencyMs','peakMemoryMb'];
 const text=x=>typeof x==='string'&&/^[\w./@:+-]{1,160}$/.test(x)&&!x.includes('://');
 if(!fields(model,keys)||typeof model.id!=='string'||!/^[A-Za-z][\w-]{0,40}$/.test(model.id)||!text(model.revision)||
  model.weightsHash!=null&&!sha(model.weightsHash)||model.tokenizerRevision!=null&&!text(model.tokenizerRevision)||
  model.trainingCutoff!=null&&(!date(model.trainingCutoff)||model.trainingCutoff>originDate)||
  model.seed!=null&&(!Number.isSafeInteger(model.seed)||model.seed<0)||model.temperature!=null&&(!finite(model.temperature)||model.temperature<0||model.temperature>10)||
  model.topP!=null&&(!finite(model.topP)||model.topP<=0||model.topP>1)||model.sampleCount!=null&&(!Number.isSafeInteger(model.sampleCount)||model.sampleCount<1||model.sampleCount>100000)||
  ['latencyMs','peakMemoryMb'].some(k=>model[k]!=null&&(!finite(model[k])||model[k]<0||model[k]>1e9)))fail('MODEL');
 return Object.fromEntries(keys.map(k=>[k,model[k]??null]));
}
function outputTemplate(input){return {schemaVersion:1,inputFingerprint:input.inputFingerprint,symbol:input.symbol,provider:input.provider,originDate:input.originDate,generatedAt:null,
 model:{id:'custom',revision:null,weightsHash:null,tokenizerRevision:null,trainingCutoff:null,seed:null,temperature:null,topP:null,sampleCount:null},
 forecasts:input.targets.map(t=>({...t,point:null,pointKind:'point',quantiles:[{level:.1,value:null},{level:.5,value:null},{level:.9,value:null}]}))};}
function validatePrediction(input,prediction,now){
 if(!fields(prediction,['schemaVersion','inputFingerprint','symbol','provider','originDate','generatedAt','model','forecasts'])||prediction.schemaVersion!==1||
  prediction.inputFingerprint!==input.inputFingerprint||prediction.symbol!==input.symbol||prediction.provider!==input.provider||prediction.originDate!==input.originDate)fail('IDENTITY');
 if(!stamp(now)||now>Date.now()||!stamp(prediction.generatedAt)||prediction.generatedAt<input.inputRecordedAt||prediction.generatedAt>now)fail('TIME');
 if(now>=input.freezeDeadline)fail('LATE');
 predictionStructure(prediction);
 const model=cleanModel(prediction.model,input.originDate),seen=new Set();
 if(!Array.isArray(prediction.forecasts)||!prediction.forecasts.length||prediction.forecasts.length>4)fail('OUTPUT');
 const forecasts=prediction.forecasts.map(f=>{
  if(!fields(f,['horizon','targetDate','point','pointKind','quantiles'])||!HORIZONS.includes(f.horizon)||seen.has(f.horizon)||
   input.targets.find(t=>t.horizon===f.horizon)?.targetDate!==f.targetDate||!price(f.point)||!['point','mean','median'].includes(f.pointKind??'point'))fail('OUTPUT');seen.add(f.horizon);
  if(f.quantiles!==undefined&&(!Array.isArray(f.quantiles)||f.quantiles.length>19))fail('OUTPUT');
  const quantiles=array(f.quantiles).map((q,i,all)=>{
   if(!fields(q,['level','value'])||!finite(q.level)||q.level<=0||q.level>=1||!price(q.value)||i&&(all[i-1].level>=q.level||all[i-1].value>q.value))fail('OUTPUT');return {level:q.level,value:q.value};
  });
  const median=quantiles.find(q=>q.level===.5);if(f.pointKind==='median'&&median&&Math.abs(median.value-f.point)>1e-8*Math.max(1,f.point))fail('OUTPUT');
  return {horizon:f.horizon,targetDate:f.targetDate,point:f.point,pointKind:f.pointKind??'point',quantiles};
 });
 return {model,forecasts};
}
function freezeForecast(workspace,events,request,{now=Date.now(),beforeCommit}={}){
 if(!fields(request,['action','runId','requestId','prediction','problemId'])||request.action!=='freeze-forecast'||!sha(request.runId)||typeof request.requestId!=='string'||!/^[\w-]{8,100}$/.test(request.requestId)||request.problemId!==undefined&&!sha(request.problemId))fail('REQUEST');
 predictionStructure(request.prediction);
 if(!stamp(now)||now>Date.now())fail('TIME');
 const fingerprint=S.digest({runId:request.runId,prediction:request.prediction,...(request.problemId?{problemId:request.problemId}:{})}),root=rootFor(workspace);
 const checkClock=()=>{const current=Date.now();if(!stamp(current)||current<now)fail('TIME');return current;};
 const checkReplay=old=>{
  checkClock();if(old.recordedAt>now)fail('TIME');
  if(old.data?.requestFingerprint!==fingerprint)fail('REQUEST');
  if(old.kind!=='analysis')fail('ARCHIVE');
  validateArchive(old);
 };
 let old;try{old=S.readEvents(root).find(e=>e.requestId===request.requestId);}catch{fail('ARCHIVE');}
 if(old){
  // A replay preserves its original data and deadline. Confirm the original
  // commit as well as its current authorization before acknowledging it.
  if(beforeCommit!==undefined&&(typeof beforeCommit!=='function'||beforeCommit()!==true))
   throw Object.assign(Error('编辑授权或主实例角色已变化，研究写入取消'),{code:'WORKSPACE_AUTHORIZATION',httpStatus:403});
  checkReplay(old);
  let confirmed;try{confirmed=S.appendEvent(root,'analysis',old.data,{requestId:request.requestId,now,beforeCommit,
   beforeCommitLocked:context=>{if(!context.reused||context.existing?.hash!==old.hash)fail('ARCHIVE');checkReplay(context.existing);return true;}});}
  catch(error){if(['WORKSPACE_AUTHORIZATION','FORECAST_TIME','FORECAST_REQUEST'].includes(error?.code))throw error;fail('ARCHIVE');}
  return {ok:true,forecastId:confirmed.hash,reused:true,...S.FLAGS};
 }
 const event=events.find(e=>e.kind==='analysis'&&e.hash===request.runId&&e.recordedAt<=now&&e.data.asOf<=now);
 const input=prepareInput(event),{model,forecasts}=validatePrediction(input,request.prediction,now);
 const problemOptions={input,modelKey:S.digest(modelIdentity(model)),forecasts,now,beforeCommit};
 const problem=request.problemId?require('./research-problem-intake').bindProblem(workspace,request.problemId,problemOptions):null;
 const data={schemaVersion:1,mode:'frozen-model-forecast',evaluationVersion:VERSION,asOf:input.asOf,originDate:input.originDate,runId:input.runId,
  inputFingerprint:input.inputFingerprint,symbol:input.symbol,provider:input.provider,priceBasis:input.priceBasis,model,forecasts,
  generatedAt:request.prediction.generatedAt,freezeDeadline:input.freezeDeadline,requestFingerprint:fingerprint,
  provenance:'explicit-import-unverified',contextRows:input.bars.length,lastClose:input.bars.at(-1).close,tradeDates:input.tradeDates,
  inputAvailability:'recorded-closed-prices-only',modelExecutionVerified:false,costReportsVerified:false,
  ...(problem?{researchProblem:problem}:{})};
 // The store rechecks this guard under its process lock and again after
 // staging/fsync. A racing same-ID winner is a replay, not a new publication.
 const beforeCommitLocked=context=>{
  if(context.reused){checkReplay(context.existing);return true;}
  const clockNow=checkClock();if(clockNow>=input.freezeDeadline)fail('LATE');
  if(problem&&S.digest(require('./research-problem-intake').bindProblem(workspace,request.problemId,{...problemOptions,now:clockNow}))!==S.digest(problem))
   throw Object.assign(Error('原研究证据不足、已修订或不符合独立成熟目标合同'),{code:'PROBLEM_SOURCE',httpStatus:422});
  return true;
 };
 let saved;try{saved=S.appendEvent(root,'analysis',data,{requestId:request.requestId,now,beforeCommit,beforeCommitLocked});}
 catch(error){if(['WORKSPACE_AUTHORIZATION','FORECAST_LATE','FORECAST_TIME','FORECAST_REQUEST'].includes(error?.code)||/^PROBLEM_/.test(error?.code||''))throw error;fail('ARCHIVE');}
 return {ok:true,forecastId:saved.hash,reused:saved.reused,...S.FLAGS};
}
// First dated post-close receipt is retained even if its price or status is
// unusable. A later repaired observation is not a new first label.
function outcomeReason(b,d,e){
 if(!readOnlyEvidence(e)||!readOnlyEvidence(d))return 'outcome-authority-mismatch';
 if(declaredInvalid(e)||declaredInvalid(d)||declaredInvalid(b))return 'outcome-declared-invalid';
 if(finalityInvalid(b))return 'outcome-not-final';
 if(!stamp(b.knownAt)||b.knownAt<close(b.date)||b.knownAt>d.asOf||b.knownAt>e.recordedAt)return 'invalid-outcome-time';
 if(!price(b.close)||b.close<.01)return 'invalid-close';
 if(!finite(b.volume)||b.volume<=0)return 'zero-or-invalid-volume';
 if(['suspended','tradable'].some(k=>own(b,k)&&b[k]!=null&&typeof b[k]!=='boolean'))return 'invalid-session-status';
 if(b.suspended===true||b.tradable===false)return 'blocked-session';
 if(!barIdentity(b,d))return 'outcome-identity-mismatch';
 if(observationProblem(e,d,e.recordedAt)||observationProblem(d,d,d.asOf)||observationProblem(b,d,d.asOf))return 'outcome-declared-invalid';
 return null;
}
function observations(events,asOf){
 const first=new Map(),latest=new Map(),conflicts=new Set();
 for(const e of events.filter(e=>e?.kind==='analysis'&&stamp(e.recordedAt)&&e.recordedAt<=asOf&&stamp(e.data?.asOf)&&e.data.asOf<=e.recordedAt).sort((a,b)=>a.recordedAt-b.recordedAt||a.sequence-b.sequence)){
  const d=e.data;if(!sha(e.hash)||typeof d.symbol!=='string'||!/^\d{6}$/.test(d.symbol)||!['tencent','eastmoney'].includes(d.provider)||d.priceBasis!=='unadjusted'||!date(d.tradeDate))continue;
  const bars=array(d.bars),counts=new Map();for(const b of bars)if(record(b)&&date(b.date))counts.set(b.date,(counts.get(b.date)||0)+1);
  for(const b of bars)if(record(b)&&date(b.date)&&b.date<=d.tradeDate&&close(b.date)<=d.asOf){
   const key=[d.symbol,d.provider,d.priceBasis,b.date].join('|'),row={bar:b,runId:e.hash,recordedAt:e.recordedAt,reason:counts.get(b.date)!==1?'duplicate-outcome-date':outcomeReason(b,d,e)};
   if(!first.has(key))first.set(key,row);
   else{const original=first.get(key);if(row.reason||row.bar.close!==original.bar.close||corporateActionState(row)!==corporateActionState(original))conflicts.add(key);}
   latest.set(key,row);
  }
 }return {first,latest,conflicts};
}
function validateArchive(event){
 const d=event.data;
 if(!record(event)||!record(d)||!readOnlyEvidence(event)||!readOnlyEvidence(d)||d.schemaVersion!==1||!sha(event.hash)||d.mode!=='frozen-model-forecast'||d.evaluationVersion!==VERSION||!sha(d.runId)||!sha(d.inputFingerprint)||
  typeof d.symbol!=='string'||!/^\d{6}$/.test(d.symbol)||!['tencent','eastmoney'].includes(d.provider)||d.priceBasis!=='unadjusted'||!date(d.originDate)||
  !stamp(d.asOf)||d.asOf<close(d.originDate)||!stamp(event.recordedAt)||d.asOf>event.recordedAt||!stamp(d.freezeDeadline)||!price(d.lastClose)||d.lastClose<=0||
  !Array.isArray(d.tradeDates)||!d.tradeDates.length||d.tradeDates.length>1000||!dense(d.tradeDates)||d.tradeDates.some((v,i)=>!date(v)||i&&d.tradeDates[i-1]>=v)||
  ['canTrade','productionWeightsChanged','modelExecutionVerified','costReportsVerified'].some(k=>own(d,k)&&d[k]!==false))fail('ARCHIVE');
 const i=d.tradeDates.indexOf(d.originDate);
 if(i<0||!d.tradeDates[i+1]||d.freezeDeadline!==open(d.tradeDates[i+1]))fail('ARCHIVE');
 const declared={inputFingerprint:d.inputFingerprint,symbol:d.symbol,provider:d.provider,originDate:d.originDate,inputRecordedAt:d.asOf,
  freezeDeadline:d.freezeDeadline,targets:HORIZONS.filter(h=>d.tradeDates[i+h]).map(h=>({horizon:h,targetDate:d.tradeDates[i+h]}))};
 try{
  const clean=validatePrediction(declared,{schemaVersion:1,inputFingerprint:d.inputFingerprint,symbol:d.symbol,provider:d.provider,originDate:d.originDate,
   generatedAt:d.generatedAt,model:d.model,forecasts:d.forecasts},event.recordedAt);
  if(S.digest(clean)!==S.digest({model:d.model,forecasts:d.forecasts}))fail('ARCHIVE');
  if(d.researchProblem){
   require('./research-problem-intake').validateBinding(d.researchProblem,{modelKey:S.digest(modelIdentity(d.model)),inputFingerprint:d.inputFingerprint,provider:d.provider,forecasts:d.forecasts});
   if(d.asOf<=d.researchProblem.registeredAt||event.recordedAt>=d.researchProblem.validUntil)fail('ARCHIVE');
  }
 }catch{fail('ARCHIVE');}
}
function boundInput(d,event,origin){
 try{
  const input=prepareInput(origin);
  if(input.inputFingerprint!==d.inputFingerprint||input.runId!==d.runId||input.symbol!==d.symbol||input.provider!==d.provider||input.priceBasis!==d.priceBasis||
   input.originDate!==d.originDate||input.asOf!==d.asOf||input.freezeDeadline!==d.freezeDeadline||input.inputRecordedAt>d.generatedAt||input.inputRecordedAt>event.recordedAt||
   input.bars.at(-1).close!==d.lastClose||input.bars.length!==d.contextRows||S.digest(input.tradeDates)!==S.digest(d.tradeDates))return null;
  return input;
 }catch{return null;}
}
function pairedComparisons(rows){
 const matches=new Map(),pairs=new Map();let limited=0,excludedObserved=0,labelConflictGroups=0;
 const coverage=new Map(),eligibleCoverage=new Map();
 const scopeKey=(modelKey,provider,horizon,pointKind)=>JSON.stringify([modelKey,provider,horizon,pointKind]);
 for(const r of rows){
  if(r.status==='repeated-origin')continue;
  const scope=scopeKey(r.modelKey,r.provider,r.horizon,r.pointKind);
  if(!coverage.has(scope))coverage.set(scope,{frozen:0,observed:0,pending:0,missing:0,invalid:0});
  const counts=coverage.get(scope);
  counts.frozen++;
  if(r.status==='pending')counts.pending++;
  else if(r.status==='missing-outcome')counts.missing++;
  else if(r.status!=='observed-unverified')counts.invalid++;
  if(r.status!=='observed-unverified')continue;
  counts.observed++;
  // Preserve the first recorded outcome in the historical report, but never
  // use a subsequently revised/conflicting or unbound label for competition.
  if(r.revisedOutcome!==false||r.outcomeConflictSeen!==false||r.corporateActionEvidence==='action-observed'||
    r.latestCorporateActionEvidence!==r.corporateActionEvidence||!sha(r.outcomeRunId)||!stamp(r.outcomeKnownAt)||
    !finite(r.actual)||r.actual<=0||!finite(r.absoluteError)||r.absoluteError<0){excludedObserved++;continue;}
  eligibleCoverage.set(scope,(eligibleCoverage.get(scope)||0)+1);
  const k=JSON.stringify([r.inputFingerprint,r.symbol,r.provider,r.originDate,r.horizon,r.targetDate]);if(!matches.has(k))matches.set(k,[]);matches.get(k).push(r);}
 for(const same of matches.values()){
  const unique=[...new Map(same.map(r=>[r.modelKey,r])).values()].sort((a,b)=>a.modelKey.localeCompare(b.modelKey));
  if(unique.length>16){limited++;continue;}
  if(new Set(unique.map(r=>JSON.stringify([r.outcomeRunId,r.outcomeKnownAt,r.actual]))).size!==1){labelConflictGroups++;continue;}
  for(let i=0;i<unique.length;i++)for(let j=i+1;j<unique.length;j++){
   const a=unique[i],b=unique[j],key=[a.modelKey,b.modelKey,a.provider,a.horizon,a.pointKind,b.pointKind].join('|');
   if(!pairs.has(key)){if(pairs.size>=256){limited++;continue;}pairs.set(key,{modelA:{...a.model,modelKey:a.modelKey,pointKind:a.pointKind},modelB:{...b.model,modelKey:b.modelKey,pointKind:b.pointKind},provider:a.provider,horizon:a.horizon,n:0,sumA:0,sumB:0,winsA:0,ties:0,days:new Set(),symbols:new Set()});}
   const p=pairs.get(key);p.n++;p.sumA+=a.absoluteError;p.sumB+=b.absoluteError;if(a.absoluteError<b.absoluteError)p.winsA++;if(a.absoluteError===b.absoluteError)p.ties++;p.days.add(a.originDate);p.symbols.add(a.symbol);
  }
 }
 return {rows:[...pairs.values()].map(p=>({modelA:p.modelA,modelB:p.modelB,provider:p.provider,horizon:p.horizon,samples:p.n,signalDays:p.days.size,symbols:p.symbols.size,
  coverageA:coverage.get(scopeKey(p.modelA.modelKey,p.provider,p.horizon,p.modelA.pointKind)),
  coverageB:coverage.get(scopeKey(p.modelB.modelKey,p.provider,p.horizon,p.modelB.pointKind)),
  comparableObservedA:eligibleCoverage.get(scopeKey(p.modelA.modelKey,p.provider,p.horizon,p.modelA.pointKind))||0,
  comparableObservedB:eligibleCoverage.get(scopeKey(p.modelB.modelKey,p.provider,p.horizon,p.modelB.pointKind))||0,
  maeA:round(p.sumA/p.n),maeB:round(p.sumB/p.n),deltaMaeAminusB:round((p.sumA-p.sumB)/p.n),lowerErrorCountA:p.winsA,ties:p.ties,
  status:'paired-descriptive-only',profitComparison:null,independenceCertified:false})),limitedGroups:limited,excludedObserved,labelConflictGroups,meaning:'仅比较完全相同输入、标的、来源、日期、周期及原始未冲突结果引用；保留但不竞争已修订记录，不作收益排名'};
}
// Descriptive price statistics are not training labels. Compare both model and
// baseline on the exact same observed rows, using unrounded errors for decisions.
function feedbackComparison(rows,baselineKey){
 const paired=rows.filter(r=>finite(r.absoluteError)&&finite(r[baselineKey]));
 const modelMae=mean(paired.map(r=>r.absoluteError)),baselineMae=mean(paired.map(r=>r[baselineKey]));
 const delta=paired.length?modelMae-baselineMae:null;
 const tolerance=paired.length?1e-8*Math.max(1,modelMae,baselineMae):null;
 return {samples:paired.length,modelMae:round(modelMae),baselineMae:round(baselineMae),deltaMae:round(delta),
  result:delta===null?'unknown':Math.abs(delta)<=tolerance?'tie':delta<0?'better':'worse'};
}
function feedbackReview(group,windows,restricted){
 const n=group.values.length,blockers=[];
 const naiveComparison=feedbackComparison(group.values,'naiveError'),driftComparison=feedbackComparison(group.values,'driftError');
 const revisedOrConflictingOutcomes=group.values.filter(r=>r.outcomeConflictSeen||r.revisedOutcome||r.latestCorporateActionEvidence!==r.corporateActionEvidence).length;
 const targetCorporateActionUnclear=group.values.filter(r=>r.corporateActionEvidence!=='declared-no-action'||r.latestCorporateActionEvidence!=='declared-no-action').length;
 if(restricted)blockers.push('restricted-query-scope');
 if(n<30||windows<10||group.symbols.size<5)blockers.push('insufficient-sample-coverage');
 if(!group.dueUnique||n!==group.dueUnique||group.invalid)blockers.push('incomplete-due-outcomes');
 if(revisedOrConflictingOutcomes)blockers.push('revised-or-conflicting-outcomes');
 if(targetCorporateActionUnclear)blockers.push('target-corporate-action-not-clear');
 if(!group.model.weightsHash||!group.model.trainingCutoff)blockers.push('missing-model-declarations');
 if(naiveComparison.samples!==n||naiveComparison.result!=='better')blockers.push('naive-baseline-not-beaten');
 if(!n||driftComparison.samples!==n)blockers.push('incomplete-drift-comparison');
 if(driftComparison.result!=='better')blockers.push('drift-baseline-not-beaten');
 return {status:blockers.length?'blocked':'manual-review-only',blockers,naiveComparison,driftComparison,
  revisedOrConflictingOutcomes,targetCorporateActionUnclear,trainingProvenanceVerified:false,corporateActionIntervalVerified:false,
  trainingEligible:false,autoPromotion:false,productionWeightsChanged:false};
}
const corporateActionState=row=>row?.bar.corporateAction===false?'declared-no-action':row?.bar.corporateAction===true?'action-observed':'unknown';
function summarizeIntervalEvidence(group){
 const supplied=group.quantileLevels.length>=2,intervals=group.values.filter(r=>typeof r.covered==='boolean');
 const expected=supplied?group.dueUnique:0,covered=intervals.filter(r=>r.covered).length;
 const nominal=supplied?100*(group.quantileLevels.at(-1)-group.quantileLevels[0]):null;
 const widths=intervals.map(r=>r.intervalWidthPctOfOrigin).filter(finite);
 return {status:!supplied?'not-provided':!expected?'not-yet-due':!intervals.length?'missing-mature-outcomes':intervals.length===expected?'complete-descriptive':'partial-descriptive',
  expectedDueIntervals:expected,observedIntervals:intervals.length,unknownDueIntervals:Math.max(0,expected-intervals.length),coveredIntervals:covered,
  outcomeCoveragePct:expected?round(100*intervals.length/expected):null,conditionalCoveragePct:intervals.length?round(100*covered/intervals.length):null,
  nominalCoveragePct:round(nominal),meanWidthPctOfOrigin:widths.length===intervals.length&&widths.length?round(mean(widths)):null,
  fullDueCoverageBoundsPct:expected?[round(100*covered/expected),round(100*(covered+Math.max(0,expected-intervals.length))/expected)]:null,
  comparableOnAllDue:expected>0&&intervals.length===expected,independentlyCalibrated:false,canTrain:false,canTrade:false,
  note:'同一已封存分位数口径；未知到期标签不算失败也不算成功；覆盖与相对初始价格的宽度并列，非收益区间或获利概率'};
}
function projectHorizonContexts(rows){
 const forecasts=new Map();
 for(const r of rows){
  if(!forecasts.has(r.id))forecasts.set(r.id,[]);
  forecasts.get(r.id).push(r);
 }
 const contexts=[...forecasts.entries()].reverse().slice(0,20).map(([forecastId,group])=>{
  const first=group[0],horizons=group.slice().sort((a,b)=>a.horizon-b.horizon).map(r=>{
   const baseline=typeof r.originClose==='number'&&Number.isFinite(r.originClose)&&r.originClose>0?r.originClose:null;
   const comparable=baseline!==null&&!['repeated-origin','input-unavailable'].includes(r.status)&&typeof r.point==='number'&&Number.isFinite(r.point);
   const direction=comparable?(r.point>baseline?'up':r.point<baseline?'down':'flat'):'unknown';
   const observed=comparable&&r.status==='observed-unverified'&&!r.outcomeConflictSeen&&!r.revisedOutcome&&typeof r.actual==='number'&&Number.isFinite(r.actual);
   const actualDirection=observed?(r.actual>baseline?'up':r.actual<baseline?'down':'flat'):null;
   return {horizon:r.horizon,targetDate:r.targetDate,baseline,point:r.point,pointDirection:direction,observationStatus:r.status,
    actualDirection,directionMatched:actualDirection===null?null:direction===actualDirection,
    inputFingerprint:r.inputFingerprint,outcomeRunId:observed?r.outcomeRunId??null:null,
    verification:'目标交易日同证券、同来源未复权收盘观察；缺失、修订或冲突时不确认方向'};
  });
  const directions=new Set(horizons.map(h=>h.pointDirection));
  return {forecastId,runId:first.runId,symbol:first.symbol,provider:first.provider,modelKey:first.modelKey,originDate:first.originDate,horizons,
   mixedDirections:directions.has('up')&&directions.has('down')?true:directions.has('unknown')||horizons.length<2?null:false,
   researchOnly:true,canTrade:false,note:'不同期限可以方向相反；不合并为交易票数或相互否定'};
 });
 return {total:forecasts.size,rows:contexts,limit:20,omitted:Math.max(0,forecasts.size-20),researchOnly:true,canTrade:false};
}
function evaluateForecasts(forecasts,events,{asOf=Date.now(),symbol,runId,offset=0,limit=20,evidenceIds}={}){
 if(!stamp(asOf)||asOf>Date.now()||!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>100)fail('REQUEST');
 if(evidenceIds!==undefined&&(!Array.isArray(evidenceIds)||!evidenceIds.length||evidenceIds.length>20||evidenceIds.some(id=>!sha(id))))fail('REQUEST');
 const observed=observations(events,asOf),rows=[],groups=new Map(),dedup=new Set(),scopeRecords=[];
 for(const event of forecasts.filter(e=>e.kind==='analysis'&&e.recordedAt<=asOf).sort((a,b)=>a.recordedAt-b.recordedAt||a.sequence-b.sequence)){
  const d=event.data;validateArchive(event);
  const model=modelIdentity(d.model),modelKey=S.digest(model);
  const origin=events.find(e=>e.hash===d.runId),input=boundInput(d,event,origin);
  const scoped=(!symbol||d.symbol===symbol)&&(!runId||d.runId===runId);
  const scopeRecord=scoped?{inputFingerprint:d.inputFingerprint,modelKey,symbol:d.symbol,provider:d.provider,originDate:d.originDate,latencyMs:d.model.latencyMs,peakMemoryMb:d.model.peakMemoryMb,
   targets:HORIZONS.filter(h=>d.tradeDates[d.tradeDates.indexOf(d.originDate)+h]).map(h=>({horizon:h,targetDate:d.tradeDates[d.tradeDates.indexOf(d.originDate)+h]})),rows:[]}:null;
  if(scopeRecord)scopeRecords.push(scopeRecord);
  for(const f of d.forecasts){
   const key=[modelKey,d.provider,f.horizon,f.pointKind,JSON.stringify(f.quantiles.map(q=>q.level))].join('|');
   const selected=(!symbol||d.symbol===symbol)&&(!runId||d.runId===runId);
   if(!selected){const unique=[modelKey,d.symbol,d.provider,d.originDate,f.horizon].join('|');dedup.add(unique);continue;}
   if(!groups.has(key))groups.set(key,{key,model:d.model,provider:d.provider,horizon:f.horizon,pointKind:f.pointKind,quantileLevels:f.quantiles.map(q=>q.level),total:0,pending:0,missing:0,invalid:0,repeated:0,dueUnique:0,invalidDue:0,values:[],days:new Set(),symbols:new Set(),windows:[]});
   const group=groups.get(key);group.total++;
   const row={id:event.hash,runId:d.runId,inputFingerprint:d.inputFingerprint,symbol:d.symbol,provider:d.provider,modelKey,model,modelId:d.model.id,revision:d.model.revision,
    horizon:f.horizon,originDate:d.originDate,targetDate:f.targetDate,recordedAt:event.recordedAt,originClose:input?input.bars.at(-1).close:null,point:f.point,pointKind:f.pointKind,quantiles:f.quantiles,status:'pending',actual:null,absoluteError:null,naiveError:null,driftError:null,pinballLoss:null,covered:null,resourceDeclaration:{latencyMs:d.model.latencyMs??null,peakMemoryMb:d.model.peakMemoryMb??null}};
   if(scopeRecord)scopeRecord.rows.push(row);
   const unique=[modelKey,d.symbol,d.provider,d.originDate,f.horizon].join('|');
   if(dedup.has(unique)){row.status='repeated-origin';group.repeated++;rows.push(row);continue;}dedup.add(unique);
   const due=asOf>=close(f.targetDate);if(due)group.dueUnique++;
   if(!input){row.status='input-unavailable';group.invalid++;if(due)group.invalidDue++;rows.push(row);continue;}
   if(asOf<close(f.targetDate)){group.pending++;rows.push(row);continue;}
   const observationKey=[d.symbol,d.provider,d.priceBasis,f.targetDate].join('|'),actual=observed.first.get(observationKey),newer=observed.latest.get(observationKey);
   if(!actual){row.status='missing-outcome';group.missing++;rows.push(row);continue;}
   if(actual.recordedAt<event.recordedAt||actual.reason){
    Object.assign(row,{status:'unusable-outcome',outcomeReason:actual.recordedAt<event.recordedAt?'outcome-before-forecast-receipt':actual.reason,
     outcomeRunId:actual.runId,outcomeKnownAt:stamp(actual.bar.knownAt)&&actual.bar.knownAt<=asOf?actual.bar.knownAt:null,
     latestOutcomeStatus:newer?.reason?'unusable':'observed-unverified',latestObservedClose:newer&&!newer.reason?newer.bar.close:null});
    group.invalid++;group.invalidDue++;rows.push(row);continue;
   }
   const value=actual.bar.close,error=Math.abs(value-f.point),naive=Math.abs(value-d.lastClose);
   const tail=input.bars.slice(-21),dates=d.tradeDates,indices=tail.map(b=>dates.indexOf(b.date));
   let drift=null;if(tail.length>=2&&indices.every((x,i)=>x>=0&&(!i||x===indices[i-1]+1))){const predicted=d.lastClose*Math.exp(Math.log(d.lastClose/tail[0].close)/(tail.length-1)*f.horizon);if(price(predicted))drift=Math.abs(value-predicted);}
   const losses=f.quantiles.map(q=>{const residual=value-q.value;return Math.max(q.level*residual,(q.level-1)*residual);});
   const bounds=f.quantiles.length>=2?[f.quantiles[0],f.quantiles.at(-1)]:null;
   Object.assign(row,{status:'observed-unverified',actual:value,absoluteError:error,naiveError:naive,driftError:drift,pinballLoss:mean(losses),
    covered:bounds?value>=bounds[0].value&&value<=bounds[1].value:null,nominalCoveragePct:bounds?100*(bounds[1].level-bounds[0].level):null,
    intervalWidth:bounds?round(bounds[1].value-bounds[0].value):null,
    intervalWidthPctOfOrigin:bounds&&price(d.lastClose)&&d.lastClose>0?round(100*(bounds[1].value-bounds[0].value)/d.lastClose):null,outcomeRunId:actual.runId,outcomeKnownAt:actual.bar.knownAt,
    revisedOutcome:newer?.bar.close!==value||!!newer?.reason,latestOutcomeStatus:newer?.reason?'unusable':'observed-unverified',latestObservedClose:newer&&!newer.reason?newer.bar.close:null,corporateActionEvidence:corporateActionState(actual),latestCorporateActionEvidence:corporateActionState(newer),outcomeConflictSeen:observed.conflicts.has(observationKey)});
   group.values.push(row);group.days.add(d.originDate);group.symbols.add(d.symbol);group.windows.push({from:d.originDate,to:f.targetDate});rows.push(row);
  }
 }
 const summaries=[...groups.values()].map(g=>{let end='',windows=0;for(const w of g.windows.sort((a,b)=>a.to.localeCompare(b.to)))if(w.from>end){windows++;end=w.to;}
  const n=g.values.length,intervals=g.values.filter(r=>r.covered!==null),drift=g.values.map(r=>r.driftError).filter(finite),pinball=g.values.map(r=>r.pinballLoss).filter(finite),baseline=mean(g.values.map(r=>r.naiveError)),mae=mean(g.values.map(r=>r.absoluteError));
  const resourceRows=g.values.filter(r=>[r.resourceDeclaration.latencyMs,r.resourceDeclaration.peakMemoryMb].every(x=>finite(x)&&x>0));
  const resourceEvidence={samples:resourceRows.length,maxLatencyMs:resourceRows.length?Math.max(...resourceRows.map(r=>r.resourceDeclaration.latencyMs)):null,maxPeakMemoryMb:resourceRows.length?Math.max(...resourceRows.map(r=>r.resourceDeclaration.peakMemoryMb)):null,firstForecastRecordedAt:n?Math.min(...g.values.map(r=>r.recordedAt)):null,lastForecastRecordedAt:n?Math.max(...g.values.map(r=>r.recordedAt)):null,independentlyVerified:false};
  return {model:g.model,provider:g.provider,horizon:g.horizon,pointKind:g.pointKind,quantileLevels:g.quantileLevels,total:g.total,matured:n,pending:g.pending,missing:g.missing,invalid:g.invalid,repeated:g.repeated,foundationWindows:compareFoundationWindows(g.values),resourceEvidence,
   expectedUnique:g.total-g.repeated,dueUnique:g.dueUnique,notYetDueUnique:g.total-g.repeated-g.dueUnique,invalidDue:g.invalidDue,
   dueOutcomeCoverage:g.dueUnique?round(n/g.dueUnique):null,completeDueOutcomeEvidence:g.dueUnique>0&&n===g.dueUnique,
   signalDays:g.days.size,symbols:g.symbols.size,nonOverlappingWindows:windows,mae:round(mae),naiveMae:round(baseline),driftMae:round(mean(drift)),driftSamples:drift.length,
   relativeMae:baseline>0?round(mae/baseline):null,pinballLoss:round(mean(pinball)),pinballSamples:pinball.length,intervalSamples:intervals.length,
   intervalCoveragePct:intervals.length?round(100*intervals.filter(r=>r.covered).length/intervals.length):null,nominalCoveragePct:intervals[0]?.nominalCoveragePct??null,
   meanIntervalWidth:round(mean(intervals.map(r=>r.intervalWidth))),intervalEvidence:summarizeIntervalEvidence(g),
   revisedOutcomes:g.values.filter(r=>r.revisedOutcome).length,status:n>=30&&windows>=10&&g.symbols.size>=5?'descriptive-only':'insufficient-independent-samples',
   trainingCoverage:g.model.trainingCutoff?'declared-not-verified':'unknown',costReportsVerified:false,feedbackReview:feedbackReview(g,windows,!!(symbol||runId))};});
 const selected=rows.filter(r=>(!symbol||r.symbol===symbol)&&(!runId||r.runId===runId)&&(!evidenceIds||evidenceIds.includes(r.id)));
 return {schemaVersion:1,mode:'frozen-model-forward-evaluation',evaluationVersion:VERSION,status:'available',groups:summaries.slice(offset,offset+limit),groupTotal:summaries.length,
  rows:selected.slice().reverse().slice(offset,offset+limit),total:selected.length,offset,limit,
  forwardScope:forwardScopeReport(scopeRecords,asOf),multiHorizonComparison:horizonPairs(scopeRecords),
  problemResearch:require('./research-problem-intake').reviewProblemConsumers(rows,forecasts,events,asOf),
  scope:{symbol:symbol||null,runId:runId||null},pairs:pairedComparisons(selected),horizonContexts:projectHorizonContexts(selected),inputComparison:'各模型覆盖范围可能不同；不能据原始MAE跨范围排名',
  limitations:['这里只评价未复权收盘价预测误差，不是可成交收益或获利概率','导入版本、权重/训练截止期及耗时均未由本系统核验；不执行上传代码或调模型API',
   '首次到达的闭合行情用于首次评价；后续修订单列，不改写首次值','同股同日同版本重复预测不增加样本；重叠窗口非独立证据'],...S.FLAGS};
}
function evaluationView(workspace,events,query){
 try{return evaluateForecasts(S.readEvents(rootFor(workspace),{asOf:query.asOf}),events,query);}catch{return {mode:'frozen-model-forward-evaluation',status:'unavailable',groups:[],rows:[],total:0,reason:errors.ARCHIVE,...S.FLAGS};}
}
module.exports={VERSION,rootFor,prepareInput,outputTemplate,validatePrediction,freezeForecast,evaluateForecasts,evaluationView,summarizeIntervalEvidence,projectHorizonContexts};
