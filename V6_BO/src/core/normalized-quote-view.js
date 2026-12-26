'use strict';
/**
 * Lineage control ③: unified quote view and same-batch consistency, research only.
 * Real absence stays explicit (null plus a missing-field list); price, volume,
 * time and speed are never imputed. Reuses the strict per-stock identity from
 * ./source-coverage-audit and keeps clock classification in
 * ./market-snapshot-quote-time. No new feed, no second data base.
 * Auction indicative price/volume are not executed trades, and an observation
 * gate never certifies the final session volume.
 */
const {quoteIdentity,createQuoteEvidenceContext}=require('./source-coverage-audit');
const {parsePublicStockCloseEvidence}=require('./public-stock-history');
const {assessDailyBarFinality}=require('./a-share-calendar');
const {chinaMarketWindowHint}=require('./market-snapshot-quote-time');
// Continuous sessions can contain reported executions. Both call-auction
// windows remain indicative until an original post-market close is parsed.
const EXECUTED_PHASES=new Set(['morning-continuous-window','afternoon-continuous-window','post-market']);
const AUCTION_PHASES=new Set(['pre-open-or-auction-window','closing-auction-window']);
function closeEvidenceDigest(close){
 // Compatibility helper now means "digest of the exact original response
 // bytes", never a digest of self-declared metadata. Invalid evidence is null.
 try{return parsePublicStockCloseEvidence(close).evidenceSha256;}catch{return null;}
}
const NUMERIC_FIELDS=['price','volume','turnover','upRatio','speed'];
const NON_NEGATIVE=new Set(['volume','turnover']);
const numericOK=(k,v)=>typeof v==='number'&&Number.isFinite(v)&&
 (k==='price'?v>0:!NON_NEGATIVE.has(k)||v>=0);
