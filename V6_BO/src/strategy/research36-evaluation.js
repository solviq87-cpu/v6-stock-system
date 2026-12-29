'use strict';
const crypto=require('node:crypto');
const catalog=require('../../strategies/research36.json');
const {barsToIndicators}=require('./historical-indicators');
const {negativeQuoteDeclaration,declaredDelayedQuote}=require('../core/quote-observation-view');
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const clock=v=>Number.isSafeInteger(v)&&v>0&&v<8e15;
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const canonical=v=>Array.isArray(v)?v.map(canonical):plain(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');
const clone=v=>JSON.parse(JSON.stringify(v));
function getCatalog(){return clone(catalog);}
function settings(config={}){
 if(!plain(config)||Object.keys(config).some(k=>!catalog.strategies.some(s=>s.id===k)))throw Error('未知策略配置');
 return catalog.strategies.map(s=>{
  const c=Object.hasOwn(config,s.id)?config[s.id]:{};
  if(!plain(c)||Object.keys(c).some(k=>!['enabled','weight','thresholds'].includes(k)))throw Error('非法研究配置');
  if(c.enabled!==undefined&&typeof c.enabled!=='boolean')throw Error('启停必须为布尔值');
  if(c.weight!==undefined&&(!finite(c.weight)||c.weight<0||c.weight>100))throw Error('研究权重必须为0至100');
  const thresholds=c.thresholds??{};
  if(!plain(thresholds)||Object.keys(thresholds).some(k=>!s.rules.some(r=>r.field===k)))throw Error('未知条件阈值');
  const rules=s.rules.map(r=>{
   if(!Object.hasOwn(thresholds,r.field))return clone(r);
   const v=thresholds[r.field];
   const valid=r.type==='boolean'?typeof v==='boolean':r.op==='between'?Array.isArray(v)&&v.length===2&&v.every(finite)&&v[0]<=v[1]:finite(v);
   if(!valid)throw Error('条件阈值类型或区间错误');
   return {...r,value:clone(v)};
  });
  return {...s,enabled:c.enabled??s.enabled,weight:c.weight??1,rules};
 });
}
function accepts(value,r){
 switch(r.op){case 'gt':return value>r.value;case 'gte':return value>=r.value;case 'lt':return value<r.value;case 'lte':return value<=r.value;case 'eq':return value===r.value;case 'between':return value>=r.value[0]&&value<=r.value[1];default:throw Error('未知比较符');}
}
// An experimental fixture may still be used in offline research, but explicit
// withdrawal, contradiction, synthetic or invalidation declarations must not
// disappear in a preferred status alias or in an optional knowledge clock.
function declaredProofProblem(p,code,asOf){
 const bad=['simulated','synthetic','mock','fixture','testSample','retracted','withdrawn','revoked','superseded','invalidated','conflict','sourceConflict','stale','expired'];
 const unavailable=v=>typeof v==='string'&&/^(?:unknown|unavailable|missing|partial|partial-evidence|retracted|withdrawn|revoked|superseded|invalid|invalidated|conflict|stale|expired|simulated|simulation|synthetic|mock|fixture|cached?|replay(?:ed)?|delayed)$/i.test(v.trim());
 // Preserve dated research archives. Only explicit negative declarations
 // apply here, never the 15-second live-quote window.
 if(negativeQuoteDeclaration(p)||declaredDelayedQuote(p))return '行情声明为缺失、冲突、延迟、失效或非原始';
 if(bad.some(k=>p[k]===true||p[k]===1||typeof p[k]==='string'&&/^(true|1|是)$/i.test(p[k].trim()))||unavailable(p.status)||unavailable(p.evidenceStatus)||unavailable(p.mode)||
    unavailable(p.feedStatus)||unavailable(p.quoteStatus)||unavailable(p.quoteFreshness)||unavailable(p.quoteMode)||unavailable(p.quality?.status)||p.quality?.usable===false||p.quality?.fresh===false||
    ['retractedAt','withdrawnAt','revokedAt','supersededAt','invalidatedAt','expiredAt'].some(k=>p[k]!=null))return '证据声明冲突、撤回、失效或非真实';
 if([p.symbol,p.securityCode,p.stockCode].some(id=>id!=null&&id!==code))return '证据标的不一致';
 if(p.quoteAt!=null&&(!clock(p.quoteAt)||p.quoteAt!==p.observedAt||
   p.sourceTimestamp!=null&&p.sourceTimestamp!==p.quoteAt))return '报价时点与原始证据不一致';
 if(p.receivedAt!=null&&p.receivedAt>p.availableAt)return '本地接收晚于声明可用时点';
 if(typeof p.source==='string'&&/^(?:unknown|unavailable|missing|pending|n\/a|未知|待核验)$/i.test(p.source.trim()))return '缺少有效来源';
 if(Object.hasOwn(p,'observedThrough')){
  const d=p.observedThrough;
  if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d))||
     new Date(d).toISOString().slice(0,10)!==d||
     Date.parse(d+'T00:00:00+08:00')>Math.min(asOf,p.recordedAt??asOf,p.observedAt??asOf))
    return '观察截止日无效或晚于原证据';
 }
 if(p.revisedAt!=null&&(!clock(p.revisedAt)||p.revisedAt<p.observedAt||p.revisedAt>p.availableAt||
    p.revisedAt>p.recordedAt||p.revisedAt>asOf))return '修订时点无效或未覆盖';
 if(p.expiresAt!=null&&(!clock(p.expiresAt)||p.expiresAt<=asOf))return '证据超过有效期限';
 for(const k of ['sourceTimestamp','knownAt','firstKnownAt','priceKnownAt','receivedAt','retrievedAt']){
  if(p[k]==null)continue;
  if((k==='priceKnownAt'||k==='firstKnownAt'||k==='knownAt')&&p.availableAt!=null&&p[k]>p.availableAt)
   return '首次可知时点晚于声明可得时点';
  if(!clock(p[k])||p[k]>asOf||p[k]>p.recordedAt||k!=='sourceTimestamp'&&p[k]<p.observedAt||k==='sourceTimestamp'&&p[k]>p.observedAt)return '附加证据时点无效或冲突';
 }
 return null;
}
function proofProblem(p,r,code,asOf){
 if(!plain(p))return '缺少字段证据';
 if(p.code!==code)return '证据标的不一致';
 if(Object.hasOwn(p,'field')&&p.field!==r.field)return '证据字段与规则不一致';
 if((Object.hasOwn(p,'partial')&&p.partial!==false)||
    ['final','isFinal','complete','closed','isClosed'].some(k=>Object.hasOwn(p,k)&&p[k]!==true))return '证据不完整或尚未定稿';
 if(typeof p.source!=='string'||!p.source.trim()||typeof p.evidenceId!=='string'||!p.evidenceId.trim())return '缺少来源或证据引用';
 if(p.simulated===true||p.retracted===true)return '模拟或已撤销证据';
 if(![p.observedAt,p.availableAt,p.recordedAt].every(clock))return '缺少原始、可得或记录时点';
 if(p.observedAt>p.availableAt||p.availableAt>p.recordedAt||p.recordedAt>asOf)return '未来或不一致时点';
 // Direct imports have no enclosing backtest day. Bind explicit dates to
 // the original observation, allowing a later review of an older snapshot.
 for(const key of ['date','tradeDate','signalDate','observedThrough']){
  if(!Object.hasOwn(p,key))continue;
  const d=p[key],utc=typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)?Date.parse(d):NaN;
  if(!finite(utc)||new Date(utc).toISOString().slice(0,10)!==d)return '证据日期无效';
  const start=utc-8*3600000,end=start+86400000;
  if(key==='signalDate'){
   if(start>asOf||p.recordedAt>=end)return '信号日期晚于研究时点或早于证据入档';
  }else if(start>p.observedAt||key==='tradeDate'&&(p.observedAt>=end||Object.hasOwn(p,'date')&&p.date!==d)){
   return '证据日期无效或与观察时点不一致';
  }else if(end<=asOf-r.maxAgeMs){
   // Even the last possible instant on this day is outside the rule window.
   return '原证据日期超过研究时效';
  }
 }
 const declared=declaredProofProblem(p,code,asOf);if(declared)return declared;
 if(asOf-p.observedAt>r.maxAgeMs)return '证据超过研究时效';
 if(p.unit!==r.unit)return '单位不一致';
 if(r.type==='boolean'?typeof p.value!=='boolean':!finite(p.value))return '未知或非法数值';
 // Bound only fields whose definition guarantees a domain. Ratios, returns,
 // cash flows and accounting percentages may legitimately exceed 100 or be negative.
 const v=p.value;
 if((r.unit==='percentile'||['rsi14','ensembleScore','sectorBreadthPct'].includes(r.field))&&(v<0||v>100)||
    r.field==='sectorStrengthChange'&&(v< -100||v>100)||
    r.unit==='polarity'&&(v< -1||v>1)||
    r.field==='closeLocation'&&(v<0||v>1)||
    r.unit==='rank'&&(!Number.isSafeInteger(v)||v<1)||
    r.unit==='trading-days'&&(!Number.isSafeInteger(v)||v<0)||
    r.unit==='minutes'&&v<0)return '数值超出字段定义范围';
 return null;
}
// Formula inputs only. This calculation cannot establish receipt times,
// issue a signal, or substitute for technicalFeatures and proofProblem.
function dailyPatterns(bars){
 const values={};
 if(bars.length>=21){
  const width=rows=>{const mean=rows.reduce((n,b)=>n+b.close,0)/rows.length;return 4*Math.sqrt(rows.reduce((n,b)=>n+(b.close-mean)**2,0)/rows.length)/mean;};
  const previous=width(bars.slice(-21,-1)),current=width(bars.slice(-20));
  if(previous>0&&finite(current/previous))values.bandWidthRatio=current/previous;
 }
 if(bars.length>=36){
  let breakout=-1,level=null;
  for(let i=bars.length-11;i<bars.length-1;i++){
   const high=Math.max(...bars.slice(i-20,i).map(b=>b.high));
   if(bars[i].close>high){breakout=i;level=high;}
  }
  const retest=breakout>=0?bars.slice(breakout+1,-1):[];
  values.priorBreakoutRetestHeld=(retest.length>0&&retest.some(b=>b.low<=level)&&retest.every(b=>b.close>=level));
 }
 return values;
}
function dailyValues(bars){
 if(bars.length<27)return {};
 const ind=barsToIndicators(bars),prev=barsToIndicators(bars.slice(0,-1));if(!ind.valid||!prev.valid)return {};
 const last=bars.at(-1),before=bars.at(-2),ratio=(a,b)=>finite(a)&&finite(b)&&b>0?a/b:null;
 const previous=bars.slice(0,-1),closes=bars.slice(-20).map(b=>b.close);
 const mean=closes.reduce((a,b)=>a+b,0)/closes.length;
 const sd=Math.sqrt(closes.reduce((a,b)=>a+(b-mean)**2,0)/closes.length);
 const values={ma5Over10:ratio(ind.ma5,ind.ma10),ma10Over20:ratio(ind.ma10,ind.ma20),closeOver20:ratio(last.close,ind.ma20),closeOver10:ratio(last.close,ind.ma10),
  closeOverPrior20High:ratio(last.close,Math.max(...previous.slice(-20).map(b=>b.high))),
  closeOverPrior60High:bars.length>=61?ratio(last.close,Math.max(...previous.slice(-60).map(b=>b.high))):null,
  closeOverPrior5High:ratio(last.close,Math.max(...previous.slice(-5).map(b=>b.high))),closeOverPriorHigh:ratio(last.close,before.high),
  volumeRatio:ind.volumeRatio,macdHist:ind.macd.hist,priorMacdHist:prev.macd.hist,closeOverUpperBand:ratio(last.close,mean+2*sd),
  dailyReturnPct:(last.close/before.close-1)*100,priorDailyReturnPct:(before.close/bars.at(-3).close-1)*100,rsi14:ind.rsi14,
  closeLocation:last.high>last.low?(last.close-last.low)/(last.high-last.low):null,
  drawdown20Pct:(last.close/Math.max(...closes)-1)*100};
 return {...values,...dailyPatterns(bars)};
}
// Technical features use only completed, causally available daily bars. No source
// time is invented from the evaluation clock or from the batch receive time.
function technicalFeatures(stock,asOf){
 if(!Array.isArray(stock.bars)||stock.bars.length>5000)return {};
 // An undated hole must not silently shorten an indicator window. Future rows
 // may be excluded only when their own available/recorded clocks are explicit.
 if(stock.bars.some(b=>!plain(b)||!clock(b.availableAt)||!clock(b.recordedAt)))return {};
 const bars=[];
 for(const b of stock.bars){
  if(b.availableAt<=asOf&&b.recordedAt<=asOf){bars.push(b);continue;}
  // Future sessions are outside the window. An already due but invisible
  // session breaks the prefix, it must not shift yesterday's result forward.
  if(typeof b.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(b.date)||
     !Number.isFinite(Date.parse(b.date))||new Date(b.date).toISOString().slice(0,10)!==b.date)return {};
  if(Date.parse(b.date+'T15:00:00+08:00')<=asOf)bars.length=0;
 }
 if(bars.length<27)return {};
 let prior='';
 for(const b of bars){
  if(typeof b.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(b.date)||b.date<=prior||b.final!==true||b.priceBasis!=='unadjusted'||
    typeof b.source!=='string'||!b.source.trim()||!clock(b.observedAt)||b.observedAt>b.availableAt||b.availableAt>b.recordedAt||
    b.code!=null&&b.code!==stock.code||declaredProofProblem(b,stock.code,asOf)||
    !Number.isFinite(Date.parse(b.date))||new Date(b.date).toISOString().slice(0,10)!==b.date||Date.parse(b.date+'T15:00:00+08:00')>b.availableAt)return {};
  prior=b.date;
 }
 if(new Set(bars.map(b=>b.source)).size!==1)return {};
 const values=dailyValues(bars),last=bars.at(-1);
 const definitions=new Map(catalog.strategies.flatMap(s=>s.rules.map(r=>[r.field,r]))),out={};
 const proof={code:stock.code,source:last.source,evidenceId:'daily-prefix:'+hash(bars),observedAt:last.observedAt,
  availableAt:Math.max(...bars.map(b=>b.availableAt)),recordedAt:Math.max(...bars.map(b=>b.recordedAt))};
 for(const [field,value] of Object.entries(values))if(finite(value)||typeof value==='boolean')out[field]={...proof,value,unit:definitions.get(field).unit};
 return out;
}
function evaluateResearch36({stock,asOf,config={}}={}){
 if(!plain(stock)||typeof stock.code!=='string'||!/^\d{6}$/.test(stock.code)||!clock(asOf))throw Error('需要六位股票代码及明确研究时点');
 // An imported bundle cannot shed a declared withdrawal, future receipt
 // or conflicting identity by projecting only its otherwise valid features.
 const clocks=[stock.observedAt,stock.availableAt,stock.recordedAt].filter(t=>t!=null);
 if(clocks.some((t,i)=>!clock(t)||t>asOf||i&&t<clocks[i-1])||declaredProofProblem(stock,stock.code,asOf))
  throw Error('研究标的身份、证据状态或时点不一致');
 if(stock.features!==undefined&&!plain(stock.features))throw Error('字段证据必须为对象');
 const strategies=settings(config),features={...technicalFeatures(stock,asOf),...(stock.features||{})};
 const evaluations=strategies.map(s=>{
  const checks=s.rules.map(r=>{
   const proof=Object.hasOwn(features,r.field)?features[r.field]:null,missing=proofProblem(proof,r,stock.code,asOf);
   return {field:r.field,op:r.op,threshold:r.value,unit:r.unit,value:missing?null:proof.value,
    pass:missing?null:accepts(proof.value,r),missing,
    evidence:proof?{code:proof.code??null,source:proof.source??null,evidenceId:proof.evidenceId??null,observedAt:proof.observedAt??null,availableAt:proof.availableAt??null,recordedAt:proof.recordedAt??null,unit:proof.unit??null}:null};
  });
  const missing=checks.filter(c=>c.missing),passed=checks.filter(c=>c.pass===true);
  const status=!s.enabled||s.weight===0?'disabled':missing.length?'insufficient_data':passed.length===checks.length?'research_candidate':'not_matched';
  return {id:s.id,name:s.name,family:s.family,version:s.version,weight:s.weight,experimental:true,productionEnabled:false,canTrade:false,
   configHash:hash(s),status,score:missing.length?null:Math.round(passed.length/checks.length*100),scoreKind:'condition-coverage-not-probability',
   support:passed,opposition:checks.filter(c=>c.pass===false),missing,checks,invalidation:s.invalidation,action:status==='research_candidate'?'关注研究':status==='insufficient_data'?'等待数据':'观望',predictionProbability:null};
 });
 // A family contributes at most once. This is a transparent redundancy cap,
 // not a claim that the remaining families are statistically independent.
 const families=Object.keys(catalog.families).map(family=>{
  const rows=evaluations.filter(r=>r.family===family&&r.status==='research_candidate').sort((a,b)=>b.weight-a.weight||a.id.localeCompare(b.id));
  return {family,selected:rows[0]?.id??null,redundant:rows.slice(1).map(r=>r.id)};
 });
 return {schemaVersion:1,catalogVersion:catalog.version,code:stock.code,asOf,configHash:hash(strategies),inputHash:hash({stock,asOf}),
  researchOnly:true,canTrade:false,canNotify:false,verifiedExternal:false,productionWeightsChanged:false,predictionProbability:null,
  derivedFields:Object.keys(features).sort(),evaluations,families,matched:evaluations.filter(r=>r.status==='research_candidate').length,
  note:'调用方证据尚未独立认证；满足研究条件不代表可交易、已校准概率或样本外有效。'};
}
module.exports={catalog,clock,plain,finite,hash,clone,dailyPatterns,dailyValues,accepts,getCatalog,settings,technicalFeatures,declaredProofProblem,proofProblem,evaluateResearch36};
