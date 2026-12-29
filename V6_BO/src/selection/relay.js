'use strict';
const A=require('../../analysis');
const {normalizeDay}=require('../core/limit-reason-evidence');
const {buildLimitReviewPool,limitMapReceipt}=require('../core/limit-review-pool');
const {presealPool}=require('../core/limit-pool-observation');
const {currentClosedLimitPool,currentRelayRows,barValid,tradeDay}=require('../core/learning-outcome-integrity');
const {assessDailyBarFinality}=require('../core/a-share-calendar');
const {dailySecurityIdentity,dailyKlineMetadataValid,dailyProviderRowsValid,dailyKlineResearchEvidenceValid,
 sameQuotedPrice}=require('../core/kline-source-continuity');
const {normalizeStock}=require('../strategy/snapshot-normalizer');
const {applyRiskFilter}=require('../strategy/risk-filter');
const {scanYiEr,scanLianbanRelay}=require('./relay-producers');
const {createFusion}=require('./relay-fusion');
const {boardHeight,buildZTRoleMap,groupLimits}=require('./relay-theme');

const relayKeys=['relay-first','relay-second','relay-next'];
const ids=['limits',...relayKeys];
const pending=(keys,reason)=>Object.fromEntries(keys.map(key=>[key,{status:'unavailable',items:[],missing:[reason]}]));
const positive=x=>Number.isFinite(x)&&x>0;
const dangerous=r=>r?.riskWarning||!applyRiskFilter(normalizeStock(r)).pass;
function comparableBars(k,row,day,now){
 const bars=k?.rows,last=bars?.at?.(-1),at=k?.receivedAt;
 return Array.isArray(bars)&&bars.length>=25&&last?.date===day&&sameQuotedPrice(last.close,row.price)&&
  k.priceBasis==='unadjusted'&&typeof (k.source??k.src)==='string'&&(k.source??k.src).trim()&&
  dailySecurityIdentity(k,row.code)==='matched'&&dailyKlineMetadataValid(k,{expectedBasis:'unadjusted'})&&
  dailyProviderRowsValid(bars,now)&&dailyKlineResearchEvidenceValid(k,{observedAt:at,now})&&
  assessDailyBarFinality(day,{observedAt:at,now}).usable&&bars.every(b=>tradeDay(b.date)&&barValid(b))&&
  [k,...bars].every(b=>!b.imported&&!b.readOnlyBackup&&(b.sourceAt==null||Number.isSafeInteger(b.sourceAt)&&b.sourceAt<=at));
}
// Require the original supplier batch, not an array of selected winners. EM's
// count is for its own rows only, never includes supplementary observations.
function observedPool(state,now){
 const {day,ztPool}=state;
 if(!day||!tradeDay(day)||day!==normalizeDay(state.ztDay)||!Array.isArray(ztPool)||!ztPool.length)return null;
 const pool=presealPool(state,day,now);
 if(!pool||pool.pending||pool.until<=now)return null;
 const em=ztPool.filter(x=>x.src==='em');
 const receipt=limitMapReceipt({...state,ztPool:em},now);
 if(!receipt||receipt.tradeDate!==day||ztPool.some(r=>!positive(r.price)||!r.name||
   r.src!=='em'&&r.src!=='derive'))return null;
 return {receipt,pool};
}

