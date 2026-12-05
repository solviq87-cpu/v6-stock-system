'use strict';
/** Explanatory risk diagnostics for FOUR independently verified strategy systems.
 * Research-only signals and portfolio estimates; do not interpret small samples as alpha. */
const {SYSTEMS}=require('./independent-strategy-attribution');
const crypto=require('node:crypto');
const hashOK=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const countOK=v=>Number.isSafeInteger(v)&&v>=0;
const pctOK=v=>Number.isFinite(v)&&v>=0&&v<=100;
const round=n=>Math.round(n*10000)/10000;
const returnOK=v=>Number.isFinite(v)&&v>=-100;
const validVersion=v=>typeof v==='string'&&v.length>0&&v.length<=256&&v.trim()===v&&!/[\x00-\x1f\x7f]/.test(v);
function evaluatedVersionEvidence(rows){
 const versions=new Set();let unknownVersionRows=0,evaluatedRows=0;
 for(const r of rows){
  // Unknown verdicts may have a placeholder evaluator; they cast no version vote.
  if(r.verdict!=='pass'&&r.verdict!=='fail')continue;
  evaluatedRows++;
  if(validVersion(r.evaluatorVersion))versions.add(r.evaluatorVersion);else unknownVersionRows++;
 }
 return {evaluatorVersions:[...versions].sort(),unknownVersionRows,evaluatedRows};
}
// Common session windows, purged by the two-session label horizon; descriptive only.
function rollingPaperDiagnosis(rows, {sessionDates, splitDate, universeCount, marketQuality}={}) {
 const policy={windowSessions:20,purgeSessions:2,minTradeDays:10,minTrades:20,minEvaluatedCoverage:0.8,negativeChangePp:1};
 const empty={status:'unknown',reason:'insufficient-samples',evidenceScope:'offline-paper-estimate',verifiedDecay:false,canTrade:false,policy,previous:null,recent:null,changePp:null,comparableEvaluatorVersion:null,causalEvidence:{factorDrift:null,marketRegime:null,executionDeviation:null,observedCost:null}};
 const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 if(!Array.isArray(rows)||!Array.isArray(sessionDates)||!validDay(splitDate)||!Number.isSafeInteger(universeCount)||universeCount<1||
  !Number.isSafeInteger(universeCount*policy.windowSessions)||Array.from(sessionDates).some((d,i)=>!validDay(d)||(i>0&&d<=sessionDates[i-1]))||!sessionDates.includes(splitDate))return empty;
 // 研究窗只比较同一策略，不能把不同策略或稀疏日历拼成连续证据。
 if(Array.from(rows).some(row=>!row||typeof row!=='object'||Array.isArray(row)))return {...empty,reason:'invalid-window-record-shape'};
 const declaredSystems=new Set(rows.map(row=>row.system).filter(value=>value!==undefined));
 if(declaredSystems.size>1||[...declaredSystems].some(value=>!SYSTEMS.includes(value))||declaredSystems.size&&rows.some(row=>row.system===undefined))return {...empty,reason:'mixed-or-unverified-strategy-identity'};
 const index=new Map(sessionDates.map((d,i)=>[d,i]));
 const dates=sessionDates.slice(0,-policy.purgeSessions).filter(d=>d>=splitDate);
 if(dates.length<2*policy.windowSessions+policy.purgeSessions)return empty;
 const recentDates=dates.slice(-policy.windowSessions),priorDates=dates.slice(-2*policy.windowSessions-policy.purgeSessions,-policy.windowSessions-policy.purgeSessions);
 const stats=ds=>{
  const dateSet=new Set(ds),items=rows.filter(r=>dateSet.has(r?.signalDate)),byKey=new Map(),bySession=new Map();
  let invalidRows=0,duplicateRows=0,invalidOutcomes=0;
  for(const row of items){
   if(typeof row.symbol!=='string'||!row.symbol.trim()||!['pass','fail','unknown'].includes(row.verdict)||!row.outcome||!['paper-estimate','blocked','not-evaluated'].includes(row.outcome.status)){invalidRows++;continue;}
   const key=JSON.stringify([row.signalDate,row.symbol]),bucket=byKey.get(key)||[];
   bucket.push(row);byKey.set(key,bucket);
  }
  const unique=[];
  for(const bucket of byKey.values()){
   const row=bucket[0];bySession.set(row.signalDate,(bySession.get(row.signalDate)||0)+1);
   // Duplicate evidence cannot inflate coverage, and conflicting copies cannot
   // be silently resolved by choosing the more attractive result.
   if(bucket.length!==1){duplicateRows+=bucket.length;continue;}
   unique.push(row);
  }
  const overfullSessions=[...bySession.values()].filter(n=>n>universeCount).length;
  const done=unique.filter(r=>{
   if(r.outcome?.status!=='paper-estimate')return false;
   const i=index.get(r.signalDate);
   const ok=r.verdict==='pass'&&returnOK(r.outcome.netReturnPct)&&r.outcome.exitDate===sessionDates[i+policy.purgeSessions]&&
    typeof r.outcome.exitDate==='string'&&(r.outcome.entryDate==null||r.outcome.entryDate===sessionDates[i+1]);
   if(!ok)invalidOutcomes++;
   return ok;
  });
  const byDate=new Map();
  for(const row of done){const bucket=byDate.get(row.signalDate)||[];bucket.push(row.outcome.netReturnPct);byDate.set(row.signalDate,bucket);}
  const dailyMeans=[...byDate.values()].map(xs=>xs.reduce((a,b)=>a+b,0)/xs.length);
  const combinedMean=dailyMeans.length?dailyMeans.reduce((a,b)=>a+b,0)/dailyMeans.length:null;
  const arithmeticInvalid=dailyMeans.some(value=>!Number.isFinite(value))||combinedMean!==null&&!Number.isFinite(combinedMean);
  if(arithmeticInvalid)invalidOutcomes++;
  const coverage=unique.filter(r=>r.verdict==='pass'||r.verdict==='fail').length/(ds.length*universeCount);
  return {startDate:ds[0],endDate:ds.at(-1),sessions:ds.length,expectedRows:ds.length*universeCount,evaluatedCoverage:coverage,
   ...evaluatedVersionEvidence(unique),
   invalidRows,duplicateRows,invalidOutcomes,overfullSessions,passedSignals:unique.filter(r=>r.verdict==='pass').length,
   blockedSignals:unique.filter(r=>r.outcome?.status==='blocked').length,estimatedTrades:done.length,tradeDays:dailyMeans.length,
   meanDailySignalReturnPct:arithmeticInvalid?null:combinedMean};
 };
 const previous=stats(priorDates),recent=stats(recentDates);
 const base={...empty,previous,recent};
 if(marketQuality?.reviewReady!==true)return {...base,reason:'data-quality-unverified'};
 if([previous,recent].some(x=>x.invalidRows||x.duplicateRows||x.invalidOutcomes||x.overfullSessions))return {...base,reason:'inconsistent-window-evidence'};
 if([previous,recent].some(x=>x.meanDailySignalReturnPct!==null&&!Number.isFinite(x.meanDailySignalReturnPct)))return {...base,reason:'non-finite-window-return'};
 if([previous,recent].some(x=>x.evaluatedCoverage<policy.minEvaluatedCoverage||x.evaluatedCoverage>1||x.tradeDays<policy.minTradeDays||x.estimatedTrades<policy.minTrades))return base;
 // A change of evaluator is not evidence that the same strategy deteriorated.
 // Preserve the descriptive window figures, but do not compare unlike versions.
 if(previous.unknownVersionRows||recent.unknownVersionRows)return {...base,reason:'evaluator-version-unverified'};
 if(previous.evaluatorVersions.length!==1||recent.evaluatorVersions.length!==1||previous.evaluatorVersions[0]!==recent.evaluatorVersions[0])return {...base,reason:'evaluator-version-not-comparable'};
 const comparableEvaluatorVersion=recent.evaluatorVersions[0];
 const changePp=recent.meanDailySignalReturnPct-previous.meanDailySignalReturnPct;
 if(!Number.isFinite(changePp))return {...base,reason:'non-finite-window-return'};
 return {...base,status:changePp<=-policy.negativeChangePp&&recent.meanDailySignalReturnPct<0?'paper-deterioration-review':'paper-observed-no-threshold-breach',reason:'factor-regime-cost-and-fill-evidence-not-linked',changePp,comparableEvaluatorVersion};
}
// Reconcile the original replay's four-decimal summaries to the complete holdout,
// not only the two selected rolling windows. This proves internal consistency only.
function holdoutIntegrity(rows,out,coverage,replay,sessionDates,universeCount){
 const invalid=reason=>({status:'inconsistent',reason,recordFingerprint:null});
 if(!Array.isArray(sessionDates)||sessionDates[replay.splitDay]!==replay.splitDate||!Number.isSafeInteger(universeCount)||universeCount<1)return invalid('split-or-universe');
 if(Array.from(sessionDates).some((d,i)=>typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d+'T00:00:00Z'))||new Date(d+'T00:00:00Z').toISOString().slice(0,10)!==d||i>0&&d<=sessionDates[i-1]))return invalid('invalid-or-duplicate-calendar');
 const dates=new Map(sessionDates.map((d,i)=>[d,i])),seen=new Set(),byDay=new Map(),returns=[],projection=[];
 let evaluated=0;
 for(const r of rows){
  const i=dates.get(r.signalDate),o=r.outcome;
  if(i===undefined||i<replay.splitDay||typeof r.symbol!=='string'||!r.symbol.trim()||!['pass','fail','unknown'].includes(r.verdict)||!o||typeof o!=='object'||Array.isArray(o)||!['paper-estimate','blocked','not-evaluated'].includes(o.status))return invalid('record-shape-or-date');
  const key=JSON.stringify([r.signalDate,r.symbol]);
  if(seen.has(key))return invalid('duplicate-record');seen.add(key);
  byDay.set(r.signalDate,(byDay.get(r.signalDate)||0)+1);
  if(byDay.get(r.signalDate)>universeCount)return invalid('universe-overflow');
  if(r.verdict!=='unknown')evaluated++;
  if(o.status==='paper-estimate'){
   if(r.verdict!=='pass'||!returnOK(o.netReturnPct)||!sessionDates[i+2]||o.exitDate!==sessionDates[i+2]||o.entryDate!==sessionDates[i+1])return invalid('invalid-paper-outcome');
   returns.push(o.netReturnPct);
  }
  projection.push([r.symbol,r.signalDate,r.verdict,r.evaluatorVersion??null,o.status,o.entryDate??null,o.exitDate??null,o.status==='paper-estimate'?o.netReturnPct:null]);
 }
 const mean=returns.length?+(returns.reduce((a,b)=>a+b,0)/returns.length).toFixed(4):null;
 const win=returns.length?+(100*returns.filter(v=>v>0).length/returns.length).toFixed(4):null;
 if((returns.length&&!Number.isFinite(mean))||out.paperTrades!==returns.length||out.meanNetReturnPct!==mean||out.winRatePct!==win||coverage.evaluated<evaluated)return invalid('aggregate-mismatch');
 return {status:'consistent',reason:null,records:rows.length,paperTrades:returns.length,meanNetReturnPct:mean,winRatePct:win,recordFingerprint:crypto.createHash('sha256').update(JSON.stringify(projection)).digest('hex')};
}
function strategyHealth(native,portfolios,{minClosedTrades=20,maxDrawdownAlertPct=15,sessionDates,universeCount,marketQuality}={}){
 if(!Number.isSafeInteger(minClosedTrades)||minClosedTrades<1||minClosedTrades>100000||typeof maxDrawdownAlertPct!=='number'||!Number.isFinite(maxDrawdownAlertPct)||maxDrawdownAlertPct<=0||maxDrawdownAlertPct>100)throw Error('策略健康门限无效');
 const systems={},replay=native?.replay||{},rawRows=replay.windows?.outOfSample?.records;
 const recordsComplete=Array.isArray(rawRows)&&Array.from(rawRows).every(row=>row&&typeof row==='object'&&!Array.isArray(row)&&SYSTEMS.includes(row.system));
 for(const system of SYSTEMS){
  const coverage=native?.coverage?.[system]||{},p=portfolios?.systems?.[system]||{},m=p.metrics||{};
  const out=replay.windows?.outOfSample?.systems?.[system]||{};
  const holdoutRows=(Array.isArray(rawRows)?rawRows:[]).filter(row=>row?.system===system);
  const holdoutVersionEvidence=evaluatedVersionEvidence(holdoutRows);
  const blockers=[];
  if(!recordsComplete)blockers.push('原始样本外记录格式或策略身份无效');
  if(out.paperTrades>0&&(holdoutVersionEvidence.unknownVersionRows||!holdoutVersionEvidence.evaluatorVersions.length))blockers.push('样本外评估器版本证据不足');
  if(holdoutVersionEvidence.evaluatorVersions.length>1)blockers.push('样本外混合评估器版本，不能作为单一版本有效性证据');
  if(!coverage.evaluated)blockers.push('原生信号无可评估记录');
  if(!m.closedTrades||m.closedTrades<minClosedTrades)blockers.push(`已平仓纸面交易不足 ${minClosedTrades} 笔`);
  if(!out.paperTrades||out.paperTrades<minClosedTrades)blockers.push(`样本外有效纸面结果不足 ${minClosedTrades} 笔`);
  if(m.maxDrawdownPct>=maxDrawdownAlertPct)blockers.push('独立模拟账户超过回撤警戒线');
  if(m.halted)blockers.push('独立模拟账户已触发回撤熔断');
  if(out.meanNetReturnPct!==null&&out.meanNetReturnPct<0)blockers.push('样本外平均纸面单笔收益为负');
  const hasHoldout=Number.isSafeInteger(replay.splitDay)&&replay.splitDay>=0;
  if(!hasHoldout)blockers.push('未预先指定样本外日期分割');
  const rollingDiagnosis=rollingPaperDiagnosis(holdoutRows,{sessionDates,universeCount,marketQuality,splitDate:replay.splitDate});
  // Reuse the original data audit, separate version attribution and rolling evidence.
  // A paper result can request review, never change a strategy's running permission.
  const datasetFingerprint=hashOK(replay.datasetFingerprint)?replay.datasetFingerprint:null;
  const evidenceFingerprint=hashOK(replay.evidenceBundleFingerprint)?replay.evidenceBundleFingerprint:null;
  const version=holdoutVersionEvidence.evaluatorVersions.length===1&&!holdoutVersionEvidence.unknownVersionRows?holdoutVersionEvidence.evaluatorVersions[0]:null;
  const attribution=p.versionAttribution;
  const portfolioVersion=attribution?.status==='single-version'&&attribution.unattributedFills===0&&Array.isArray(attribution.versions)&&attribution.versions.length===1?attribution.versions[0]:null;
  const sameVersion=!!(version&&portfolioVersion?.evaluatorVersion===version&&portfolioVersion.closedTrades===m.closedTrades);
  const evidenceBound=!!(datasetFingerprint&&evidenceFingerprint&&marketQuality?.dataFingerprint===datasetFingerprint);
  const metricsKnown=countOK(coverage.evaluated)&&countOK(coverage.unknown)&&countOK(out.paperTrades)&&countOK(m.closedTrades)&&
   pctOK(m.maxDrawdownPct)&&typeof m.halted==='boolean'&&returnOK(m.returnPct)&&
   (out.paperTrades===0||(returnOK(out.meanNetReturnPct)&&pctOK(out.winRatePct)));
  if(!metricsKnown)blockers.push('样本或独立账户风险指标缺失、非法');
  if(!evidenceBound||marketQuality?.reviewReady!==true)blockers.push('历史数据与样本外证据未通过同源质量核对');
  if(m.closedTrades>0&&!sameVersion)blockers.push('独立账户与样本外评估器版本或成交归因未核对');
  const integrity=hasHoldout?holdoutIntegrity(holdoutRows,out,coverage,native.replay,sessionDates,universeCount):{status:'inconsistent',reason:'holdout-unassigned',recordFingerprint:null};
  if(evidenceBound&&hasHoldout&&out.paperTrades>0&&integrity.status!=='consistent')blockers.push('样本外逐笔记录与汇总或交易日历不一致');
  const comparable=recordsComplete&&integrity.status==='consistent'&&metricsKnown&&evidenceBound&&marketQuality?.reviewReady===true&&hasHoldout&&sameVersion&&
   coverage.evaluated>=minClosedTrades&&out.paperTrades>=minClosedTrades&&m.closedTrades>=minClosedTrades&&
   rollingDiagnosis.comparableEvaluatorVersion===version&&['paper-deterioration-review','paper-observed-no-threshold-breach'].includes(rollingDiagnosis.status);
  const status=!comparable?'insufficient-evidence':m.halted||m.maxDrawdownPct>=maxDrawdownAlertPct?'manual-risk-review':
   rollingDiagnosis.status==='paper-deterioration-review'||out.meanNetReturnPct<0?'manual-weakness-review':'continue-research';
  const review={schemaVersion:1,system,status,evidenceScope:'offline-paper-estimate',datasetFingerprint,evidenceFingerprint,evaluatorVersion:version,
   portfolioVersion:sameVersion?version:null,splitDate:replay.splitDate??null,policy:{minClosedTrades,maxDrawdownAlertPct,...rollingDiagnosis.policy},
   rollingStatus:rollingDiagnosis.status,rollingReason:rollingDiagnosis.reason,changePp:rollingDiagnosis.changePp,
   holdoutTrades:countOK(out.paperTrades)?out.paperTrades:null,holdoutMeanReturnPct:Number.isFinite(out.meanNetReturnPct)?out.meanNetReturnPct:null,
   maxDrawdownPct:pctOK(m.maxDrawdownPct)?m.maxDrawdownPct:null,holdoutIntegrity:integrity,
   portfolioReturnPct:Number.isFinite(m.returnPct)?m.returnPct:null,portfolioHalted:typeof m.halted==='boolean'?m.halted:null,
   portfolioClosedTrades:countOK(m.closedTrades)?m.closedTrades:null,blockers:[...blockers],
   canTrade:false,canApprove:false,automaticRetirement:false,changesProduction:false,preserveHistory:true,verifiedIneffective:false};
  review.fingerprint=crypto.createHash('sha256').update(JSON.stringify(review)).digest('hex');
  systems[system]={status:countOK(coverage.evaluated)&&coverage.evaluated===0?'not-evaluated':blockers.length?'research-warning':'research-observed',
   evaluated:countOK(coverage.evaluated)?coverage.evaluated:null,unknown:countOK(coverage.unknown)?coverage.unknown:null,holdoutTrades:countOK(out.paperTrades)?out.paperTrades:null,
   holdoutMeanReturnPct:returnOK(out.meanNetReturnPct)?out.meanNetReturnPct:null,paperClosedTrades:countOK(m.closedTrades)?m.closedTrades:null,
   paperReturnPct:returnOK(m.returnPct)?m.returnPct:null,maxDrawdownPct:pctOK(m.maxDrawdownPct)?m.maxDrawdownPct:null,holdoutWinRatePct:pctOK(out.winRatePct)?out.winRatePct:null,
   warnings:blockers,liveEligible:false,holdoutVersionEvidence,holdoutEvidenceConsistent:integrity.status==='consistent',rollingDiagnosis,review};
 }
 return {schemaVersion:1,mode:'four-strategy-research-health',canTrade:false,verifiedLive:false,
  systems,summary:{systemsWithObservedEvidence:SYSTEMS.filter(s=>systems[s].evaluated>0).length,
   systemsWithWarnings:SYSTEMS.filter(s=>systems[s].warnings.length>0).length,
   productionReady:0},
  note:'策略健康指标基于离线估算，不是统计显著性或可交易资格证明'};
}
module.exports={strategyHealth,rollingPaperDiagnosis};
