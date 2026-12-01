'use strict';
/** Audited, time-ordered strategy evidence replay. Never synthesizes native decisions. */
const crypto=require('node:crypto');
const {validateDataset}=require('./historical-validation');
const {attributeIndependentStrategies,SYSTEMS,compareMatchedStrategies}=require('./independent-strategy-attribution');
const {researchInstant}=require('./observed-market-timing');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&
 Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const validVersion=v=>typeof v==='string'&&v.length>0&&v.length<=256&&v.trim()===v&&!/[\x00-\x1f\x7f]/.test(v);
const signalKey=(system,symbol,date)=>JSON.stringify([system,symbol,date]);
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const round=x=>finite(x)?+x.toFixed(4):null;
const mean=values=>values.length?round(values.reduce((a,b)=>a+b/values.length,0)):null;
function summarizeReplayReturns(returns,dailyReturns){
 if(!Array.isArray(returns)||!Array.isArray(dailyReturns)||returns.some(x=>!finite(x)||x<=-100))return {meanNetReturnPct:null,profitFactor:null,maxDrawdownPct:null};
 const gains=returns.filter(x=>x>0),losses=returns.filter(x=>x<0).map(Math.abs);
 const scale=returns.reduce((n,x)=>Math.max(n,Math.abs(x)),0);
 const gainTotal=scale>0?gains.reduce((n,x)=>n+x/scale,0):0,lossTotal=scale>0?losses.reduce((n,x)=>n+x/scale,0):0;
 const profitFactor=lossTotal>0?round(gainTotal/lossTotal):null;
 // Drawdown is invariant to equity scale; log wealth avoids compounding overflow.
 let wealth=0,peak=0,maxDrawdown=0,valid=dailyReturns.length>0;
 for(const d of dailyReturns){
  if(!finite(d?.returnPct)||d.returnPct<=-100){valid=false;break;}
  wealth+=Math.log1p(d.returnPct/100);
  if(!finite(wealth)){valid=false;break;}
  peak=Math.max(peak,wealth);maxDrawdown=Math.max(maxDrawdown,-Math.expm1(wealth-peak)*100);
 }
 return {meanNetReturnPct:mean(returns),profitFactor,maxDrawdownPct:valid?round(maxDrawdown):null};
}
// The original native runner uses this fixed sentinel solely for reproducible
// offline reconstruction. External evidence must never use it as a receipt.
const DETERMINISTIC_NATIVE_TIME='1970-01-01T00:00:00Z';
const receiptFields=['signalAt','knownAt','recordedAt'];
function replayStrategyEvidence(history,evidenceBundle,options={}){
 return replay(history,evidenceBundle,options,false);
}
function replayNativeStrategyEvidence(history,evidenceBundle,options={}){
 const deterministic=evidenceBundle?.source==='native-date-bounded-replay'&&evidenceBundle.generatedAt===DETERMINISTIC_NATIVE_TIME;
 return replay(history,evidenceBundle,options,deterministic);
}
function replay(history,evidenceBundle,options,deterministic){
 const ds=validateDataset(history);
 if(!evidenceBundle||!Array.isArray(evidenceBundle.signals)||(!deterministic&&researchInstant(evidenceBundle.generatedAt)===null)||typeof evidenceBundle.source!=='string'||!evidenceBundle.source.trim())throw Error('需要带来源、生成时间和 signals 的策略证据包');
 if(evidenceBundle.signals.length>ds.stocks*ds.barsPerStock*4)throw Error('策略证据过多');
 const bundleAt=researchInstant(evidenceBundle.generatedAt);
 const dates=history.stocks[0].bars.map(x=>x.date);
 if(dates.some(x=>!x))throw Error('逐日策略回放要求交易日期');
 const split=options.splitDay??history.splitDay;
 if(split!==undefined&&(!Number.isInteger(split)||split<2||split>=dates.length-2))throw Error('样本外分割位置无效');
 const symbols=new Set(history.stocks.map(s=>String(s.symbol||s.code)));
 const signals=evidenceBundle.signals.map((s,i)=>{
  if(!s||!SYSTEMS.includes(s.system)||!symbols.has(s.symbol)||!dates.includes(s.date))throw Error(`第${i}条策略信号无效`);
  if(!['pass','fail','unknown'].includes(s.verdict)||typeof s.provenance!=='string'||!s.provenance.trim())throw Error('策略结论或来源无效');
  if(!validDay(s.observedThrough)||s.observedThrough>s.date)throw Error('策略信号包含未来数据或缺少有效观察截止日期');
  if(!validVersion(s.evaluatorVersion))throw Error('必须记录有效原生评估器版本');
  if(deterministic&&receiptFields.some(k=>Object.hasOwn(s,k)))throw Error('无生成时间的确定性回放不得声称原始时间回执');
  if(!deterministic&&(Date.parse(s.date+'T00:00:00+08:00')>bundleAt||receiptFields.some(k=>Object.hasOwn(s,k)&&researchInstant(s[k])!==null&&researchInstant(s[k])>bundleAt)))
   throw Error('策略证据晚于证据包生成时间');
  return {system:s.system,symbol:s.symbol,date:s.date,verdict:s.verdict,provenance:s.provenance,
   observedThrough:s.observedThrough,evaluatorVersion:s.evaluatorVersion,
   ...Object.fromEntries(['signalAt','knownAt','recordedAt'].filter(k=>Object.hasOwn(s,k)).map(k=>[k,s[k]]))};
 });
 const base=attributeIndependentStrategies(history,{...options,evidence:signals});
 const bySignal=new Map(signals.map(s=>[signalKey(s.system,s.symbol,s.date),s]));
 const windows={inSample:[],outOfSample:[],unassigned:[]};
 for(const r of base.records){
  const idx=dates.indexOf(r.signalDate);
  const exit=idx+2;
  // Require the signal itself to occur inside the holdout; purge boundary-crossing labels.
  const group=split===undefined?'unassigned':exit<split?'inSample':idx>=split?'outOfSample':'unassigned';
  // The attribution calculation does not carry these input fields. Retain the
  // original evaluator identity for every outcome rather than losing its version.
  const signal=bySignal.get(signalKey(r.system,r.symbol,r.signalDate));
  if(!signal)throw Error('策略归因缺少对应原生信号证据');
  windows[group].push({...r,observedThrough:signal.observedThrough,evaluatorVersion:signal.evaluatorVersion});
 }
 const summarize=items=>{
  const done=items.filter(x=>x.outcome.status==='paper-estimate');
  const returns=done.map(x=>x.outcome.netReturnPct);
  const evaluatorVersions=[...new Set(items.map(x=>x.evaluatorVersion))].sort();
  // Trades can overlap across symbols. Do not compound them in input/file order;
  // form an equal-weight daily paper portfolio by exit date, then calculate drawdown.
  const byExitDate=new Map();
  for(const trade of done){const day=trade.outcome.exitDate;const bucket=byExitDate.get(day)||[];bucket.push(trade.outcome.netReturnPct);byExitDate.set(day,bucket);}
  const dailyReturns=[...byExitDate.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([date,values])=>({
   date,returnPct:values.reduce((a,b)=>a+b/values.length,0),tradeCount:values.length
  }));
  const metrics=summarizeReplayReturns(returns,dailyReturns);
  return {status:returns.length>=30?'sample-observed':returns.length?'insufficient-sample':'not-evaluated',
   evidenceCount:items.length,paperTrades:done.length,blocked:items.filter(x=>x.outcome.status==='blocked').length,
   winRatePct:returns.length?+(100*returns.filter(x=>x>0).length/returns.length).toFixed(4):null,
   ...metrics,
   drawdownMethod:'按退出交易日聚合的等权纸面组合日收益；非真实资金曲线',
   dailyPortfolioReturns:dailyReturns,evaluatorVersions,mixedEvaluatorVersions:evaluatorVersions.length>1,
   metricsNote:(returns.length<30?'样本不足30笔，仅展示描述性统计，不作策略有效性结论':'纸面估计统计，不代表真实可成交收益')+
    (evaluatorVersions.length>1?'；混合评估器版本，仅为组合描述，不能作为单一版本有效性证据':'')};
 };
 const stats=records=>Object.fromEntries(SYSTEMS.map(system=>{
  const items=records.filter(x=>x.system===system),total=summarize(items);
  // Do not let a pooled sample pass the per-version minimum. Keep the original
  // aggregate for compatibility; bound extra output and preserve all records.
  const versionSummaryStatus=!items.length?'empty':total.evaluatorVersions.length>64?'too-many-versions':'available';
  const versionSummaries=[];
  if(versionSummaryStatus==='available'){
   const groups=new Map();
   for(const row of items){const xs=groups.get(row.evaluatorVersion)||[];xs.push(row);groups.set(row.evaluatorVersion,xs);}
   for(const evaluatorVersion of total.evaluatorVersions){
    const {dailyPortfolioReturns,evaluatorVersions,mixedEvaluatorVersions,...summary}=summarize(groups.get(evaluatorVersion));
    versionSummaries.push({evaluatorVersion,...summary});
   }
  }
  return [system,{...total,versionSummaryStatus,versionSummaries}];
 }));
 return {schemaVersion:1,mode:'audited-strategy-evidence-replay',canTrade:false,verifiedLive:false,
  datasetFingerprint:base.datasetFingerprint,evidenceBundleFingerprint:hash(evidenceBundle),
  generatedAt:evidenceBundle.generatedAt,...(deterministic?{generationTimeStatus:'unknown-deterministic-replay'}:{}),source:evidenceBundle.source,splitDay:split??null,
  splitDate:split===undefined?null:dates[split],systems:base.systems,
  windows:Object.fromEntries(Object.entries(windows).map(([k,v])=>[k,{systems:stats(v),records:v,matchedAttribution:compareMatchedStrategies(v)}])),
  limitations:['信号必须由原生策略评估器产生并提供独立来源','样本外仅按信号及成交日期严格划分','纸面估计不等于可成交或实盘有效性']};
}
module.exports={replayStrategyEvidence,replayNativeStrategyEvidence,summarizeReplayReturns};
