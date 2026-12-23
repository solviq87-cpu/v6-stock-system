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
const NUMERIC_FIELDS=['price','volume','turnover','upRatio','speed'];
const NON_NEGATIVE=new Set(['price','volume','turnover']);
const numericOK=(k,v)=>typeof v==='number'&&Number.isFinite(v)&&(!NON_NEGATIVE.has(k)||v>=0);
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
 const auctionIndicative=row.auctionIndicative===true;
 const executedPrice=id.state==='observed'&&values.price!==null&&!auctionIndicative;
 // A 15:10 observation window is not a post-15:30 final-volume certification.
 const finalVolumeCertified=id.state==='observed'&&row.finalVolumeCertified===true&&
  values.volume!==null&&!auctionIndicative;
 return Object.freeze({symbol:id.symbol,batchId:id.batchId,tradingDay:id.tradingDay,
  sourceId:id.sourceId,upstreamGroup:id.upstreamGroup,upstreamKnown:id.upstreamKnown,
  originClock:id.originClock,receivedAt:id.receivedAt,firstKnownAt:id.firstKnownAt,
  unit:id.unit,adjust:id.adjust,state:id.state,values:Object.freeze(values),
  missing:Object.freeze(missing),auctionIndicative,executedPrice,finalVolumeCertified,
  imputed:false,verifiedIndependent:false,canTrade:false});
}
function batchConsistency(rows){
 const list=Array.isArray(rows)?rows:[];
 const groups=new Map();
 let invalid=0;
 for(const raw of list){
  const view=normalizedQuoteView(raw);
  if(!view){invalid++;continue;}
  if(!groups.has(view.batchId))groups.set(view.batchId,{unit:new Map(),adjust:new Map(),
   tradingDay:new Map(),rows:0});
  const g=groups.get(view.batchId);
  g.rows++;
  for(const k of ['unit','adjust','tradingDay'])g[k].set(view[k],(g[k].get(view[k])||0)+1);
 }
 const batches=[];
 for(const [batchId,g] of groups){
  const conflicts=[];
  if(g.unit.size>1)conflicts.push('UNIT_MIX');
  if(g.adjust.size>1)conflicts.push('ADJUST_MIX');
  if(g.tradingDay.size>1)conflicts.push('TRADING_DAY_MIX');
  batches.push(Object.freeze({batchId,rows:g.rows,consistent:conflicts.length===0,
   conflicts:Object.freeze(conflicts)}));
 }
 return Object.freeze({schemaVersion:1,batches:Object.freeze(batches),invalid,
  imputed:false,canTrade:false});
}
module.exports={normalizedQuoteView,batchConsistency,NUMERIC_FIELDS};