function evaluateRelay(input,now=Date.now(),grouped){
 const source=grouped??(input&&observedPool(input,now));
 if(!source)return pending(ids,'缺同批涨停原件、有效交易日或完整供应商回执');
 const {day}=input,{receipt}=source;
 const state=grouped?{...input}:groupLimits(input,now);
 const roles=buildZTRoleMap(state);
 const result=buildLimitReviewPool(state.ztPool,{tradeDate:day,
  providerMeta:{totalCount:receipt.reported,receivedAt:receipt.receivedAt},
  isStrategyExcluded:r=>!A.countsInZtTally(r.name),isRecommendationExcluded:r=>A.isJunkName(r.name)});
 const limits={status:'complete',missing:[],items:result.rows.map(z=>{
  const level=boardHeight(z),role=roles.get(z.code)?.role??null;
  const why=[level?level+' 板':'连续板位待核实',z.sector,z.reason].filter(Boolean).join(' · ');
  return {...z,level,role,why,canRecommend:false};
 }),receipt};
 const missing=reason=>({limits,...pending(relayKeys,reason)});
 if(!currentClosedLimitPool(state,day,now))return missing('缺本交易日收盘后封板和批次复核');
 if(limits.items.some(z=>!z.level||z.streak!=null&&(!Number.isSafeInteger(z.streak)||z.streak<z.level)))
  return missing('连续涨停板位缺失或与统计窗口冲突');
 const {breadth}=input;
 state.beta=input.historicalOnly===true?input.beta:breadth?.avg??input.marketBeta?.[day]??input.beta;
 if(!Number.isFinite(state.beta)||!Number.isFinite(breadth?.upRatio)||breadth.upRatio<0||breadth.upRatio>100)
  return missing('缺同日市场涨跌分布和情绪');
 const stockIndex=new Map();
 for(const snap of input.stocks||[])stockIndex.set(snap.code,stockIndex.has(snap.code)?null:snap);
 state.stockIndex=stockIndex;
 state.klines=new Map();
 const gaps=[new Set(),new Set()],blocked=new Set();
 for(const z of state.ztPool){
  const level=boardHeight(z);
  if(level>3||A.isJunkName(z.name))continue;
  const gap=gaps[level===1?0:1],k=input.klines?.get?.(z.code),snap=stockIndex.get(z.code);
  if(!roles.get(z.code)?.role){gap.add('板块角色缺失、并列或金额不可比');continue;}
  if(!positive(z.amount)||!positive(z.floatCap)||!Number.isFinite(z.sealAmount)||z.sealAmount<0||
     !Number.isFinite(z.turnover)||z.turnover<0||!Number.isSafeInteger(z.breakCount)||z.breakCount<0||
     !source.pool.seals.has(z.code)||[z.amountUnit,z.floatCapUnit,z.sealAmountUnit].some(u=>u!=null&&u!=='CNY')){
   gap.add('缺首次封板、开板次数、封单、成交额、换手率或流通市值凭证');continue;
  }
  if(!comparableBars(k,z,day,now)){gap.add('缺同股同日可比的已结算日线');continue;}
  if(k.name!=null&&k.name!==z.name||snap?.name!=null&&snap.name!==z.name||stockIndex.has(z.code)&&!snap){
   gap.add('证券身份或报价批次冲突');continue;
  }
  if([z,k,k.rows.at(-1),snap].some(x=>x&&dangerous(x))){blocked.add(z.code);continue;}
  state.klines.set(z.code,k);
 }
 const fuse=createFusion(state,now);
 function published(type,producer,gap){
  const trace=new Map(),first=type==='yier';
  const hits=producer(state,trace,fuse,now);
  for(const [code,item] of trace)if(item.status==='unknown'&&state.klines.has(code))gap.add(item.reason);
  const stamp=first?{yierAsOf:day}:{lianbanAsOf:day};
  const checked=currentRelayRows(type,hits,{...state,...stamp},day,now);
  if(checked.length!==hits.length)gap.add('原榜与涨停池的证券、板位或原始时点不一致');
  const items=checked.map(r=>{
   if(!r.fundsScoreEligible||r.sectorStrength.inflowSum==null)gap.add('缺同日个股或主线资金，未计相应加分');
   return {...r,isSecondBoard:r.level===2,score:r.fused,
    reasons:r.why.split('·'),risks:['原模型排序未经独立校准','次日低开与断板风险'],
    invalidation:['原始证据撤回或过期','板位、封单或主线证据冲突','独立风险否决'],
    canTrade:false,canNotify:false,canRecommend:false,learningEligible:false};
  });
  return {status:gap.size?items.length?'partial':'insufficient':'complete',items,missing:[...gap],
   riskBlocked:state.ztPool.filter(r=>(r.limitUpCount===1)===first&&blocked.has(r.code)).map(r=>r.code)};
 }
 const first=published('yier',scanYiEr,gaps[0]),next=published('lianban',scanLianbanRelay,gaps[1]);
 // The original six-place combined ranking is authoritative. A second scan
 // dedicated to two-board stocks would change the ranking and the cut-off.
 const second={...next,items:next.items.filter(r=>r.isSecondBoard)};
 return {limits,'relay-first':first,'relay-second':second,'relay-next':next};
}
module.exports={evaluateRelay,observedPool};