function normalizedQuoteView(row,context){
 const id=quoteIdentity(row,context);
 if(!id)return null;
 const values={},missing=[];
 for(const k of NUMERIC_FIELDS){
  const v=row[k];
  if(id.state==='observed'){
   if(v===undefined||v===null){values[k]=null;missing.push(k);continue;}
   if(!numericOK(k,v))return null;
   values[k]=v;
  }else{
   if(v!==undefined&&v!==null)return null;
   values[k]=null;
   missing.push(k);
  }
 }
 const originAt=Date.parse(id.originClock),receivedAt=Date.parse(id.receivedAt),firstKnownAt=Date.parse(id.firstKnownAt);
 // WB07: derive the session phase from the original quote clock. A missing
 // auctionIndicative flag never defaults an opening-auction price to executed.
 let sessionPhase='unknown';
 try{sessionPhase=chinaMarketWindowHint(originAt).window;}catch{/* strict identity already rejected invalid clocks */}
 const auctionIndicative=row.auctionIndicative===true||AUCTION_PHASES.has(sessionPhase);
 const executedPrice=id.state==='observed'&&values.price!==null&&!auctionIndicative&&EXECUTED_PHASES.has(sessionPhase);
 // The shared 15:10 gate is necessary but never sufficient by itself. A
 // caller's finalVolumeCertified boolean is deliberately ignored. Final
 // volume requires the original close record, the same security/source/day/
 // batch/clocks and a post-market phase derived from its original clock.
 const ordered=Number.isFinite(originAt)&&Number.isFinite(receivedAt)&&Number.isFinite(firstKnownAt)&&
  originAt<=receivedAt&&receivedAt<=firstKnownAt;
 const finality=ordered?assessDailyBarFinality(id.tradingDay,{observedAt:receivedAt,now:firstKnownAt}):{usable:false};
 const close=row.closeEvidence,closeId=close?quoteIdentity(close,context):null;
 let closePhase=false,parsedClose=null;
 try{
  closePhase=!!close&&chinaMarketWindowHint(Date.parse(close.originClock)).window==='post-market';
  if(close)parsedClose=parsePublicStockCloseEvidence(close,{symbol:id.symbol,sourceId:id.sourceId,tradingDay:id.tradingDay});
 }catch{parsedClose=null;}
 const sameClose=!!closeId&&!!parsedClose&&close.recordType==='original-daily-close'&&close.sessionPhase==='post-market'&&closePhase&&
  // The visible metadata, its digest and the exact raw response must all
  // independently reparse to the same security/day/source/price/volume.
  id.upstreamKnown&&closeId.upstreamKnown&&close.evidenceSha256===parsedClose.evidenceSha256&&
  ['symbol','sourceId','tradingDay','batchId','unit','originClock','receivedAt','firstKnownAt']
   .every(key=>closeId[key]===id[key])&&
  (id.adjust==='none'?'unadjusted':id.adjust)===parsedClose.adjust&&
  parsedClose.price===values.price&&parsedClose.volume===values.volume;
 const finalVolumeCertified=id.state==='observed'&&sameClose&&row.volumeStatus==='reported'&&
  close.volumeStatus==='reported'&&values.volume!==null&&!auctionIndicative&&ordered&&finality.usable;
 return Object.freeze({symbol:id.symbol,exchange:id.exchange,calendarSha256:id.calendarSha256,
  batchId:id.batchId,tradingDay:id.tradingDay,
  sourceId:id.sourceId,upstreamGroup:id.upstreamGroup,upstreamKnown:id.upstreamKnown,
  originClock:id.originClock,receivedAt:id.receivedAt,firstKnownAt:id.firstKnownAt,
  unit:id.unit,adjust:id.adjust,state:id.state,sessionPhase,values:Object.freeze(values),
  missing:Object.freeze(missing),auctionIndicative,executedPrice,finalVolumeCertified,
  finalVolumeBasis:finalVolumeCertified?'reparsed-original-raw-response-daily-close':null,
  finalVolumeEvidenceSha256:finalVolumeCertified?parsedClose.evidenceSha256:null,
  imputed:false,verifiedIndependent:false,canTrade:false});
}
function batchConsistency(rows,{context=createQuoteEvidenceContext()}={}){
 const list=Array.isArray(rows)?rows:[];
 const groups=new Map(),missingFields=Object.fromEntries(NUMERIC_FIELDS.map(k=>[k,0]));
 let invalid=0,unresolvedUpstream=0,executedPrices=0,finalVolumeCertified=0;
 const group=key=>{
  if(!groups.has(key))groups.set(key,{unit:new Map(),adjust:new Map(),tradingDay:new Map(),
   rows:0,validRows:0,invalid:0,unresolved:0,missing:0});
  return groups.get(key);
 };
 for(const raw of list){
  const key=typeof raw?.batchId==='string'&&raw.batchId.trim()?raw.batchId:null;
  const g=key===null?null:group(key);if(g)g.rows++;
  const view=normalizedQuoteView(raw,context);
  if(!view){invalid++;if(g)g.invalid++;continue;}
  if(view.executedPrice)executedPrices++;
  if(view.finalVolumeCertified)finalVolumeCertified++;
  if(!view.upstreamKnown){unresolvedUpstream++;if(g)g.unresolved++;}
  const target=group(view.batchId);target.validRows++;
  // A null plus a missing-field entry is an admitted observation, but its
  // batch still cannot be certified as fully accounted for. Declared absence
  // states carry all-null values by design; only an observed quote whose
  // field is null is a real missing item in that batch's accounting.
  for(const field of view.missing){
   missingFields[field]++;
   if(view.state==='observed')target.missing++;
  }
  for(const k of ['unit','adjust','tradingDay'])target[k].set(view[k],(target[k].get(view[k])||0)+1);
 }
 const batches=[];
 for(const [batchId,g] of groups){
  const conflicts=[];
  if(g.unit.size>1)conflicts.push('UNIT_MIX');
  if(g.adjust.size>1)conflicts.push('ADJUST_MIX');
  if(g.tradingDay.size>1)conflicts.push('TRADING_DAY_MIX');
  if(g.invalid>0)conflicts.push('INVALID_RECORD');
  if(g.unresolved>0)conflicts.push('UNRESOLVED_UPSTREAM');
  if(g.missing>0)conflicts.push('MISSING_FIELD');
  batches.push(Object.freeze({batchId,rows:g.rows,validRows:g.validRows,invalid:g.invalid,
   consistent:conflicts.length===0&&g.rows>0&&g.validRows===g.rows,
   conflicts:Object.freeze(conflicts)}));
 }
 const missingFieldCount=NUMERIC_FIELDS.reduce((sum,k)=>sum+missingFields[k],0);
 const consistent=list.length>0&&invalid===0&&unresolvedUpstream===0&&missingFieldCount===0&&
  batches.length===1&&batches[0].consistent;
 return Object.freeze({schemaVersion:1,batches:Object.freeze(batches),invalid,
  missingFields:Object.freeze(missingFields),missingFieldCount,
  unresolvedUpstream,executedPrices,finalVolumeCertified,consistent,
  imputed:false,canTrade:false});
}
module.exports={normalizedQuoteView,batchConsistency,closeEvidenceDigest,NUMERIC_FIELDS};
