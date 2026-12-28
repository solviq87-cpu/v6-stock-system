'use strict';
/**
 * G1/G2 read-only orchestration for the "筑底启动 / 隔夜低开风险"专项留出验证.
 * No new backtest engine: existing holdout / walk-forward / frozen-rule audit /
 * pattern-outcome / cost-stress / analytics calibers are reused as evidence
 * providers only. No weights, thresholds, returns, upward probabilities,
 * orders, notifications or production promotion. Missing evidence stays unknown.
 */
const crypto=require('node:crypto');
const {holdoutBacktest}=require('./holdout-backtest');
const {walkForward}=require('./research-v2-walk-forward-backtest');
const {evaluatePublicRuleForwardAudit}=require('./public-rule-forward-audit');
const {studyPatternOutcomes}=require('./pattern-outcome-study');
const {METRICS}=require('../core/product-quality-evaluation');
const {costStress}=require('./cost-stress');

const REUSE=Object.freeze({
 holdoutBacktest:'src/strategy/holdout-backtest.js:9',
 walkForward:'src/strategy/research-v2-walk-forward-backtest.js:36',
 evaluatePublicRuleForwardAudit:'src/strategy/public-rule-forward-audit.js:169',
 byHorizon:'src/strategy/public-rule-forward-audit.js:243',
 limitations:'src/strategy/public-rule-forward-audit.js:268',
 confusion:'src/strategy/pattern-outcome-study.js:49',
 falsePositiveRate:'src/strategy/pattern-outcome-study.js:52',
 missedPositiveRate:'src/strategy/pattern-outcome-study.js:54',
 costDrawdownCaliber:'src/core/shortline/backtest-analytics.mjs:81',
 costConvention:'src/core/shortline/backtest-analytics.mjs:83',
 completeReviewUniverse:'src/core/product-quality-evaluation.js:139',
 costStress:'src/strategy/cost-stress.js:29',
 auctionLowOpen:'src/core/shortline/recognize.mjs:89',
 significantLowOpen:'src/core/shortline/stock-risk-evidence.mjs:623',
 lockedLimitTradability:'src/strategy/walk-forward-backtest.js:74',
 adverseExcursion:'src/core/market-mechanism-risk.js:245',
 displayOnlyDiscoveryClock:'public/nova/opportunity-radar.js:400'
});
const HORIZONS=[1,5,20,60];
const SCENARIOS=['baseline','doubleFee','doubleSlip','combined'];
const FORBIDDEN_SOURCE=/mock|simulat|fixture|synthetic|dummy|fabricat|stub|test[-_ ]?sample/i;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const round=x=>Number(x.toFixed(4));
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&
 Number.isFinite(Date.parse(x+'T00:00:00Z'))&&
 new Date(Date.parse(x+'T00:00:00Z')).toISOString().slice(0,10)===x;
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const text=x=>typeof x==='string'&&x.trim().length>0;
const isoTime=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&/^\d{4}-\d{2}-\d{2}T/.test(x);
const sha=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');

