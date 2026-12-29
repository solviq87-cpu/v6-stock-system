'use strict';
const {aShareCalendarDate,assessDailyBarFinality,isAShareCalendarDate,MAX_MARKET_INSTANT}=require('./a-share-calendar');
const QUOTE_NOTIFY_MAX_AGE_MS=15000; // Existing quote-use window; scheduling must not outlive it.
const validObservationTime=v=>Number.isSafeInteger(v)&&v>0&&v<=MAX_MARKET_INSTANT;
// Omitted legacy flags remain unknown. Explicit malformed declarations must
// neither grant use nor disappear when their observation is projected.
const invalidBooleanFlags=(row,flags)=>flags.some(flag=>row?.[flag]!==undefined&&typeof row[flag]!=='boolean');
const providerFamily=v=>typeof v==='string'?(/^(eastmoney|tencent|sina|ths)(?:$|[-_:])/i.exec(v.trim())?.[1]?.toLowerCase()||null):null;
function conflictingQuoteIdentity(row){
 const source=providerFamily(row?.quoteSource),alias=providerFamily(row?.source);
 // A generic source may describe a separate funds stream or strategy, rather than a price.
 return !!(
   row?.code!=null&&row?.symbol!=null&&row.code!==row.symbol||
   ['vendorQuoteAt','quoteTimestamp'].some(key=>row?.[key]!=null&&row[key]!==row.quoteAt)||
   row?.quoteProvider!=null&&(typeof row.quoteProvider!=='string'||!row.quoteProvider.trim()||
   (providerFamily(row.quoteProvider)||row.quoteProvider.trim())!==(source||(typeof row?.quoteSource==='string'?row.quoteSource.trim():null)))||
   source&&alias&&source!==alias&&row?.source!==row?.fundsSource);
}
// A conflict is not an eligible original observation, even if its timestamp is fresh.
function explicitQuoteConflict(row){
 return invalidBooleanFlags(row,['sourceConflict','quoteSourceConflict','quoteConflict','conflict','volumeUnitConflict'])||conflictingQuoteIdentity(row)||
   row?.volumeUnitConflict===true||((row?.sharesPerLot!=null||row?.volumeShares!=null)&&quoteMeasureFields(row).volumeUnitConflict===true)||
   row?.sourceConflict===true||row?.quoteSourceConflict===true||row?.quoteConflict===true||row?.conflict===true||row?.evidenceStatus==='conflict'||row?.quoteStatus==='conflict'||
   row?.quoteMissingReason==='conflicting-quote-evidence';
}
// A delayed feed remains delayed even if its wrapper declares a recent clock.
const delayLabel=value=>typeof value==='string'&&/(?:^|[-_:/\.\s])(?:delay|delayed)(?:$|[-_:/\.\s])/i.test(value.trim());
// A recognised provider alias may veto the price, but a separate funds stream cannot.
// Recognise additional separators only for negative declarations. They
// cannot establish agreement between two provider identities.
const quoteSourceAlias=row=>typeof row?.source==='string'&&row.source!==row.fundsSource&&
 providerFamily(row.source.trim().replace(/[/.\s]/,'-'))?row.source:null;
const declaredDelayedQuote=row=>row?.delayed===true||row?.isDelayed===true||delayLabel(quoteSourceAlias(row))||
 ['quoteMode','mode','evidenceStatus','quoteStatus','quoteFreshness','freshness','quoteSource','quoteProvider','quoteMissingReason','feedStatus','status','state'].some(key=>delayLabel(row?.[key]));
