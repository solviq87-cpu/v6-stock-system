'use strict';
/** Independently supplied, date-stamped strategy decisions -> next-session paper outcomes.
 * No native strategy inputs means NOT EVALUATED, never an invented signal. */
const crypto=require('node:crypto');
const {validateDataset}=require('./historical-validation');
const {assertUnadjustedExecutionPriceBasis}=require('./historical-execution-price-basis');
const {atLockedLimit}=require('../strategy/historical-session');
const {universeObservation}=require('./historical-universe');
const SYSTEMS=['fourteen','bazi','gpt','python'];

const {researchInstant}=require('./observed-market-timing');
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const validDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const validVersion=x=>typeof x==='string'&&x.length>0&&x.length<=256&&x.trim()===x&&!/[\x00-\x1f\x7f]/.test(x);
const round=x=>!finite(x)?null:finite(x*10000)?Math.round(x*10000)/10000:x;
const mean=values=>values.length?round(values.reduce((a,b)=>a+b/values.length,0)):null;
function pointInTime(signal,entryDate){
 const fields=['signalAt','knownAt','recordedAt'],present=fields.filter(k=>Object.hasOwn(signal,k));
 if(!present.length)return {status:'undated-receipt',certified:false,entryCutoff:null};
 const times=present.map(k=>researchInstant(signal[k])),cutoff=entryDate?Date.parse(entryDate+'T09:30:00+08:00'):null;
 if(times.some(t=>t===null)||times.some((t,i)=>i&&t<times[i-1])||
  times.some(t=>t<Date.parse(signal.date+'T00:00:00+08:00'))||
  cutoff!==null&&times.some(t=>t>=cutoff))return {status:'invalid-or-late',certified:false,entryCutoff:cutoff};
 return {status:present.length===fields.length&&cutoff!==null?'declared-before-entry':'partial-receipt',certified:false,entryCutoff:cutoff};
}
function explainReturn(buyOpen,sellOpen,entry,exit,feeBps,sellTaxBps){
 const gross=(sellOpen/buyOpen-1)*100;
 const slippage=(exit/entry-1)*100;
 const fees=(exit*(1-feeBps/10000)/(entry*(1+feeBps/10000))-1)*100;
 const net=(exit*(1-(feeBps+sellTaxBps)/10000)/(entry*(1+feeBps/10000))-1)*100;
 const raw=[gross,slippage,fees,net,gross-slippage,slippage-fees,fees-net];
 if(!raw.every(finite)||[gross,slippage,fees,net].some(x=>x<=-100))return null;
 const [grossReturnPct,afterSlippagePct,afterFeesPct,netReturnPct,slippageDragPctPoints,feeDragPctPoints,sellTaxDragPctPoints]=raw.map(round);
 if(netReturnPct<=-100)return null;
 return {grossReturnPct,afterSlippagePct,afterFeesPct,netReturnPct,slippageDragPctPoints,feeDragPctPoints,sellTaxDragPctPoints,
  roundingResidualPctPoints:round(grossReturnPct-slippageDragPctPoints-feeDragPctPoints-sellTaxDragPctPoints-netReturnPct),
  costBasis:'declared proportional fee/slippage/sell-tax only',
  executionCertified:false,actualProfitVerified:false};
}
// Pair all four decisions on the original security/date and the same feasible
// hypothetical trade. A fail verdict's cash comparator is explicitly 0, not
// a fabricated market outcome. Missing, blocked and unknown rows never enter it.
function compareMatchedStrategies(records){
 const groups=new Map();
 for(const r of records){const key=JSON.stringify([r.symbol,r.signalDate]);const rows=groups.get(key)||[];rows.push(r);groups.set(key,rows);}
 const counts={attempted:groups.size,missingDecision:0,unknownDecision:0,unobservableOpportunity:0,lateOrInvalidReceipt:0,conflictingOpportunity:0,comparable:0};
 const per=Object.fromEntries(SYSTEMS.map(id=>[id,{returns:[],selected:0,missed:[],avoided:[],undated:0,versions:new Set()}]));
 for(const rows of groups.values()){
  if(rows.length!==SYSTEMS.length||new Set(rows.map(x=>x.system)).size!==SYSTEMS.length){counts.missingDecision++;continue;}
  if(rows.some(x=>x.verdict==='unknown')){counts.unknownDecision++;continue;}
  if(rows.some(x=>x.receipt?.status==='invalid-or-late')){counts.lateOrInvalidReceipt++;continue;}
  if(rows.some(x=>x.opportunity?.status!=='paper-estimate'||!finite(x.opportunity.netReturnPct))){counts.unobservableOpportunity++;continue;}
  const first=rows[0].opportunity;
  if(rows.some(x=>x.opportunity.entryDate!==first.entryDate||x.opportunity.exitDate!==first.exitDate||x.opportunity.netReturnPct!==first.netReturnPct)){
   counts.conflictingOpportunity++;continue;
  }
  counts.comparable++;
  for(const row of rows){
   const b=per[row.system],net=row.opportunity.netReturnPct,pass=row.verdict==='pass';
   b.returns.push(pass?net:0);b.selected+=Number(pass);
   if(!pass&&net>0)b.missed.push(net);if(!pass&&net<0)b.avoided.push(-net);
   if(row.receipt?.status!=='declared-before-entry')b.undated++;
   if(typeof row.evaluatorVersion==='string'&&row.evaluatorVersion)b.versions.add(row.evaluatorVersion);
  }
 }
 const systems=Object.fromEntries(SYSTEMS.map(id=>{const b=per[id];return [id,{
  decisions:counts.comparable,selected:b.selected,notSelected:counts.comparable-b.selected,
  meanCashBaselinePolicyReturnPct:mean(b.returns),
  missedPositiveOpportunityCount:b.missed.length,meanMissedPositiveOpportunityPct:mean(b.missed),
  avoidedNegativeOpportunityCount:b.avoided.length,meanAvoidedNegativeOpportunityPct:mean(b.avoided),
  receiptUnknownOrPartial:b.undated,evaluatorVersions:[...b.versions].sort(),mixedVersions:b.versions.size>1}]}));
 return {schemaVersion:1,mode:'matched-four-strategy-paper-comparison',status:counts.comparable?'descriptive-only':'not-evaluated',
  ...counts,coverage:counts.attempted?counts.comparable/counts.attempted:null,systems,
  denominator:'same four known decisions and identical feasible entry/exit on each security-date; each cell equal weight',
  cashComparator:'fail verdict receives an explicit no-trade cash baseline of zero only in this matched policy comparison',
  independentEffectVerified:false,executionCertified:false,realCapitalCurveVerified:false,canTrade:false,autoPromotion:false};
}