/** Every metric block keeps the same honest skeleton: never fill zeros. */
function block(label,extra={}){
 return {label,status:'insufficient-evidence',evidenceSource:'insufficient-evidence',
  sampleSize:null,probability:null,threshold:'insufficient-evidence',
  weight:null,returnPct:null,...extra};
}
function horizonRow(h){
 return {horizon:h,status:'insufficient-evidence',evidenceSource:REUSE.byHorizon,
  sampleSize:null,signals:null,modeled:null,blocked:{},
  winRatePct:null,averageNetReturnPct:null,worstNetReturnPct:null,
  realizedTradingReturn:false,statisticallyCertified:false};
}
function emptyReport(input,reason,reused){
 const horizons=Array.isArray(input.horizons)&&input.horizons.length?input.horizons:HORIZONS;
 return {...flags(input),status:'unknown',unknownReason:reason,
  dataset:null,configuration:{horizons:horizons.slice()},
  byHorizon:Object.fromEntries(horizons.map(h=>[h,horizonRow(h)])),
  reused,metrics:emptyMetrics(),
  limitations:LIMITATIONS};
}
function flags(input){
 return {schemaVersion:1,mode:'launch-gap-holdout-validation',
  researchOnly:true,canTrade:false,canNotify:false,weightsChanged:false,
  autoPromotion:false,historicalOnly:true,verifiedLive:false,
  prospective:false,prospectiveStatus:'historical-holdout-only',
  source:typeof input.source==='string'?input.source:null,
  provider:text(input.provider)?input.provider:null,
  datasetFingerprint:sha(input)};
}
function emptyMetrics(){
 return {
  discoveryClock:block('发现时间（首次可知时钟）'),
  confusionMatrix:block('误报/漏报混淆矩阵'),
  breakoutFailureRate:block('突破失败率'),
  lowOpenBeyond3And5Pct:block('低开超过 3% 与 5% 的概率'),
  maxAdverseExcursion:block('最大不利波动'),
  tradingCostAndTradability:block('交易成本与可成交性')
 };
}
const LIMITATIONS=[
 '仅在同一份预先指定留出样本与显式交易日历上做只读编排；没有在训练段拟合参数，不能宣称完成模型训练或规则有效性认证',
 '六类专有指标并列只汇总既有证据口径与样本量；缺少证据时保留 insufficient-evidence，不补零、不把描述性假设升级为概率',
 '突破失败率与低开分档只消费既有证据标注（竞价低开 / 显著低开 ≤−5%），不新增阈值判定，也不构成上涨概率或收益承诺',
 '低开概率仅在完整复核范围且样本齐全时给出观测频率；缺证据时为空，不引用描述性假设或校准概率',
 '混淆矩阵复用同股命中/未命中日期的历史条件关联且须完整事件复核范围；不是全市场漏选率、因果或独立样本认证',
 '发现时间只记录首次可知时钟；展示字段 firstDiscoveredAt 不是回测指标，未来时点证据一律拒绝',
 '最大不利波动与成本/回撤沿用既有度量与往返费用、单边滑点口径；买卖受阻及未验收样本保留且不计成胜率',
 '一字涨停买入/一字跌停卖出及未知制度仅按既有可成交性说明保留，不保证其他状态可成交',
 '报告保持 researchOnly / canTrade:false / canNotify:false / weightsChanged:false / prospective:false；验证通过前不得调整正式规则、权重或阈值'
];

/** Hard gates throw; genuinely absent data returns status:'unknown'. */
function strictGates(input){
 if(!plain(input))throw Error('输入需要离线历史样本 JSON 对象');
 const origin=[input.source,input.provider,input.origin,input.datasetId,
  input.priceAdjustment?.provider,input.dataProvenance?.mode];
 const stocks=Array.isArray(input.stocks)?input.stocks:[];
 for(const s of stocks){
  if(!plain(s))continue;
  origin.push(s.source,s.provider,s.priceBasis);
  for(const b of Array.isArray(s.bars)?s.bars:[])if(plain(b))origin.push(b.source,b.provider);
 }
 if(origin.some(x=>typeof x==='string'&&FORBIDDEN_SOURCE.test(x)))
  throw Error('拒绝 mock/simulated/fixture/synthetic 来源标识：只接受真实已有历史样本');
 if(!Array.isArray(input.tradeDates)||!input.tradeDates.length)
  throw Error('需要显式交易日历 tradeDates');
 const dates=input.tradeDates;
 if(dates.length>1000||dates.some((d,i)=>!day(d)||(i>0&&d<=dates[i-1])))
  throw Error('交易日历需为递增且无重复的日期');
 const index=new Map(dates.map((d,i)=>[d,i]));
 for(const s of stocks){
  if(!Array.isArray(s.bars))continue;
  let previous=null;
  for(const b of s.bars){
   if(!plain(b)||!index.has(b.date))throw Error('bars 与 tradeDates 不对齐');
   const i=index.get(b.date);
   if(previous!==null&&i!==previous+1)throw Error('bars 与 tradeDates 不对齐');
   previous=i;
  }
 }
 const horizons=Array.isArray(input.horizons)?input.horizons:HORIZONS;
 if(horizons.length>4||horizons.some(h=>!Number.isSafeInteger(h)||h<1||h>60)||
    new Set(horizons).size!==horizons.length)throw Error('独立战法未来验证窗口参数无效');
 if(!Number.isSafeInteger(input.splitDay))return {unknown:'缺少样本内分割点',dates,horizons};
 if(input.splitDay<1||input.splitDay>=dates.length)
  throw Error('分割点须在显式交易日历样本内');
 const shortest=stocks.length?Math.min(...stocks.map(s=>Array.isArray(s.bars)?s.bars.length:0)):0;
 if(shortest&&input.splitDay>=shortest)throw Error('分割点须在样本内，样本外区间越界');
 return {dates,horizons,index};
}

