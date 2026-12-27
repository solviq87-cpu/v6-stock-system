'use strict';
// A connector for existing research evidence, never a second execution engine.
const {analyzeStockHistory,appendSnapshot}=require('./stock-intelligence-memory');
const {analyzeSectorRelations}=require('../strategy/sector-relations');
const {evaluateLinkage}=require('../strategy/market-sector-pattern-linkage');
const {studyPatternOutcomes}=require('../strategy/pattern-outcome-study');
const crypto=require('node:crypto');
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const stamp=x=>Number.isSafeInteger(x)?x:typeof x==='string'&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
const flags={canTrade:false,canNotify:false,verifiedLive:false,productionWeightsChanged:false,autoPromotion:false};

const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const flowClock=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
const flowDay=x=>new Date(x+8*3600000).toISOString().slice(0,10);
const dateOK=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
function flowTime(value){
 if(flowClock(value))return value;
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)||!dateOK(value.slice(0,10)))return null;
 const x=Date.parse(value);return flowClock(x)?x:null;
}
function flowMetadataOK(row){
 if(!record(row)||['simulated','synthetic','mock','retracted','fundsConflict','fundsSourceConflict'].some(k=>row[k]===true)||
    ['unknown','unavailable','not-requested','retracted','simulated','conflict','partial-evidence'].includes(row.status))return false;
 if(['source','provider','upstream','fundsSource'].some(k=>row[k]!=null&&row[k]!=='eastmoney')||
    ['unit','fundsUnit','amountUnit','currency'].some(k=>row[k]!=null&&row[k]!=='CNY')||
    row.fundsMethod!=null&&row.fundsMethod!=='vendor-order-size-estimate')return false;
 const aliases=['mainNetInflow','mainInflow','mainInflowYuan','netInflowYuan'].filter(k=>row[k]!=null).map(k=>row[k]);
 return aliases.length<2||aliases.every(x=>finite(x)&&x===aliases[0]);
}
const fundTimes=['sourceTimestamp','firstObservedAt','retrievedAt','observedAt','knownAt','receivedAt','availableAt','recordedAt','fundsRetrievedAt','fundsSourceTimestamp'];
function flowClocksOK(row,upper,tradeDate=null){
 if(!flowClock(upper))return false;
 const times={};
 for(const k of fundTimes){
  if(row[k]==null)continue;
  const t=flowTime(row[k]);if(t===null||t>upper||tradeDate&&flowDay(t)<tradeDate)return false;
  times[k]=t;
 }
 for(const [a,b] of [['sourceTimestamp','retrievedAt'],['sourceTimestamp','receivedAt'],['sourceTimestamp','knownAt'],
  ['sourceTimestamp','availableAt'],['observedAt','knownAt'],['observedAt','availableAt'],
  ['availableAt','recordedAt'],['firstObservedAt','retrievedAt'],['fundsSourceTimestamp','fundsRetrievedAt']]){
  if(times[a]!==undefined&&times[b]!==undefined&&times[a]>times[b])return false;
 }
 return !(times.fundsRetrievedAt!==undefined&&times.retrievedAt!==undefined&&times.fundsRetrievedAt!==times.retrievedAt||
    times.fundsSourceTimestamp!==undefined&&times.sourceTimestamp!==undefined&&times.fundsSourceTimestamp!==times.sourceTimestamp);
}
function flowIdentityOK(row,kind,parent){
 if(kind==='stock')return typeof parent.symbol==='string'&&/^\d{6}$/.test(parent.symbol)&&
   ['symbol','code'].every(k=>row[k]==null||row[k]===parent.symbol);
 if(kind==='sector')return typeof parent.sectorCode==='string'&&/^BK\d{4}$/.test(parent.sectorCode)&&
   ['sectorCode','code'].every(k=>row[k]==null||row[k]===parent.sectorCode);
 return true;
}
function closedFlowResearch(row,flow,received){
 const cutoff=Date.parse(row.tradeDate+'T15:10:00+08:00');
 // A batch receipt must not turn an unfinished or older original observation
 // into a completed daily estimate. The cutoff is local, not provider certification.
 if(!flowClock(flowTime(flow.retrievedAt))||received<cutoff||flow.partial===true||row.partial===true||
    flow.closed===false||flow.isClosed===false||row.closed===false||row.isClosed===false||
    flow.dailyResearchEligible===false||row.dailyResearchEligible===false)return false;
 return [flow.sourceTimestamp,flow.fundsSourceTimestamp,flow.firstObservedAt,flow.observedAt,
  row.sourceTimestamp,row.fundsSourceTimestamp,row.observedAt,row.retrievedAt,row.receivedAt,row.firstObservedAt]
  .every(t=>t==null||flowTime(t)>=cutoff);
}
function publicContextView(context,asOf){
 const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
 const available=e=>['sourceTimestamp','firstObservedAt','retrievedAt','observedAt','knownAt'].every(k=>e?.[k]==null||Number.isFinite(stamp(e[k]))&&stamp(e[k])>0&&stamp(e[k])<=asOf);
 const retrievedAt=flowTime(context?.retrievedAt),usable=flowClock(asOf)&&flowClock(retrievedAt)&&retrievedAt<=asOf&&available(context)&&context.source==='eastmoney'&&day(context.tradeDate)&&context.tradeDate<=new Date(asOf+8*3600000).toISOString().slice(0,10);
 const out={status:usable?'observed-unverified':'unknown',tradeDate:usable?context.tradeDate:null,
  retrievedAt:usable?context.retrievedAt:null,source:usable?context.source:null,sourceTimestamp:null,
  indices:null,funds:{market:null,sector:null,stock:null},sentiment:{status:'unknown',reason:'缺少同日完整涨停和炸板未封池'},
  limitation:'接收时间不是原始行情时间；资金为供应商按订单大小估算，不能识别真实账户身份'};
 if(!usable)return out;
 for(const [key,input] of [['market','marketFlow'],['sector','sectorFlow'],['stock','stockFlow']]){
  const flow=context[input];
  if(!flowMetadataOK(context)||!flowMetadataOK(flow)||!flowIdentityOK(flow,key,flow))continue;
  const received=flow.retrievedAt===undefined?retrievedAt:flowTime(flow.retrievedAt);
  const sourceAt=flow.sourceTimestamp==null?null:flowTime(flow.sourceTimestamp);
  if(!flowClock(received)||received>retrievedAt||!flowClocksOK(flow,received))continue;
  const rawRows=flow.records;
  if(flow.source!=='eastmoney'||flow.fundsMethod!=='vendor-order-size-estimate'||!Array.isArray(rawRows)||!rawRows.length||rawRows.length>120)continue;
  if(rawRows.some(r=>!flowMetadataOK(r)||!flowIdentityOK(r,key,flow)||!day(r.tradeDate)||r.tradeDate>context.tradeDate||
    r.tradeDate>flowDay(received)||!flowClocksOK(r,received,r.tradeDate)||
    r.fundsTradeDate!=null&&r.fundsTradeDate!==r.tradeDate)||new Set(rawRows.map(r=>r.tradeDate)).size!==rawRows.length)continue;
  const rows=[...rawRows].sort((a,b)=>a.tradeDate.localeCompare(b.tradeDate));
  out.funds[key]={source:'eastmoney',fundsMethod:flow.fundsMethod,symbol:/^\d{6}$/.test(flow.symbol||'')?flow.symbol:null,
   sectorCode:/^BK\d{4}$/.test(flow.sectorCode||'')?flow.sectorCode:null,rawHash:/^[a-f0-9]{64}$/.test(flow.rawHash||'')?flow.rawHash:null,
   retrievedAt:received,sourceTimestamp:sourceAt,status:'observed-unverified',unit:'CNY',
   partial:flow.partial===true?true:null,finalityBasis:'local-1510-cutoff-not-provider-certified',...flags,
   records:rows.map(r=>({tradeDate:r.tradeDate,dailyResearchEligible:closedFlowResearch(r,flow,received),...Object.fromEntries(['mainNetInflow','smallNetInflow','midNetInflow','bigNetInflow','superNetInflow'].map(k=>[k,finite(r[k])?r[k]:null]))}))};
  if(key==='market')out.indices={source:'eastmoney',tradeDate:rows.at(-1)?.tradeDate||null,retrievedAt:received,sourceTimestamp:sourceAt,
   rawHash:out.funds.market.rawHash,records:rows.map(r=>({tradeDate:r.tradeDate,...Object.fromEntries(['shanghaiClose','shanghaiChangePct','shenzhenClose','shenzhenChangePct'].map(k=>[k,finite(r[k])?r[k]:null]))})),...flags};
 }
 const pools=context.limitPools;
 // Recompute descriptive ratios from compatible complete, disjoint receipts.
 // Explicitly contradictory scope, status or child metadata cannot be repaired
 // by a later batch receipt. Legacy undeclared scope remains unverified.
 const adverseDeclaration=r=>record(r)&&(
  ['sourceConflict','quoteSourceConflict','conflict','simulated','synthetic','mock','fixture','retracted','withdrawn','revoked','invalidated','superseded','expired'].some(k=>Object.hasOwn(r,k)&&r[k]!==false)||
  ['status','evidenceStatus'].some(k=>typeof r[k]==='string'&&/^(?:unknown|unavailable|partial-evidence|conflict(?:ing)?|retracted|withdrawn|revoked|invalidated|superseded|expired|simulat(?:ed|ion)|synthetic|mock|fixture)$/i.test(r[k].trim()))||
  ['retractedAt','withdrawnAt','revokedAt','invalidatedAt','supersededAt','expiredAt'].some(k=>r[k]!=null));
 const adverse=r=>!record(r)||[r,r.quality,r.feed].some(adverseDeclaration);
 const sourceCompatible=r=>['source','provider','upstream'].every(k=>r[k]==null||r[k]==='eastmoney');
 const scopeKeys=['scope','universeScope','board','universe','universeId','scopeId'];
 const scopeValue=(r,k)=>typeof r?.[k]==='string'&&r[k].trim()?r[k]:null;
 if(adverse(context)||!sourceCompatible(context)||!flowClocksOK(context,retrievedAt))return out;
 const projectPool=(p,kind)=>{
  if(!record(p)||!available(p)||p.source!==undefined&&p.source!=='eastmoney'||!day(p.tradeDate)||p.tradeDate!==context.tradeDate||!Array.isArray(p.records)||p.records.length>10000)return null;
  const received=p.retrievedAt==null?retrievedAt:flowTime(p.retrievedAt);
  if(!flowClock(received)||received>retrievedAt||!flowClocksOK(p,received))return null;
  const rows=Array.from(p.records),symbols=rows.map(r=>r?.symbol);
  const valid=!adverse(p)&&sourceCompatible(p)&&(p.requestedDate==null||p.requestedDate===p.tradeDate)&&(p.dateMatched==null||p.dateMatched===true)&&
   (p.fetchedCount==null||p.fetchedCount===rows.length)&&(p.invalidCount==null||p.invalidCount===0)&&
   (p.kind==null||p.kind===kind)&&(p.poolType==null||p.poolType===kind)&&
   scopeKeys.every(k=>p[k]==null||scopeValue(p,k)!==null)&&symbols.every(s=>typeof s==='string'&&/^\d{6}$/.test(s))&&new Set(symbols).size===symbols.length&&
   rows.every(r=>record(r)&&!adverse(r)&&(r.code==null||r.code===r.symbol)&&(r.tradeDate==null||r.tradeDate===p.tradeDate)&&
    !(kind==='broken'&&finite(r.price)&&finite(r.limitUpPrice)&&r.limitUpPrice>0&&r.price>r.limitUpPrice)&&
    sourceCompatible(r)&&scopeKeys.every(k=>r[k]==null||scopeValue(r,k)!==null&&scopeValue(r,k)===scopeValue(p,k))&&flowClocksOK(r,received));
  return {tradeDate:p.tradeDate,fetchedCount:rows.length,totalCount:Number.isSafeInteger(p.totalCount)&&p.totalCount>=0?p.totalCount:null,
   complete:valid&&p.complete===true&&p.partial===false&&p.totalCount===rows.length,symbols,sourceTimestamp:null,
   retrievedAt:received,originalReceiptDeclared:p.retrievedAt!=null,scope:Object.fromEntries(scopeKeys.map(k=>[k,scopeValue(p,k)])),...flags};
 };
 const sealed=projectPool(pools?.sealed,'sealed'),broken=projectPool(pools?.broken,'broken');
 if(sealed&&broken){
  const overlap=sealed.symbols.some(s=>broken.symbols.includes(s)),total=sealed.fetchedCount+broken.fetchedCount;
  const sameScope=scopeKeys.every(k=>sealed.scope[k]===broken.scope[k]&&[pools,context].every(r=>r[k]==null||scopeValue(r,k)!==null&&scopeValue(r,k)===sealed.scope[k]));
  const parentCompatible=(pools.tradeDate==null||pools.tradeDate===context.tradeDate)&&pools.complete!==false&&pools.overlapDetected!==true&&!adverse(pools)&&sourceCompatible(pools)&&flowClocksOK(pools,retrievedAt);
  const complete=sealed.complete&&broken.complete&&!overlap&&sameScope&&parentCompatible;
  out.sentiment={status:complete?'descriptive-unverified':'unknown',tradeDate:context.tradeDate,sealed,broken,complete,
   scopeStatus:!sameScope?'conflicting-scope':scopeKeys.some(k=>sealed.scope[k]!==null)?'same-declared-scope-unverified':'scope-not-declared',
   exactSimultaneousSnapshotVerified:false,
   sealRate:complete&&total>0?sealed.fetchedCount/total:null,breakRate:complete&&total>0?broken.fetchedCount/total:null,
   reason:complete?'封板率和炸板率只反映来源所列封板池与炸板池的截面占比，不是赚钱概率。盘口封单和盘中开板次数尚未核实。':'池不完整、范围/时点/状态矛盾或证券重复，拒绝计算比例',...flags};
 }
 return out;
}