// Describe this exact row; borrowing another price's timestamp would invent provenance.
// Additional receipts can only restrict the original quote. Store the most
// restrictive clock/permission, never a supplier object or a new source time.
const extraQuoteClocks=['firstKnownAt','recordedAt','availableAt','capturedAt','revisedAt','knownAt','retrievedAt','quoteAvailableAt','observedAt','asOf','publishedAt'];
const extraQuoteStatus=/^(?:partial|incomplete|unavailable|missing|invalid|invalidated|pending|unknown|failed|not-realtime|denied|rejected|error)$/i;
const receiptBranches=['quality','feed','sourceReceipt','provenance'];
function conflictingReceiptPrice(part,row){
 return !!(part.fieldIssues?.f2||part.fieldIssues?.f124||
  part.priceConflict!==undefined&&part.priceConflict!==false||
  Number.isFinite(row.price)&&[part.price,part.currentPrice].some(v=>v!=null&&v!==row.price));
}
// Every consumer inspects the same bounded receipt tree. Malformed or
// over-deep evidence cannot disappear just because one projection is flat.
function visitQuoteReceipts(part,inspect,parents=[]){
 if(parents.length>4||!part||typeof part!=='object'||Array.isArray(part))return false;
 inspect(part,parents);
 let valid=true;
 for(const key of receiptBranches){
  if(part[key]!=null&&!visitQuoteReceipts(part[key],inspect,[...parents,part]))valid=false;
 }
 return valid;
}
function quoteReceiptLayers(row){
 const layers=[];
 return visitQuoteReceipts(row,(part,parents)=>layers.push({part,parents}))?layers:null;
}
const receiptClocks=[...extraQuoteClocks,'receivedAt'];
function inconsistentReceiptSource(part,row){
 const original=providerFamily(row?.quoteSource)||row?.quoteSource;
 for(const key of ['quoteProvider','provider','source']){
  const value=part[key];
  if(value==null)continue;
  const family=providerFamily(value);
  if(key==='source'&&(!family||value===part.fundsSource))continue;
  if(typeof value!=='string'||!value.trim()||(family||value.trim())!==original)return true;
 }
 return false;
}
function quoteConstraints(row,prior){
 let start=0,end=Infinity,invalid=false,denyNotify=false;
 const readTime=v=>validObservationTime(v)?v:require('./observed-market-timing').researchInstant(v);
 const code=row?.code??row?.symbol;
 // Keep negative declarations on the original source receipt, including
 // its own quality envelope, before projecting the row to a smaller view.
 const day=validObservationTime(row?.quoteAt)?aShareCalendarDate(row.quoteAt):null;
 function inspect(part,parents){
  const nested=parents.length>0;
  // Match the original Shanghai quote day on every receipt layer. Only
  // sourceTradeDate may also be compact, as in paper-fill-evidence.
  if(part.sourceTradeDate!=null&&(!day||part.sourceTradeDate!==day&&part.sourceTradeDate!==day.replaceAll('-','')))invalid=true;
  if(nested&&(negativeQuoteDeclaration(part)||declaredDelayedQuote(part)||inconsistentReceiptSource(part,row)||
    ['complete','valid','baseAnalysisAllowed'].some(k=>part[k]!==undefined&&part[k]!==true)||
    ['code','symbol'].some(k=>part[k]!=null&&part[k]!==code)||
    ['quoteAt','vendorQuoteAt','quoteTimestamp'].some(k=>part[k]!=null&&part[k]!==row?.quoteAt)||
    part.tradeDate!=null&&part.tradeDate!==day||
    part.quoteSource!=null&&part.quoteSource!==row?.quoteSource||
    part.canTrade!==undefined&&part.canTrade!==true||part.tradable!==undefined&&part.tradable!==true||
    ['withdrawn','retracted','revoked','expired','superseded','invalidated','conflict','sourceConflict','quoteSourceConflict',
     'quoteConflict','suspended','halt','readOnlyBackup','imported'].some(k=>part[k]!==undefined&&part[k]!==false)))invalid=true;
  if(conflictingReceiptPrice(part,row)||
     ['authorized','available','currentSourceConfirmed','ok','success'].some(k=>part[k]!==undefined&&part[k]!==true)||
     part.rc!==undefined&&part.rc!==0||part.partial!==undefined&&part.partial!==false||
     ['status','state','evidenceStatus','feedStatus','quoteStatus'].some(k=>typeof part[k]==='string'&&extraQuoteStatus.test(part[k].trim())))invalid=true;
  if(part.canNotify!==undefined&&part.canNotify!==true)denyNotify=true;
  if(nested){
   const receipt=part.receivedAt==null?row?.receivedAt:readTime(part.receivedAt);
   if(day!==null&&part.receivedAt!=null&&receipt<row.quoteAt)invalid=true;
   for(const key of ['sourceAt','sourceTimestamp','firstObservedAt']){
    if(part[key]==null)continue;
    const at=readTime(part[key]);
    if(day===null||at===null||at<row.quoteAt||validObservationTime(receipt)&&at>receipt||
       aShareCalendarDate(at)!==day)invalid=true;
    else start=Math.max(start,at);
   }
  }
  for(const key of nested?receiptClocks:extraQuoteClocks){
   if(part[key]==null)continue;
   const at=readTime(part[key]);
   if(at===null||day!==null&&aShareCalendarDate(at)!==day)invalid=true;
   else start=Math.max(start,at);
  }
  if(part.firstKnownAt!=null&&part.knownAt!=null&&readTime(part.firstKnownAt)>readTime(part.knownAt))invalid=true;
  for(const key of ['validUntil','expiresAt']){
   if(part[key]==null)continue;
   const at=readTime(part[key]);
   if(at===null)invalid=true;
   else end=Math.min(end,at);
  }
 }
 if(row&&typeof row==='object'&&!visitQuoteReceipts(row,inspect))invalid=true;
 if(prior&&typeof prior==='object'&&!visitQuoteReceipts(prior,inspect))invalid=true;
 return {...(start?{quoteAvailableAt:start}:{}),...(end!==Infinity?{validUntil:end}:{}),
  ...(invalid||start>end?{evidenceStatus:'invalidated'}:{}),...(denyNotify?{canNotify:false}:{})};
}
function quoteConstraintsBlock(limits,now){
 return limits.evidenceStatus==='invalidated'||limits.quoteAvailableAt>now||limits.validUntil<now;
}
function quoteObservationView(row,now=Date.now()){
 if(!validObservationTime(now))throw Error('报价视图时钟无效');
 const quoteAt=Number.isSafeInteger(row?.quoteAt)&&row.quoteAt>0&&row.quoteAt<=MAX_MARKET_INSTANT?row.quoteAt:null;
 const quoteSource=typeof row?.quoteSource==='string'?row.quoteSource.trim().slice(0,100):'';
 const price=typeof row?.price==='number'&&Number.isFinite(row.price)&&row.price>0?row.price:null;
 const quoteAgeMs=quoteAt!==null&&quoteAt<=now?now-quoteAt:null;
 let quoteStatus=price===null||!quoteSource||quoteAt===null?'unknown':quoteAt>now?'future':quoteAgeMs>QUOTE_NOTIFY_MAX_AGE_MS?'stale':'recent-unverified';
 const receivedAt=validObservationTime(row?.receivedAt)?row.receivedAt:null;
 const invalidReceipt=row?.receivedAt!=null&&receivedAt===null;
 if(invalidReceipt)quoteStatus='unknown';
 if(quoteAt!==null&&receivedAt!==null&&(quoteAt>receivedAt||receivedAt>now))quoteStatus='future';
 const delayed=declaredDelayedQuote(row);
 const mode=delayed?'delayed':typeof (row?.quoteMode||row?.mode)==='string'?String(row.quoteMode||row.mode).slice(0,80):'public-unverified';
 const tradeDate=quoteAt!==null?aShareCalendarDate(quoteAt):/^\d{4}-\d{2}-\d{2}$/.test(row?.tradeDate||'')?row.tradeDate:null;
 const crossDateRecent=quoteStatus==='recent-unverified'&&tradeDate!==aShareCalendarDate(now);
 if(crossDateRecent)quoteStatus='stale';
 const conflicting=explicitQuoteConflict(row)||(quoteAt!==null&&row?.tradeDate!=null&&row.tradeDate!==tradeDate);
 const withdrawn=negativeQuoteDeclaration(row)||['retracted','withdrawn','revoked','invalidated','superseded','expired'].some(k=>row?.[k]!=null&&row[k]!==false);
 // Fresh timestamps alone do not make an explicitly non-market price a fresh market observation.
 // Share the existing use-basis gate, without granting permissions or hiding dated historical marks.
 const unsupportedFreshBasis=quoteStatus==='recent-unverified'&&(delayed||withdrawn||!originalQuoteBasis(row)||quoteConstraintsBlock(quoteConstraints(row),now));
 if(conflicting||withdrawn||unsupportedFreshBasis)quoteStatus='unknown';
 const missingReason=conflicting?'conflicting-quote-evidence':withdrawn||unsupportedFreshBasis&&!delayed?'observation-only-source':price===null?'invalid-price':!quoteSource?'missing-source':quoteAt===null?'missing-original-time':quoteAt>now?'future-original-time':invalidReceipt||receivedAt!==null&&(receivedAt>now||quoteAt>receivedAt)?'invalid-reception-time':delayed?'declared-delayed-quote':crossDateRecent?'different-trade-date':quoteStatus==='stale'?'stale-original-time':receivedAt===null?'missing-received-time':null;
 return {quoteAt,quoteSource:quoteSource||null,source:quoteSource||null,receivedAt,tradeDate,mode,
   quoteAgeMs,quoteStatus,freshness:quoteStatus,missingReason,canTrade:false,canNotify:false,verifiedLive:false};
}
// Explicit observation/simulation sources cannot enter automatic execution.
// This predicate alone does not certify timing or grant use permissions.
// A preferred display alias must not erase an explicit negative mode.
const explicitlyOfflineLabel=value=>typeof value==='string'&&/(?:^|[-_:/.\s])(?:demo|paper|backtest|replay(?:ed)?|cached|cache-only)(?:$|[-_:/.\s])/i.test(value);
function quoteModesAllowUse(row){
 return [row?.quoteMode,row?.mode].every(mode=>mode==null||
  typeof mode==='string'&&!explicitlyOfflineLabel(mode)&&!/simulat|research|cost|carried|histor|import|fixture|mock|test|synthetic/i.test(mode))&&
  ['priceBasis','adjustment','adjust','priceAdjustment'].every(key=>!Object.hasOwn(row||{},key)||row[key]==='unadjusted');
}
const nonMarketFlags=['simulated','isSimulated','fixture','mock','synthetic','testSample','replay','demo','isMock','isReplay'];
// A provider may attach provenance to the envelope, an individual tick or a
// normalized row. Reject explicit contradictions before projection drops them.
function nonMarketQuote(row){
 return nonMarketFlags.some(k=>row?.[k]!==undefined&&row[k]!==false)||
   row?.real!==undefined&&row.real!==true||
   typeof row?.env==='string'&&/^(?:test|mock|simulated|demo|replay)$/i.test(row.env.trim())||
   [row?.status,row?.state].some(v=>typeof v==='string'&&/^(?:simulation|simulated|synthetic|mock|fixture|demo|paper|backtest|test[-_ ]?sample|replay(?:ed)?)$/i.test(v.trim()));
}
const observationFlags=[...nonMarketFlags,'readOnlyBackup','imported','retracted','withdrawn','revoked','invalidated','superseded','expired'];
// A fresh wrapper or a new receipt cannot turn a replay into a live observation.
// Keep an original wire quote read from a cache distinct from a declared cache mode.
const negativeQuoteDeclaration=(row,{ignoreConflict=false,retainStale=false,expiredInstant=false}={})=>
 nonMarketQuote(row)||invalidBooleanFlags(row,['delayed','isDelayed'])||row?.stale!==undefined&&row.stale!==false||row?.isStale!==undefined&&row.isStale!==false||
 [row?.quoteMode,row?.mode].some(mode=>typeof mode==='string'&&/(?:^|[-_:/.\s])(?:cached?|replay(?:ed)?)(?:$|[-_:/.\s])/i.test(mode))||
 // Check the wire envelope before adapters discard its status. A generic
 // business state is not a quote label unless it explicitly vetoes the tick.
 ['evidenceStatus','quoteStatus','quoteFreshness','freshness','quoteMissingReason','feedStatus','status','state'].some(k=>{
  if(typeof row?.[k]!=='string')return false;
  const status=row[k].trim();
  if(expiredInstant&&(k==='quoteFreshness'&&status==='stale'||
    k==='quoteMissingReason'&&(status==='stale'||status==='stale-original-time')))return false;
  if(retainStale&&(status==='stale'||status==='stale-original-time'))return false;
  if(/^(?:conflict|conflicting|conflicting-quote-evidence)$/i.test(status))return !ignoreConflict;
  if(/^(?:retracted|withdrawn|revoked|invalidated|superseded|expired|suspended|halted|halt|stale|stale-original-time)$/i.test(status))return true;
  if(k==='status'||k==='state')return false;
  // The listing supplement is a dated observation with both uses disabled.
  if(k==='quoteMissingReason'&&status==='research-only')return row.canTrade!==false||row.canNotify!==false;
  if(k==='quoteMissingReason'&&/^(?:source-(?:time|date)-unavailable|observation-only-source|invalid-(?:price|reception-time)|missing-(?:source|original-time|received-time))$/i.test(status))return true;
  return /^(?:invalid|simulation|simulated|synthetic|mock|fixture|demo|paper|backtest|historical|future|unknown|not-realtime|unavailable|missing|cache-only|cached?|replay(?:ed)?)$/i.test(status);
 })||
 ['retractedAt','withdrawnAt','revokedAt','supersededAt','invalidatedAt','expiredAt',
  'quoteRetractedAt','quoteWithdrawnAt','quoteRevokedAt','quoteSupersededAt','quoteInvalidatedAt','quoteExpiredAt'].some(k=>row?.[k]!=null);