/** Existing engines are only evidence providers; never copy modeled returns. */
function runEngine(name,source,fn){
 try{
  const result=fn();
  if(!plain(result))return {engine:name,evidenceSource:source,status:'insufficient-evidence',reason:'引擎未返回可核对报告'};
  return {engine:name,evidenceSource:source,status:'evaluated',
   evidenceKeys:Object.keys(result).sort(),
   ...(text(result.method)?{method:result.method}:{})};
 }catch(e){return {engine:name,evidenceSource:source,status:'insufficient-evidence',reason:e.message};}
}
function reuseEngines(input,facts){
 const args={...input};
 return [
  runEngine('holdoutBacktest',REUSE.holdoutBacktest,()=>holdoutBacktest(args)),
  runEngine('walkForward',REUSE.walkForward,()=>walkForward(args)),
  runEngine('evaluatePublicRuleForwardAudit',REUSE.evaluatePublicRuleForwardAudit,
   ()=>evaluatePublicRuleForwardAudit(args)),
  runEngine('costStress',REUSE.costStress,()=>costStress(args)),
  runEngine('studyPatternOutcomes',REUSE.confusion,()=>studyPatternOutcomes(
   Array.isArray(input.stocks)?input.stocks[0]:{},
   {asOf:Number.isSafeInteger(facts.asOf)?facts.asOf:undefined,tradeDates:input.tradeDates}))
 ];
}
const completeUniverse=facts=>facts.completeReviewUniverse===true&&
 Number.isSafeInteger(facts.reviewUniverseSize)&&facts.reviewUniverseSize>0;
/** Only a complete, fully labelled universe may yield an observed frequency. */
function observedFrequency(numerator,denominator,facts){
 if(!completeUniverse(facts)||denominator!==facts.reviewUniverseSize||denominator<=0||
    !Number.isSafeInteger(numerator)||numerator<0||numerator>denominator)return null;
 return round(numerator/denominator);
}

