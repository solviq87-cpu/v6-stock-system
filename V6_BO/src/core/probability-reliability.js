'use strict';
// Research diagnostics only. A sealed export is not independent source attestation.
const {createHash}=require('node:crypto');
const {isProxy}=require('node:util').types;
const {createTradingCalendar}=require('./trading-calendar');
const TARGETS=Object.freeze({ztToday:'当日收盘封板',ztNext:'下一交易日收盘封板',upNext:'下一交易日收盘涨幅大于零',up3Next:'下一交易日最高涨幅达到3%',netProfitAfterFill:'实际模拟成交后净盈利'});
const POLICY=Object.freeze({minSamples:100,minDays:20,minClass:10,minBin:20,minBinDays:5,bins:10});
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const ms=x=>Number.isSafeInteger(x)&&x>0&&x<=253402271999999; // four-digit China date
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const str=x=>typeof x==='string'&&x.trim().length>0&&x.length<=256;
const prob=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1;
const day=x=>new Date(x+28800000).toISOString().slice(0,10);
const close=d=>Date.parse(d+'T15:00:00+08:00');
// Only explicit own data fields can supply evidence. Copy without invoking getters.
function record(x){
 if(!x||typeof x!=='object'||isProxy(x)||![Object.prototype,null].includes(Object.getPrototypeOf(x)))return null;
 const out=Object.create(null);
 for(const k of Reflect.ownKeys(x)){
  const d=Object.getOwnPropertyDescriptor(x,k);
  if(typeof k!=='string'||k==='toJSON'||!d.enumerable||!Object.hasOwn(d,'value'))return null;
  out[k]=d.value;
 }
 return out;
}
// Explicit source withdrawal or conflict is not a standard mature label or
// a current market regime. Missing legacy flags remain compatible; affirmative
// or ambiguous veto declarations fail closed without inventing a zero outcome.
const adverseFlags=['retracted','withdrawn','sourceConflict','conflict','revoked','invalidated','superseded','expired'];
const adverseEvidence=x=>adverseFlags.some(k=>Object.hasOwn(x,k)&&x[k]!==false)||
 adverseFlags.some(k=>Object.hasOwn(x,k+'At')&&x[k+'At']!=null)||
 ['status','evidenceStatus','sourceStatus','freshness','quoteStatus'].some(k=>typeof x[k]==='string'&&
  /^(?:retracted|withdrawn|revoked|invalidated|superseded|expired|conflict(?:ing)?|stale)$/i.test(x[k].trim()));
const sourceFor=(x,scope)=>!!x&&x.scope===scope&&str(x.source)&&(scope==='test'||(scope==='formal'&&!adverseEvidence(x)&&
 ['synthetic','mock','testSample','isTest','demo','simulated','blackSwan','extreme','extremeMarket'].every(k=>!Object.hasOwn(x,k)||x[k]===false)&&
 !['test','demo','synthetic','fixture'].includes(x.sampleSet)&&['repeatable','replicable'].every(k=>!Object.hasOwn(x,k)||x[k]===true)&&
 !['教学样本','演示样本','黑天鹅','不可复制极端行情'].includes(x.quality)&&!/(?:fixture|synthetic|mock|demo|test)/i.test(x.source)));
