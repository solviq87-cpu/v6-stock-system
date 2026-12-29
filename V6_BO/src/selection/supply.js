'use strict';
// Recover the same private receipts as the original stock-observation
// producer. A public history response has no exchange clock. It can feed
// dated model observations, never certify daily coverage or steady delivery.
const fs=require('node:fs'),path=require('node:path');
const {isDeepStrictEqual}=require('node:util');
const {parseEastmoneyDailyReport}=require('../core/public-stock-history');
const {historicalReceiptOK}=require('../core/historical-market-receipt');
const {assessDailyBarFinality,knownOnMarketDay}=require('../core/a-share-calendar');
const {nextDay,tradeDay}=require('../core/settled-calendar');
const {dailyProviderRowsValid,dailyKlineResearchEvidenceValid,sameQuotedPrice,chartPercent}=require('../core/kline-source-continuity');
const {quoteRecordId,retainableQuote,dailyMeasureFields}=require('../core/quote-evidence');
const {quoteNumbers}=require('../core/quote-comparison');
const {validResearchContext}=require('../core/market-research-context');
const {candidateRiskVeto}=require('../core/candidate-entry-receipt');
const {historicalInput}=require('../server/personal-risk');
const {security,closeAt}=require('../server/personal-daily-store');
const {restrictions}=require('./directory');
const files=Object.freeze(['data/stock-research-evidence','data/stock-observations/source-responses']);
const reports=Symbol('private daily receipts');
const replayed=new WeakSet();

function sourceRef(bundle,day,now){
 const {history:h,sourceRefs,decisionAt,recordedAt,provider}=bundle;
 const refs=sourceRefs.filter(x=>x.source===provider);
 if(refs.length!==1||provider!=='eastmoney'||bundle.priceBasis!=='unadjusted'||
    !knownOnMarketDay(recordedAt,day,now)||!knownOnMarketDay(decisionAt,day,recordedAt))return null;
 const ref=refs[0],at=ref.receivedAt;
 if(!knownOnMarketDay(at,day,decisionAt)||!assessDailyBarFinality(day,{observedAt:at,now}).usable||
    h?.status!=='observed-unverified'||h.priceBasis!==bundle.priceBasis||h.retrievedAt!==at||
    h.provider!==provider||h.source!==provider||h.sourceTimestamp!==null||h.rawHash!==ref.sha256||
    !Array.isArray(h.attempts)||!historicalReceiptOK(h,at)||!validResearchContext(h,day,now))return null;
 const [proof,...other]=h.attempts.filter(r=>r.provider===provider);
 if(!proof||other.length||proof.status!==h.status||proof.source!==provider||
    proof.retrievedAt!==at||proof.firstObservedAt!==at||proof.sourceTimestamp!==null||
    proof.requestUrl!==ref.url||proof.endpoint!==ref.url?.split('?')[0]||
    proof.rawHash!==ref.sha256||proof.rawByteLength!==ref.byteLength||
    proof.hashBasis!=='raw-response-bytes'||proof.supplierFinalityConfirmed!==false||
    !historicalReceiptOK(proof,at)||!validResearchContext(proof,day,now))return null;
 return ref;
}

function report(S,bundle,ref,json,now,next){
 const {symbol:code,provider,history:h}=bundle,{day}=S,receivedAt=ref.receivedAt;
 if(!json?.data||![json,json.data].every(v=>historicalReceiptOK(v,receivedAt)&&
   validResearchContext(v,day,now)&&!historicalInput(v)))return null;
 const parsed=parseEastmoneyDailyReport(json,ref,code);
 const roster=S.dailyRoster??S.roster;
 const identity=roster?{name:roster.names.get(code),listed:roster.listedDates.get(code)}:security(code);
 if(!identity?.name||!identity.listed||parsed?.name!==identity.name||!isDeepStrictEqual(parsed.units,h.units))return null;
 const rows=parsed.bars;
 if(!dailyProviderRowsValid(rows,receivedAt)||rows[0].date<identity.listed||rows.at(-1).date!==day||
    !tradeDay(rows[0].date))return null;
 for(const [i,r] of rows.entries()){
  if(!Number.isFinite(r.pct)||!Number.isFinite(r.turnover)||r.turnover<0||
     !(r.volume>0&&r.amount>0&&Number.isFinite(r.amount))||
     r.amount/r.volume<r.low-0.01||r.amount/r.volume>r.high+0.01)return null;
  if(i){
   const prev=rows[i-1];
   // Do not blend an unverified ex-rights price jump into a return series.
   if(next(prev.date)!==r.date||r.pct!==chartPercent(r.close,prev.close,prev.close))return null;
  }
 }
 const k={code,name:parsed.name,source:provider,priceBasis:'unadjusted',frequency:'1d',
   volumeUnit:'shares',amountUnit:'CNY',amountMethod:'reported',receivedAt,sourceAt:null,rows,
   rawHash:ref.sha256,evidenceHash:bundle.hash,archiveRecordedAt:bundle.recordedAt,
   verifiedLive:false,researchOnly:true,providerAuthenticated:false,...restrictions};
 return dailyKlineResearchEvidenceValid(k,{observedAt:receivedAt,now})?k:null;
}

