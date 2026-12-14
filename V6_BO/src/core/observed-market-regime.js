'use strict';
/** Provenance-aware market-regime adapter. No synthetic breadth or hidden neutral fallback. */
const {analyzeMarketBreadth}=require('./market-breadth');
const {classifyMarket}=require('./market-regime');
const {researchInstant,assessObservedTiming}=require('./observed-market-timing');
const SCORE_KEYS=['indexTrendScore','marketVolumeScore','riskScore','volatilityScore','sentimentScore'];
function classifyObservedMarket(snapshot, options={}){
 const cutoff=researchInstant(options.asOf===undefined?Date.now():options.asOf);
 if(cutoff===null)return {usable:false,reason:'研究决策时钟无效',breadth:null,regime:null,weights:null};
 const breadth=analyzeMarketBreadth(snapshot,{...options,asOf:cutoff});
 if(!breadth.usable||breadth.decisionUsable!==true)return {usable:false,reason:breadth.reason||'合格市场证据覆盖不足，暂停市场环境判断',breadth,regime:null,weights:null};
 const scores=options.scores;
 if(!scores||typeof scores!=='object'||Array.isArray(scores))
  return {usable:false,reason:'缺少独立来源的市场环境评分',breadth,regime:null,weights:null};
 const missing=SCORE_KEYS.filter(k=>typeof scores[k]!=='number'||!Number.isFinite(scores[k])||scores[k]<0||scores[k]>100);
 if(missing.length)return {usable:false,reason:'市场环境评分缺失或越界: '+missing.join(','),breadth,regime:null,weights:null};
 if(typeof options.scoreSource!=='string'||!options.scoreSource.trim())
  return {usable:false,reason:'市场环境评分缺少来源',breadth,regime:null,weights:null};
 if(options.scoreDate!==breadth.date)
  return {usable:false,reason:'市场环境评分日期与股票快照不一致',breadth,regime:null,weights:null};
 const timingEvidence=assessObservedTiming(snapshot,scores,cutoff);
 if(timingEvidence.status==='blocked')
  return {usable:false,reason:timingEvidence.reason,breadth,timingEvidence,regime:null,weights:null};
 const classified=classifyMarket({...scores,breadthScore:breadth.decisionBreadthScore});
 return {usable:true,date:breadth.date,source:breadth.source,scoreSource:options.scoreSource,breadth,timingEvidence,
  regime:classified.regime,attackScore:classified.attackScore,defensiveScore:classified.defensiveScore,
  weights:classified.weights,inputs:classified.inputs,
  note:'仅为研究环境分类；不自动更改现有选股阈值或权重'};
}

