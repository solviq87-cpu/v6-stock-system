'use strict';

// L02: only the original committed quote publication may nominate an
// anomaly. This in-memory intake owns no timer, transport or trade authority.
// The existing 30-second cross-check sampler and governor remain the sole
// automatic caller. A later comparison is NOT a repair of the older price.
const {aShareCalendarDate,MAX_MARKET_INSTANT}=require('./a-share-calendar');
const CAPACITY=32, MAX_PUBLICATION_ROWS=6000, FRESH_MS=15000, INTENT_TTL_MS=90000;
const SUPPLIERS=new Set(['tencent','eastmoney','sina']);
const codeOK=code=>typeof code==='string'&&/^(?:60|68|00|30)\d{4}$/.test(code);
const clockOK=at=>Number.isSafeInteger(at)&&at>0&&at<=MAX_MARKET_INSTANT;
const adverseFlags=['simulated','synthetic','fixture','mock','testSample','imported','readOnlyBackup',
 'retracted','withdrawn','revoked','invalidated','superseded','expired','stale','suspended','halt'];
const conflictFlags=['sourceConflict','quoteSourceConflict','conflict'];
const providerFamily=value=>typeof value==='string'?(/^(tencent|eastmoney|sina|ths)(?:$|[-_:])/i.exec(value.trim())?.[1]?.toLowerCase()||null):null;
const nonMarketAlias=value=>typeof value==='string'&&(/simulat|readOnlyBackup/i.test(value)||/(?:^|[-_:/\.\s])(?:import(?:ed)?|fixture|mock|test|synthetic|demo|paper|backtest)(?:$|[-_:/\.\s])/i.test(value));
function invalidOriginalAlias(row){
 // A recognized price-source alias cannot mask a different or offline source.
 // Keep independent funds provenance separate, as in the shared quote view.
 const family=providerFamily(row.source);
 return row.source!==row.fundsSource&&(nonMarketAlias(row.source)||!!(family&&family!==row.quoteSource));
}
const badStatus=/^(?:stale|expired|historical|future|simulated|simulation|synthetic|fixture|mock|test|demo|paper|backtest|retracted|withdrawn|revoked|invalidated|superseded|not-realtime)$/i;

function originalAnomaly(row,at,version){
 if(!row||!codeOK(row.code)||row.symbol!=null&&row.symbol!==row.code||
    !SUPPLIERS.has(row.quoteSource)||row.quoteMode!=='public-live-unverified'||
    row.mode!=null&&row.mode!=='public-live-unverified'||row.priceBasis!=='unadjusted'||
    ['adjust','adjustment','priceAdjustment'].some(k=>row[k]!=null&&row[k]!=='unadjusted')||
    row.quoteProvider!=null&&row.quoteProvider!==row.quoteSource||invalidOriginalAlias(row)||
    !Number.isFinite(row.price)||row.price<=0||!clockOK(row.quoteAt)||!clockOK(row.receivedAt)||
    row.quoteAt>row.receivedAt||row.receivedAt>at||at-row.quoteAt>FRESH_MS||
    aShareCalendarDate(row.quoteAt)!==aShareCalendarDate(at)||
    row.tradeDate!=null&&row.tradeDate!==aShareCalendarDate(at)||
    ['vendorQuoteAt','quoteTimestamp'].some(k=>row[k]!=null&&row[k]!==row.quoteAt)||
    adverseFlags.some(k=>row[k]!=null&&row[k]!==false)||row.tradable===false||
    ['retractedAt','withdrawnAt','revokedAt','invalidatedAt','supersededAt','expiredAt',
     'quoteRetractedAt','quoteWithdrawnAt','quoteRevokedAt','quoteInvalidatedAt','quoteSupersededAt','quoteExpiredAt'].some(k=>row[k]!=null)||
    ['quoteStatus','quoteFreshness','evidenceStatus','freshness'].some(k=>typeof row[k]==='string'&&badStatus.test(row[k].trim()))||
    conflictFlags.some(k=>row[k]!=null&&typeof row[k]!=='boolean'))return null;
 // A declared conflict can set canTrade/canNotify false and freshness unknown.
 // This is a diagnostic nomination, never a grant of execution permission.
 if(!conflictFlags.some(k=>row[k]===true)&&row.quoteStatus!=='conflict'&&row.evidenceStatus!=='conflict')return null;
 return Object.freeze({kind:'original-quote-conflict',code:row.code,source:row.quoteSource,
  price:row.price,priceBasis:'unadjusted',quoteAt:row.quoteAt,receivedAt:row.receivedAt,
  publishedAt:at,tradeDate:aShareCalendarDate(row.quoteAt),snapshotVersion:version,
  canTrade:false,canNotify:false});
}
const eventKey=e=>JSON.stringify([e.code,e.source,e.quoteAt,e.price]);