const commonUseFlags=[...observationFlags,'canTrade','tradable','suspended','halt'];
function quoteSourceIsLiveObservation(row){
 return !explicitQuoteConflict(row)&&sourceObservationBasis(row);
}
function quoteSourceIsOffline(row){
 const sources=[row?.quoteSource,row?.quoteProvider,quoteSourceAlias(row)];
 return sources.some(source=>typeof source==='string'&&(explicitlyOfflineLabel(source)||/simulat|readOnlyBackup/i.test(source)||
   /^(?:[a-z\d]+[-_:/.\s])?cache(?:$|[-_:/.\s])/i.test(source.trim())||
   /(?:^|[-_:/\.\s])(?:import(?:ed)?|fixture|mock|test|synthetic)(?:$|[-_:/\.\s])/i.test(source)));
}
function originalQuoteBasis(row){
 return quoteModesAllowUse(row)&&!invalidBooleanFlags(row,observationFlags)&&
   !quoteSourceIsOffline(row)&&
   !observationFlags.some(flag=>row?.[flag]===true);
}
function sourceObservationBasis(row,options){
 return !declaredDelayedQuote(row)&&!negativeQuoteDeclaration(row,options)&&originalQuoteBasis(row);
}
// Retention only. A dated stale observation can describe the original tick
// but is never eligible for a live overlay, notification or trade.
function retainableQuote(row){
 return !explicitQuoteConflict(row)&&sourceObservationBasis(row,{retainStale:true});
}
const permitsUse=row=>row?.canTrade!==false&&row?.tradable!==false&&row?.suspended!==true&&row?.halt!==true;
function quoteSourceAllowsUse(row){
 return !invalidBooleanFlags(row,['canTrade','tradable','suspended','halt'])&&permitsUse(row)&&quoteSourceIsLiveObservation(row);
}
// Diagnostic denominator only: a genuine-looking attempt can have a conflicting
// quote. Never use this predicate to admit a price, trade or notification.
function quoteSourceIsLiveAttempt(row){
 return !invalidBooleanFlags(row,['canTrade','tradable','suspended','halt'])&&permitsUse(row)&&sourceObservationBasis(row,{ignoreConflict:true});
}
// A publication may carry a stale *instant* projection. For base market
// analysis only, re-read its original clocks and declarations. Neither
// publishing, receiving a replay, nor reading a cache starts a new lifetime.
const BASE_QUOTE_MAX_AGE_MS=require('./refresh-cadence').REFRESH_LAYERS.allMarket.producerMs;
// A supplier veto cannot be reinterpreted as the local instant timeout.
function nestedScreeningVeto(row,depth=0){
 if(depth>4)return true;
 for(const key of receiptBranches){
  const part=row?.[key];
  if(part==null)continue;
  if(typeof part!=='object'||Array.isArray(part)||
    part.canNotify!==undefined&&part.canNotify!==true||part.baseAnalysisAllowed!==undefined&&part.baseAnalysisAllowed!==true||
    part.quoteScreeningVeto===true||part.currentSourceConfirmed===false||nestedScreeningVeto(part,depth+1))return true;
 }
 return false;
}
function baseQuoteEligibility(row,now=Date.now(),publicationAt=now){
 return screeningObservation(row,now,false,publicationAt);
}
// For scheduled candidate screening only. Never grant instant-use permissions.
function publicationQuote(row,date,at){
 const view=screeningObservation(row,at,true);
 return view.tradeDate===date&&view.screeningEligible;
}
function screeningObservation(row,now,publication,publicationAt=now){
 const quoteAt=validObservationTime(row?.quoteAt)?row.quoteAt:null;
 const receivedAt=validObservationTime(row?.receivedAt)?row.receivedAt:null;
 const quoteSource=typeof row?.quoteSource==='string'?row.quoteSource.trim():null;
 const tradeDate=quoteAt&&aShareCalendarDate(quoteAt);
 const ageMs=quoteAt&&validObservationTime(now)&&now>=quoteAt?now-quoteAt:null;
 const result={quoteAt,receivedAt,quoteSource,tradeDate,ageMs,maxAgeMs:BASE_QUOTE_MAX_AGE_MS,
   eligible:false,screeningEligible:false,canTrade:false,canNotify:false,verifiedLive:false};
 const reject=missingReason=>({...result,missingReason});
 if(!validObservationTime(now)||!quoteAt||!receivedAt||quoteAt>receivedAt||receivedAt>now)return reject('invalid-original-clock');
 if(!Number.isFinite(row.price)||row.price<=0||!quoteSource)return reject('invalid-price-or-source');
 if(explicitQuoteConflict(row)||
    row.tradeDate!=null&&row.tradeDate!==tradeDate)return reject('conflicting-quote-evidence');
 if(tradeDate!==aShareCalendarDate(now))return reject('different-trade-date');
 const limits=quoteConstraints(row);
 if(!validObservationTime(publicationAt)||publicationAt>now||receivedAt>publicationAt||
    quoteConstraintsBlock(limits,now)||limits.quoteAvailableAt>publicationAt)return reject('observation-only-source');
 if(limits.validUntil!=null)result.validUntil=limits.validUntil;
 // Only the old instant TTL marker can be superseded. Explicit revocations,
 // delayed feeds, corrections, simulated inputs and conflicts remain vetoes.
 const timedOut=row.quoteFreshness==='stale'&&ageMs>QUOTE_NOTIFY_MAX_AGE_MS&&
    (row.quoteMissingReason==='stale'||row.baseAnalysisAllowed===true);
 if(!sourceObservationBasis(row,{expiredInstant:timedOut})||
    invalidBooleanFlags(row,[...observationFlags,'baseAnalysisAllowed'])||
    row.quoteStatus==='invalid'||row.baseAnalysisAllowed===false)return reject('observation-only-source');
 const {chinaMarketWindowHint}=require('./market-snapshot-quote-time');
 const window=chinaMarketWindowHint(now);
 const allowed=publication?['pre-open-or-auction-window','closing-auction-window','post-market'].includes(window.window):
   window.continuousTradingWindowHint;
 if(!allowed||chinaMarketWindowHint(quoteAt).window!==window.window)
   return reject('outside-base-session');
 if(ageMs>BASE_QUOTE_MAX_AGE_MS)return reject('base-window-expired');
 const denied=row.canTrade===false||row.canNotify===false;
 const screeningEligible=!nestedScreeningVeto(row)&&!invalidBooleanFlags(row,[...commonUseFlags,'canNotify'])&&(!denied||timedOut&&row.baseAnalysisAllowed===true)&&
    row.suspended!==true&&row.halt!==true&&row.tradable!==false;
 return {...result,eligible:true,screeningEligible,missingReason:null};
}
// A closed publication has no continuous trading window. Check its age
// once at the immutable publication, never against a cache access time.
// This receipt cannot grant live, training or notification eligibility.
function closePublicationWindow(row,publishedAt){
 if(!validObservationTime(publishedAt)||!validObservationTime(row?.quoteAt)||!validObservationTime(row.receivedAt)||
    quoteConstraintsBlock(quoteConstraints(row),publishedAt)||nestedScreeningVeto(row)||
    row.quoteAt>row.receivedAt||row.receivedAt>publishedAt||row.tradeDate!==aShareCalendarDate(publishedAt)||
    row.quoteAt<Date.parse(row.tradeDate+'T15:10:00+08:00')||row.priceBasis!=='unadjusted'||
    row.baseAnalysisAllowed===false||invalidBooleanFlags(row,[...commonUseFlags,'baseAnalysisAllowed','canNotify'])||
    row.tradable===false||row.suspended||row.halt||row.stale||row.partial||row.closed===false||
    !retainableQuote(row)||!Number.isFinite(row.price)||row.price<=0)return null;
 const ageMs=publishedAt-row.quoteAt;
 if(ageMs>BASE_QUOTE_MAX_AGE_MS)return null;
 const baseOnly=ageMs>QUOTE_NOTIFY_MAX_AGE_MS;
 if(baseOnly){
  // Only the existing publisher's explicit instant timeout can coexist
  // with a permitted base observation. Any other veto remains binding.
  if(row.baseAnalysisAllowed!==true||row.quoteFreshness!=='stale'||row.quoteMissingReason!=='stale'||
     row.canTrade!==false||row.canNotify!==false||row.quoteMode!=='public-live-unverified'||
     !quoteSourceIsLiveObservation({...row,quoteFreshness:undefined,quoteMissingReason:undefined}))return null;
 }else if(!quoteSourceAllowsUse(row)||row.quoteMissingReason!=null||
   quoteUseEligibility(row,publishedAt).quoteStatus!=='recent-unverified')return null;
 return {scope:'close-publication',publishedAt,ageMs,maxAgeMs:BASE_QUOTE_MAX_AGE_MS,
   instantAtPublication:baseOnly?'stale':'recent-unverified',retrospective:true,
   canTrade:false,canNotify:false,canTrain:false};
}
function baseProviderQuoteEvidence(row,key,now,publishedAt=now){
 return baseQuoteEligibility(row,now).eligible?providerQuoteEvidence(row,key,now,BASE_QUOTE_MAX_AGE_MS,publishedAt):null;
}
// Use gates consume this exact row. Display projections never grant permissions.
function quoteUseEligibility(row,now=Date.now()){
 const view=quoteObservationView(row,now);
 const sameDay=view.quoteAt!==null&&view.tradeDate===aShareCalendarDate(now);
 const invalidUse=invalidBooleanFlags(row,commonUseFlags),invalidNotify=invalidBooleanFlags(row,['canNotify']);
 // A recent view already checked the source, declarations and basis on this exact row.
 const eligible=view.quoteStatus==='recent-unverified'&&view.missingReason===null&&
   view.receivedAt!==null&&sameDay&&!invalidUse&&permitsUse(row);
 const missingReason=view.missingReason||(view.quoteAt!==null&&!sameDay?'different-trade-date':
   invalidUse?'invalid-quote-use-flags':!eligible?'observation-only-source':invalidNotify?'invalid-notification-use-flag':row?.canTrade===false||row?.canNotify===false?'use-disabled-by-source':null);
 view.missingReason=missingReason;
 view.canTrade=eligible&&row?.canTrade===true;
 view.canNotify=eligible&&!invalidNotify&&quoteConstraints(row).canNotify!==false&&row?.canTrade!==false&&row?.canNotify!==false&&(row?.canNotify===true||row?.canTrade===true);
 return view;
}
// Preserve the exact source number and its unit. Never infer a unit from the size
// of a volume, or borrow the current feed's unit for an undated historical row.
const volumeUnits=new Map([['share',1],['shares',1],['股',1],['lots',100],['手',100],
 ['万股',10000],['万手',1000000],['亿股',100000000]]);