function discoveryClock(facts,asOf){
 const b=block('发现时间（首次可知时钟）',{
  caliberSource:REUSE.displayOnlyDiscoveryClock,
  clockBasis:'首次可知时钟，不作为回测收益指标',
  earliestFirstKnownAt:null,latestFirstKnownAt:null,futureEvidenceRejected:null});
 const rows=Array.isArray(facts.discoveries)?facts.discoveries.filter(x=>plain(x)&&
  day(x.signalDate)&&isoTime(x.firstKnownAt)&&text(x.evidenceId)):[];
 if(!rows.length)return b;
 const times=rows.map(x=>Date.parse(x.firstKnownAt));
 const future=times.filter(t=>Number.isSafeInteger(asOf)&&t>asOf).length;
 if(future)return {...b,status:'unknown',sampleSize:rows.length,
  futureEvidenceRejected:future,
  reason:'存在晚于核查时点的证据，不能作为首次可知时钟'};
 return {...b,status:'descriptive-only',evidenceSource:[...new Set(rows.map(x=>x.evidenceId))],
  sampleSize:rows.length,earliestFirstKnownAt:new Date(Math.min(...times)).toISOString(),
  latestFirstKnownAt:new Date(Math.max(...times)).toISOString(),futureEvidenceRejected:0};
}
function confusionMatrix(facts,reused){
 const b=block('误报/漏报混淆矩阵',{
  caliberSources:[REUSE.confusion,REUSE.completeReviewUniverse],
  confusion:null,falsePositiveRate:null,missedPositiveRate:null,
  completeReviewUniverse:facts.completeReviewUniverse===true});
 if(!completeUniverse(facts))return {...b,reason:'事件复核范围不完整或应取得样本分母缺失，不能声称无误报或零漏报'};
 const pairs=Array.isArray(facts.confusion)?facts.confusion.filter(x=>plain(x)&&
  Number.isSafeInteger(x.truePositive)&&Number.isSafeInteger(x.falsePositive)&&
  Number.isSafeInteger(x.falseNegative)&&Number.isSafeInteger(x.trueNegative)):[];
 if(!pairs.length)return {...b,reason:'缺少既有同股命中/未命中日期的混淆矩阵证据'};
 const c={truePositive:0,falsePositive:0,falseNegative:0,trueNegative:0,denominator:0};
 for(const p of pairs)for(const k of ['truePositive','falsePositive','falseNegative','trueNegative'])c[k]+=p[k];
 c.denominator=c.truePositive+c.falsePositive+c.falseNegative+c.trueNegative;
 if(c.denominator!==facts.reviewUniverseSize)
  return {...b,status:'unknown',sampleSize:c.denominator,confusion:c,
   reason:'混淆矩阵分母与完整复核范围不一致，未知不补零'};
 const fp=c.falsePositive+ c.trueNegative,fn=c.truePositive+c.falseNegative;
 return {...b,status:'descriptive-only',evidenceSource:REUSE.confusion,
  sampleSize:c.denominator,confusion:c,
  falsePositiveRate:fp?round(c.falsePositive/fp):null,
  missedPositiveRate:fn?round(c.falseNegative/fn):null,
  rateSources:[REUSE.falsePositiveRate,REUSE.missedPositiveRate],
  metricIds:METRICS.filter(m=>['alert-false-positive','alert-missed-event'].includes(m.id)).map(m=>m.id),
  reusedEngines:reused.filter(r=>r.engine==='studyPatternOutcomes').map(r=>r.status),
  prospective:false,canTrade:false,canNotify:false};
}
function breakoutFailureRate(facts){
 const b=block('突破失败率',{
  evidenceSource:'insufficient-evidence',caliber:'既有 false_breakout/failed_breakout 证据标注',
  failures:null,observedFrequency:null});
 const rows=Array.isArray(facts.breakoutOutcomes)?facts.breakoutOutcomes.filter(x=>plain(x)&&
  day(x.signalDate)&&typeof x.failed==='boolean'&&text(x.evidenceId)):[];
 if(!rows.length)return b;
 const failures=rows.filter(x=>x.failed).length;
 const frequency=observedFrequency(failures,rows.length,facts);
 return {...b,status:frequency===null?'unknown':'descriptive-only',
  evidenceSource:rows[0].evidenceId,sampleSize:rows.length,failures,
  observedFrequency:frequency,probability:null,
  ...(frequency===null?{reason:'完整复核范围或应取得样本分母缺失，未知不补零'}:{}),
  noNewThreshold:true};
}
function lowOpenBeyond3And5Pct(facts){
 const b=block('低开超过 3% 与 5% 的概率',{
  evidenceSource:'insufficient-evidence',upwardProbability:null,
  buckets:{
   beyond3Pct:{caliber:'复用 '+REUSE.auctionLowOpen+' 竞价低开既有证据标注，不新增阈值判定',
    status:'insufficient-evidence',evidenceSource:'insufficient-evidence',sampleSize:null,
    observed:null,observedFrequency:null,probability:null},
   beyond5Pct:{caliber:'复用 '+REUSE.significantLowOpen+' 30:0/30:3 显著低开（≤−5%）既有口径',
    status:'insufficient-evidence',evidenceSource:'insufficient-evidence',sampleSize:null,
    observed:null,observedFrequency:null,probability:null}}});
 const rows=Array.isArray(facts.lowOpenBands)?facts.lowOpenBands.filter(x=>plain(x)&&
  day(x.date)&&text(x.evidenceId)&&['low-open-beyond-3','significant-low-open-5','30:0','30:3'].includes(x.band)):[];
 if(!rows.length)return {...b,reason:'缺少既有竞价低开/显著低开证据分档，描述性假设不升级为概率'};
 const bands={beyond3Pct:rows.filter(x=>x.band==='low-open-beyond-3'),
  beyond5Pct:rows.filter(x=>['significant-low-open-5','30:0','30:3'].includes(x.band))};
 const buckets={};
 for(const [key,list] of Object.entries(bands)){
  const frequency=observedFrequency(list.length,rows.length,facts);
  buckets[key]={...b.buckets[key],status:frequency===null?'unknown':'descriptive-only',
   evidenceSource:list.length?list[0].evidenceId:b.buckets[key].evidenceSource,
   sampleSize:list.length||null,observed:list.length||null,
   observedFrequency:frequency,probability:frequency,
   probabilityBasis:frequency===null?'insufficient-evidence':'observed-historical-frequency-on-complete-review-universe'};
 }
 return {...b,status:'descriptive-only',evidenceSource:[...new Set(rows.map(x=>x.evidenceId))],
  caliberSources:[REUSE.auctionLowOpen,REUSE.significantLowOpen],
  sampleSize:rows.length,buckets,probability:null,
  upwardProbability:null,noNewThreshold:true,descriptiveHypothesisPromoted:false};
}
function maxAdverseExcursion(facts){
 const b=block('最大不利波动',{
  caliberSource:REUSE.adverseExcursion,caliber:'既有 maxFadeFromOpenPct（相对 openPrice）度量',
  worstObservedPct:null,observedValues:null});
 const rows=Array.isArray(facts.adversePaths)?facts.adversePaths.filter(x=>plain(x)&&
  day(x.date)&&finite(x.maxFadeFromOpenPct)&&text(x.evidenceId)):[];
 if(!rows.length)return b;
 const values=rows.map(x=>x.maxFadeFromOpenPct);
 return {...b,status:'descriptive-only',evidenceSource:REUSE.adverseExcursion,
  sampleSize:rows.length,observedValues:values.length,worstObservedPct:round(Math.min(...values)),
  returnPct:null,lookaheadRejected:true};
}
function tradingCostAndTradability(facts,reused){
 const b=block('交易成本与可成交性',{
  caliberSources:[REUSE.costStress,REUSE.costDrawdownCaliber],
  costConvention:'round-trip-fee-bps-and-per-side-slippage（'+REUSE.costConvention+'）',
  scenarios:SCENARIOS.map(name=>({name,status:'insufficient-evidence',changeVsBasePctPoints:null})),
  blockedSessions:null,tradableObservations:null,
  executionVerified:false,canTrade:false,lockedLimitNote:REUSE.lockedLimitTradability,
  costStressAttempt:reused.filter(r=>r.engine==='costStress').map(r=>r.status)[0]||'insufficient-evidence'});
 const c=facts.costEvidence;
 if(!plain(c))return b;
 const blocked=Number.isSafeInteger(c.blockedSessions)&&c.blockedSessions>=0?c.blockedSessions:null;
 const tradable=Number.isSafeInteger(c.tradableObservations)&&c.tradableObservations>=0?c.tradableObservations:null;
 return {...b,status:'descriptive-only',
  evidenceSource:[REUSE.costStress,REUSE.costDrawdownCaliber],
  sampleSize:c.sampleSize===undefined?null:c.sampleSize,
  feeBps:finite(c.feeBps)?c.feeBps:null,
  slippageBps:finite(c.slippageBps)?c.slippageBps:null,
  sellTaxBps:finite(c.sellTaxBps)?c.sellTaxBps:null,
  costBasis:text(c.costBasis)?c.costBasis:'insufficient-evidence',
  blockedSessions:blocked,tradableObservations:tradable,
  returnPct:null,executionVerified:false,canTrade:false};
}

