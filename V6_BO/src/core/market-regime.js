'use strict';

/**
 * 市场环境识别：把“什么时候适合趋势/突破/反转”统一成一个可解释输出。
 * 输入为已归一化的市场快照；旧评分中的中性占位与实际观测分开。
 */
function n(v,d=0) {
  // Number(null), Number('') and Number(false) all equal zero; those are
  // missing observations, not observed market scores of zero.
  if ((typeof v!=='number'&&typeof v!=='string') ||
      (typeof v === 'string' && v.trim() === '')) return d;
  const value = Number(v);
  return Number.isFinite(value)&&value>=0&&value<=100 ? value : d;
}
const clamp=(v,a=0,b=100)=>Math.max(a,Math.min(b,v));
function legacyInput(v){
  // Preserve the original weighting calculation separately from observation
  // validation. In particular, an out-of-range high risk was clamped to 100;
  // calling it unknown must never replace that defensive weight with 50.
  if(v===null||v===undefined||typeof v==='boolean'||typeof v==='string'&&v.trim()==='')return 50;
  const value=Number(v);
  return Number.isFinite(value)?clamp(value):50;
}

function classifyMarket(snapshot={}) {
  const keys={breadth:'breadthScore',trend:'indexTrendScore',volume:'marketVolumeScore',
    risk:'riskScore',volatility:'volatilityScore',sentiment:'sentimentScore'};
  const observedInputs=Object.fromEntries(Object.entries(keys).map(([label,key])=>
    [label,snapshot!=null&&Object.hasOwn(snapshot,key)?n(snapshot[key],null):null]));
  const missingFields=Object.entries(keys).filter(([label])=>observedInputs[label]===null).map(([,key])=>key);
  // Keep the original research score calculation for compatibility. These
  // diagnostic defaults must never be displayed as measured market facts.
  const {breadth,trend,volume,risk,volatility,sentiment}=Object.fromEntries(
    Object.entries(keys).map(([label,key])=>[label,legacyInput(snapshot?.[key])]));

  const attack=0.28*breadth+0.28*trend+0.16*volume+0.16*sentiment-0.12*risk;
  const defensive=0.45*risk+0.30*volatility+0.25*(100-breadth);
  let regime='neutral';
  if (attack>=66 && defensive<48) regime='risk_on';
  else if (defensive>=60) regime='risk_off';
  else if (trend>=60 && breadth>=52) regime='trend';
  else if (volatility>=65 && trend<50) regime='mean_reversion';

  const weights={
    trend: regime==='risk_off'?0.65:regime==='risk_on'?1.2:1,
    breakout: regime==='risk_off'?0.45:regime==='risk_on'?1.3:1,
    momentum: regime==='risk_off'?0.55:regime==='risk_on'?1.2:1,
    reversal: regime==='mean_reversion'?1.3:regime==='trend'?0.75:1,
    quality: regime==='risk_on'?0.9:1.15,
    risk: regime==='risk_on'?0.9:1.35
  };
  return {
    regime,
    attackScore:+clamp(attack).toFixed(2),
    defensiveScore:+clamp(defensive).toFixed(2),
    weights,
    inputs:{breadth,trend,volume,risk,volatility,sentiment},
    observedInputs,observationStatus:missingFields.length===0?'complete':missingFields.length===6?'unknown':'partial',
    observedRegime:missingFields.length===0?regime:null,
    coverage:{observed:6-missingFields.length,required:6,missingFields},
    inputMeaning:'inputs/attackScore/defensiveScore保留原评分、数值截断与风险权重；缺项的50仅为旧计算占位，不以未知替换原高风险；真实观测见observedInputs；完整分数不认证来源或时效'
  };
}

const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&
 Number.isFinite(Date.parse(d+'T00:00:00Z'))&&
 new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const fin=x=>typeof x==='number'&&Number.isFinite(x);
const cnt=x=>Number.isSafeInteger(x)&&x>=0;
/**
 * Same-window index/breadth facts (09.k/09.s/10.a/14.a). Descriptive only:
 * classification comes from the supplied same-day observations, never from a
 * preset bull/bear assumption and never from a single index standing in for
 * the market. A session missing any required field is unknown for the
 * sections that need it, not zero-filled. "Weight support" is reported as
 * the observed sign pattern (index up while advancers are a minority); it is
 * not proof that heavyweights caused the index move. Long-window section
 * reports observed drift/turnover/breadth trends; weak rebounds are counted
 * against the caller-supplied rebound definition or stay unknown.
 */
