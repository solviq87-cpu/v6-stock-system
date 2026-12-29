'use strict';
// f70ee237 server.js 217–221, 241–247, 14113–14210. No quote requests,
// account changes, notifications or writing of participation plans.
const A=require('../../analysis'),NP=require('../../nextplan');
const {nextPlanUniverse}=require('./conditions');
const {settledSeries}=require('./daily-models');
const {reviewSnapshotFields,sectorOfStock}=require('./auction-common');
const {themeStrengthOf}=require('./relay-theme');
const {tradeDay,nextDay,iso}=require('../core/settled-calendar');
const {assessDailyBarFinality,aShareCalendarDate,MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const {createSettledDailyResearchFilter,sameQuotedPrice}=require('../core/kline-source-continuity');
const {currentClosedLimitPool}=require('../core/learning-outcome-integrity');
const {limitMapReceipt}=require('../core/limit-review-pool');
const {candidateRiskVeto}=require('../core/candidate-entry-receipt');
const {planFundWindow}=require('../core/fund-history-cache');
const {quoteScreenMeasures,quoteRecordId,retainableQuote}=require('../core/quote-evidence');
const {projectResearchEvidence,reviewRecommendationEvidence}=require('../core/recommendation-evidence-review');
const {verifyPlanIntegrity}=require('../core/participation-plan');

// A provider seal is a dated fact. It has no tick clock. A separate closing
// quote can support the plan only where both original rows independently
// pass their own review. The provider receipt remains attached as observed.
function closingPairs(S,cands,now){
  const pairs=new Map();
  if(!cands.some(c=>c.from==='涨停'&&c.fourteenRaw?.src==='em'&&c.fourteenRaw.quoteAt==null)||
    !currentClosedLimitPool(S,S.day,now)||!limitMapReceipt(S,now)||
    !Number.isSafeInteger(S.stocksAt)||S.stocksAt>now)return pairs;
  const facts=new Map(S.ztPool.map(r=>[r.code,r]));
  const quotes=new Map();
  for(const row of S.stocks||[]){
    if(row?.code)quotes.set(row.code,quotes.has(row.code)?null:row);
  }
  for(const c of cands){
    const f=facts.get(c.code),q=quotes.get(c.code),original=c.fourteenRaw;
    if(!q||!f||f.src!=='em'||c.from!=='涨停'||!original||
      original.poolEvidence!==f.poolEvidence||original.factEvidence!==f.factEvidence||
      original.researchEvidence!==f.researchEvidence||original.quoteAt!=null||original.quoteSource!=null||
      original.priceBasis!=null&&original.priceBasis!=='unadjusted'||candidateRiskVeto(original)||
      !quoteRecordId(q)||q.receivedAt>S.stocksAt||q.quoteAt!==Date.parse(S.day+'T15:00:00+08:00')||
      q.tradeDate!==S.day||q.name!==c.name||f.name!==c.name||!sameQuotedPrice(q.price,c.price)||
      f.price!==c.price||f.pct!==c.pct||q.pct!==c.pct||f.floatCap!==c.floatCap||f.turnover!==c.turnover||
      q.turnover!=null&&q.turnover!==c.turnover||q.floatCap!=null&&q.floatCap!==c.floatCap)continue;
    pairs.set(c,{quote:q,fact:f});
  }
  return pairs;
}

function quoteReview(c,S,now,row){
  if(!row||candidateRiskVeto(row)||row.imported||row.readOnlyBackup||row.stale||
    !retainableQuote(row)||!quoteRecordId(c)||quoteRecordId(c)!==quoteRecordId(row)||
    c.quoteAt<Date.parse(S.day+'T15:00:00+08:00')||c.receivedAt>now||c.name!==row.name||
    c.from==='涨停'&&!A.isLimitUp(c.code,c.name,c.pct))return null;
  const m=quoteScreenMeasures(row);
  if(!(m.floatCap>0)||!Number.isFinite(m.pct)||!Number.isFinite(m.turnover)||
    m.pct!==c.pct||m.turnover!==c.turnover||m.floatCap!==c.floatCap)return null;
  const evidence={tradeDate:aShareCalendarDate(c.quoteAt),source:c.quoteSource,
    receivedAt:c.receivedAt,code:c.code};
  const researchEvidence=projectResearchEvidence(row,evidence,now);
  const review=reviewRecommendationEvidence({...c,researchEvidence},{purpose:'dated-observation',now});
  return review.canObserve&&evidence.tradeDate===S.day?researchEvidence:null;
}

function planSector(c,S,now){
  const secName=c.sector&&c.sector!=='未知'?c.sector:sectorOfStock(c,S,now);
  if(!secName||secName==='未知')return null;
  const matching=(S.sectors||[]).filter(x=>x?.name===secName);
  const sec=matching.length===1?matching[0]:null;
  const strength=themeStrengthOf({sector:secName,reason:c.reason||''},{closedDay:S.day,state:S,now});
  return {
    name:strength.theme||secName,
    ztCount:strength.sectorZT>0?strength.sectorZT:(S.ztBySector?.[secName]?.length??null),
    pct:Number.isFinite(sec?.pct)&&!sec.conflict&&!sec.stale&&iso(S.sectorsDay)===S.day?sec.pct:null,
    mainInflow:strength.sectorZT>0&&Number.isFinite(strength.inflowSum)?strength.inflowSum:null
  };
}

function plans(S,now=Date.now(),candidates){
  if(!Number.isSafeInteger(now)||now<=0||now>MAX_MARKET_INSTANT||!S?.day||S.day!==aShareCalendarDate(now)||
    !tradeDay(S.day)||!assessDailyBarFinality(S.day,{observedAt:now,now}).usable||
    iso(S.ztDay)!==S.day||!(S.klines instanceof Map))return null;
  const day=S.day,applyDate=nextDay(day);
  if(!applyDate||applyDate<=day)return null;
  const missing=new Set();
  if(S.fourPoolsComplete!==true)missing.add('涨停、补涨、大单和趋势四池尚未核齐');
  const cands=(candidates??nextPlanUniverse(S,now)).filter(c=>!c.repairResearchOnly).slice(0,80);
  if(!cands.length)missing.add("无可审核的同批原池候选");
  const settled=createSettledDailyResearchFilter(now),universe=[],origins=new Map();
  const frozen=[...(S.nextplan?.plan?.picked||[]),...(S.nextplan?.relay||[])]
    .map(row=>row.participationPlan).filter(p=>p&&Number.isSafeInteger(p.expiresAt)&&p.expiresAt>now);
  const pairs=closingPairs(S,cands,now);
  for(const original of cands){
    const pair=pairs.get(original);
    const c=pair?{
      ...reviewSnapshotFields(pair.quote,S,now),
      code:pair.quote.code,name:pair.quote.name,price:pair.quote.price,pct:pair.quote.pct,
      priceBasis:pair.quote.priceBasis,floatCap:pair.quote.floatCap,turnover:pair.quote.turnover,
      from:original.from,reason:original.reason,limitUpCount:original.limitUpCount,
      sealAmount:original.sealAmount,fourteenRaw:original.fourteenRaw
    }:original;
    const k=S.klines.get(c.code),rows=k?.rows;
    const researchEvidence=quoteReview(c,S,now,pair?.quote??original.fourteenRaw);
    if(!researchEvidence){
      missing.add('同股收盘报价、换手、流通市值或原始凭证');continue;
    }
    const basis=k?.priceBasis||k?.adjust;
    if(!Array.isArray(rows)||rows.length<25||!['unadjusted','qfq'].includes(basis)||
      !settledSeries(k,c.code,day,now,settled)||!sameQuotedPrice(rows.at(-1).close,c.price)||
      k.name!=null&&k.name!==c.name||rows.some(row=>row.imported||row.readOnlyBackup)||
      !Number.isFinite(NP.volumeRatio(rows,240))){
      missing.add('同股同日、收盘价一致的至少25根已结算日线与量能');continue;
    }
    const frozenParticipationPlan=frozen.find(p=>p.code===c.code)||null;
    if(frozenParticipationPlan&&!verifyPlanIntegrity(frozenParticipationPlan)){
      missing.add('原冻结参与计划完整性');continue;
    }
    const sector=planSector(c,S,now),fd=planFundWindow(S.fundDays?.get?.(c.code),c,rows,now)||[];
    const funds=c.planFunds;
    const samePlanFunds=funds&&funds.recordId===quoteRecordId(c)&&funds.day===day;
    if(!fd.length)missing.add('同日多日资金窗口');
    if(!sector||[sector.ztCount,sector.pct,sector.mainInflow].some(x=>x===null))missing.add('同日板块强度或资金');
    const raw=c.fourteenRaw;
    universe.push({
      stock:{...reviewSnapshotFields(c,S,now),code:c.code,name:c.name,
        ...(c.symbol!=null?{symbol:c.symbol}:{}),priceBasis:c.priceBasis,
        price:c.price,pct:c.pct,turnover:c.turnover,mainInflow:samePlanFunds?funds.amount:null},
      rows,sector,fundDays:fd,elapsedMin:240,priceBasis:'unadjusted',rowsPriceBasis:basis,
      frozenParticipationPlan,expiresAt:Date.parse(applyDate+'T15:00:00+08:00'),now,
      klineMetadata:k,signal:raw.researchSignal||(raw.signal&&typeof raw.signal==='object'?raw.signal:undefined),
      researchContext:raw.researchContext,history:raw.historyEvidence,market:raw.marketEvidence,
      confirmations:raw.researchSignal?.confirmations||raw.signal?.confirmations
    });
    origins.set(c.code,{c,researchEvidence,k,fact:pair?.fact});
  }
  const participation=S.participationSettings;
  const primary=NP.buildPlan(universe,{maxPicks:6,minScore:55,participation});
  const limits=universe.filter(({stock})=>origins.get(stock.code).c.from==='涨停');
  const highRisk=NP.buildPlan(limits,{maxPicks:4,minScore:45,allowLimitUp:true,participation});
  function dated(row){
    const {c,researchEvidence,k,fact}=origins.get(row.code);
    const relay=c.from==='涨停';
    return {...row,from:c.from,day,applyDate,category:'dated-stock-observation',researchEvidence,
      quoteAt:c.quoteAt,quoteSource:c.quoteSource,receivedAt:c.receivedAt,historyReceivedAt:k.receivedAt,
      historySource:k.src??k.source,historyThrough:k.rows.at(-1).date,
      ...(fact?{poolResearchEvidence:fact.researchEvidence,factEvidence:fact.factEvidence,
        poolEvidence:fact.poolEvidence}:{}),
      ...(relay?{limitUpCount:c.limitUpCount,sealAmount:c.sealAmount,highRisk:true,
        reason:row.reasons[0]||'',risk:row.risks[0]||''}:{}),
      canTrade:false,canRecommend:false,canNotify:false};
  }
  return {day,applyDate,main:primary.picked.map(dated),relay:highRisk.picked.map(dated),
    missing:[...missing],candidateCount:cands.length,evaluated:universe.length};
}
module.exports={plans};
