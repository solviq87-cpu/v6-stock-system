'use strict';
/** Audited, time-ordered strategy evidence replay. Never synthesizes native decisions. */
const crypto=require('node:crypto');
const {validateDataset}=require('./historical-validation');
const {attributeIndependentStrategies,SYSTEMS,compareMatchedStrategies,RECEIPT_FIELDS}=require('./independent-strategy-attribution');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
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
  // Adverse provenance must be refused on the original signal, before the
  // whitelist rebuild below would otherwise strip every adverse marker.
  if(marketEvidenceAdverse(s))throw Error(`第${i}条策略信号来源含不利证据标记`);
  if(!['pass','fail','unknown'].includes(s.verdict)||typeof s.provenance!=='string'||!s.provenance.trim())throw Error('策略结论或来源无效');
  if(!validDay(s.observedThrough)||s.observedThrough>s.date)throw Error('策略信号包含未来数据或缺少有效观察截止日期');
  if(!validVersion(s.evaluatorVersion))throw Error('必须记录有效原生评估器版本');
  if(deterministic&&RECEIPT_FIELDS.some(k=>Object.hasOwn(s,k)))throw Error('无生成时间的确定性回放不得声称原始时间回执');
  if(!deterministic&&(Date.parse(s.date+'T00:00:00+08:00')>bundleAt||RECEIPT_FIELDS.some(k=>Object.hasOwn(s,k)&&researchInstant(s[k])!==null&&researchInstant(s[k])>bundleAt)))
   throw Error('策略证据晚于证据包生成时间');
  return {system:s.system,symbol:s.symbol,date:s.date,verdict:s.verdict,provenance:s.provenance,
   observedThrough:s.observedThrough,evaluatorVersion:s.evaluatorVersion,
   ...Object.fromEntries(RECEIPT_FIELDS.filter(k=>Object.hasOwn(s,k)).map(k=>[k,s[k]]))};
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
 // Additive stratified projection (21/32/40) only when the caller supplies
 // PIT dimension values keyed by system|symbol|signalDate; legacy shape else.
 let stratifiedOutcomes;
 if(options.stratification!==undefined){
  const strata=options.stratification;
  if(!strata||typeof strata!=='object'||Array.isArray(strata))throw Error('分层原件必须按体系、证券和信号日索引');
  const projected=[],byWindow={},minSample=options.stratificationMinSample??null;
  const exclusions={};let accepted=0;
  for(const [name,records] of Object.entries(windows)){
   const rows=records.map(r=>{
    const key=signalKey(r.system,r.symbol,r.signalDate),signal=bySignal.get(key);
    const evidence=Object.hasOwn(strata,key)?strata[key]:null;
    const cause=dimensionProblem(evidence,r,signal);
    if(cause)exclusions[cause]=(exclusions[cause]||0)+1;else accepted++;
    const dims=cause?{}:evidence,estimated=r.outcome.status==='paper-estimate';
    const blocked=r.outcome.status==='blocked';
    return {system:r.system,symbol:r.symbol,signalDate:r.signalDate,
     netReturnPct:estimated?r.outcome.netReturnPct:null,
     tradable:blocked?false:estimated&&typeof dims.tradable==='boolean'?dims.tradable:null,
     blocked,style:dims.style,environment:dims.environment,liquidity:dims.liquidity,
     volumeBucket:dims.volumeBucket,sizeBucket:dims.sizeBucket};
   });
   for(const row of rows)projected.push(row);
   byWindow[name]=stratifyReplayOutcomes(rows,{minSample});
  }
  stratifiedOutcomes={...stratifyReplayOutcomes(projected,{minSample}),byWindow,
   dimensionCoverage:{total:projected.length,accepted,excluded:projected.length-accepted,exclusions,
    unmatchedKeys:Object.keys(strata).filter(k=>!bySignal.has(k)).length},
   stratificationFingerprint:hash(strata),sourceAuthenticated:false};
 }
 return {schemaVersion:1,mode:'audited-strategy-evidence-replay',receiptValidationVersion:base.receiptValidationVersion,canTrade:false,verifiedLive:false,
  datasetFingerprint:base.datasetFingerprint,evidenceBundleFingerprint:hash(evidenceBundle),
  generatedAt:evidenceBundle.generatedAt,...(deterministic?{generationTimeStatus:'unknown-deterministic-replay'}:{}),source:evidenceBundle.source,splitDay:split??null,
  splitDate:split===undefined?null:dates[split],systems:base.systems,
  windows:Object.fromEntries(Object.entries(windows).map(([k,v])=>[k,{systems:stats(v),records:v,matchedAttribution:compareMatchedStrategies(v)}])),
  ...(stratifiedOutcomes?{stratifiedOutcomes}:{}),
  limitations:['信号必须由原生策略评估器产生并提供独立来源','样本外仅按信号及成交日期严格划分','纸面估计不等于可成交或实盘有效性']};
}