function compactContext(marketContext){
 const funds=Object.fromEntries(Object.entries(marketContext.funds).map(([key,value])=>[key,value?{...value,records:value.records.slice(-5)}:null]));
 const sentiment={...marketContext.sentiment};
 for(const key of ['sealed','broken'])if(sentiment[key]){
  const {symbols,...counts}=sentiment[key];sentiment[key]=counts;
 }
 return {...marketContext,funds,sentiment};
}

function buildLinkedIntelligence(input,{memoryRoot}={}){
 if(!input||input.schemaVersion!==1||!Number.isSafeInteger(input.asOf)||input.asOf<=0||input.asOf>Date.now())throw Error('需要不晚于当前的明确研究时点');
 if(!Array.isArray(input.stocks)||input.stocks.length<1||input.stocks.length>20)throw Error('需要1至20只股票');
 const symbols=input.stocks.map(s=>String(s?.symbol||s?.code||''));
 if(symbols.some(s=>!/^\d{6}$/.test(s))||new Set(symbols).size!==symbols.length)throw Error('股票代码必须为唯一六位代码');
 if(input.persist!==undefined&&typeof input.persist!=='boolean')throw Error('persist必须为布尔值');
 if(input.persist&&!memoryRoot)throw Error('研究记忆尚未配置');
 const {asOf,tradeDates}=input;
 const marketContext=publicContextView(input.publicContext,asOf);
 const sectorRelations=analyzeSectorRelations({asOf,tradeDates,history:input.sectorHistory||[],current:input.sectorCurrent||null});
 const stocks=input.stocks.map((stock,i)=>{
  const forecast=analyzeStockHistory(stock,{asOf,tradeDates});
  const linkage=evaluateLinkage({symbol:symbols[i],patterns:forecast.patterns,
   quality:{usable:forecast.coverage.latestFormationUsable&&forecast.patterns.usable},
   bars:stock.bars.filter(b=>b.date<=forecast.lastBarDate),linkage:input.linkage,asOf});
  const condition=(id,label,status,detail)=>({id,label,status,detail});
  const conditions=[
   condition('closed-causal-history','完整且时点有效的历史',forecast.coverage.latestFormationUsable?'met':'unknown',forecast.coverage.missing.join('；')||'逐日来源、可得时点和交易状态校验'),
   condition('technical-pattern','已确认的看涨形态',forecast.patterns.usable?(forecast.patterns.positiveCount?'met':'not_met'):'unknown',forecast.patterns.matched?.filter(p=>p.side==='bullish').map(p=>p.label).join('、')||forecast.patterns.reason||'未出现已定义形态'),
   condition('market-breadth','同日市场上涨家数占比≥60%',linkage.marketStatus==='observed-unverified'?(linkage.marketBreadth>=60?'met':'not_met'):'unknown','需同日20分钟内、覆盖率≥80%的独立宽度证据'),
   condition('sector-relative-strength','同日所属板块相对强度≥70',linkage.sectorStatus==='observed-unverified'?(linkage.sectorStrength>=70?'met':'not_met'):'unknown','需同日20分钟内的原始板块观测；不回填过去'),
  ];
  // Do not use a different stock's flow or a request date as current evidence.
  const flow=marketContext.funds.stock;
  const flowSymbol=String(flow?.symbol||flow?.code||'');
  const records=Array.isArray(flow?.records)?flow.records:[];
  const date=forecast.lastBarDate,record=records.find(r=>r.tradeDate===date);
  const flowKnown=flowSymbol===symbols[i]&&flow?.source==='eastmoney'&&flow?.fundsMethod==='vendor-order-size-estimate'&&record?.dailyResearchEligible===true&&finite(record.mainNetInflow);
  conditions.push(condition('observed-stock-flow','同日订单规模估算主力净额为正',flowKnown?(record.mainNetInflow>0?'met':'not_met'):'unknown','东财订单大小分类口径；日累计证据须满足本地收盘时点，不等于机构真实资金进出'));
  const patternStudy=studyPatternOutcomes(stock,{asOf,tradeDates});
  return {symbol:symbols[i],name:String(stock.name||'').slice(0,64),forecast,patternStudy,linkage,conditions,
   contextConflict:linkage.riskConflict,memory:{status:'not-requested'},...flags};
 });
 // Validate every stock before publishing any archive. A storage failure is explicit.
 // Reject the whole selection before the first archive write. The supplied
 // tail may include rows that were unavailable at the requested cutoff.
 if(input.selectedDay!==undefined&&(typeof input.selectedDay!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(input.selectedDay)||
   stocks.some(row=>row.forecast.lastBarDate!==input.selectedDay)))
  throw Error('所选交易日与可知日线截止日不一致');
 if(input.persist)for(let i=0;i<stocks.length;i++){
  const row=stocks[i];
  try{row.memory={status:'saved',...appendSnapshot(memoryRoot,{stock:input.stocks[i],forecast:row.forecast,decisionAt:asOf,
   context:{marketContext:compactContext(marketContext),linkage:row.linkage,conditions:row.conditions,sectorEvidence:sectorRelations.dailyEvidence.slice(-5),
    suppliedContextHash:crypto.createHash('sha256').update(JSON.stringify({publicContext:input.publicContext,sectorHistory:input.sectorHistory,sectorCurrent:input.sectorCurrent})).digest('hex'),
    patternStudy:{status:row.patternStudy.status,currentlyMatched:row.patternStudy.patterns.filter(p=>p.currentlyMatched).slice(0,8)}}})};}
  catch{row.memory={status:'failed',reason:'历史封存未完成；已有不可变记录不会覆盖'};}
 }
 return {schemaVersion:1,mode:'linked-market-intelligence',asOf,marketContext,sectorRelations,stocks,...flags,
  limitations:['板块同日相关与去市场相关是描述性统计，不能证明因果、领先或真实资金转移',
   '当前大盘、情绪、板块及资金仅解释本次观察，未作为过去样本的训练特征',
   '方向概率是明确状态下的历史条件频率；样本外误差和后续冻结预测需分别检验',
   '不把形态或条件数量转换为胜率；不修改原策略排名、权重、模拟账户或订单']};
}
module.exports={buildLinkedIntelligence,publicContextView};
