'use strict';
// Bounded, read-only consumer of the EXISTING stage-four formulas. It uses
// separately receipted complete daily bars; it never supplies production votes.
const crypto=require('node:crypto');
const {rsrsSeries}=require('./research-rsrs');
const {theilSenSeries}=require('./research-theil-sen');
const {kalmanLocalTrend}=require('./research-kalman-trend');
const {fracDiffSeries}=require('./research-fracdiff');
const {causalCycleSeries}=require('./research-causal-cycle');
const {momentumSplit}=require('./research-momentum-split');
const {fip}=require('./research-fip');
const {riskAdjustedStrength}=require('./research-risk-adjusted-strength');
const {trendScanLabels}=require('./research-trend-scan-labels');
const flags=Object.freeze({researchOnly:true,canTrade:false,canNotify:false,canTrain:false,productionWeightsChanged:false});
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const day=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const stamp=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
const sha=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const tasks=[['A01','RSRS 高低价回归'],['A02','Theil–Sen 稳健趋势'],['A03','因果局部趋势'],['A04','固定宽度分数阶差分'],['A05','单边周期滤波'],['A06','中期动量与近月反转'],['A07','信息连续性与跳跃'],['A08','风险调整强度'],['E01','未来趋势成熟标签']];
const units={A01:'斜率及R²无量纲',A02:'原价格单位/交易观察',A03:'原价格单位及原价格单位/交易观察',A04:'原价格单位（固定差分权重）',A05:'原价格单位（初始化误差假设）',A06:'百分比',A07:'无量纲及百分比',A08:'原始收益百分比；风险为小数收益',E01:'t统计量；仅未来成熟目标'};
function invalid(series,asOf){
 if(!series||!/^\d{6}$/.test(series.symbol||'')||!['unadjusted','qfq','hfq'].includes(series.priceBasis)||typeof series.source!=='string'||!series.source.trim())return '来源、证券或复权身份不完整';
 if(series.inputIssue)return series.inputIssue;
 if(!Array.isArray(series.bars)||!series.bars.length||series.bars.length>601)return '日线历史不足或超过601根交互预算';
 let previous='';
 for(const b of series.bars){
  if(!b||!day(b.date)||b.date<=previous||b.code&&b.code!==series.symbol||b.priceBasis&&b.priceBasis!==series.priceBasis)return '交易日期、排序、证券或复权口径冲突';
  previous=b.date;
  const end=Date.parse(b.date+'T15:00:00+08:00');
  if(!stamp(b.knownAt)||b.knownAt<end||b.knownAt>asOf||end>asOf||b.complete===false||b.closed===false)return '日线尚未完成或真实取得时点不可核验';
  if(!['open','high','low','close'].every(k=>finite(b[k])&&b[k]>0)||b.high<Math.max(b.open,b.close,b.low)||b.low>Math.min(b.open,b.close,b.high))return 'OHLC数值或高低价关系不合法';
 }
 return null;
}
function nonfinite(value){
 if(typeof value==='number')return !finite(value);
 if(!value||typeof value!=='object')return false;
 return Object.values(value).some(nonfinite);
}
function current(result,fields){
 // A failed calculation can retain a valid historical prefix. That prefix
 // cannot certify the final input date as a successful current indicator.
 if(result.status==='unknown'&&result.points?.length)return {status:'unknown',reason:result.reason||null,metrics:null,
  coverage:result.coverage||null,...(result.failedAt?{failedAt:result.failedAt}:{})};
 const p=result.points?.at(-1);
 return {status:p?.status||result.status,reason:p?.reason||result.reason||null,
  metrics:p?Object.fromEntries(fields.map(k=>[k,p[k]??null])):{},coverage:result.coverage||null};
}
function calculate(id,bars,series){
 switch(id){
  case 'A01':return current(rsrsSeries(bars),['slope','r2','zscore','zscoreHistory']);
  case 'A02':return current(theilSenSeries(bars.slice(-30)),['theilSen','ols','divergence','pairs']);
  case 'A03':return current(kalmanLocalTrend(bars),['level','slope','ema','observed']);
  case 'A04':{const r=fracDiffSeries(bars.map(b=>b.close)),p=r.points.at(-1);return {status:p?.windowComplete?'ok':'warmup',reason:r.reason||(!p?.windowComplete?'固定默认差分窗未完整':null),metrics:{value:p?.value??null,width:r.width??null,d:r.d??null,tau:r.tau??null},coverage:r.coverage,parameterSelection:'事前固定研究默认值；未据本样本选择参数'};}
  case 'A05':{const r=causalCycleSeries(bars),p=r.points?.at(-1);return {...current(r,['value']),initialization:r.warmup||null,reason:p?.status==='warmup'?'尚未满足事前初始化误差预算；不是预测稳定性结论':r.reason||null};}
  case 'A06':{const r=momentumSplit(bars);return {status:r.status,reason:r.reason,metrics:{midMomentumPct:r.midMomentumPct,nearReversalPct:r.nearReversalPct},coverage:r.coverage,window:r.window||null};}
  case 'A07':{const r=fip(bars);return {status:r.status,reason:r.reason,metrics:{fip:r.fip,totalReturnPct:r.totalReturnPct,topFivePctAbsoluteReturnShare:r.topDecileShare},coverage:r.coverage,counts:r.counts?{...r.counts,limitTruncatedDays:null}:null,limitations:['未取得日期化逐日制度状态，涨跌停截断日数未知；零收益不等于停牌。']};}
  case 'A08':{const r=riskAdjustedStrength(bars);return {status:r.status,reason:r.reason,metrics:{totalReturnPct:r.totalReturnPct,downsideDeviation:r.downsideDeviation,robustVol:r.robustVol,residualRisk:r.residualRisk,...r.scores},coverage:r.coverage,limitations:['未提供同期同源市场收益，残差风险及残差强度未知；未进入排名。']};}
  case 'E01':{const r=trendScanLabels(bars),p=r.labels.findLast(l=>l.status==='ok');return {status:p?'mature-label-only':'unknown',reason:p?null:'没有完整的最远未来观察窗',metrics:p?{direction:p.direction,tStat:p.tStat,selectedHorizon:p.horizon}:null,label:p?{signalDay:p.day,labelKnownDay:p.labelKnownDay,selectedWindowEndDay:p.selectedWindowEndDay,inputKnownAt:Math.max(...series.bars.slice(p.index,p.labelKnownIndex+1).map(b=>b.knownAt))}:null,coverage:{mature:r.matureCount??0,immature:r.immatureCount??r.labels.length},limitations:['只可用作未来已成熟的研究目标；禁止作为当时实时输入或宣称成交。']};}
 }
}
function buildStage4IndicatorEvidence({ohlcSeries=[],asOf=Date.now()}={}){
 if(!stamp(asOf)||!Array.isArray(ohlcSeries)||ohlcSeries.length>4)throw Error('第四阶段指标输入超过原交互预算');
 const series=ohlcSeries.map(s=>{
  const reason=invalid(s,asOf),bars=reason?[]:s.bars.map(b=>({...b,day:b.date}));
  const inputFingerprint=sha({symbol:s?.symbol??null,source:s?.source??null,priceBasis:s?.priceBasis??null,bars:reason?[]:s.bars});
  const inputKnownAt=bars.length?Math.max(...bars.map(b=>b.knownAt)):null;
  const input={symbol:s?.symbol??null,source:typeof s?.source==='string'&&!/[/:\\]|token|secret|password/i.test(s.source)?s.source.slice(0,128):'原来源（去敏）',priceBasis:s?.priceBasis??null,sampleSet:s?.sampleSet??'unknown',inputKnownAt,inputFingerprint,observedThrough:bars.at(-1)?.day??null,bars:bars.length};
  const baseline=bars.length>=21?{status:'descriptive-only',window:20,returnPct:(bars.at(-1).close/bars.at(-21).close-1)*100,priorHigh:Math.max(...bars.slice(-21,-1).map(b=>b.high)),close:bars.at(-1).close}:null;
  const items=tasks.map(([taskId,title])=>{
   let r=reason?{status:'unknown',reason,metrics:null}:calculate(taskId,bars,s);
   if(nonfinite(r))r={status:'unknown',reason:'统计结果超出有限数值范围',metrics:null};
   return {taskId,title,unit:units[taskId],...r,inputKnownAt,evidenceIds:[inputFingerprint],independentGain:'not-evaluated',...flags};
  });
  return {...input,baseline:baseline&&!nonfinite(baseline)?baseline:null,items,...flags};
 });
 return {schemaVersion:1,protocol:'stage4-original-indicator-evidence-v1',status:series.length?'research-only':'not-evaluated',reason:series.length?null:'未取得有明确来源、复权和真实取得时间的完整日K',asOf,series,...flags};
}
module.exports={buildStage4IndicatorEvidence};