function validateLaunchGapHoldout(input={}){
 const gate=strictGates(input);
 const facts=plain(input.facts)?input.facts:{};
 const reused=reuseEngines(input,facts);
 if(gate.unknown)return {...emptyReport(input,gate.unknown,reused),reused};
 const {dates,horizons}=gate;
 const stocks=Array.isArray(input.stocks)?input.stocks:[];
 const barsPerStock=stocks.length?Math.min(...stocks.map(s=>Array.isArray(s.bars)?s.bars.length:0)):0;
 if(!stocks.length||!barsPerStock)return {...emptyReport(input,'缺少真实历史 K 线样本，未知不补零',reused),reused};
 if(!text(input.provider)||!text(input.priceAdjustment?.provider))
  return {...emptyReport(input,'缺少真实历史样本提供者或未复权价格出处，未知不补零',reused),reused};
 const asOf=Number.isSafeInteger(facts.asOf)?facts.asOf:null;
 const metrics=emptyMetrics();
 metrics.discoveryClock=discoveryClock(facts,asOf);
 metrics.confusionMatrix=confusionMatrix(facts,reused);
 metrics.breakoutFailureRate=breakoutFailureRate(facts);
 metrics.lowOpenBeyond3And5Pct=lowOpenBeyond3And5Pct(facts);
 metrics.maxAdverseExcursion=maxAdverseExcursion(facts);
 metrics.tradingCostAndTradability=tradingCostAndTradability(facts,reused);
 return {...flags(input),status:'descriptive-only',
  dataset:{stocks:stocks.length,barsPerStock,tradeDates:dates.length,
   firstDate:dates[0],lastDate:dates.at(-1),
   splitDay:input.splitDay,inSampleEndDate:dates[input.splitDay-1],
   outOfSampleStartDate:dates[input.splitDay],
   priceBasis:input.priceAdjustment?.mode||null},
  configuration:{horizons:horizons.slice(),splitDay:input.splitDay,parameterTuning:'none',
   completeReviewUniverse:facts.completeReviewUniverse===true},
  byHorizon:Object.fromEntries(horizons.map(h=>[h,horizonRow(h)])),
  reused,metrics,reuseIndex:REUSE,
  forbiddenClaims:{weightsChanged:false,thresholdInvented:false,
   returnPromised:false,upwardProbability:null,descriptiveHypothesisPromoted:false},
  limitations:LIMITATIONS};
}
module.exports={validateLaunchGapHoldout,REUSE};
