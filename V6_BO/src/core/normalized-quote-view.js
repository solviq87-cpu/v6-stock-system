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
const {quoteIdentity}=require('./source-coverage-audit');
const {assessDailyBarFinality}=require('./a-share-calendar');
const {chinaMarketWindowHint}=require('./market-snapshot-quote-time');
const {createHash}=require('node:crypto');
// WB07: phases where an observed price can be a real execution. The opening
// call auction stays indicative; pre-market/lunch stamps never execute. The
// closing call auction and the original daily close do produce executions.
const EXECUTED_PHASES=new Set(['morning-continuous-window','afternoon-continuous-window',
 'closing-auction-window','post-market']);
// Recomputed content binding for an original close record. An integrity
// digest, not a publisher signature: copied metadata with altered content
// can no longer certify the final session volume.
const CLOSE_DIGEST_FIELDS=['recordType','symbol','sourceId','tradingDay','batchId','unit','adjust',
 'originClock','receivedAt','firstKnownAt','price','volume','volumeStatus'];
function closeEvidenceDigest(close){
 if(!close||typeof close!=='object')return null;
 return createHash('sha256')
  .update(JSON.stringify(CLOSE_DIGEST_FIELDS.map(k=>[k,close[k]===undefined?null:close[k]])))
  .digest('hex');
}
const NUMERIC_FIELDS=['price','volume','turnover','upRatio','speed'];
const NON_NEGATIVE=new Set(['volume','turnover']);
const numericOK=(k,v)=>typeof v==='number'&&Number.isFinite(v)&&
 (k==='price'?v>0:!NON_NEGATIVE.has(k)||v>=0);
function normalizedQuoteView(row){
 const id=quoteIdentity(row);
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
 const auctionIndicative=row.auctionIndicative===true||sessionPhase==='pre-open-or-auction-window';
 const executedPrice=id.state==='observed'&&values.price!==null&&!auctionIndicative&&EXECUTED_PHASES.has(sessionPhase);
 // The shared 15:10 gate is necessary but never sufficient by itself. A
 // caller's finalVolumeCertified boolean is deliberately ignored. Final
 // volume requires the original close record, the same security/source/day/
 // batch/clocks and a post-market phase derived from its original clock.
 const ordered=Number.isFinite(originAt)&&Number.isFinite(receivedAt)&&Number.isFinite(firstKnownAt)&&
  originAt<=receivedAt&&receivedAt<=firstKnownAt;
 const finality=ordered?assessDailyBarFinality(id.tradingDay,{observedAt:receivedAt,now:firstKnownAt}):{usable:false};
 const close=row.closeEvidence,closeId=close?quoteIdentity(close):null;
 let closePhase=false;
 try{closePhase=!!close&&chinaMarketWindowHint(Date.parse(close.originClock)).window==='post-market';}catch{/* invalid close stays uncertified */}
 const sameClose=!!closeId&&close.recordType==='original-daily-close'&&close.sessionPhase==='post-market'&&closePhase&&
  // WB07: the close original must come from a legal, uniquely-resolved source
  // and carry a recomputed content digest; self-declared flags and copied
  // metadata alone never certify anything.
  id.upstreamKnown&&closeId.upstreamKnown&&
  typeof close.evidenceSha256==='string'&&close.evidenceSha256===closeEvidenceDigest(close)&&
  ['symbol','sourceId','tradingDay','batchId','unit','adjust','originClock','receivedAt','firstKnownAt']
   .every(key=>closeId[key]===id[key])&&closeId.price===values.price&&close.volume===values.volume;
 const finalVolumeCertified=id.state==='observed'&&sameClose&&row.volumeStatus==='reported'&&
  close.volumeStatus==='reported'&&values.volume!==null&&!auctionIndicative&&ordered&&finality.usable;
 return Object.freeze({symbol:id.symbol,batchId:id.batchId,tradingDay:id.tradingDay,
  sourceId:id.sourceId,upstreamGroup:id.upstreamGroup,upstreamKnown:id.upstreamKnown,
  originClock:id.originClock,receivedAt:id.receivedAt,firstKnownAt:id.firstKnownAt,
  unit:id.unit,adjust:id.adjust,state:id.state,sessionPhase,values:Object.freeze(values),
  missing:Object.freeze(missing),auctionIndicative,executedPrice,finalVolumeCertified,
  finalVolumeBasis:finalVolumeCertified?'original-post-market-close-evidence':null,
  imputed:false,verifiedIndependent:false,canTrade:false});
}
function batchConsistency(rows){
 const list=Array.isArray(rows)?rows:[];
 const groups=new Map(),missingFields=Object.fromEntries(NUMERIC_FIELDS.map(k=>[k,0]));
 let invalid=0,unresolvedUpstream=0;
 const group=key=>{
  if(!groups.has(key))groups.set(key,{unit:new Map(),adjust:new Map(),tradingDay:new Map(),
   rows:0,validRows:0,invalid:0,unresolved:0});
  return groups.get(key);
 };
 for(const raw of list){
  const key=typeof raw?.batchId==='string'&&raw.batchId.trim()?raw.batchId:null;
  const g=key===null?null:group(key);if(g)g.rows++;
  const view=normalizedQuoteView(raw);
  if(!view){invalid++;if(g)g.invalid++;continue;}
  if(!view.upstreamKnown){unresolvedUpstream++;if(g)g.unresolved++;}
  for(const field of view.missing)missingFields[field]++;
  const target=group(view.batchId);target.validRows++;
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
  batches.push(Object.freeze({batchId,rows:g.rows,validRows:g.validRows,invalid:g.invalid,
   consistent:conflicts.length===0&&g.rows>0&&g.validRows===g.rows,
   conflicts:Object.freeze(conflicts)}));
 }
 const consistent=list.length>0&&invalid===0&&unresolvedUpstream===0&&
  batches.length===1&&batches[0].consistent;
 return Object.freeze({schemaVersion:1,batches:Object.freeze(batches),invalid,
  missingFields:Object.freeze(missingFields),unresolvedUpstream,consistent,
  imputed:false,canTrade:false});
}
module.exports={normalizedQuoteView,batchConsistency,closeEvidenceDigest,NUMERIC_FIELDS};