const probabilityKind=x=>['kind','valueKind','probKind'].every(k=>!Object.hasOwn(x,k)||x[k]==='model-estimate');
const assert=(ok,message)=>{if(!ok)throw Error(message);};
function verify(sealed){const copy=record(sealed);assert(copy,'证据必须是显式数据记录');const {fingerprint,...body}=copy;assert(hex(fingerprint)&&hash(body)===fingerprint,'证据指纹不一致');return body;}
function seal(body){return {...body,fingerprint:hash(body)};}
function register(plan,{now=Date.now()}={}){
 plan=record(plan);
 const {target,modelVersion,modelFingerprint,trainingEndedAt,calibrationStartAt,validationStartAt,validationEndAt,horizonTradingDays,scope,source}=plan||{};
 assert(sourceFor(plan,scope)&&Object.hasOwn(TARGETS,target)&&str(modelVersion)&&hex(modelFingerprint)&&[now,trainingEndedAt,calibrationStartAt,validationStartAt,validationEndAt].every(ms)&&trainingEndedAt<=now&&now<=calibrationStartAt&&calibrationStartAt<validationStartAt&&validationStartAt<validationEndAt,'研究登记无效或时间分隔不成立');
 assert(Number.isSafeInteger(horizonTradingDays)&&(target==='ztToday'?horizonTradingDays===0:target==='netProfitAfterFill'?horizonTradingDays>=1&&horizonTradingDays<=20:horizonTradingDays===1),'目标与标签窗口不匹配');
 return seal({schemaVersion:1,target,modelVersion,modelFingerprint,trainingEndedAt,calibrationStartAt,validationStartAt,validationEndAt,horizonTradingDays,scope,source,registeredAt:now});
}
function verifiedPlan(plan){const p=verify(plan);assert(p.schemaVersion===1,'研究登记版本无效');assert(register(p,{now:p.registeredAt}).fingerprint===plan.fingerprint,'研究登记合同不一致');return p;}
function targetDay(calendar,signalDay,horizon){assert(calendar.isOpen(signalDay),'预测不在交易日');let d=signalDay;for(let i=0;i<horizon;i++){d=calendar.next(d);assert(d,'标签窗口超出日历');}return d;}
// Existing observed-market-regime labels; never infer neutral from absent input.
const REGIMES=Object.freeze(['risk_on','risk_off','trend','mean_reversion','neutral']);
function freezeRegimeEvidence(value,predictedAt,signalDay,scope){
 if(value===undefined||value===null)return null;
 value=record(value);
 // A formal forecast cannot borrow a fixture or disputed regime label.
 assert(value&&sourceFor({...value,scope},scope)&&
  !adverseEvidence(value)&&
  REGIMES.includes(value.regime)&&
  str(value.source)&&str(value.version)&&hex(value.fingerprint)&&ms(value.knownAt)&&
  value.knownAt<=predictedAt&&value.date===signalDay&&day(value.knownAt)===signalDay&&value.usable===true,
  '行情分类证据缺失、时点越界或版本无效');
 return {regime:value.regime,source:value.source,version:value.version,fingerprint:value.fingerprint,
  knownAt:value.knownAt,date:value.date,usable:true};
}
function freezePrediction(plan,input,calendarData,{now=Date.now()}={}){
 return freezeWithCalendar(plan,verifiedPlan(plan),input,createTradingCalendar(calendarData),now);
}
function freezeWithCalendar(plan,p,input,calendar,now){
 const x=record(input);
 assert(sourceFor(x,p.scope)&&probabilityKind(x)&&str(x.id)&&typeof x.code==='string'&&/^\d{6}$/.test(x.code)&&hex(x.sourceFingerprint)&&prob(x.value)&&ms(x.predictedAt)&&ms(x.observedAt)&&ms(now)&&x.observedAt<=x.predictedAt&&x.predictedAt<=now&&now-x.predictedAt<=60000&&x.predictedAt>=p.calibrationStartAt&&now<p.validationEndAt,'预测证据无效或存在未来输入');
 assert(x.modelVersion===p.modelVersion&&x.modelFingerprint===p.modelFingerprint&&x.target===p.target,'模型或事件目标不匹配');
 const d=day(x.predictedAt),end=targetDay(calendar,d,p.horizonTradingDays);
 // Match the existing journal boundary for direct core and CLI callers.
 assert(close(end)<=p.validationEndAt,'标签成熟窗口超出预登记结束时间');
 const phase=x.predictedAt<p.validationStartAt?'calibration':'validation';
 const regimeEvidence=freezeRegimeEvidence(x.regimeEvidence,x.predictedAt,d,p.scope);
 assert(now<close(end)&&(phase!=='calibration'||now<p.validationStartAt),'不能在标签成熟或下一阶段后补冻结');
 return seal({schemaVersion:1,planFingerprint:plan.fingerprint,id:x.id,code:x.code,scope:x.scope,source:x.source,sourceFingerprint:x.sourceFingerprint,target:x.target,modelVersion:x.modelVersion,modelFingerprint:x.modelFingerprint,value:x.value,predictedAt:x.predictedAt,observedAt:x.observedAt,frozenAt:now,signalDay:d,targetDay:end,calendarFingerprint:calendar.metadata.sha256,phase,...(regimeEvidence?{regimeEvidence}:{})});
}
const bin=x=>Math.min(POLICY.bins-1,Math.floor(x*POLICY.bins));
const average=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
// A closed study's denominator includes frozen forecasts whose labels never arrived.
function frozenHoldoutCoverage(report) {
 if (report?.validationWindowClosed !== true) return null;
 const registered = report.expectedValidation;
 const paired = report.pairedComparison?.expectedValidation;
 if (registered !== undefined && paired !== undefined && registered !== paired) return null;
 const frozen = registered === undefined ? paired : registered;
 const eligible = report.validationRaw?.samples;
 const calibrated = report.validationCalibrated?.samples;
 if (![frozen,eligible,calibrated].every(n => Number.isSafeInteger(n) && n >= 0) || calibrated > eligible || eligible > frozen) return null;
 // Every explicitly recorded paired metric must describe the very same rows.
 // Legacy reports may omit these fields, but contradictions cannot become
 // published calibration coverage or evidence of model improvement.
 const comparison=report.pairedComparison;
 if(comparison&&[comparison.samples,comparison.raw?.samples,comparison.calibrated?.samples,comparison.baseline?.samples]
  .some(n=>n!==undefined&&n!==calibrated))return null;
 return {frozen,eligible,calibrated,eligibleFraction:frozen ? eligible/frozen : null,calibratedFraction:frozen ? calibrated/frozen : null};
}
function enough(rows){const pos=rows.filter(x=>x.y).length;return rows.length>=POLICY.minSamples&&new Set(rows.map(x=>x.signalDay)).size>=POLICY.minDays&&pos>=POLICY.minClass&&rows.length-pos>=POLICY.minClass;}
// A matching opaque prediction ID is not permission to override its identity.
// Legacy labels may omit these additive declarations, but cannot contradict them.
function labelIdentityValid(y,f,p){
 const expected={code:f.code,symbol:f.code,signalDay:f.signalDay,predictedAt:f.predictedAt,
  modelVersion:f.modelVersion,modelFingerprint:f.modelFingerprint,planFingerprint:f.planFingerprint,
  calendarFingerprint:f.calendarFingerprint,horizonTradingDays:p.horizonTradingDays};
 return Object.entries(expected).every(([k,v])=>!Object.hasOwn(y,k)||y[k]===v);
}
function labelClockValid(y,f,now){
 const end=close(f.targetDay);
 if(!ms(y.availableAt)||y.availableAt<end||y.availableAt>now)return false;
 // A late study receipt cannot repair an immature original source receipt.
 if(Object.hasOwn(y,'sourceAvailableAt')&&(!ms(y.sourceAvailableAt)||y.sourceAvailableAt<end||y.sourceAvailableAt>y.availableAt))return false;
 return true;
}
// Fixed descriptive thresholds, never selected from the holdout.
const ratio=(n,d)=>d?n/d:null;
// Noninterpolated average precision. Each distinct forecast value contributes
// one precision-recall step, so the order of equally scored names is irrelevant.
function averagePrecision(rows,positives){
 if(!positives)return null;
 const counts=new Map();
 for(const {p,y} of rows){
  let bin=counts.get(p);
  if(!bin){bin={rows:0,positives:0};counts.set(p,bin);}
  bin.rows++;bin.positives+=y;
 }
 let seen=0,hits=0,weightedPrecision=0;
 for(const score of [...counts.keys()].sort((a,b)=>b-a)){
  const bin=counts.get(score);
  seen+=bin.rows;hits+=bin.positives;
  weightedPrecision+=bin.positives*(hits/seen);
 }
 return weightedPrecision/positives;
}
function classification(rows){
 let tp=0,tn=0,fp=0,fn=0,highConfidenceSamples=0,highConfidenceErrors=0;
 for(const r of rows){
  const positive=r.p>=.5;
  if(positive){if(r.y===1)tp++;else fp++;}else{if(r.y===1)fn++;else tn++;}
  if(r.p>=.8||r.p<=.2){highConfidenceSamples++;if(positive!==(r.y===1))highConfidenceErrors++;}
 }
 const recall=ratio(tp,tp+fn),specificity=ratio(tn,tn+fp);
 return {threshold:.5,highConfidenceThreshold:.8,truePositive:tp,trueNegative:tn,falsePositive:fp,falseNegative:fn,
  positiveSamples:tp+fn,baseEventRate:ratio(tp+fn,rows.length),averagePrecision:averagePrecision(rows,tp+fn),
  accuracy:ratio(tp+tn,rows.length),precision:ratio(tp,tp+fp),recall,specificity,
  balancedAccuracy:recall===null||specificity===null?null:(recall+specificity)/2,
  highConfidenceSamples,highConfidenceErrors,highConfidenceErrorRate:ratio(highConfidenceErrors,highConfidenceSamples)};
}
function calibrationBins(rows){
 const bins=Array.from({length:POLICY.bins},()=>({samples:0,positives:0,days:new Set()}));
 for(const row of rows){
  const b=bins[bin(row.p)];
  b.samples++;b.positives+=row.y;b.days.add(row.signalDay);
 }
 return bins;
}
function eligibleBin(b){return b.samples>=POLICY.minBin&&b.days.size>=POLICY.minBinDays;}
function binEvidence(bins){
 return bins.map((b,i)=>({lower:i/POLICY.bins,upper:(i+1)/POLICY.bins,samples:b.samples,signalDays:b.days.size,eligible:eligibleBin(b)}));
}
function frequencyPoint(bucket,i){
 const byDay=new Map();
 let positives=0,predicted=0;
 for(const r of bucket){
  const d=byDay.get(r.signalDay)??{samples:0,positives:0};
  d.samples++;d.positives+=r.y;byDay.set(r.signalDay,d);
  positives+=r.y;predicted+=r.p;
 }
 const n=bucket.length;
 // Removing an entire signal day preserves cross-sectional dependence within
 // that day. This range is a sensitivity diagnostic of the realized frequency.
 let min=1,max=0;
 if(byDay.size>1)for(const d of byDay.values()){
  const rate=(positives-d.positives)/(n-d.samples);
  min=Math.min(min,rate);max=Math.max(max,rate);
 }
 return {lower:i/POLICY.bins,upper:(i+1)/POLICY.bins,samples:n,positives,days:byDay.size,
  meanPrediction:ratio(predicted,n),observedFrequency:ratio(positives,n),
  observedFrequencyLeaveOneSignalDayOutRange:byDay.size>1?[min,max]:null};
}
function metrics(rows){
 if(!rows.length)return {samples:0,days:0,brier:null,logLoss:null,ece:null,curve:[],dayLeaveOneOutBrierRange:null,classification:classification(rows)};
 const buckets=Array.from({length:POLICY.bins},()=>[]);for(const r of rows)buckets[bin(r.p)].push(r);
 const curve=buckets.map(frequencyPoint);
 const losses=rows.map(r=>(r.p-r.y)**2),total=losses.reduce((a,b)=>a+b,0),groups=new Map();
 rows.forEach((r,i)=>{const g=groups.get(r.signalDay)||{n:0,loss:0};g.n++;g.loss+=losses[i];groups.set(r.signalDay,g);});
 const loo=[...groups.values()].filter(g=>g.n<rows.length).map(g=>(total-g.loss)/(rows.length-g.n));
 return {samples:rows.length,days:groups.size,brier:total/rows.length,logLoss:average(rows.map(r=>-Math.log(Math.max(1e-15,r.y?r.p:1-r.p)))),ece:curve.reduce((s,b)=>s+(b.samples?b.samples*Math.abs(b.meanPrediction-b.observedFrequency):0),0)/rows.length,curve,dayLeaveOneOutBrierRange:loo.length?[Math.min(...loo),Math.max(...loo)]:null,classification:classification(rows)};
}
// Leave out each signal day on the SAME paired rows, not independently chosen
// best/worst raw and calibrated samples. This is sensitivity, not a confidence interval.
function pairedDayRange(raw,calibrated){
 const groups=new Map();let total=0;
 raw.forEach((r,i)=>{const delta=(calibrated[i].p-r.y)**2-(r.p-r.y)**2;
  const g=groups.get(r.signalDay)||{n:0,delta:0};g.n++;g.delta+=delta;total+=delta;groups.set(r.signalDay,g);});
 const loo=[...groups.values()].filter(g=>g.n<raw.length).map(g=>(total-g.delta)/(raw.length-g.n));
 return loo.length?[Math.min(...loo),Math.max(...loo)]:null;
}
// F36.1/F36.3. Fixed, versioned cohorts are independently fitted on the
// calibration window only. The original one-time trial still owns the result.
function summarizeRegimeReliability(frozen,rows,p,windowClosed){
 const key=e=>e?JSON.stringify([e.regime,e.source,e.version]):null;
 const cohorts=new Map();
 let unknownValidation=0;
 for(const f of frozen){
  const k=key(f.regimeEvidence);
  if(!k){if(f.phase==='validation')unknownValidation++;continue;}
  if(!cohorts.has(k))cohorts.set(k,{key:k,regime:f.regimeEvidence.regime,source:f.regimeEvidence.source,version:f.regimeEvidence.version,
   expectedCalibration:0,expectedValidation:0,fit:[],holdout:[]});
  const c=cohorts.get(k);
  if(f.phase==='validation')c.expectedValidation++;
  else if(close(f.targetDay)<p.validationStartAt)c.expectedCalibration++;
 }
 const base={status:!windowClosed?'withheld-until-window-close':'descriptive-unverified',unknownValidation,
  frozenValidation:frozen.filter(f=>f.phase==='validation').length,cohorts:[],canTrade:false,canApprove:false,
  automaticCalibrationUpdated:false,independentCalibrationCertified:false};
 if(cohorts.size>20)return {...base,status:'unknown',reason:'REGIME_VERSION_COHORT_LIMIT'};
 if(!windowClosed)return base;
 for(const r of rows.calibration)if(r.regimeKey&&cohorts.has(r.regimeKey))cohorts.get(r.regimeKey).fit.push(r);
 for(const r of rows.validation)if(r.regimeKey&&cohorts.has(r.regimeKey))cohorts.get(r.regimeKey).holdout.push(r);
 const output=[];
 for(const {key:k,regime,source,version,expectedCalibration,expectedValidation,fit,holdout} of cohorts.values()){
  const enoughEvidence=enough(fit)&&enough(holdout),bins=calibrationBins(fit);
  const paired=enoughEvidence?holdout.filter(r=>eligibleBin(bins[bin(r.p)])):[];
  const fitBase=average(fit.map(r=>r.y)),observed=average(holdout.map(r=>r.y));
  const raw=metrics(paired),calibrated=metrics(paired.map(r=>({...r,p:bins[bin(r.p)].positives/bins[bin(r.p)].samples})));
  const constant=metrics(paired.map(r=>({...r,p:fitBase})));
  const complete=paired.length>0&&fit.length===expectedCalibration&&holdout.length===expectedValidation&&paired.length===expectedValidation;
  output.push({regime,source,version,expectedCalibration,expectedValidation,calibrationSamples:fit.length,eligibleValidation:holdout.length,calibrationBinEvidence:binEvidence(bins),
   pairedSamples:paired.length,coverage:expectedValidation?paired.length/expectedValidation:null,
   status:!paired.length?'insufficient-evidence':complete?'complete-descriptive':'partial-descriptive',
   rawBrier:raw.brier,calibratedBrier:calibrated.brier,constantBrier:constant.brier,
   binDayThresholdApplied:true,calibrationEventRate:fitBase,validationEventRate:observed,eventRateShift:fitBase===null||observed===null?null:observed-fitBase,
   completePairedComparison:complete,canPromote:false});
 }
 output.sort((a,b)=>JSON.stringify([a.regime,a.source,a.version]).localeCompare(JSON.stringify([b.regime,b.source,b.version])));
 return {...base,status:output.length?'descriptive-unverified':'no-regime-evidence',cohorts:output};
}
// These two adapters identify one archived signal or one stock/date label per
// digest. Other sources may legitimately fingerprint a multi-row export.
function conflictingReceiptHashes(records,source){
 const seen=new Set(),ambiguous=new Set();
 for(const r of records){
  if(r.scope!=='formal'||r.source!==source||!hex(r.sourceFingerprint))continue;
  if(seen.has(r.sourceFingerprint))ambiguous.add(r.sourceFingerprint);
  else seen.add(r.sourceFingerprint);
 }
 return ambiguous;
}
function evaluate(plan,predictions,outcomes,calendarData,{now=Date.now()}={}){
 const p=verifiedPlan(plan);assert(ms(now)&&now>=p.registeredAt&&Array.isArray(predictions)&&Array.isArray(outcomes)&&predictions.length<=50000&&outcomes.length<=50000,'研究输入无效');
 const calendar=createTradingCalendar(calendarData),byId=new Map(),keys=new Set(),labels=new Map(),exclusions=Object.create(null),rows={calibration:[],validation:[]};
 const exclude=k=>{exclusions[k]=(exclusions[k]||0)+1;};
 for(const input of predictions){const f=record(input);assert(f,'冻结预测必须是显式数据记录');const x=verify(f);const recreated=freezeWithCalendar(plan,p,x,calendar,x.frozenAt);assert(recreated.fingerprint===f.fingerprint&&x.frozenAt<=now,'冻结预测合同不一致或在未来');const key=x.code+'/'+x.signalDay;assert(!byId.has(x.id)&&!keys.has(key),'重复预测或重复股票日信号');byId.set(x.id,f);keys.add(key);}
 for(const input of outcomes){const y=record(input);assert(y&&byId.has(y.predictionId)&&!labels.has(y.predictionId),'孤立、重复或非显式数据标签');labels.set(y.predictionId,y);}
 const predictionConflicts=conflictingReceiptHashes(byId.values(),'production-signal-journal');
 const outcomeConflicts=conflictingReceiptHashes(labels.values(),'stock-observation-store');
 for(const [id,f] of byId){
  if(f.source==='production-signal-journal'&&predictionConflicts.has(f.sourceFingerprint)){
   exclude('ambiguous-original-signal-receipt');continue;
  }
  const y=labels.get(id);if(!y){exclude('missing-label');continue;}
  if(y.source==='stock-observation-store'&&outcomeConflicts.has(y.sourceFingerprint)){
   exclude('ambiguous-original-outcome-receipt');continue;
  }
  if(!sourceFor(y,p.scope)||!hex(y.sourceFingerprint)||y.predictionFingerprint!==f.fingerprint||y.target!==p.target||y.targetDay!==f.targetDay||typeof y.value!=='boolean'||!labelIdentityValid(y,f,p)||!labelClockValid(y,f,now)){exclude('invalid-or-unmatured-label');continue;}
  // Net profit requires the original ledger adapter. This generic export must not assert it.
  if(p.target==='netProfitAfterFill'){exclude('requires-original-verified-settlement-adapter');continue;}
  if(y.quality!=='standard'){exclude('nonstandard-label');continue;}
  if(f.phase==='calibration'&&y.availableAt>=p.validationStartAt){exclude('purged-overlapping-or-late-calibration-label');continue;}
  const regimeKey=f.regimeEvidence?JSON.stringify([f.regimeEvidence.regime,f.regimeEvidence.source,f.regimeEvidence.version]):null;
  rows[f.phase].push({p:f.value,y:Number(y.value),signalDay:f.signalDay,regimeKey});
 }
 const fit=rows.calibration,holdout=rows.validation,validationWindowClosed=now>=p.validationEndAt;
 const ready=validationWindowClosed&&enough(fit)&&enough(holdout);
 const bins=calibrationBins(fit),calibrationBinEvidence=binEvidence(bins);
 const paired=ready?holdout.filter(r=>eligibleBin(bins[bin(r.p)])):[];
 const calibrated=paired.map(r=>({...r,p:bins[bin(r.p)].positives/bins[bin(r.p)].samples}));
 // Historical base rate is fitted only on calibration labels, never holdout.
 const calibrationBaseRate=average(fit.map(r=>r.y));
 const baseline=paired.map(r=>({...r,p:calibrationBaseRate}));
 const frozen=[...byId.values()],expectedValidation=frozen.filter(f=>f.phase==='validation').length;
 // Structural overlap is determined from the preregistered calendar and
 // target horizon, not from whether a favorable label was supplied later.
 const calibrationFrozen=frozen.filter(f=>f.phase==='calibration');
 const scheduledPurgedCalibration=calibrationFrozen.filter(f=>close(f.targetDay)>=p.validationStartAt).length;
 const expectedCalibration=calibrationFrozen.length-scheduledPurgedCalibration;
 const calibrationCoverage=expectedCalibration?fit.length/expectedCalibration:null;
 const completeCalibrationEvidence=expectedCalibration>0&&fit.length===expectedCalibration;
 const comparable=calibrated.length===holdout.length&&calibrated.length>0&&holdout.length===expectedValidation;
 const pairedRaw=metrics(paired),pairedCalibrated=metrics(calibrated),pairedBaseline=metrics(baseline);
 const complete=ready&&comparable&&completeCalibrationEvidence;
 const pairedLeaveOneOutBrierDeltaRange=pairedDayRange(paired,calibrated);
 const pairedDelta=paired.length?pairedCalibrated.brier-pairedRaw.brier:null;
 const stableImprovement=complete&&pairedLeaveOneOutBrierDeltaRange!==null?pairedLeaveOneOutBrierDeltaRange[1]<-1e-12:null;
 const reviewStatus=!validationWindowClosed?'withheld-until-window-close':!complete?'insufficient-or-incomplete-evidence':pairedDelta>1e-12?'calibration-worsened':pairedDelta< -1e-12?(stableImprovement?'improved-across-day-omissions':'improved-but-day-sensitive'):'no-material-change';
 const pairedComparison={status:!validationWindowClosed?'withheld-until-window-close':!paired.length?'not-evaluated':complete?'complete-descriptive':'partial-descriptive',
  samples:paired.length,expectedValidation,raw:pairedRaw,calibrated:pairedCalibrated,baseline:pairedBaseline,
  baselineBasis:'calibration-window-event-frequency-only',calibrationBaseRate,
  pairedBrierDelta:pairedDelta,
  pairedLeaveOneOutBrierDeltaRange,improvedBrierUnderEachDayOmission:stableImprovement,reviewStatus,
  pairedBaselineBrierDelta:paired.length?pairedCalibrated.brier-pairedBaseline.brier:null,
  improvedBrierOnCompleteHoldout:complete?pairedCalibrated.brier<pairedRaw.brier:null,
  calibrationCertified:false};
 const report = {schemaVersion:1,mode:'probability-reliability-research',diagnosticVersion:'day-supported-bins-v2',scope:p.scope,target:p.target,targetLabel:TARGETS[p.target],modelVersion:p.modelVersion,modelFingerprint:p.modelFingerprint,planFingerprint:plan.fingerprint,asOf:now,policy:POLICY,status:p.scope==='test'?'fixture-only':ready&&comparable&&completeCalibrationEvidence?'descriptive-holdout-evaluated':'insufficient-or-incomplete-evidence',exclusions,expectedValidation,expectedCalibration,scheduledPurgedCalibration,calibrationCoverage,completeCalibrationEvidence,calibrationBinEvidence,calibration:metrics(fit),validationWindowClosed,validationRaw:metrics(validationWindowClosed?holdout:[]),validationCalibrated:pairedCalibrated,pairedComparison,calibratedCoverage:validationWindowClosed&&holdout.length?calibrated.length/holdout.length:null,comparisonOnIdenticalRows:comparable,uncertaintyMethod:'leave-one-signal-day-out sensitivity, not a confidence interval',calibrationCertified:false,canTrade:false,canApprove:false,productionWeightsChanged:false,note:'源端真实性及登记存证独立核验尚需原实例；规则分、频率与模型概率不得混用。'};
 const regimeReliability=summarizeRegimeReliability(frozen,rows,p,validationWindowClosed);
 const observedEventRate=validationWindowClosed?average(holdout.map(r=>r.y)):null;
 const fitPrediction=average(fit.map(r=>r.p));
 const validationPrediction=validationWindowClosed?average(holdout.map(r=>r.p)):null;
 const fitBias=fitPrediction===null?null:fitPrediction-calibrationBaseRate;
 const validationBias=validationPrediction===null?null:validationPrediction-observedEventRate;
 const reliabilityDrift={status:!validationWindowClosed?'withheld-until-window-close':fit.length&&holdout.length?'descriptive-only':'unknown',
  calibrationSamples:fit.length,validationSamples:validationWindowClosed?holdout.length:null,
  calibrationEventRate:calibrationBaseRate,validationEventRate:observedEventRate,
  calibrationMeanPrediction:fitPrediction,validationMeanPrediction:validationPrediction,
  calibrationSignedBias:fitBias,validationSignedBias:validationBias,
  signedBiasShift:fitBias===null||validationBias===null?null:validationBias-fitBias,
  rawBrierShift:report.calibration.brier===null||report.validationRaw.brier===null?null:report.validationRaw.brier-report.calibration.brier,
  completeWindowLabels:validationWindowClosed?completeCalibrationEvidence&&expectedValidation>0&&holdout.length===expectedValidation:null,
  eventRateShift:calibrationBaseRate===null||observedEventRate===null?null:observedEventRate-calibrationBaseRate,
  lateOrOverlappingCalibrationLabels:exclusions['purged-overlapping-or-late-calibration-label']||0,
  invalidOrUnmaturedLabels:exclusions['invalid-or-unmatured-label']||0,
  automaticCalibrationUpdated:false,calibrationCertified:false};
 return {...report,holdoutCoverage:frozenHoldoutCoverage(report),regimeReliability,reliabilityDrift};
}
module.exports={TARGETS,POLICY,register,freezePrediction,evaluate,frozenHoldoutCoverage,summarizeRegimeReliability};
