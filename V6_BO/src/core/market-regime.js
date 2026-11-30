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
module.exports={classifyMarket};