/**
 * Stratified replay outcomes (21.a/21.b style, 32.h environment, 32.j
 * tradable subset, 40.a liquidity/volume/size). Rows carry caller-declared
 * dimension values whose PIT basis stays with the owner (DAT/QS); this
 * projection only groups by them. Every bucket keeps its denominator,
 * matured/unknown split and blocked count; a mean is shown only over
 * matured net returns and a bucket below the caller/QS minimum sample is
 * descriptive-only. Tradable performance is the subset explicitly marked
 * tradable by the original execution evidence, never inferred from a
 * positive return. Missing dimension value = unknown bucket, not dropped.
 */
// Labels must have existed for the exact signal. A replayed fill remains
// a paper estimate even when the caller declares an eligible session.
function dimensionProblem(d,r,signal){
 if(!d||typeof d!=='object'||Array.isArray(d))return 'missing';
 if(d.symbol!==r.symbol||d.signalDate!==r.signalDate||
    Object.hasOwn(d,'code')&&d.code!==r.symbol||
    ['date','tradeDate'].some(k=>Object.hasOwn(d,k)&&d[k]!==r.signalDate)||
    d.system!==undefined&&d.system!==r.system||
    d.evaluatorVersion!==undefined&&d.evaluatorVersion!==r.evaluatorVersion)return 'identity';
 const unknown=/^(?:unknown|unavailable|partial|stale|missing|n\/a|pending|待核验|未知)$/i;
 if(!validVersion(d.source)||unknown.test(d.source)||marketEvidenceAdverse(d,{historical:true})||
    ['evidenceStatus','feedStatus','quoteStatus'].some(k=>unknown.test(String(d[k]).trim()))||
    Object.hasOwn(d,'stale')&&d.stale!==false||d.status!=null&&d.status!=='observed')return 'source';
 if(Object.hasOwn(d,'observedThrough')&&(!validDay(d.observedThrough)||d.observedThrough>r.signalDate))return 'clock';
 const at=researchInstant(signal.signalAt),known=researchInstant(d.knownAt),recorded=researchInstant(d.recordedAt);
 if(r.receipt?.status!=='declared-before-entry'||at===null||known===null||recorded===null||
    known>recorded||recorded>at||
    d.expiresAt!=null&&!(researchInstant(d.expiresAt)>at))return 'clock';
 for(const k of ['observedAt','receivedAt','retrievedAt','availableAt','firstKnownAt','revisedAt','sourceTimestamp']){
  if(!Object.hasOwn(d,k))continue;
  const t=researchInstant(d[k]);
  if(t===null||t>recorded||(['observedAt','firstKnownAt','sourceTimestamp'].includes(k)&&t>known))return 'clock';
 }
 if(typeof d.tradable!=='boolean'&&!STRATA_DIMENSIONS.some(dim=>dimensionName(d[dim])!=='unknown'))return 'no-dimensions';
 return null;
}
function dimensionName(name){
 return typeof name==='string'&&name.trim()===name&&name.length>0&&name.length<=64&&
  !/^(?:unknown|unavailable|missing|n\/a|待核验|未知)$/i.test(name)?name:'unknown';
}
const STRATA_DIMENSIONS=['style','environment','liquidity','volumeBucket','sizeBucket'];
function stratifyReplayOutcomes(rows,{minSample=null}={}){
 const base={mode:'stratified-replay-outcomes-v1',status:'unknown',dimensions:{},
  total:Array.isArray(rows)?rows.length:0,joint:[],tradable:null,executionCertified:false,acceptanceClaimed:false,canTrade:false,reason:null};
 if(!Array.isArray(rows)||!rows.length||rows.length>200000)
  return {...base,reason:'rows-required'};
 if(minSample!==null&&(!Number.isSafeInteger(minSample)||minSample<1))
  return {...base,reason:'invalid-min-sample'};
 const seen=new Set();
 for(const r of rows){
  const key=JSON.stringify([r?.system,r?.symbol,r?.signalDate]);
  if(!r||typeof r.system!=='string'||!r.system||!/^\d{6}$/.test(r.symbol||'')||
     !validDay(r.signalDate)||seen.has(key)||
     !(r.netReturnPct===null||(finite(r.netReturnPct)&&r.netReturnPct>=-100))||
     !(r.tradable===null||typeof r.tradable==='boolean')||typeof r.blocked!=='boolean'||r.tradable===true&&r.blocked)
   return {...base,reason:'invalid-or-duplicate-row'};
  seen.add(key);
 }
 const bucket=xs=>{
  const matured=xs.filter(x=>x.netReturnPct!==null);
  return {count:xs.length,matured:matured.length,
   unknownOutcome:xs.length-matured.length,
   blocked:xs.filter(x=>x.blocked).length,
   eligible:xs.filter(x=>x.tradable===true).length,
   ineligible:xs.filter(x=>x.tradable===false).length,
   unknownEligibility:xs.filter(x=>x.tradable===null).length,
   winRatePct:matured.length?round(100*matured.filter(x=>x.netReturnPct>0).length/matured.length):null,
   meanNetReturnPct:mean(matured.map(x=>x.netReturnPct)),
   sampleBasis:minSample===null?'unknown-qs-min-sample-required':
    matured.length>=minSample?'meets-caller-min-sample':'below-caller-min-sample-descriptive-only'};
 };
 const value=(r,dim)=>dimensionName(r[dim]);
 const grouped=(keyFor)=>{
  const groups=new Map();
  for(const row of rows){
   const key=keyFor(row);
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(row);
  }
  return [...groups].map(([key,xs])=>{
   const systems=new Map();
   for(const row of xs){
    if(!systems.has(row.system))systems.set(row.system,[]);
    systems.get(row.system).push(row);
   }
   return {key,...bucket(xs),bySystem:Object.fromEntries([...systems.keys()].sort().map(id=>[id,bucket(systems.get(id))]))};
  });
 };
 const dimensions=Object.fromEntries(STRATA_DIMENSIONS.map(dim=>[dim,
  grouped(r=>value(r,dim)).map(({key,...rest})=>({value:key,...rest})).sort((a,b)=>a.value.localeCompare(b.value))]));
 const joint=grouped(r=>JSON.stringify(['liquidity','volumeBucket','sizeBucket'].map(dim=>value(r,dim))))
  .map(({key,...rest})=>{
   const [liquidity,volumeBucket,sizeBucket]=JSON.parse(key);
   return {liquidity,volumeBucket,sizeBucket,...rest};
  });
 return {...base,status:'descriptive-unverified',dimensions,joint,
  tradable:{tradable:bucket(rows.filter(r=>r.tradable===true)),
   notTradable:bucket(rows.filter(r=>r.tradable===false)),
   unknown:bucket(rows.filter(r=>r.tradable===null)),
   basis:'caller-declared-eligibility-not-certified-execution'},
  note:'分层保留未核标签、被阻断和未成熟记录。纸面估算与调用方声明的成交资格均不证明实际成交。'};
}
module.exports={replayStrategyEvidence,replayNativeStrategyEvidence,summarizeReplayReturns,stratifyReplayOutcomes};