const dayOK=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const REGIMES=['risk_on','risk_off','trend','mean_reversion','neutral'];
// DTL 25.a/26.a regime sequence projection: consecutive declared trade dates
// only; an unknown regime breaks dwell (it is not carried forward), and the
// first regime is left-censored (its true start is outside the window).
function projectRegimeTransitions(rows,{tradeDates}={}){
 const base={status:'unknown',method:'regime-transition-projection-v1',transitions:[],dwell:{},currentRegime:null,currentSince:null,leftCensored:true,canTrade:false};
 if(!Array.isArray(tradeDates)||tradeDates.length<2||tradeDates.length>5000||!tradeDates.every((d,i)=>dayOK(d)&&(!i||d>tradeDates[i-1]))||
    !Array.isArray(rows)||rows.length<2||rows.length>5000)return {...base,reason:'invalid-transition-scope'};
 const idx=new Map(tradeDates.map((d,i)=>[d,i]));
 if(!rows.every(r=>r&&dayOK(r.date)&&idx.has(r.date)&&(REGIMES.includes(r.regime)||r.regime==='unknown'||r.regime===null)&&dayOK(r.knownAt)&&r.knownAt>=r.date)||
    rows.some((r,i)=>i&&idx.get(r.date)!==idx.get(rows[i-1].date)+1))return {...base,reason:'rows-not-consecutive-or-knownAt-invalid'};
 const transitions=[],dwell={};let unknownSessions=0;
 rows.forEach((r,i)=>{
  if(!REGIMES.includes(r.regime)){unknownSessions++;return;}
  dwell[r.regime]=(dwell[r.regime]||0)+1;
  const prev=rows[i-1];
  if(i&&REGIMES.includes(prev.regime)&&prev.regime!==r.regime)transitions.push({date:r.date,from:prev.regime,to:r.regime});
 });
 const last=rows.at(-1);let since=null;
 if(REGIMES.includes(last.regime)){since=last.date;for(let i=rows.length-2;i>=0;i--){if(rows[i].regime===last.regime)since=rows[i].date;else break;}}
 return {...base,status:'observed-descriptive',reason:null,sessions:rows.length,unknownSessions,transitions,
  transitionCount:transitions.length,dwell,currentRegime:REGIMES.includes(last.regime)?last.regime:null,currentSince:since,
  observedRegimes:Object.keys(dwell).sort()};
}
// DTL 30.a/b/d/e/f/g recovery-order projection. Thresholds are QS/caller
// supplied per dimension (never invented here); recovery needs the crossing
// session plus the next declared session confirming. A missing session makes
// that dimension unknown (no interpolation) without blocking other
// dimensions. 30.c funds is explicitly unknown: price/volume strength is
// not a funds series.
const RECOVERY_DIMENSIONS=['breadth','volume','sector','coreStocks','strategySignals'];
function projectRecoveryOrder({tradeDates,troughDate,dimensions={},thresholds={},asOf}={}){
 const base={status:'unknown',method:'recovery-order-projection-v1',troughDate:dayOK(troughDate)?troughDate:null,order:[],dimensions:{},canTrade:false};
 if(!Array.isArray(tradeDates)||tradeDates.length<3||tradeDates.length>5000||!tradeDates.every((d,i)=>dayOK(d)&&(!i||d>tradeDates[i-1]))||
    !dayOK(troughDate)||!dayOK(asOf)||asOf<troughDate)return {...base,reason:'invalid-recovery-scope'};
 const idx=new Map(tradeDates.map((d,i)=>[d,i]));
 if(!idx.has(troughDate))return {...base,reason:'trough-not-declared-trade-date'};
 const endIdx=tradeDates.filter(d=>d<=asOf).length-1;
 if(endIdx<=idx.get(troughDate))return {...base,reason:'no-session-after-trough'};
 const out={};
 for(const dim of RECOVERY_DIMENSIONS){
  const th=thresholds?.[dim],rows=dimensions?.[dim];
  if(!th||typeof th.value!=='number'||!Number.isFinite(th.value)||!['at-or-above','at-or-below'].includes(th.direction)){
   out[dim]={status:'unknown',reason:'qs-threshold-not-supplied',recoveredDate:null};continue;}
  if(!Array.isArray(rows)||!rows.length){out[dim]={status:'unknown',reason:'dimension-series-missing',recoveredDate:null};continue;}
  const byDate=new Map();let invalid=false;
  for(const r of rows){
   if(!r||!dayOK(r.date)||!idx.has(r.date)||typeof r.value!=='number'||!Number.isFinite(r.value)||
      !dayOK(r.knownAt)||r.knownAt<r.date||r.knownAt>asOf||byDate.has(r.date)){invalid=true;break;}
   byDate.set(r.date,r);
  }
  if(invalid){out[dim]={status:'unknown',reason:'dimension-row-invalid-or-duplicate',recoveredDate:null};continue;}
  const window=tradeDates.slice(idx.get(troughDate),endIdx+1);
  if(window.some(d=>!byDate.has(d))){out[dim]={status:'unknown',reason:'dimension-session-gap-no-interpolation',recoveredDate:null,
   missingSessions:window.filter(d=>!byDate.has(d))};continue;}
  const crosses=v=>th.direction==='at-or-above'?v>=th.value:v<=th.value;
  let recovered=null;
  for(let i=1;i<window.length;i++){ // trough session itself cannot be the recovery
   if(crosses(byDate.get(window[i]).value)&&i+1<window.length&&crosses(byDate.get(window[i+1]).value)){recovered=window[i];break;}
  }
  const lastCross=window.length>1&&crosses(byDate.get(window.at(-1)).value)&&!recovered;
  out[dim]=recovered?{status:'recovered-observed',recoveredDate:recovered,
     sessionsFromTrough:idx.get(recovered)-idx.get(troughDate),threshold:th}
   :{status:lastCross?'crossing-unconfirmed':'not-recovered-in-window',recoveredDate:null,threshold:th};
 }
 out.funds={status:'unknown',reason:'funds-series-not-verified-price-strength-not-substitute',recoveredDate:null};
 const recovered=RECOVERY_DIMENSIONS.filter(d=>out[d].status==='recovered-observed')
  .sort((a,b)=>out[a].recoveredDate.localeCompare(out[b].recoveredDate)||a.localeCompare(b));
 const order=[];for(const d of recovered){const g=order.at(-1);
  if(g&&g.recoveredDate===out[d].recoveredDate)g.dimensions.push(d);
  else order.push({recoveredDate:out[d].recoveredDate,sessionsFromTrough:out[d].sessionsFromTrough,dimensions:[d]});}
 return {...base,status:recovered.length?'observed-descriptive':'unknown',
  reason:recovered.length?null:'no-dimension-recovered-or-all-unknown',dimensions:out,order,
  unrecovered:RECOVERY_DIMENSIONS.filter(d=>out[d].status!=='recovered-observed')};
}
module.exports={classifyObservedMarket,SCORE_KEYS,REGIMES,RECOVERY_DIMENSIONS,projectRegimeTransitions,projectRecoveryOrder};