// Preserve negative declarations through snapshots that copy only typed
// public measurements. Never carry arbitrary supplier strings into the UI.
const rejectedFlag=flag=>flag!==undefined&&flag!==false;
const rejectedStatus=(status,consistent=false)=>status!=null&&status!=='reported'&&!(consistent&&status==='consistent');
const changeRejected=row=>!!row.fieldIssues?.f3||rejectedFlag(row.pctConflict)||rejectedStatus(row.pctStatus,true);
function quoteChangePercent(row){
 return Number.isFinite(row.pct)&&!measurementIssues(row).pctStatus?row.pct:null;
}
const turnoverRejected=row=>!!row.fieldIssues?.f8||rejectedFlag(row.turnoverConflict)||rejectedStatus(row.turnoverStatus,true)||
 row.turnoverUnit!=null&&row.turnoverUnit!=='percent'&&row.turnoverUnit!=='%';
const floatCapRejected=row=>!!row.fieldIssues?.f21||rejectedFlag(row.floatCapConflict)||rejectedStatus(row.floatCapStatus,true)||
 row.floatCapUnit!=null&&row.floatCapUnit!=='CNY';
function issueLabel(status,conflict){
 if(conflict||status==='conflict'||status==='different')return 'conflict';
 return status==='estimated'||status==='estimate'?'estimated':'invalid';
}
function directMeasurementIssues(row){
 const issues={};
 if(changeRejected(row))issues.pctStatus=issueLabel(row.pctStatus,row.pctConflict===true);
 if(row.fieldIssues?.f5||rejectedFlag(row.volumeConflict)||rejectedStatus(row.volumeStatus))
  issues.volumeStatus=issueLabel(row.volumeStatus,row.volumeConflict===true);
 const amountConflict=rejectedFlag(row.amountConflict)||row.amountYuan!=null&&row.amount!=null&&row.amountYuan!==row.amount;
 if(row.fieldIssues?.f6||amountConflict||rejectedStatus(row.amountStatus))issues.amountStatus=issueLabel(row.amountStatus,amountConflict);
 else if(row.amountUnit!=null&&row.amountUnit!=='CNY'||row.amountMethod!=null&&row.amountMethod!=='reported')
  issues.amountStatus=['market-cap-times-turnover-estimate','close-times-volume-estimate'].includes(row.amountMethod)?'estimated':'invalid';
 if(turnoverRejected(row))issues.turnoverStatus=issueLabel(row.turnoverStatus,row.turnoverConflict===true);
 if(floatCapRejected(row))issues.floatCapStatus=issueLabel(row.floatCapStatus,row.floatCapConflict===true);
 return issues;
}
// Retain only typed negative labels. Nested receipts never fill in a number
// or promote a field to reported, regardless of which copy came first.
const issuePriority={estimated:1,invalid:2,conflict:3};
function measurementIssues(row){
 const issues=directMeasurementIssues(row);
 if(!receiptBranches.some(key=>row[key]!=null))return issues;
 visitQuoteReceipts(row,(part,parents)=>{
  if(!parents.length)return;
  for(const [key,value] of Object.entries(directMeasurementIssues(part))){
   if(!issues[key]||issuePriority[value]>issuePriority[issues[key]])issues[key]=value;
  }
 });
 return issues;
}
function quoteMeasureFields(row){
 if(!row||typeof row!=='object')return {};
 const issues=measurementIssues(row);
 if(!Object.hasOwn(row,'volume')&&!Object.hasOwn(row,'amount'))return issues;
 const volume=Number.isFinite(row.volume)?row.volume:null;
 const volumeUnit=volumeUnits.has(row.volumeUnit)?row.volumeUnit:null;
 const raw=volume!=null&&volume>=0&&volumeUnit?volume*volumeUnits.get(volumeUnit):null;
 const shares=raw!=null&&Math.abs(raw-Math.round(raw))<=Math.abs(raw)*Number.EPSILON?Math.round(raw):null;
 // Carry conflicts across repeated projections, even if the lot-size metadata is stripped.
 const conflict=row.volumeUnitConflict===true||
   (['lots','手','万手'].includes(volumeUnit)&&row.sharesPerLot!=null&&row.sharesPerLot!==100)||
   (row.volumeShares!=null&&row.volumeShares!==shares);
 const amountUnit=row.amountUnit==='CNY'?'CNY':null;
 const amountMethod=['reported','market-cap-times-turnover-estimate','close-times-volume-estimate'].includes(row.amountMethod)?row.amountMethod:null;
 // An explicit estimate or invalidation survives repeated projections. Keep
 // the raw quantity and its own unit without certifying it as reported shares.
 return {...issues,volume,volumeUnit,volumeShares:!issues.volumeStatus&&!conflict&&Number.isSafeInteger(shares)?shares:null,
   ...(conflict?{volumeUnitConflict:true}:{}),
   amount:Number.isFinite(row.amount)?row.amount:null,amountUnit,amountMethod};
}
// Historical display rows sometimes carry only a sign. They can establish
// trading activity for breadth, never a normalized quantity without a unit.
function positiveTradeVolume(row,m=quoteMeasureFields(row)){
 return !m.volumeStatus&&!m.volumeUnitConflict&&!row?.fieldIssues?.f5&&
   Number.isFinite(row?.volume)&&row.volume>0&&(row.volumeUnit==null||m.volumeShares>0);
}
// A per-bar declaration can fill a missing receipt field but cannot change
// the scale of the entire receipt. Do not infer shares from ticker prefixes.
function dailyMeasureFields(bar,history){
 const volumeUnit=bar.volumeUnit??history.volumeUnit;
 const sharesPerLot=bar.sharesPerLot??history.sharesPerLot;
 const exact=bar.reportedVolumeShares;
 const declared=volumeUnits.get(volumeUnit);
 const exactOK=exact===undefined||declared===100&&Number.isSafeInteger(exact)&&exact>=0&&
   (Math.round(exact/100)===bar.volume||exact/100===bar.volume);
 // Keep the legacy lots in the source. Preserve original provider precision
 // in repeat projections, including STAR and THS fractional lots.
 const volume=exact===undefined?bar.volume:exactOK?exact/100:null;
 const measured=quoteMeasureFields({...bar,volume,volumeUnit,sharesPerLot});
 const volumeConflict=bar.volumeStatus==='conflict'||measured.volumeUnitConflict||!exactOK||
   bar.volumeUnit!=null&&history.volumeUnit!=null&&declared!==volumeUnits.get(history.volumeUnit)||
   declared===100&&history.sharesPerLot!=null&&history.sharesPerLot!==100;
 const volumeShares=volumeConflict?null:measured.volumeShares;
 const volumeStatus=volumeConflict?'conflict':volume==null?'missing':!declared?'unknown-unit':
   volumeShares==null?'invalid':'reported';
 const amountUnit=bar.amountUnit??history.amountUnit,amountMethod=bar.amountMethod??history.amountMethod;
 // The named TX estimate must be reproducible from this bar. Allow only
 // cent rounding and floating-point representation error, never an older volume.
 const basis=volumeShares!=null&&Number.isFinite(bar.close)&&bar.close>0?bar.close*volumeShares:null;
 const unverifiableEstimate=amountMethod==='close-times-volume-estimate'&&amountUnit==='CNY'&&
   Number.isFinite(bar.amount)&&bar.amount>=0&&(!Number.isFinite(basis)||
   Math.abs(bar.amount-basis)>0.005+Math.abs(basis)*Number.EPSILON);
 const receiptConflict=unverifiableEstimate||
   ['amountUnit','amountMethod'].some(k=>bar[k]!=null&&history[k]!=null&&bar[k]!==history[k]);
 return {volume,volumeShares,volumeUnit,volumeStatus,amountUnit,amountMethod,
  ...amountReadout(bar,volumeShares,amountUnit,amountMethod,receiptConflict)};
}
// A zero turnover value needs a matching zero share count on the same row.
// Keep missing volume distinct from zero on both ticks and daily receipts.
function amountReadout(row,volumeShares,amountUnit,amountMethod,receiptConflict=false){
 const amountConflict=receiptConflict||row.amountStatus==='conflict'||row.amountConflict!==undefined&&row.amountConflict!==false||
   row.amountYuan!=null&&(row.amountYuan!==row.amount||amountUnit!=='CNY'||amountMethod!=='reported')||
   amountMethod==='reported'&&(volumeShares>0&&row.amount===0||volumeShares===0&&row.amount>0);
 const amountStatus=amountConflict?'conflict':row.fieldIssues?.f6?'invalid':row.amount==null?'missing':
   !Number.isFinite(row.amount)||row.amount<0?'invalid':amountUnit!=='CNY'?'unknown-unit':
   amountMethod==='close-times-volume-estimate'||amountMethod==='market-cap-times-turnover-estimate'?'estimate':
   amountMethod!=='reported'?'unknown-method':
   row.amountStatus==='estimated'||row.amountStatus==='estimate'?'estimate':
   row.amountStatus!=null&&row.amountStatus!=='reported'?'invalid':
   row.amount===0&&volumeShares!==0?'unverified-zero':'reported';
 return {amountStatus,amountYuan:amountStatus==='reported'?row.amount:null};
}
// Spot adapters expose turnover in percentage points and float value in
// yuan. Never substitute total capitalization, nor silently rescale a
// contradictory unit. These checks do not alter the raw provider record.
function quoteTurnoverPercent(row){
 return Number.isFinite(row.turnover)&&row.turnover>=0&&!measurementIssues(row).turnoverStatus?row.turnover:null;
}
function quoteFloatCapCny(row){
 return Number.isFinite(row.floatCap)&&row.floatCap>=0&&!measurementIssues(row).floatCapStatus?row.floatCap:null;
}
// Pool gates consume these four independent wire fields. Absent optional
// metadata is allowed. A disputed field stays unknown, never zero or an
// alternative estimate. Total market value is not one of these inputs.
function quoteScreenMeasures(row){
 const issues=measurementIssues(row),flags=row.fieldIssues;
 return {
  pct:quoteChangePercent(row),
  turnover:flags?.f8?null:quoteTurnoverPercent(row),
  amount:!flags?.f6&&!issues.amountStatus&&Number.isFinite(row.amount)&&row.amount>=0?row.amount:null,
  floatCap:!flags?.f21&&row.floatCap>0?quoteFloatCapCny(row):null
 };
}
// Call while copying this row's price, before it becomes a scored pool row.
// Never look up a different snapshot by code or grant execution permission.
function snapshotSourceConflict(row){
 return !!(explicitQuoteConflict(row)||row?.tradeDate!=null&&typeof row.tradeDate!=='string');
}
function quoteSnapshotFields(row){
 const validPrice=typeof row?.price==='number'&&Number.isFinite(row.price)&&row.price>0;
 const quoteAt=validPrice&&Number.isSafeInteger(row?.quoteAt)&&row.quoteAt>0&&row.quoteAt<=MAX_MARKET_INSTANT?row.quoteAt:null;
 const source=validPrice&&typeof row?.quoteSource==='string'?row.quoteSource.trim().slice(0,100):'';
 const receivedAt=validObservationTime(row?.receivedAt)?row.receivedAt:null;
 const flags=Object.fromEntries([...observationFlags,'tradable','suspended','halt']
   .filter(flag=>typeof row?.[flag]==='boolean').map(flag=>[flag,row[flag]]));
 const delayed=declaredDelayedQuote(row);
 const rejectedSource=negativeQuoteDeclaration(row)||quoteSourceIsOffline(row);
 const blockedMode=delayed||!quoteModesAllowUse(row)||rejectedSource;
 const invalidUse=invalidBooleanFlags(row,commonUseFlags),invalidNotify=invalidBooleanFlags(row,['canNotify']);
 return {quoteAt,quoteSource:source||null,receivedAt,
   ...(Object.hasOwn(row||{},'priceBasis')?{priceBasis:['unadjusted','qfq','hfq'].includes(row.priceBasis)?row.priceBasis:'unknown'}:{}),
   ...(row?.canTrade===false||blockedMode||invalidUse||row?.receivedAt!=null&&receivedAt===null?{canTrade:false}:{}),
   ...flags,...(snapshotSourceConflict(row)?{sourceConflict:true}:{}),
   ...((rejectedSource||invalidBooleanFlags(row,observationFlags))?{evidenceStatus:'invalidated'}:{}),
   ...(delayed?{quoteFreshness:'delayed'}:{}),
   ...(typeof (row?.quoteMode||row?.mode)==='string'?{quoteMode:row.quoteMode||row.mode}:{}),
   ...(typeof row?.mode==='string'&&typeof row?.quoteMode==='string'&&row.mode!==row.quoteMode?{mode:row.mode}:{}),
   ...(typeof row?.tradeDate==='string'?{tradeDate:row.tradeDate}:{}),
   ...(blockedMode||invalidUse||invalidNotify||row?.receivedAt!=null&&receivedAt===null?{canNotify:false}:typeof row?.canNotify==='boolean'?{canNotify:row.canNotify}:{}),
   ...quoteConstraints(row)};
}
// Validate supplier declarations before an adapter discards the original flags.
// Clock and amount checks remain specific to each authorised use.
function fundsSourceDeclarations(row,source){
 // An explicitly withdrawn/invalidated funds record is not a supplier
 // estimate, including the receipt-only monitor path. Price-only conflict
 // and status aliases remain separate from the independent funds stream.
 const invalidationFlags=['retracted','withdrawn','revoked','invalidated','superseded','expired',
  'fundsRetracted','fundsWithdrawn','fundsRevoked','fundsInvalidated','fundsSuperseded','fundsExpired'];
 const invalidated=invalidBooleanFlags(row,invalidationFlags)||invalidationFlags.some(k=>row?.[k]===true)||
  ['retractedAt','withdrawnAt','revokedAt','invalidatedAt','supersededAt','expiredAt','fundsRetractedAt','fundsWithdrawnAt','fundsRevokedAt','fundsInvalidatedAt','fundsSupersededAt','fundsExpiredAt'].some(k=>row?.[k]!=null)||
  ['fundsEvidenceStatus','fundsStatus','fundsFreshness'].some(k=>typeof row?.[k]==='string'&&/^(?:retracted|withdrawn|revoked|invalidated|superseded|expired|conflict(?:ing)?|simulat(?:ed|ion)|synthetic|mock|fixture)$/i.test(row[k].trim()));
 // Provider-declared stale/unknown/future data cannot be revived by a fresh receipt.
 const declaredStale=[source,row?.fundsMode,row?.fundsEvidenceStatus,row?.fundsStatus,row?.fundsFreshness].some(delayLabel)||
  ['fundsEvidenceStatus','fundsStatus','fundsFreshness'].some(k=>typeof row?.[k]==='string'&&/^(?:stale|historical|dated|not-realtime)$/i.test(row[k].trim()));
 const declaredUnknown=['fundsEvidenceStatus','fundsStatus','fundsFreshness'].some(k=>typeof row?.[k]==='string'&&/^(?:unknown|future|unavailable|missing|invalid)$/i.test(row[k].trim()));
 const unsupportedSource=invalidBooleanFlags(row,['simulated','mock','fixture','synthetic','imported','fundsSynthetic'])||
  !!source&&(/simulat|mock|fixture|synthetic|(?:^|[-_:/\.\s])(?:test|import(?:ed)?|demo)(?:$|[-_:/\.\s])/i.test(source)||explicitlyOfflineLabel(source))||
  [row?.fundsMode,row?.fundsEvidenceStatus,row?.fundsStatus,row?.fundsFreshness].some(explicitlyOfflineLabel)||
  (row?.fundsMode!=null&&(typeof row.fundsMode!=='string'||/simulat|mock|fixture|synthetic|(?:^|[-_:/\.\s])(?:test|import(?:ed)?|demo)(?:$|[-_:/\.\s])/i.test(row.fundsMode)))||
  ['simulated','mock','fixture','synthetic','imported','fundsSynthetic'].some(k=>row?.[k]===true);
 return {invalidated,declaredStale,declaredUnknown,unsupportedSource};
}
function fundsObservationView(row,now=Date.now()){
 return inspectFunds(row,now,QUOTE_NOTIFY_MAX_AGE_MS);
}
// Private only. The public funds view, alert and receipt paths retain their
// original lifetime. Base analysis can ask only for a boolean, never a grant.
function inspectFunds(row,now,maxAge,percentageOnly=false){
 if(!validObservationTime(now))throw Error('资金视图时钟无效');
 const value=typeof row?.mainInflow==='number'&&Number.isFinite(row.mainInflow)?row.mainInflow:null;
 const aliases=[row?.fundsSource,row?.upstream,...(row?.source===row?.quoteSource&&row?.fundsSource!=null?[]:[row?.source])].filter(v=>v!=null&&v!=='');
 const source=aliases.find(v=>typeof v==='string'&&v.trim())?.trim()||null;
 const identities=aliases.map(v=>typeof v==='string'?v.trim():null);
 const identityConflict=identities.some(v=>!v||v!==source);
 const unitAliases=[row?.fundsUnit,row?.unit].filter(v=>v!=null&&v!=='');
 const unit=unitAliases[0]??null;
 const amountAliases=[row?.mainInflowYuan,row?.netInflowYuan].filter(v=>v!=null);
 // Generic clocks belong to legacy funds-only receipts. On a mixed row
 // their origin is ambiguous, and an explicit null is evidence of a gap.
 const carriesQuote=['price','quoteAt','quoteSource','quoteProvider','receivedAt','vendorQuoteAt','quoteTimestamp']
   .some(key=>Object.hasOwn(row||{},key));
 const rawAt=carriesQuote||Object.hasOwn(row||{},'fundsSourceTimestamp')?row?.fundsSourceTimestamp:row?.sourceTimestamp;
 const quoteAt=validObservationTime(rawAt)?rawAt:null;
 const rawReceived=carriesQuote||Object.hasOwn(row||{},'fundsRetrievedAt')?row?.fundsRetrievedAt:row?.retrievedAt;
 const receivedAt=validObservationTime(rawReceived)?rawReceived:null;
 const day=aShareCalendarDate;
 const tradeDate=quoteAt===null?null:day(quoteAt);
 // A mismatched security identity is not a valid amount for the displayed
 // security, even when the supplier time and units are otherwise usable.
 const identityMismatch=row?.code!=null&&row?.symbol!=null&&row.code!==row.symbol;
 const conflict=identityMismatch||invalidBooleanFlags(row,['fundsSourceConflict','fundsConflict'])||identityConflict||row?.fundsSourceConflict===true||row?.fundsConflict===true||
   unitAliases.some(v=>v!==unit)||amountAliases.some(v=>typeof v!=='number'||!Number.isFinite(v)||v!==value)||
   row?.fundsSourceTimestamp!=null&&row?.sourceTimestamp!=null&&row.fundsSourceTimestamp!==row.sourceTimestamp||
   row?.fundsRetrievedAt!=null&&row?.retrievedAt!=null&&row.fundsRetrievedAt!==row.retrievedAt||
   tradeDate!==null&&row?.fundsTradeDate!=null&&row.fundsTradeDate!==tradeDate;
 const {invalidated,declaredStale,declaredUnknown,unsupportedSource}=fundsSourceDeclarations(row,source);
 let freshness='unknown',missingReason=null;
 if(conflict)missingReason='conflicting-funds-evidence';
 else if(invalidated)missingReason='invalidated-funds-evidence';
 else if(value===null&&!percentageOnly)missingReason='missing-funds';
 else if(!source)missingReason='missing-source';
 else if(quoteAt===null)missingReason='missing-original-funds-time';
 else if(quoteAt>now){freshness='future';missingReason='future-original-time';}
 else if(rawReceived!=null&&receivedAt===null||receivedAt!==null&&(receivedAt>now||receivedAt<quoteAt)){
   freshness='future';missingReason='invalid-reception-time';
 }else if(now-quoteAt>maxAge){freshness='stale';missingReason='stale-original-time';}
 else if(tradeDate!==day(now)){freshness='stale';missingReason='different-trade-date';}
 else if(receivedAt===null)missingReason='missing-received-time';
 else freshness='recent-unverified';
 if(!conflict&&!invalidated&&(declaredStale||declaredUnknown)){
  if(declaredUnknown){freshness='unknown';missingReason='declared-funds-unavailable';}
  else if(freshness==='recent-unverified'){freshness='stale';missingReason='declared-funds-stale';}
 }
 // A historical amount remains displayable; only the separately qualified
 // value can be consumed as current funds analysis. Never convert missing to 0.
 const analysisMissingReason=missingReason||(unit!=='CNY'?'unknown-or-invalid-funds-unit':
   unsupportedSource?'observation-only-funds-source':
   !['vendor-order-size-estimate','vendor-active-order-estimate'].includes(row?.fundsMethod)?'unknown-funds-method':
   tradeDate!==day(now)?'different-trade-date':null);
 // A standalone reported percentage never produces an amount or a scoring grant.
 if(percentageOnly)return analysisMissingReason===null;
 // A recent local retrieval of a cumulative estimate is a distinct use from
 // a recent vendor timestamp. Only the existing bounded funds monitor can opt
 // into this lesser evidence; never label it as source-verified real time.
 const receiptEligible=!conflict&&!invalidated&&!declaredStale&&!declaredUnknown&&value!==null&&!!source&&!unsupportedSource&&unit==='CNY'&&
   ['vendor-order-size-estimate','vendor-active-order-estimate'].includes(row?.fundsMethod)&&
   receivedAt!==null&&receivedAt<=now&&now-receivedAt<=QUOTE_NOTIFY_MAX_AGE_MS&&day(receivedAt)===day(now)&&
   (row?.fundsTradeDate==null||row.fundsTradeDate===day(receivedAt))&&
   (rawAt==null||analysisMissingReason===null);
 // A source-reported estimate may remain visible after its current-use window
 // expires. Share this evidence contract with the original assistant; stale
 // display never grants current analysis or certifies actual money movement.
 const reportedEstimateEligible=!conflict&&!invalidated&&value!==null&&!!source&&!unsupportedSource&&unit==='CNY'&&
   ['vendor-order-size-estimate','vendor-active-order-estimate'].includes(row?.fundsMethod)&&
   ['recent-unverified','stale'].includes(freshness)&&quoteAt!==null&&receivedAt!==null&&
   quoteAt<=receivedAt&&receivedAt<=now;
 return {value,source,quoteAt,receivedAt,tradeDate,mode:row?.fundsMethod||'unverified-funds',unit,freshness,
   reportedEstimateEligible,
   receiptAnalysisEligible:receiptEligible,receiptAnalysisValue:receiptEligible?value:null,
   receiptBasis:receiptEligible?(quoteAt===null?'local-receipt-only':'original-time-and-receipt'):null,
   missingReason,analysisValue:analysisMissingReason===null?value:null,analysisEligible:analysisMissingReason===null,analysisMissingReason,
   canTrade:false,canNotify:false,verifiedLive:false};
}
function klineObservation(snapshot,rows,{expectedCode,targetDate='',cacheLayer='unknown',cacheAt=null,lastAttemptAt=null,now=Date.now(),session}={}){
 if(!validObservationTime(now))throw Error('K线视图时钟无效');
 const last=Array.isArray(rows)&&rows.length?rows[rows.length-1]:null;
 const rawDate=typeof last?.date==='string'?last.date:null;
 const parsed=/^\d{4}-\d{2}-\d{2}$/.test(rawDate||'')?Date.parse(rawDate+'T00:00:00Z'):NaN;
 const date=Number.isFinite(parsed)&&new Date(parsed).toISOString().slice(0,10)===rawDate?rawDate:null;
 const source=typeof snapshot?.src==='string'?snapshot.src:typeof snapshot?.source==='string'?snapshot.source:null;
 const receivedAt=validObservationTime(snapshot?.receivedAt)?snapshot.receivedAt:null;
 const future=date&&date>aShareCalendarDate(now);
 const finality=date?assessDailyBarFinality(date,{observedAt:receivedAt,now}):null;
 const {dailySecurityIdentity,dailyEvidenceAvailable,dailyKlineMetadataValid,dailyProviderRowsValid,dailyKlineResearchEvidenceValid}=require('./kline-source-continuity');
 const securityIdentity=dailySecurityIdentity(snapshot,expectedCode,rows);
 const metadataValid=dailyKlineMetadataValid(snapshot,{rows});
 const tailMetadata=Array.isArray(snapshot?.rows)&&snapshot.rows.at(-1)?.date!==date?{}:snapshot;
 const tradingDate=day=>isAShareCalendarDate(day)&&![0,6].includes(new Date(day+'T00:00:00Z').getUTCDay())&&
   (!session||session(day)===true);
 const tailTradingDate=tradingDate(date);
 const nonSession=Array.isArray(rows)&&rows.some(row=>isAShareCalendarDate(row?.date)&&!tradingDate(row.date));
 const settled=!!(finality?.usable&&tailTradingDate&&dailyEvidenceAvailable(snapshot,receivedAt)&&dailyKlineResearchEvidenceValid(tailMetadata,{rows:[last],observedAt:receivedAt,now}));
 const learningEligible=!!(securityIdentity==='matched'&&settled&&!nonSession&&metadataValid&&source&&snapshot?.adjust==='qfq'&&!future&&
   dailyProviderRowsValid(rows,now)&&rows.every(row=>{
    const m=dailyMeasureFields(row,snapshot);
    return !['invalid','conflict'].includes(m.volumeStatus)&&!['invalid','conflict','unverified-zero'].includes(m.amountStatus);
   })&&dailyKlineResearchEvidenceValid(tailMetadata,{rows,observedAt:receivedAt,now})&&
   [snapshot,...rows].every(r=>!['rebuilt','fixture','simulated','mock','synthetic','sourceConflict','quoteSourceConflict','withdrawn','invalidated','retracted'].some(k=>r[k]===true)));
 const missingReason=!last?'missing-bars':!source?'missing-source':!date?'missing-bar-date':future?'future-bar-date':receivedAt>now?'future-received-time':nonSession?'non-trading-session':targetDate&&date<targetDate?'source-behind-target':null;
 return {source,securityIdentity,quoteAt:null,receivedAt,tradeDate:date,mode:'historical-bars',frequency:'1d',
   priceBasis:snapshot?.adjust||snapshot?.adjustment||snapshot?.priceBasis||'unverified',cacheLayer,
   ...(metadataValid&&snapshot?.amountUnit==='CNY'&&['reported','close-times-volume-estimate'].includes(snapshot?.amountMethod)?
     {amountUnit:'CNY',amountMethod:snapshot.amountMethod}:{}),
   dailyFinality:date&&!future&&!tailTradingDate?'non-trading-session':finality?.status??'unknown',dailyBarFinalityUsable:settled,learningEligible,
   ...(last?.rebuilt===true?{rebuiltTail:true}:{}),
   cacheAt:Number.isFinite(cacheAt)&&cacheAt>0?cacheAt:null,lastAttemptAt:Number.isFinite(lastAttemptAt)&&lastAttemptAt>0?lastAttemptAt:null,targetDate:targetDate||null,
   freshness:!last||!source||!date?'unknown':future||receivedAt>now?'future':targetDate&&date<targetDate?'source-lagging':'dated-bars',missingReason,
   canTrade:false,canNotify:false,verifiedLive:false};
}
function valuationObservation(state,code,price,position,provided,now=Date.now()){
 if(provided){
   const cached=state?.lastPx?.get?.(code);
   if(cached&&cached.p===price&&now-cached.t<180000&&cached.quoteAt<=now&&now-cached.quoteAt<=15000){
     // The cache is the selected valuation observation. Do not rebuild a
     // reduced row that drops explicit conflict or trade-date provenance.
     return {...quoteObservationView({...cached,price,quoteMode:cached.quoteMode||cached.mode||'public-live-unverified'},now),valuationKind:'observed-price'};
   }
   for(const rows of [state?.candidatePool,state?.trendPool,state?.stocks]){
     const row=Array.isArray(rows)?[...rows].reverse().find(row=>row?.code===code&&row.price===price):null;
     if(row)return {...quoteObservationView(row,now),valuationKind:'observed-price'};
   }
   return {...quoteObservationView({price},now),valuationKind:'unattributed-mark'};
 }
 const carried=typeof position?.lastPrice==='number'&&position.lastPrice>0;
 const kind=carried?'carried-mark':'cost-basis';
 return {...quoteObservationView({price,quoteSource:carried?'position-last-price':'position-cost',quoteMode:kind},now),
   valuationKind:kind,missingReason:carried?'last-mark-time-unavailable':'cost-basis-fallback'};
}
// Reassess the displayed rate at read time without rewriting admission evidence.
// Keep amount, volume and turnover independent when revisiting a previously
// computed multiple. A valid price cannot clear a rejected input.
function maskRejectedMultiples(row){
 if(!row||typeof row!=='object')return row;
 const issues=measurementIssues(row);
 const volume=issues.volumeStatus||row.volumeUnitConflict===true||row.volumeUnit!=null&&
  (!volumeUnits.has(row.volumeUnit)||row.volume!=null&&quoteMeasureFields(row).volumeShares==null);
 const amount=issues.amountStatus;
 const turnover=issues.turnoverStatus;
 if(!volume&&!turnover&&!amount)return row;
 const out={...row,...issues};
 if(volume)Object.assign(out,{volumeStatus:issues.volumeStatus||'invalid',volRatio:null,volumeRatio:null,volumeLots:null});
 if(turnover)out.turnoverRatio=null;
 if(amount)out.amountYuan=null;
 if(row.volumeStats){
  const stats=out.volumeStats={...row.volumeStats};
  if(volume)Object.assign(stats,{liveVolumeRatio:null,dayVolumeMultiple:null,observedRatio:null,
   volumeChange:null,status:'unavailable',reason:'成交量来源或单位未通过核对'});
  if(turnover)stats.turnoverMultiple=null;
  if(amount)stats.amountMultiple=null;
 }
 return out;
}
function volumeAtRead(row,now,archived=false){
 row=maskRejectedMultiples(row);
 const stats=row?.volumeStats;
 if(!stats){
  if(!Number.isFinite(row?.volRatio))return row;
  // Older quant rows stored the six-condition turnover multiple in volRatio.
  return {...row,turnoverRatio:turnoverRejected(row)?null:row.turnoverRatio??row.volRatio,volRatio:null,volumeRatio:null};
 }
 if(stats.status!=='intraday'&&stats.liveVolumeRatio==null)return row;
 if(!archived&&stats.quoteAt===row.quoteAt&&quoteObservationView(row,now).missingReason===null)return row;
 return {...row,volRatio:null,volumeRatio:null,volumeStats:{...stats,liveVolumeRatio:null,
  volumeChange:null,status:'stale',reason:'盘中报价已过期，仅保留原时点测量'}};
}
function quantVolumeAtRead(response,now,archived=false){
 const project=row=>volumeAtRead(row,now,archived);
 if(!Array.isArray(response?.items))return response;
 const result={...response,items:response.items.map(project)};
 if(Array.isArray(response.sectorView))result.sectorView=response.sectorView.map(group=>
   Array.isArray(group?.picks)?{...group,picks:group.picks.map(project)}:group);
 return result;
}
// Identity only. A reference to a historical receipt never grants live use.
function quoteRecordId(row){
 if(!row||typeof row.code!=='string'||!/^\d{6}$/.test(row.code)||!validObservationTime(row.quoteAt)||
    !validObservationTime(row.receivedAt)||row.receivedAt<row.quoteAt||typeof row.quoteSource!=='string'||
    !row.quoteSource.trim()||row.priceBasis!=='unadjusted'||!Number.isFinite(row.price)||row.price<=0||
    row.tradeDate!=null&&row.tradeDate!==aShareCalendarDate(row.quoteAt)||snapshotSourceConflict(row))return null;
 return require('node:crypto').createHash('sha256').update(JSON.stringify([row.code,row.quoteAt,row.receivedAt,
  row.quoteSource,row.priceBasis,row.price])).digest('hex');
}
// f22 is a provider observation, not the daily return, f11 or the local
// one-minute low-to-current clue. A supplemental value must still identify
// BOTH rows in this instant. A price grant cannot renew a stale speed.
const providerQuoteSpecs=Object.freeze({
 speed:['f22','percent'], volumeRatio:['f10','ratio'], fiveMinuteChangePct:['f11','percent']
});
// Native field declarations survive a same-tick supplement. A separate
// optional percentage cannot repair a revoked speed or donate its window.
function rejectedSpeedReceipt(proof,row,publishedAt){
 return [proof,proof.quality,proof.feed].some(r=>r!=null&&(
  negativeQuoteDeclaration(r)||declaredDelayedQuote(r)||snapshotSourceConflict(r)||
  ['retracted','withdrawn','revoked','invalidated','superseded','expired','partial'].some(k=>r[k]!=null&&r[k]!==false)||
  ['status','state'].some(k=>typeof r[k]==='string'&&/^(?:invalid|unavailable|missing|partial|derived|unknown)$/i.test(r[k].trim()))||
  r.fieldIssues?.f22||r.windowMs!=null||r.symbol!=null&&r.symbol!==row.code||r.code!=null&&r.code!==row.code||
  r.quoteSource!=null&&r.quoteSource!=='eastmoney'||r.tradeDate!=null&&r.tradeDate!==aShareCalendarDate(row.quoteAt)||
  ['firstKnownAt','knownAt','availableAt','recordedAt','capturedAt','revisedAt'].some(k=>r[k]!=null&&
   (!validObservationTime(r[k])||r[k]<row.quoteAt||r[k]>publishedAt))));
}
// Validate archived receipts as archived. The live caller must recheck
// quoteUseEligibility at consumption, never at the price receipt alone.
function providerQuoteEvidence(row,key,now,maxReceiptLag=QUOTE_NOTIFY_MAX_AGE_MS,publishedAt=now){
 // The price and the supplementary field have independent receipt clocks.
 // Both must have been known at publication, even if scoring runs later.
 if(!validObservationTime(publishedAt)||publishedAt>now||row?.receivedAt>publishedAt)return null;
 if(!Object.hasOwn(providerQuoteSpecs,key)||!validObservationTime(now)||!Number.isFinite(row?.[key])||
    (key==='volumeRatio'&&row[key]<0))return null;
 const [field,unit]=providerQuoteSpecs[key];
 if(row.fieldIssues?.[field])return null;
 const priceRecordId=quoteRecordId(row);if(!priceRecordId)return null;
 const proof=key==='speed'?row.speedEvidence:row.fieldEvidence?.[key];
 const source='eastmoney',value=row[key],{code,price,quoteAt,priceBasis}=row;
 let receivedAt=row.receivedAt,recordId=priceRecordId;
 if(proof!=null){
  if(key==='speed'&&(row.speedStatus!=null&&row.speedStatus!=='supplemented'||rejectedSpeedReceipt(proof,row,publishedAt)))return null;
  if(proof.priceRecordId!==priceRecordId||proof.priceBasis!==priceBasis||proof.supplemented!==true||
     !['eastmoney','tencent'].includes(row.quoteSource)||proof.kind!=='native'||proof.source!==source||
     proof.field!==field||proof.unit!==unit||proof.code!==code||proof.price!==price||
     proof.quoteAt!==quoteAt||proof.value!==value||proof.receivedAt>publishedAt||
     proof.receivedAt<quoteAt||proof.receivedAt-quoteAt>maxReceiptLag||
     !Number.isSafeInteger(proof.receivedAt))return null;
  receivedAt=proof.receivedAt;
  recordId=quoteRecordId({code,price,priceBasis,quoteAt,receivedAt,quoteSource:source});
  if(!recordId||proof.recordId!==recordId)return null;
 }else if(row.quoteSource!==source||key==='speed'&&row.speedStatus!=null&&row.speedStatus!=='reported')return null;
 return {kind:'native',field,unit,source,value,code,quoteAt,receivedAt,price,priceBasis,supplemented:!!proof,
   windowMs:key==='fiveMinuteChangePct'?300000:null,recordId,priceRecordId};
}
// A price receipt cannot timestamp a separate flow, and a buy/sell
// imbalance cannot qualify for the order-size bucket used by momentum.
function sameTickOrderSize(row,now,windowMs){
 if(row?.fundsMethod!=='vendor-order-size-estimate'||row.fundsSource!=='eastmoney'||
    row.fieldIssues?.f62||row.mainPct!=null&&(row.fieldIssues?.f184||row.mainPctUnit!=null&&!['percent','%'].includes(row.mainPctUnit))||
    row.fundsUnit!=='CNY'||!validObservationTime(row.fundsRetrievedAt)||
    row.fundsSourceTimestamp!==row.quoteAt||!inspectFunds(row,now,windowMs).analysisEligible)return false;
 if(row.mainPct!=null&&(!Number.isFinite(row.mainPct)||Math.abs(row.mainPct)>100||
   row.mainPct*row.mainInflow<0||row.mainInflow===0&&row.mainPct!==0))return false;
 return require('./fund-history-cache').consistentNetBuckets({
   main:row.mainInflow,big:row.bigNet,super:row.superNet,mid:row.midNet,small:row.smallNet});
}
function baseMainFlowAtTick(row,now){
 return baseQuoteEligibility(row,now).screeningEligible&&sameTickOrderSize(row,now,BASE_QUOTE_MAX_AGE_MS);
}
function observedPercentOnly(row,now,purpose='instant'){
 if(row?.mainInflow!=null||!Number.isFinite(row?.mainPct)||Math.abs(row.mainPct)>100||
    row.fundsSource!=='eastmoney'||row.fundsMethod!=='vendor-order-size-estimate'||
    row.mainPctUnit!=null&&!['percent','%'].includes(row.mainPctUnit)||
    row.fundsSourceTimestamp!==row.quoteAt||row.fieldIssues?.f184||
    !validObservationTime(row.fundsRetrievedAt)||!validObservationTime(row.quoteAt)||
    !inspectFunds(row,now,purpose==='base-analysis'?BASE_QUOTE_MAX_AGE_MS:QUOTE_NOTIFY_MAX_AGE_MS,true))return null;
 return row.mainPct;
}
// A separately reported f66 or f72 can be tested under the original
// surge rule even without f62. Never manufacture the total from a bucket.
function orderSizeInputsAtTick(row,now){
 if(row?.fundsMethod!=='vendor-order-size-estimate'||row.fundsSource!=='eastmoney'||
    row.fundsSourceTimestamp!==row.quoteAt||row.fundsUnit!=='CNY'||
    !validObservationTime(row.quoteAt)||!validObservationTime(row.fundsRetrievedAt))return null;
 const hasNet=row.mainInflow!=null;
 if(hasNet?!mainFlowAtTick(row,now):
    !inspectFunds(row,now,QUOTE_NOTIFY_MAX_AGE_MS,true)||row.fieldIssues?.f62||
    row.mainPct!=null&&observedPercentOnly(row,now)===null||
    !require('./fund-history-cache').consistentNetBuckets({big:row.bigNet,super:row.superNet,mid:row.midNet,small:row.smallNet}))return null;
 const amount=(key,field)=>Number.isFinite(row[key])&&!row.fieldIssues?.[field]?row[key]:null;
 return {mainInflow:hasNet?row.mainInflow:null,mainPct:row.mainPct??null,
   superNet:amount('superNet','f66'),bigNet:amount('bigNet','f72')};
}
function mainFlowAtTick(row,now){
 return sameTickOrderSize(row,now,QUOTE_NOTIFY_MAX_AGE_MS);
}
// Additional Tencent observations are not equivalent to f10. Never
// publish a raw candidate, join it into another price or reuse it on replay.
function tencentQuoteCheck(row,now,computedRatio=null){
 const x=row?.[Symbol.for('fayo.tx.quoteCheck')];
 if(!x||row.quoteSource!=='tencent'||row.priceBasis!=='unadjusted'||row.code!==x.code||
    row.price!==x.price||row.quoteAt!==x.quoteAt||row.receivedAt!==x.receivedAt||
    !validObservationTime(now)||!validObservationTime(x.receivedAt)||!validObservationTime(x.quoteAt)||
    x.receivedAt<x.quoteAt||x.receivedAt>now||aShareCalendarDate(x.quoteAt)!==aShareCalendarDate(x.receivedAt)||
    aShareCalendarDate(now)!==aShareCalendarDate(x.quoteAt)||!retainableQuote(row)||
    !quoteRecordId(row))return null;
 const limits=Number.isFinite(x.upper)&&Number.isFinite(x.lower)&&x.lower>0&&x.upper>x.lower;
 const positiveVolume=Number.isFinite(row.volume)&&row.volume>0;
 const numeric=Number.isFinite(x.ratio)&&x.ratio>=0;
 const comparable=numeric&&positiveVolume&&Number.isFinite(computedRatio)&&computedRatio>0;
 return {source:'tencent',field:'[49]',quoteAt:x.quoteAt,receivedAt:x.receivedAt,
   limits:!limits?'unknown':x.price>=x.lower&&x.price<=x.upper?'within':'outside',
   reported:numeric,zero:numeric&&x.ratio===0,
   comparison:!comparable?'unknown':Math.round(computedRatio*100)===Math.round(x.ratio*100)?'same-at-2dp':'different',
   candidateOnly:true,canTrade:false,canNotify:false};
}
function nativeSpeedEvidence(row,now,publishedAt=now){
 return row&&quoteUseEligibility(row,now).canNotify?providerQuoteEvidence(row,'speed',now,QUOTE_NOTIFY_MAX_AGE_MS,publishedAt):null;
}
// Reuse only receipts from the already governed acquisition. No network
// operation, new provider, inferred time, adjustment or eligibility grant.
// Funds keep their own clock. A percentage / native speed has its own key.
function supplementQuoteFields(row,other,now,purpose='instant'){
 const base=purpose==='base-analysis';
 if(!row||!other||row.code!==other.code||row.price!==other.price||row.quoteAt!==other.quoteAt||
   other.quoteSource!=='eastmoney'||!['tencent','eastmoney'].includes(row.quoteSource)||
   (base?(!baseQuoteEligibility(row,now).screeningEligible||!baseQuoteEligibility(other,now).screeningEligible):
    (!quoteUseEligibility(row,now).canNotify||!quoteUseEligibility(other,now).canNotify)))return row;
 const recordId=quoteRecordId(other),priceRecordId=quoteRecordId(row);
 if(!recordId||!priceRecordId||require('./stock-measurements').comparisonWitnesses(row,now,base?BASE_QUOTE_MAX_AGE_MS:QUOTE_NOTIFY_MAX_AGE_MS)(other))return row;
 const keys=Object.keys(providerQuoteSpecs);
 if(keys.some(key=>row[key]!=null&&other[key]!=null&&row[key]!==other[key]))return row;
 let result=row;
 for(const key of keys){
  if(row[key]!=null||row.fieldIssues?.[providerQuoteSpecs[key][0]])continue;
  // Older Tencent rows can retain a generic reported label next to a
  // null speed. They carry no f22. Only a separate native receipt may fill it.
  if(key==='speed'&&(row.speedEvidence!=null||row.speedStatus!=null&&
     !['missing','no-verified-field'].includes(row.speedStatus)&&
     !(row.quoteSource==='tencent'&&row.speed===null&&row.speedStatus==='reported')))continue;
  const proof=(base?baseProviderQuoteEvidence:providerQuoteEvidence)(other,key,now);
  if(!proof||proof.supplemented)continue;
  const receipt={...proof,priceRecordId,supplemented:true};
  result=key==='speed'?{...result,speed:proof.value,speedStatus:'supplemented',speedEvidence:receipt}:
    {...result,[key]:proof.value,fieldEvidence:{...result.fieldEvidence,[key]:receipt}};
 }
 return result;
}
module.exports={conflictingReceiptPrice,quoteReceiptLayers,measurementIssues,nestedScreeningVeto,quoteChangePercent,quoteConstraints,quoteConstraintsBlock,quoteScreenMeasures,positiveTradeVolume,maskRejectedMultiples,quoteTurnoverPercent,quoteFloatCapCny,fundsSourceDeclarations,publicationQuote,nonMarketQuote,closePublicationWindow,orderSizeInputsAtTick,tencentQuoteCheck,observedPercentOnly,mainFlowAtTick,baseMainFlowAtTick,baseQuoteEligibility,baseProviderQuoteEvidence,BASE_QUOTE_MAX_AGE_MS,supplementQuoteFields,providerQuoteEvidence,nativeSpeedEvidence,amountReadout,dailyMeasureFields,quoteRecordId,negativeQuoteDeclaration,declaredDelayedQuote,conflictingQuoteIdentity,snapshotSourceConflict,volumeAtRead,quantVolumeAtRead,retainableQuote,quoteMeasureFields,QUOTE_NOTIFY_MAX_AGE_MS,quoteObservationView,quoteSnapshotFields,quoteSourceIsLiveObservation,quoteSourceAllowsUse,quoteSourceIsLiveAttempt,quoteUseEligibility,fundsObservationView,klineObservation,valuationObservation};