function projectIndexBreadthDivergence(series,{weakRebound=null}={}){
 const base={mode:'index-breadth-divergence-v1',status:'unknown',researchOnly:true,
  canTrade:false,acceptanceClaimed:false,sessions:[],divergenceDays:0,
  weightSupportPatternDays:0,earningEffect:null,riskFacts:null,longWindow:null,reason:null};
 if(!Array.isArray(series)||!series.length||series.length>5000)
  return {...base,reason:'series-required'};
 const sessions=[];let prev=null;
 for(const r of series){
  if(!r||!validDay(r.date)||(prev&&r.date<=prev))return {...base,reason:'invalid-or-unordered-date'};
  prev=r.date;
  const denom=cnt(r.advancers)&&cnt(r.decliners)&&(r.advancers+r.decliners)>0?
   r.advancers+r.decliners+(r.flat===undefined?0:cnt(r.flat)?r.flat:NaN):null;
  const advShare=denom?r.advancers/denom:null;
  const indexKnown=fin(r.indexReturnPct)&&r.indexReturnPct>=-100;
  const limitKnown=cnt(r.limitDown)&&denom>0;
  const divergence=indexKnown&&advShare!==null&&
   ((r.indexReturnPct>0&&advShare<0.5)||(r.indexReturnPct<0&&advShare>0.5));
  sessions.push({date:r.date,indexReturnPct:indexKnown?r.indexReturnPct:null,
   advShare:advShare===null?null:+advShare.toFixed(6),
   limitDownShare:limitKnown?+(r.limitDown/denom).toFixed(6):null,
   turnover:fin(r.turnover)&&r.turnover>=0?r.turnover:null,
   divergence:indexKnown&&advShare!==null?divergence:null,
   weightSupportPattern:indexKnown&&advShare!==null?
    (r.indexReturnPct>0&&advShare<0.5):null});
 }
 const known=sessions.filter(s=>s.divergence!==null);
 const shares=sessions.filter(s=>s.advShare!==null).map(s=>s.advShare);
 const half=Math.floor(shares.length/2);
 const mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
 const earningEffect=shares.length>=4?{
   firstHalfAdvShare:+mean(shares.slice(0,half)).toFixed(6),
   secondHalfAdvShare:+mean(shares.slice(shares.length-half)).toFixed(6),
   deteriorating:mean(shares.slice(shares.length-half))<mean(shares.slice(0,half)),
   sessions:shares.length}:null;
 const riskSessions=sessions.filter(s=>s.limitDownShare!==null&&s.advShare!==null);
 const riskFacts=riskSessions.length?{
   maxLimitDownShare:Math.max(...riskSessions.map(s=>s.limitDownShare)),
   minAdvShare:Math.min(...riskSessions.map(s=>s.advShare)),
   sessions:riskSessions.length,
   note:'描述性风险事实；不预设牛熊、不以单指数代全市，风险等级阈值归QS'}:null;
 const idx=sessions.filter(s=>s.indexReturnPct!==null);
 const turns=sessions.filter(s=>s.turnover!==null).map(s=>s.turnover);
 const thalf=Math.floor(turns.length/2);
 let weakRebounds=null;
 if(weakRebound&&fin(weakRebound.maxIndexReturnPct)&&weakRebound.maxIndexReturnPct>0&&
    fin(weakRebound.maxAdvShare)&&weakRebound.maxAdvShare>0&&weakRebound.maxAdvShare<1){
  weakRebounds=sessions.filter(s=>s.indexReturnPct!==null&&s.advShare!==null&&
   s.indexReturnPct>0&&s.indexReturnPct<=weakRebound.maxIndexReturnPct&&
   s.advShare<=weakRebound.maxAdvShare).length;
 }
 const longWindow=idx.length>=2?{
   sessions:idx.length,
   cumulativeIndexReturnPct:+((idx.reduce((a,s)=>a*(1+s.indexReturnPct/100),1)-1)*100).toFixed(6),
   turnoverFirstHalfMean:thalf?+mean(turns.slice(0,thalf)).toFixed(6):null,
   turnoverSecondHalfMean:thalf?+mean(turns.slice(turns.length-thalf)).toFixed(6):null,
   turnoverShrinking:thalf?mean(turns.slice(turns.length-thalf))<mean(turns.slice(0,thalf)):null,
   weakReboundDays:weakRebounds,
   weakReboundBasis:weakRebounds===null?'unknown-qs-definition-required':'caller-supplied'}:null;
 return {...base,status:known.length?'descriptive-unverified':'unknown',
  sessions,divergenceDays:known.filter(s=>s.divergence).length,
  weightSupportPatternDays:known.filter(s=>s.weightSupportPattern).length,
  knownSessions:known.length,unknownSessions:sessions.length-known.length,
  earningEffect,riskFacts,longWindow};
}
module.exports={classifyMarket,projectIndexBreadthDivergence};
