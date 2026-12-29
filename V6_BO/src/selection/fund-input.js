'use strict';
// f70ee237 server.js 6010–6014 / em.js 2812–2835: only the original
// f51–f56 daily fields can feed the dated history. Replay the archived
// stockFlow endpoint (stock-observation-research.js 165, 206–222) with
// its own parser. A daily estimate is never a klineFlowOf tick.
const {parseFlow,stockFlowUrl}=require('../core/market-flow-parse');
const {stockFundSessions,marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {stamp,chinaDay,rejected}=require('../core/limit-receipt-gates');
const {verifiedRows,WINDOW}=require('../core/fund-history-cache');
const {quoteScreenMeasures}=require('../core/quote-observation-view');
const {tradeDay}=require('../core/settled-calendar');

function history(raw,ref,bundle,q,day){
 const {symbol:code,marketContext:market,decisionAt,recordedAt}=bundle;
 const stock=market?.funds?.stock,at=ref.receivedAt;
 if(!raw||bundle.mode!=='research-evidence-bundle'||bundle.priceBasis!=='unadjusted'||
    bundle.researchOnly!==true||bundle.canTrade!==false||bundle.canNotify!==false||
    !stamp(at)||chinaDay(at)!==day||ref.url!==stockFlowUrl(code)||
    at>Date.parse(day+'T23:59:59.999+08:00')||at<Date.parse(day+'T15:10:00+08:00')||
    market?.tradeDate!==day||market?.source!=='eastmoney'||market.status!=='observed-unverified'||
    !stamp(market.retrievedAt)||at>market.retrievedAt||market.retrievedAt>decisionAt||
    stock?.rawHash!==ref.sha256||stock.retrievedAt!==at||stock.symbol!==code||
    stock.source!=='eastmoney'||stock.unit!=='CNY'||stock.fundsMethod!=='vendor-order-size-estimate'||
    stock.status!=='observed-unverified'||stock.verifiedLive!==false||
    stock.canTrade!==false||stock.canNotify!==false||!Array.isArray(stock.records)||
    [raw,raw.data,market,stock,...stock.records].some(r=>!r||rejected(r)||marketEvidenceAdverse(r)))return null;
 const parsed=parseFlow(raw,{date:day,historyDays:120,kind:'stock',receivedAt:at,
   secid:new URL(ref.url).searchParams.get('secid')});
 const records=parsed.records,last=records.at(-1);
 if(!parsed.matchesRequestedDate||parsed.partial||parsed.invalidCount||
    records.length!==parsed.fetchedCount||records.length!==stock.records.length||
    parsed.sourceTimestamp!==stock.sourceTimestamp||last?.tradeDate!==day||
    q.tradeDate!==day||q.priceBasis!=='unadjusted'||last.close!==q.price)return null;
 // Original close-stock-context.js 79–95 reconciliation, with the published
 // unadjusted quote's reported CNY amount. Never calculate a missing amount.
 const {amount}=quoteScreenMeasures(q);
 if(!(amount>0)||!Number.isFinite(last.mainNetInflowPct)||Math.abs(last.mainNetInflowPct)>100||
    Math.abs(last.mainNetInflow/amount*100-last.mainNetInflowPct)>.00501)return null;
 const dates=records.slice(-WINDOW).map(r=>r.tradeDate);
 const selected=stockFundSessions(market,code,dates,decisionAt);
 if(selected.length!==dates.length||selected.some(r=>r.dailyResearchEligible!==true||!tradeDay(r.tradeDate)))return null;
 const values=['main','small','mid','big','super'];
 const rows=[];
 for(const [i,row] of records.entries()){
  const projection=stock.records[i];
  if(projection.tradeDate!==row.tradeDate||values.some(k=>
    !Number.isFinite(row[k+'NetInflow'])||projection[k+'NetInflow']!==row[k+'NetInflow']))return null;
  if(i<records.length-WINDOW)continue;
  rows.push({code,date:row.tradeDate,main:row.mainNetInflow,small:row.smallNetInflow,
    mid:row.midNetInflow,big:row.bigNetInflow,super:row.superNetInflow,
    source:stock.source,unit:stock.unit,fundsMethod:stock.fundsMethod,retrievedAt:at,
    sourceTimestamp:row===last?parsed.sourceTimestamp:null,rawHash:ref.sha256,
    evidenceHash:bundle.hash,archiveRecordedAt:recordedAt,researchOnly:true,
    verifiedLive:false,canTrade:false,canNotify:false,canTrain:false});
 }
 return verifiedRows(rows,{code,day,now:q.quoteAt});
}

function attachFunds(S,root,now,bundles,readResponse){
 if(!Array.isArray(bundles)||!bundles.length||!S.stocks?.length||
    !stamp(S.stocksAt)||S.stocksAt>now||chinaDay(now)!==S.day)return S;
 const candidates=new Map(),fundDays=new Map(S.fundDays);
 for(const b of bundles){
  const refs=b.sourceRefs.filter(r=>r.source==='eastmoney:stockFlow');
  if(!refs.length&&!b.marketContext?.funds?.stock)continue;
  const prior=candidates.get(b.symbol),ref=refs.length===1?refs[0]:null;
  // Multiple captures are ordered by their original receipt, never import
  // order. A contradiction at the same time invalidates that security.
  if(!ref||!stamp(ref.receivedAt)||prior===null||
     prior?.ref.receivedAt===ref.receivedAt&&prior.ref.sha256!==ref.sha256){
   candidates.set(b.symbol,null);continue;
  }
  if(!prior||prior.ref.receivedAt<ref.receivedAt)candidates.set(b.symbol,{b,ref});
 }
 for(const q of S.stocks){
  const candidate=candidates.get(q.code);
  if(!candidate||fundDays.has(q.code))continue;
  const {b,ref}=candidate;
  if(!stamp(b.decisionAt)||!stamp(b.recordedAt)||b.recordedAt<b.decisionAt||
     !stamp(q.quoteAt)||b.recordedAt>q.quoteAt||q.quoteAt>S.stocksAt)continue;
  try{
   const rows=history(readResponse(root,ref),ref,b,q,S.day);
   if(rows?.length)fundDays.set(q.code,rows);
  }catch{ /* A missing or corrupt receipt leaves only this symbol unknown. */ }
 }
 return fundDays.size===(S.fundDays?.size??0)?S:{...S,fundDays};
}
module.exports={attachFunds};