function createQuoteAnomalyIntake(){
 const pending=new Map(),seen=new Map();
 let epoch=null,lastClock=0,previousWasAnomaly=false,routineCursor=0;
 function clear(){pending.clear();seen.clear();previousWasAnomaly=false;routineCursor=0;}
 function enter(now,authority,enabled){
  if(!clockOK(now)||now<lastClock){clear();return false;}
  lastClock=now;
  if(enabled!==true||!Number.isSafeInteger(authority)||authority<0){clear();epoch=null;return false;}
  if(epoch!==authority){clear();epoch=authority;}
  for(const [code,event] of pending)if(now-event.publishedAt>INTENT_TTL_MS||
    aShareCalendarDate(now)!==event.tradeDate)pending.delete(code);
  for(const [key,at] of seen)if(now-at>INTENT_TTL_MS)seen.delete(key);
  return true;
 }
 function observe(rows,{publishedAt,version,authority,enabled}={}){
  if(!enter(publishedAt,authority,enabled)||!Array.isArray(rows)||rows.length>MAX_PUBLICATION_ROWS||
     typeof version!=='string'||! /^[a-f0-9]{64}$/.test(version))return 0;
  let added=0;
  for(const row of rows){
   const event=originalAnomaly(row,publishedAt,version);
   if(!event)continue;
   const key=eventKey(event);
   if(seen.has(key))continue;
   if(pending.size>=CAPACITY&&!pending.has(event.code))continue;
   const old=pending.get(event.code);
   if(old&&event.quoteAt<old.quoteAt)continue;
   pending.set(event.code,event);seen.set(key,publishedAt);added++;
   while(seen.size>CAPACITY*4)seen.delete(seen.keys().next().value);
  }
  return added;
 }
 function take({now,authority,enabled,routine=[]}={}){
  if(!enter(now,authority,enabled))return null;
  const codes=Array.isArray(routine)?[...new Set(routine.slice(0,3).filter(codeOK))]:[];
  const next=[...pending.values()].sort((a,b)=>a.publishedAt-b.publishedAt||a.code.localeCompare(b.code))[0];
  // Do not starve the original regular candidate rotation. No extra request
  // slot is created when many anomaly rows appear in the same publication.
  if(next&&(!codes.length||!previousWasAnomaly)){
   previousWasAnomaly=true;return {code:next.code,trigger:next};
  }
  if(codes.length){previousWasAnomaly=false;return {code:codes[routineCursor++%codes.length],trigger:null};}
  return null;
 }
 function settle(selection,result,{now,authority,enabled}={}){
  if(!enter(now,authority,enabled)||!selection?.trigger||result?.code!==selection.code)return null;
  const event=selection.trigger;
  if(pending.get(selection.code)!==event)return null;
  // A cached earlier receipt cannot be attributed to a later anomaly. The
  // original governor may decline a slot; retain it only until its bounded TTL.
  const checkedAt=typeof result.checkedAt==='number'?result.checkedAt:Date.parse(result.checkedAt||'');
  const startedAt=result.comparisonStartedAt;
  // Completion alone is not causal evidence: a manual or shared comparison
  // already in flight before this publication may finish after the anomaly.
  // Leave that diagnostic intact but do not consume this later nomination.
  if(result.mode!=='multi-source-price-consensus-research'||!clockOK(checkedAt)||!clockOK(startedAt)||
     startedAt<event.publishedAt||startedAt>checkedAt||checkedAt>now)return null;
  pending.delete(selection.code);
  return {...event,comparisonStartedAt:startedAt,comparisonCheckedAt:checkedAt,originalPriceReplaced:false,
   confirmsOriginalQuote:false,canTrade:false,canNotify:false};
 }
 return {observe,take,settle};
}

module.exports={createQuoteAnomalyIntake};