function attributeIndependentStrategies(history,{evidence=[],feeBps=8,slippageBps=10,sellTaxBps=5}={}){
 const dataset=validateDataset(history);
 const priceBasis=assertUnadjustedExecutionPriceBasis(history);
 if(!Array.isArray(evidence)||evidence.length>dataset.stocks*dataset.barsPerStock*4)throw Error('策略证据数量无效');
 if(![feeBps,slippageBps,sellTaxBps].every(x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1000))throw Error('交易成本参数无效');
 const stocks=new Map(history.stocks.map(s=>[String(s.symbol||s.code),s]));
 const dates=history.stocks[0].bars.map(b=>b.date);
 if(dates.some(x=>!x))throw Error('独立策略归因需要完整交易日期');
 const index=new Map(dates.map((d,i)=>[d,i]));
 const seen=new Set(),records=[];
 for(const e of evidence){
  if(!e||typeof e!=='object'||!SYSTEMS.includes(e.system)||!stocks.has(e.symbol)||!index.has(e.date))throw Error('策略证据的体系、股票或日期无效');
  const key=`${e.system}/${e.symbol}/${e.date}`;
  if(seen.has(key))throw Error('重复策略证据: '+key);seen.add(key);
  if(!['pass','fail','unknown'].includes(e.verdict))throw Error('策略结论必须为 pass/fail/unknown');
  if(typeof e.provenance!=='string'||!e.provenance.trim()||e.provenance.length>256)throw Error('策略证据必须有可追溯来源');
  if(Object.hasOwn(e,'observedThrough')&&(!validDay(e.observedThrough)||e.observedThrough>e.date))throw Error('策略观察截止日无效或包含未来信息');
  if(Object.hasOwn(e,'evaluatorVersion')&&!validVersion(e.evaluatorVersion))throw Error('策略评估器版本无效');
  const i=index.get(e.date),bars=stocks.get(e.symbol).bars;
  const receipt=pointInTime(e,dates[i+1]);
  let opportunity={status:'not-evaluated',reason:'未满足可计算的后续交易日条件'};
  if(receipt.status==='invalid-or-late')opportunity={status:'blocked',reason:'原信号收据无效、倒序或晚于下一交易日开盘'};
  else if(e.verdict!=='unknown'&&i+2<bars.length){
   const buy=bars[i+1],sell=bars[i+2],prev=bars[i];
   const stock=stocks.get(e.symbol),buyLock=atLockedLimit(buy,prev,stock,'buy'),sellLock=atLockedLimit(sell,buy,stock,'sell');
   const blocked=buy.volume===0||sell.volume===0||(buy.suspended??stock.suspended)||(sell.suspended??stock.suspended)||(buy.tradable??stock.tradable)===false||(sell.tradable??stock.tradable)===false||(buy.isST??stock.isST)||buyLock.blocked||sellLock.blocked;
   const membership=universeObservation(history.universeHistory,e.symbol,e.date);
   const entryMembership=universeObservation(history.universeHistory,e.symbol,buy.date,{at:'open'});
   const corporate=buy.corporateAction||sell.corporateAction||history.settlements?.some(x=>x.symbol===e.symbol&&x.effectiveDate>=buy.date&&x.effectiveDate<=sell.date);
   if(!membership.eligible||!entryMembership.eligible)opportunity={status:'blocked',reason:'缺少当时可知的股票池资格'};
   else if(corporate)opportunity={status:'blocked',reason:'公司行为需由原完整账本回测结算，本估算不推断权益'};
   else if(blocked)opportunity={status:'blocked',reason:buyLock.reason||sellLock.reason||'停牌、ST、禁交易或无成交'};
   else {
    const entry=Math.min(buyLock.boundary,buy.open*(1+slippageBps/10000)),exit=Math.max(sellLock.boundary,sell.open*(1-slippageBps/10000));
    const attribution=explainReturn(buy.open,sell.open,entry,exit,feeBps,sellTaxBps);
    opportunity=attribution?{status:'paper-estimate',entryDate:dates[i+1],exitDate:dates[i+2],netReturnPct:attribution.netReturnPct,attribution}:
     {status:'blocked',reason:'收益或成本数值无法进行有限值对账'};
   }
  }
  const outcome=e.verdict==='pass'?opportunity:{status:'not-evaluated',reason:'原策略未通过或未知，不生成纸面委托'};
  records.push({system:e.system,symbol:e.symbol,signalDate:e.date,verdict:e.verdict,provenance:e.provenance,...Object.fromEntries(['observedThrough','evaluatorVersion'].filter(k=>Object.hasOwn(e,k)).map(k=>[k,e[k]])),receipt,opportunity,outcome});
 }
 const systems=Object.fromEntries(SYSTEMS.map(system=>{
  const r=records.filter(x=>x.system===system),trades=r.filter(x=>x.outcome.status==='paper-estimate');
  const returns=trades.map(x=>x.outcome.netReturnPct);
  return [system,{status:r.length?'evidence-supplied':'not-evaluated',evidenceCount:r.length,passCount:r.filter(x=>x.verdict==='pass').length,
   paperTrades:trades.length,blocked:r.filter(x=>x.outcome.status==='blocked').length,
   winRatePct:returns.length?round(returns.filter(x=>x>0).length/returns.length*100):null,
   meanNetReturnPct:mean(returns)}];
 }));
 return {schemaVersion:1,mode:'independent-offline-attribution',canTrade:false,verifiedLive:false,
  priceBasis,executionCertification:'paper-estimate-only',
  datasetFingerprint:crypto.createHash('sha256').update(JSON.stringify(history)).digest('hex'),
  evidenceFingerprint:crypto.createHash('sha256').update(JSON.stringify(evidence)).digest('hex'),
  assumptions:'仅对有来源和日期的独立策略信号，估算下一交易日开盘买入、再下一交易日开盘卖出的纸面收益；不代表可成交或真实策略有效性',
  systems,records,matchedAttribution:compareMatchedStrategies(records)};
}
module.exports={attributeIndependentStrategies,SYSTEMS,compareMatchedStrategies};