// The shared reader pins original bytes, their declared size and SHA-256.
// Keep independent per-symbol gaps when part of the batch has not arrived.
function attachReports(S,root,now,bundles,readResponse){
 const dailyReports=new Map(),following=new Map();
 function next(date){
  if(!following.has(date))following.set(date,nextDay(date));
  return following.get(date);
 }
 let bytes=0,requested=0;
 for(const b of bundles){
  if(b.provider!=='eastmoney'||!b.history)continue;
  requested++;
  try{
   const ref=sourceRef(b,S.day,now);
   if(!ref)continue;
   bytes+=ref.byteLength;
   if(bytes>256*1024*1024)break;
   const k=report(S,b,ref,readResponse(root,ref),now,next);
   if(k){
    k.rows.forEach(Object.freeze);
    Object.freeze(k.rows);
    Object.freeze(k);
    replayed.add(k);
    dailyReports.set(k.code,k);
   }
  }catch{ /* An unreadable receipt leaves this security unknown. */ }
 }
 return requested?{...S,[reports]:{dailyReports,requested}}:S;
}

function closingCapital(q,k,S,now){
 const {day,stocksAt}=S;
 if(!knownOnMarketDay(stocksAt,day,now)||!knownOnMarketDay(q.receivedAt,day,stocksAt)||
    !knownOnMarketDay(q.quoteAt,day,q.receivedAt)||q.quoteAt<closeAt(day)||q.tradeDate!==day||
    q.name!==k.name||!['eastmoney','tencent'].includes(q.quoteSource)||!retainableQuote(q)||
    !validResearchContext(q,day,now)||candidateRiskVeto(q)||historicalInput(q)||q.stale||
    q.suspended||q.partial||q.closed===false||q.baseAnalysisAllowed===false)return null;
 const recordId=quoteRecordId(q),m=quoteNumbers(q);
 const last=k.rows.at(-1),previous=k.rows.at(-2);
 if(!recordId||!(m.floatCap>0)||last?.date!==day||!previous||
    !knownOnMarketDay(k.receivedAt,day,now)||q.receivedAt>k.receivedAt||
    !['unadjusted','qfq'].includes(k.priceBasis??k.adjust)||
    !sameQuotedPrice(last.close,m.price)||!sameQuotedPrice(previous.close,m.preClose)||
    m.pct!==last.pct||m.volumeShares==null||m.volumeShares!==dailyMeasureFields(last,k).volumeShares||
    m.amountRangeStatus==='review'||m.amountYuan!=null&&k.amountMethod==='reported'&&last.amount!==m.amountYuan||
    m.turnover!=null&&last.turnover!=null&&m.turnover!==last.turnover)return null;
 return {code:q.code,floatCap:m.floatCap,quoteAt:q.quoteAt,receivedAt:q.receivedAt,recordId,...restrictions};
}

// Keep provider histories separate. Never merge rows across adjustments or
// replace an unreadable, withdrawn or disputed .kline_cache entry by fallback.
function attachSupply(S,root,now){
 if(!knownOnMarketDay(now,S.day,now)||!tradeDay(S.day)||!(S.klines instanceof Map))return S;
 const {[reports]:batch,...state}=S;
 const klines=new Map(S.klines),quotes=new Map(),seen=new Set();
 let added=0;
 for(const [code,k] of batch?.dailyReports||[]){
  const previous=klines.get(code);
  if(previous){
   if(previous.rows.at(-1)?.date>=S.day||previous.receivedAt>=k.receivedAt)continue;
  }
  try{
   if(!previous&&fs.lstatSync(path.join(root,'.kline_cache',code+'.json'),{throwIfNoEntry:false}))continue;
   klines.set(code,k);
   added++;
  }catch{ /* Unknown state is not an empty cache. */ }
 }
 for(const q of S.stocks||[]){
  const code=q.code,k=klines.get(code);
  if(!k)continue;
  if(seen.has(code)){quotes.delete(code);continue;}
  seen.add(code);
  const source=closingCapital(q,k,S,now);
  if(!source)continue;
  if(k.floatCap!=null&&source.floatCap!==k.floatCap){klines.delete(code);continue;}
  if(k.floatCap==null)quotes.set(code,source);
 }
 const inputWarnings=[...(state.inputWarnings||[])];
 if(added)inputWarnings.push('已核对 '+added+' 份未复权日线，缺源端时钟，仅供日期观察');
 if(batch?.requested>batch?.dailyReports.size)inputWarnings.push('部分日线回包或凭证无法核对');
 return {...state,klines,quotes,inputWarnings};
}
module.exports={files,attachReports,attachSupply,replayedDaily:k=>replayed.has(k)};
