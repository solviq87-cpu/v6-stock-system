'use strict';
/** Explanatory risk diagnostics for FOUR independently verified strategy systems.
 * Research-only signals and portfolio estimates; do not interpret small samples as alpha. */
const {SYSTEMS}=require('./independent-strategy-attribution');
const {readWindowSessions}=require('./pick-review-horizons');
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
// A journal preserves JSON values but sorts object keys. Restore only the
// producer's signed field order, never a missing value or a revised outcome.
function reviewFingerprintOK(r){
 const ordered=(value,keys)=>Object.fromEntries(keys.split(' ').map(k=>[k,value[k]]));
 const body=ordered(r,'schemaVersion system status evidenceScope datasetFingerprint evidenceFingerprint evaluatorVersion portfolioVersion splitDate policy rollingStatus rollingReason changePp holdoutTrades holdoutMeanReturnPct maxDrawdownPct holdoutIntegrity portfolioReturnPct portfolioHalted portfolioClosedTrades blockers canTrade canApprove automaticRetirement changesProduction preserveHistory verifiedIneffective');
 body.policy=ordered(r.policy,'minClosedTrades maxDrawdownAlertPct windowSessions purgeSessions minTradeDays minTrades minEvaluatedCoverage negativeChangePp');
 body.holdoutIntegrity=ordered(r.holdoutIntegrity,'status reason records paperTrades meanNetReturnPct winRatePct recordFingerprint');
 return r.fingerprint===crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex')&&
  require('node:util').isDeepStrictEqual(JSON.parse(JSON.stringify(body)),Object.fromEntries(Object.entries(r).filter(([k])=>k!=='fingerprint')));
}
// Check the original records against one another without evaluating a current
// strategy, reconstructing a missing market price, or changing stored evidence.
function archivedHealthConsistent(report,dates){
 const d=report.strategyDiagnostics,split=report.audit.splitDay;
 if(d?.schemaVersion!==1||d.mode!=='four-strategy-research-health'||d.canTrade!==false||d.verifiedLive!==false||
    d.summary.productionReady!==0||Object.keys(d.systems).length!==SYSTEMS.length||
    report.nativeEvaluatorVersions.length!==SYSTEMS.length||
    split!==null&&(!countOK(split)||split>=dates.length))return false;
 let observed=0,warnings=0,reference;
 for(const [i,id] of SYSTEMS.entries()){
  const row=d.systems[id],r=row.review,w=row.rollingDiagnosis,v=report.nativeEvaluatorVersions[i];
  const a=report.independentPortfolios.systems[id],m=a.metrics,c=report.coverage[id],e=r.holdoutIntegrity;
  if(v.id!==id||!validVersion(v.version)||row.liveEligible!==false||row.evaluated!==c.evaluated||row.unknown!==c.unknown||
     row.status!==(!c.evaluated?'not-evaluated':row.warnings.length?'research-warning':'research-observed')||
     row.paperClosedTrades!==m.closedTrades||row.paperReturnPct!==(returnOK(m.returnPct)?m.returnPct:null)||
     row.maxDrawdownPct!==m.maxDrawdownPct||!countOK(row.holdoutTrades)||row.holdoutTrades>c.evaluated||
     !reviewFingerprintOK(r)||r.system!==id||r.schemaVersion!==1||r.evidenceScope!=='offline-paper-estimate'||
     r.canTrade!==false||r.canApprove!==false||r.changesProduction!==false||r.automaticRetirement!==false||
     r.verifiedIneffective!==false||r.preserveHistory!==true||r.datasetFingerprint!==report.datasetFingerprint||
     !hashOK(r.evidenceFingerprint)||r.evidenceFingerprint!==(reference??r.evidenceFingerprint)||
     r.splitDate!==(split===null?null:dates[split])||r.evaluatorVersion!==null&&r.evaluatorVersion!==v.version||
     r.portfolioVersion!==null&&r.portfolioVersion!==r.evaluatorVersion||
     r.portfolioClosedTrades!==m.closedTrades||r.portfolioHalted!==m.halted||r.portfolioReturnPct!==m.returnPct||
     r.maxDrawdownPct!==m.maxDrawdownPct||r.holdoutTrades!==row.holdoutTrades||
     row.holdoutMeanReturnPct!==(returnOK(r.holdoutMeanReturnPct)?r.holdoutMeanReturnPct:null)||
     row.holdoutEvidenceConsistent!==(e.status==='consistent')||
     JSON.stringify(r.blockers)!==JSON.stringify(row.warnings)||
     w.canTrade!==false||w.verifiedDecay!==false||w.evidenceScope!==r.evidenceScope||
     r.rollingStatus!==w.status||r.rollingReason!==w.reason||r.changePp!==w.changePp||
     !require('node:util').isDeepStrictEqual(r.policy,{minClosedTrades:r.policy.minClosedTrades,
       maxDrawdownAlertPct:r.policy.maxDrawdownAlertPct,...w.policy}))return false;
  if(split===null&&(row.holdoutTrades!==0||r.status!=='insufficient-evidence'||row.holdoutEvidenceConsistent))return false;
  if(e.status==='consistent'&&(!hashOK(e.recordFingerprint)||e.paperTrades!==row.holdoutTrades||
     e.meanNetReturnPct!==r.holdoutMeanReturnPct||e.winRatePct!==row.holdoutWinRatePct))return false;
  if(!row.holdoutTrades&&(row.holdoutWinRatePct!==null||r.holdoutMeanReturnPct!==null))return false;
  reference=r.evidenceFingerprint;
  if(c.evaluated>0)observed++;
  if(row.warnings.length)warnings++;
 }
 return d.summary.systemsWithObservedEvidence===observed&&d.summary.systemsWithWarnings===warnings;
}
// The summary consumes the original projector's validated manual round trip,
// not a bare status/hash tuple. Its parent binds the frozen decision and symbol;
// the paired compatibility view and fill identities must remain unchanged.
function matchedOriginalManualSettlement(row,asOf){
 const e=row?.execution,r=e?.observationExecution,m=r?.manualSettlement,s=e?.settledReturn;
 const time=v=>Number.isSafeInteger(v)&&v>0&&v<8e15,finite=v=>Number.isFinite(v);
 if(!hashOK(row?.decisionId)||!/^\d{6}$/.test(row.code||'')||!time(asOf)||!m||!s||
  r.symbol!==row.code||r.decisionId!==row.decisionId||r.researchOnly!==true||r.canTrade!==false||r.canNotify!==false||
  r.accountMutated!==false||r.brokerVerified!==false||m.basis!=='reconciled-user-manual-round-trip'||
  m.brokerVerified!==false||m.paperLedgerReturn!==false||!hashOK(m.planRecordId)||!hashOK(m.reconciliationId)||
  !hashOK(m.sourceFingerprint)||s.basis!=='manual-reconciled-round-trip'||s.status!=='reconciled-manual-outcome'||
  s.brokerVerified!==false||s.executionCertified!==false||!Array.isArray(r.manualFills)||r.manualFills.length<2)return null;
 const shared=['planRecordId','reconciliationId','sourceFingerprint','costBasisCny','netPnlCny','netReturnPct','feesCny'];
 if(shared.some(k=>m[k]!==s[k])||!finite(m.costBasisCny)||m.costBasisCny<=0||!finite(m.netPnlCny)||
  !finite(m.netReturnPct)||!finite(m.feesCny)||m.feesCny<0||
  Math.abs(m.netReturnPct-100*m.netPnlCny/m.costBasisCny)>1e-8)return null;
 let quantity=0;const sides=new Set();
 for(const f of r.manualFills){
  if(!hashOK(f?.id)||f.planRecordId!==m.planRecordId||!['buy','sell'].includes(f.side)||!Number.isSafeInteger(f.quantity)||f.quantity<=0||
   !finite(f.price)||f.price<=0||!finite(f.feeCny)||f.feeCny<0||!time(f.executedAt)||!time(f.recordedAt)||
   f.recordedAt<f.executedAt||f.recordedAt>asOf||f.source!=='user-entered-manual-journal'||f.brokerVerified!==false)return null;
  sides.add(f.side);quantity+=f.side==='buy'?f.quantity:-f.quantity;
 }
 return sides.size===2&&quantity===0?m:null;
}
// A paper round trip is a separate original-ledger observation, never a broker
// arrival. Require the complete same-decision receipt chain before counting it.
function matchedOriginalPaperSettlement(row,asOf){
 const e=row?.execution,r=e?.observationExecution,p=r?.paperSettlement,f=r?.paperFill,s=e?.paperReturn;
 const time=v=>Number.isSafeInteger(v)&&v>0&&v<8e15,text=v=>typeof v==='string'&&v.trim().length>0&&v.length<=160;
 if(!hashOK(row?.decisionId)||!/^\d{6}$/.test(row.code||'')||!time(asOf)||!p||!f||
  r.symbol!==row.code||r.decisionId!==row.decisionId||p.symbol!==row.code||p.decisionId!==row.decisionId||
  r.researchOnly!==true||r.canTrade!==false||r.canNotify!==false||r.accountMutated!==false||r.brokerVerified!==false||
  p.basis!=='original-paper-ledger-round-trip'||p.account!=='pool'||p.researchOnly!==true||p.brokerVerified!==false||
  f.source!=='original-paper-ledger'||!text(f.eventId)||!text(f.planId)||!Number.isFinite(f.price)||f.price<=0||
  !Number.isSafeInteger(f.quantity)||f.quantity<=0||!time(f.executionAt)||f.executionAt>asOf||
  p.entryEventId!==f.eventId||p.planId!==f.planId||p.entryAt!==f.executionAt||p.entryPrice!==f.price||p.quantity!==f.quantity||
  !hashOK(p.reportHash)||p.reportHash!==f.reportHash||!hashOK(p.sourceFingerprint)||!hashOK(p.ledgerFingerprint)||
  !time(p.exitAt)||p.exitAt<=p.entryAt||!time(p.ledgerReadAt)||p.exitAt>p.ledgerReadAt||!time(p.recordedAt)||
  p.ledgerReadAt>p.recordedAt||p.recordedAt>asOf||!Number.isFinite(p.costBasisCny)||p.costBasisCny<=0||
  !Number.isFinite(p.netPnlCny)||!Number.isFinite(p.feesCny)||p.feesCny<0||!Number.isFinite(p.netReturnPct)||
  Math.abs(p.netReturnPct-100*p.netPnlCny/p.costBasisCny)>1e-8||r.paperLedgerNetReturnPct!==p.netReturnPct||
  s?.basis!=='original-paper-ledger'||s.status!=='reconciled-paper-outcome'||s.brokerVerified!==false||
  s.netReturnPct!==p.netReturnPct||s.netPnlCny!==p.netPnlCny||s.costBasisCny!==p.costBasisCny||
  s.feesCny!==p.feesCny||s.reportHash!==p.reportHash)return null;
 return p;
}
// Consume the existing frozen daily-pick journal without treating its gross
// endpoint observations as the separate four-system paper account above.
function frozenPickStrategyEvaluation(reviews,{asOf,expectedDays=[],sourceStatus='available',maxGroups=200}={}){
 const {originalWindowObserved,originalManualNonexecutionVerified}=require('./pick-review-diagnostics');
 const {describeGrossChanges}=require('./gross-change-summary');
 const {isAShareCalendarDate}=require('./a-share-calendar');
 const S=require('./research-workspace-store'),groups=new Map(),seen=new Set(),references=[],groupKeys=new Set();
 maxGroups=Number.isSafeInteger(maxGroups)&&maxGroups>0&&maxGroups<=200?maxGroups:200;
 const summary={expectedDays:expectedDays.length,readDays:0,noFreezeDays:0,unavailableDays:0,selected:0,duplicateRows:0,
  missingIdentity:0,manualSettled:0,manualReconciled:0,manualNonexecution:0,paperSettled:0,executionUnknown:0,brokerArrived:null};
 const dated=[],validId=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=160,duplicates=new Map();
 for(const r of Array.isArray(reviews)?reviews:[])for(const row of Array.isArray(r?.rows)?r.rows:[])if(row?.role==='selected'){
  const id=JSON.stringify([r.day,row.freezeHash,row.code]);duplicates.set(id,(duplicates.get(id)||0)+1);
 }
 for(const review of Array.isArray(reviews)?reviews:[]){
  if(!review||!expectedDays.includes(review.day)||dated.includes(review.day)){summary.unavailableDays++;continue;}
  dated.push(review.day);
  if(!Array.isArray(review.rows)||review.status==='unavailable'){summary.unavailableDays++;continue;}
  summary.readDays++;if(review.status==='no-freeze')summary.noFreezeDays++;
  for(const row of review.rows.filter(r=>r?.role==='selected')){
   const identity=JSON.stringify([review.day,row.freezeHash,row.code]);
   if(seen.has(identity)){summary.duplicateRows++;continue;}seen.add(identity);summary.selected++;
   const fingerprint=hashOK(row.ruleFingerprint)?row.ruleFingerprint:null;
   const protocolValid=row.protocol==null||hashOK(row.protocol.fingerprint)&&S.digest(row.protocol.spec??null)===row.protocol.fingerprint&&
    ['training','validation','holdout','purge'].includes(row.protocol.phase);
   const protocol=protocolValid&&hashOK(row.protocol?.fingerprint)?row.protocol.fingerprint:null,phase=protocol?row.protocol.phase:null;
   const declaredStrategies=Array.isArray(row.strategies)?row.strategies:[];
   const strategies=declaredStrategies.length<=16?[...new Set(declaredStrategies.map(s=>s?.id).filter(validId))]:[];
   const validIdentity=fingerprint!==null&&protocolValid&&hashOK(row.freezeHash)&&/^\d{6}$/.test(row.code||'')&&validId(row.source)&&row.priceBasis==='unadjusted'&&strategies.length>0;
   if(!validIdentity)summary.missingIdentity++;
   if(matchedOriginalManualSettlement(row,asOf)){
    summary.manualSettled++;summary.manualReconciled++;
   }else if(originalManualNonexecutionVerified(row,asOf))summary.manualNonexecution++;
   else summary.executionUnknown++;
   if(matchedOriginalPaperSettlement(row,asOf))summary.paperSettled++;
   for(const strategy of strategies.length?strategies:['unknown'])for(const days of [1,3,5,10,20]){
    // Unknown versions remain separate frozen cases and never form a claimed
    // comparable strategy cohort merely because their display names match.
    const key=JSON.stringify([fingerprint||row.freezeHash,protocol,phase,strategy,row.source,row.priceBasis,days]);
    groupKeys.add(key);
    const windows=Array.isArray(row.windows)?row.windows.filter(w=>w?.days===days):[],w=windows.length===1?windows[0]:null;
    const conflict=duplicates.get(identity)>1||windows.length>1;
    const datedWindow=isAShareCalendarDate(review.day)&&isAShareCalendarDate(w?.target)&&w.target>review.day;
    const observed=!conflict&&validIdentity&&sourceStatus==='available'&&datedWindow&&
     w.status==='observed'&&returnOK(w.changePct)&&originalWindowObserved(row,w,asOf);
    const pending=!conflict&&datedWindow&&w.status==='pending-close'&&Number.isSafeInteger(asOf)&&asOf>0&&
     Date.parse(w.target+'T15:10:00+08:00')>asOf;
    const status=conflict?'conflict':w?.status==='observed'&&!observed?'invalid-observed-window':
     w?.status==='pending-close'&&!pending?'invalid-pending-window':w?.status||'unknown';
    const ref={day:review.day,freezeHash:row.freezeHash??null,decisionId:row.decisionId??null,code:row.code??null,reviewHash:review.originalReviewHash||review.reviewHash||null,
     horizon:days,target:w?.target??null,status,archiveHash:w?.archiveHash??null,receivedAt:w?.receivedAt??null,changePct:observed?w.changePct:null};
    // Bind rejected numeric claims too without exposing them as observations.
    references.push(S.digest(!observed&&Number.isFinite(w?.changePct)?[key,ref,w.changePct]:[key,ref]));
    let g=groups.get(key);
    if(!g&&groups.size>=maxGroups)continue;
    if(!g){g={id:S.digest(key),strategy,rule:row.rule??null,ruleFingerprint:fingerprint,protocol,protocolPhase:phase,source:row.source??null,priceBasis:row.priceBasis??null,horizon:days,
     versionVerified:validIdentity,expectedSamples:0,observed:0,up:0,down:0,flat:0,pending:0,unknown:0,byDay:new Map(),references:[],referenceCount:0};groups.set(key,g);}
    g.versionVerified=g.versionVerified&&validIdentity;g.expectedSamples++;
    const bucket=g.byDay.get(review.day)||{expected:0,pending:0,values:[]};bucket.expected++;
    if(observed){g.observed++;g[w.changePct>0?'up':w.changePct<0?'down':'flat']++;bucket.values.push(w.changePct);}
    else if(pending){g.pending++;bucket.pending++;}else g.unknown++;
    g.byDay.set(review.day,bucket);
    g.referenceCount++;if(g.references.length<20)g.references.push(ref);
   }
  }
 }
 summary.unavailableDays+=expectedDays.filter(d=>!dated.includes(d)).length;
 const rows=[...groups.values()].sort((a,b)=>a.id.localeCompare(b.id)).map(g=>{
  const days=[...g.byDay.entries()].sort(([a],[b])=>a.localeCompare(b));
  const complete=days.filter(([,d])=>d.expected>0&&d.values.length===d.expected),means=complete.map(([,d])=>d.values.reduce((sum,v)=>sum+v/d.values.length,0));
  const average=means.length?means.reduce((sum,v)=>sum+v/means.length,0):null;
  // The reference preview stops at 20 members, but each displayed day
  // must use the original full denominator, including unresolved windows.
  const dailyMeans=new Map(complete.map(([day],index)=>[day,means[index]]));
  const daySeries=g.versionVerified&&days.length<=readWindowSessions?days.map(([day,d])=>({
   day,expected:d.expected,observed:d.values.length,pending:d.pending,
   unknown:d.expected-d.values.length-d.pending,
   meanGrossPct:Number.isFinite(dailyMeans.get(day))?dailyMeans.get(day):null
  })):null;
  const {byDay,...base}=g;
  return {...base,daySeries,selectedDays:days.length,completeDays:complete.length,incompleteDays:days.length-complete.length,
   completeDayDistribution:g.versionVerified&&Number.isFinite(average)?describeGrossChanges(means):null,
   meanCompleteDayGrossPct:g.versionVerified&&Number.isFinite(average)?average:null,
   coverage:g.expectedSamples?g.observed/g.expectedSamples:null,referencesTruncated:g.referenceCount>g.references.length,
   netStrategyReturnPct:null,registeredComparisonEffect:null,independentEffect:null,verifiedEffective:false};
 });
 // Fixed-width member hashes keep the complete fingerprint below the archive
 // serializer's per-array limit; the displayed groups and previews stay bounded.
 references.sort();const fingerprint=crypto.createHash('sha256');fingerprint.update('frozen-review-members-v1\n');for(const ref of references)fingerprint.update(ref);
 return {schemaVersion:1,mode:'original-frozen-strategy-evidence-v1',asOf,status:!expectedDays.length?'calendar-unknown':sourceStatus!=='available'?'source-unavailable':summary.unavailableDays||summary.missingIdentity||summary.duplicateRows||groupKeys.size>maxGroups?'partial':'available',
  period:{from:expectedDays[0]??null,through:expectedDays.at(-1)??null},summary,groups:rows,totalGroups:groupKeys.size,truncatedGroups:Math.max(0,groupKeys.size-maxGroups),groupBudget:maxGroups,
  evidenceFingerprint:fingerprint.digest('hex'),fingerprintVersion:'frozen-review-members-v1',referenceCount:references.length,sourceStatus,
  scope:'same-rule-source-basis-and-horizon; complete-day gross endpoint observations',
  missingPolicy:'all frozen selections retained; incomplete days excluded from the mean and counted explicitly',
  manualExecutionBasis:'identity-checked original user manual projections counted separately; broker verification unknown',
  paperExecutionBasis:'identity-checked original paper ledger round trips counted separately; not broker arrivals',
  executionClassification:'manual-reconciled-manual-nonexecution-and-unknown-close-the-manual-denominator; paper-settled-is-nonadditive-v1',
  brokerArrivalBasis:'unavailable-without-an-original-broker-receipt',
  researchOnly:true,canTrade:false,canApprove:false,canNotify:false,changesWeights:false,changesProduction:false,independentEffect:null};
}
function frozenProducerStrategyEvaluation(reviews,{asOf,expectedDays=[]}={}){
 const S=require('./research-workspace-store'),producers=new Set(['candidate-pool','trend-pool','ztPre','trendScan','steadyUp','yier','lianban']);
 const {producerTaskStatus}=require('./pick-producer-freeze');
 const identities=new Map();let invalidRows=0,sourceUnavailableDays=0;
 const projected=(Array.isArray(reviews)?reviews:[]).map(review=>{
  const publication=review?.producerReview;
  if(publication?.historyStatus==='unavailable')sourceUnavailableDays++;
  const rows=(Array.isArray(publication?.rows)?publication.rows:[]).map(row=>{
   const valid=producers.has(row.producer)&&validVersion(row.strategyVersion)&&hashOK(row.ruleFingerprint)&&
    row.ruleFingerprintConflict!==true&&row.canObserve===true&&row.sourceDay===review.day;
   // A derived cohort key binds BOTH original rule and version. It is not a
   // replacement for the original rule fingerprint or an approved evaluator.
   const cohort=valid?S.digest(['producer-rule-version-v1',row.producer,row.strategyVersion,row.ruleFingerprint]):null;
   if(!valid)invalidRows++;
   if(cohort)identities.set(cohort,{producer:row.producer,strategyVersion:row.strategyVersion,originalRuleFingerprint:row.ruleFingerprint});
   return {role:row.canObserve===true?'selected':'unverified',at:row.firstCapturedAt,price:row.price,code:row.code,freezeHash:row.firstFreezeHash,source:row.source,priceBasis:row.priceBasis,
    ruleFingerprint:cohort,rule:'independent-published-selection',strategies:[{id:producers.has(row.producer)?row.producer:'unknown'}],
    windows:(Array.isArray(row.tasks)?row.tasks:[]).map(task=>{
     if(!task||typeof task!=='object'||Array.isArray(task))return {days:null,status:'unverified-original-task'};
     const status=!valid&&['observed','pending-close'].includes(task.status)?'unverified-original-task':
      producerTaskStatus(row,task,asOf,publication?.historyStatus);
     return {...task,status};
    })};
  });
  return {day:review?.day,status:review?.status==='unavailable'?'unavailable':publication?.freezeCount?'recorded':'no-freeze',
   reviewHash:publication?.reviewHash,rows};
 });
 const result=frozenPickStrategyEvaluation(projected,{asOf,expectedDays});
 return {...result,mode:'independent-producer-strategy-evidence-v1',
  groups:result.groups.map(group=>({...group,...identities.get(group.ruleFingerprint)})),
  status:sourceUnavailableDays?'source-unavailable':invalidRows&&result.status==='available'?'partial':result.status,
  invalidOriginalRows:invalidRows,sourceUnavailableDays,sourceStatus:sourceUnavailableDays?'unavailable':result.sourceStatus,
  scope:'independent-published-selections-only; not the central pool or full scan denominator',
  rankingCertified:false,comparisonEffect:null};
}
module.exports={strategyHealth,archivedHealthConsistent,rollingPaperDiagnosis,frozenPickStrategyEvaluation,frozenProducerStrategyEvaluation};
