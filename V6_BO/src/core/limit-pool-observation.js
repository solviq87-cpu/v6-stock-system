'use strict';
// A limit-pool member, its timestamped first seal and a discovery event are
// separate facts. An older event can be retained, but never retimed or used
// as authority for a price, order or notification.
const {aShareCalendarDate}=require('./a-share-calendar');
const {researchInstant}=require('./observed-market-timing');
const {researchReceiptLayers,sameResearchBatch,validResearchContext}=require('./market-research-context');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const {retainableQuote}=require('./quote-observation-view');
const {sealTime}=require('./shortline-structure');
const sameDay=(date,day)=>date===day||date===day.replaceAll('-','');
const stamp=(at,day,now)=>Number.isSafeInteger(at)&&at>0&&at<8e15&&at<=now&&aShareCalendarDate(at)===day;
function observed(row,day,at,code,{snapshot=false}={}){
 if(!row||typeof row!=='object'||Array.isArray(row)||!stamp(at,day,at)||
    !validResearchContext(row,day,at,{primary:!snapshot})||snapshot&&!retainableQuote(row))return false;
 for(const r of researchReceiptLayers(row)){
  if(r==null)continue;
  if(marketEvidenceAdverse(r)||r.valid===false||r.complete===false||r.partial||r.currentSourceConfirmed===false||
     r.ok===false||r.pending===true||r.error||r.sourceDateUnknown||r.status==='blocked'||
     code!=null&&['code','symbol'].some(k=>r[k]!=null&&r[k]!==code)||
     ['requestedDay','requestedTradeDate'].some(k=>r[k]!=null&&!sameDay(r[k],day)))return false;
  for(const k of ['publishedAt','sourceEventAt','sourceTimestamp','vendorQuoteAt','quoteAt','quoteAvailableAt',
   'receivedAt','observedAt','asOf','knownAt','retrievedAt']){
   if(r[k]!=null&&!stamp(researchInstant(r[k]),day,at))return false;
  }
  for(const k of ['expiresAt','validUntil'])if(r[k]!=null&&!(researchInstant(r[k])>=at))return false;
 }
 return true;
}
function cutoff(...records){
 let until=Infinity;
 for(const row of records)for(const layer of researchReceiptLayers(row)){
  for(const k of ['expiresAt','validUntil'])if(layer?.[k]!=null)until=Math.min(until,researchInstant(layer[k])??0);
 }
 return until;
}
function firstSealReceipt(row,day,now){
 const f=row?.factEvidence,code=row?.code;
 if(f?.kind!=='provider-limit-up-pool-record'||f.tradeDate!==day||f.source!=='em'||
    !stamp(f.observedAt,day,now)||!observed(f,day,f.observedAt,code))return null;
 const t=sealTime(row.firstSeal);
 const at=t?Date.parse(day+'T'+t+'+08:00'):null;
 if(row.firstSeal!=null&&row.firstSeal!==''&&(!at||at>f.observedAt))return null;
 return {source:f.source,observedAt:f.observedAt,firstSealAt:at};
}
function memberReceipt(z,state,day,now,{closed=false}={}){
 const original=z?.researchEvidence,at=z?.receivedAt,code=z?.code;
 const derived=z?.src==='derive';
 if(typeof code!=='string'||!/^\d{6}$/.test(code)||!stamp(at,day,now)||z.tradeDate!==day||
    !observed(z,day,at,code,{snapshot:derived})||!observed(original,day,at,code)||
    original.tradeDate!==day||original.receivedAt!==at||!sameResearchBatch(z,original))return null;
 if(derived){
  if(!z.quoteSource||original.source!==z.quoteSource||!stamp(z.quoteAt,day,at))return null;
  if(!require('./limit-up-supplement').eligibleSupplementRows([z],day,closed?now:at).length)return null;
  // Independently retained provider evidence may date the seal, but a
  // missing/wrong auxiliary record cannot supply a time for a derived row.
  const until=cutoff(z,original),seal=firstSealReceipt(z,day,now);
  return until<now?null:{derived:true,receivedAt:at,until,seal};
 }
 const source=state.ztPoolSourceStatus,meta=z.poolEvidence,f=z.factEvidence;
 const seal=firstSealReceipt(z,day,now);
 if(z.src!=='em'||z.sourceTradeDate!==day||original.source!=='em'||
    z.sourceDateStatus!=null&&z.sourceDateStatus!=='matched'||
    f!=null&&seal?.observedAt!==at||
    meta!=null&&(meta.source!=='em'||meta.receivedAt!==at||!observed(meta,day,at,code))||
    !sameResearchBatch(z,original,meta,f))return null;
 if(source?.status==='ready'){
  if(!observed(source,day,at)||source.requestedTradeDate!==day||source.sourceTradeDate!==day||
     source.receivedAt!==at||state.ztPoolFetchedAt!=null&&state.ztPoolFetchedAt!==at||
     state.ztPoolFetchOk===false||!sameResearchBatch(source,z,original,meta,f))return null;
 }else if(closed||source!=null&&source.status!=='unavailable')return null;
 // An unavailable retry has its own clock. Retain the older dated record
 // explicitly for review. Never label that attempt a new market receipt.
 const until=cutoff(z,original,f,meta,source?.status==='ready'?source:null);
 return until<now?null:{derived:false,receivedAt:at,until,seal};
}
function presealPool(state,day,now){
 if(!require('./learning-outcome-integrity').tradeDay(day)||!sameDay(state.ztDay,day)||
    !Array.isArray(state.ztPool)||!state.ztPool.length)return null;
 const members=new Map(),seals=new Map(),sources=new Set();
 const generation=[];
 let providerAt=null,asOf=0,supplemented=0,until=Infinity;
 for(const z of state.ztPool){
  const r=memberReceipt(z,state,day,now);
  if(!r||members.has(z.code))return null;
  if(!r.derived){
   if(providerAt!=null&&providerAt!==r.receivedAt)return null;
   providerAt=r.receivedAt;
   generation.push(z,z.researchEvidence,z.factEvidence,z.poolEvidence);
  }else supplemented++;
  members.set(z.code,z);
  asOf=Math.max(asOf,r.receivedAt);
  until=Math.min(until,r.until);
  sources.add(z.researchEvidence.source);
  if(r.seal?.firstSealAt)seals.set(z.code,r.seal.firstSealAt);
 }
 if(!sameResearchBatch(...generation))return null;
 const pending=state.ztDayProbed!==true||state.ztPoolFetchOk!==true||state.ztPoolSourceStatus?.status!=='ready';
 return {members,seals,sources:[...sources],pending,asOf,supplemented,until};
}
function retainedDiscovery(row,day,now){
 const e=row?.auctionSignalEvidence,at=e?.recordedAt;
 return stamp(at,day,now)&&observed(row,day,at,row.code,{snapshot:true})&&observed(e,day,at,row.code,{snapshot:true})&&sameResearchBatch(row,e);
}
module.exports={observed,memberReceipt,presealPool,retainedDiscovery};
