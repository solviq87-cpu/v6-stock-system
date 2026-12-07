'use strict';
const {aShareCalendarDate,assessDailyBarFinality,MAX_MARKET_INSTANT}=require('./a-share-calendar');
const validObservationTime=v=>Number.isSafeInteger(v)&&v>0&&v<=MAX_MARKET_INSTANT;
// Omitted legacy flags remain unknown. Explicit malformed declarations must
// neither grant use nor disappear when their observation is projected.
const invalidBooleanFlags=(row,flags)=>flags.some(flag=>row?.[flag]!==undefined&&typeof row[flag]!=='boolean');
const providerFamily=v=>typeof v==='string'?(/^(eastmoney|tencent|sina|ths)(?:$|[-_:])/i.exec(v.trim())?.[1]?.toLowerCase()||null):null;
function conflictingQuoteIdentity(row){
 const source=providerFamily(row?.quoteSource),alias=providerFamily(row?.source);
 // A generic source may describe a separate funds stream or strategy, rather than a price.
 return !!(row?.quoteProvider!=null&&(typeof row.quoteProvider!=='string'||!row.quoteProvider.trim()||
   (providerFamily(row.quoteProvider)||row.quoteProvider.trim())!==(source||(typeof row?.quoteSource==='string'?row.quoteSource.trim():null)))||
   source&&alias&&source!==alias&&row?.source!==row?.fundsSource);
}
// A conflict is not an eligible original observation, even if its timestamp is fresh.
function explicitQuoteConflict(row){
 return invalidBooleanFlags(row,['sourceConflict','quoteSourceConflict','conflict'])||conflictingQuoteIdentity(row)||
   row?.code!=null&&row?.symbol!=null&&row.code!==row.symbol||
   ['vendorQuoteAt','quoteTimestamp'].some(key=>row?.[key]!=null&&row[key]!==row.quoteAt)||
   row?.sourceConflict===true||row?.quoteSourceConflict===true||row?.conflict===true||row?.evidenceStatus==='conflict'||row?.quoteStatus==='conflict';
}
// Describe this exact row; borrowing another price's timestamp would invent provenance.
function quoteObservationView(row,now=Date.now()){
 if(!validObservationTime(now))throw Error('报价视图时钟无效');
 const quoteAt=Number.isSafeInteger(row?.quoteAt)&&row.quoteAt>0&&row.quoteAt<=MAX_MARKET_INSTANT?row.quoteAt:null;
 const quoteSource=typeof row?.quoteSource==='string'?row.quoteSource.trim().slice(0,100):'';
 const price=typeof row?.price==='number'&&Number.isFinite(row.price)&&row.price>0?row.price:null;
 const quoteAgeMs=quoteAt!==null&&quoteAt<=now?now-quoteAt:null;
 let quoteStatus=price===null||!quoteSource||quoteAt===null?'unknown':quoteAt>now?'future':quoteAgeMs>15000?'stale':'recent-unverified';
 const receivedAt=validObservationTime(row?.receivedAt)?row.receivedAt:null;
 const invalidReceipt=row?.receivedAt!=null&&receivedAt===null;
 if(invalidReceipt)quoteStatus='unknown';
 if(quoteAt!==null&&receivedAt!==null&&(quoteAt>receivedAt||receivedAt>now))quoteStatus='future';
 const mode=typeof (row?.quoteMode||row?.mode)==='string'?String(row.quoteMode||row.mode).slice(0,80):'public-unverified';
 const tradeDate=quoteAt!==null?aShareCalendarDate(quoteAt):/^\d{4}-\d{2}-\d{2}$/.test(row?.tradeDate||'')?row.tradeDate:null;
 const crossDateRecent=quoteStatus==='recent-unverified'&&tradeDate!==aShareCalendarDate(now);
 if(crossDateRecent)quoteStatus='stale';
 const conflicting=explicitQuoteConflict(row)||(quoteAt!==null&&row?.tradeDate!=null&&row.tradeDate!==tradeDate);
 const withdrawn=negativeQuoteDeclaration(row)||['retracted','withdrawn','revoked','invalidated','superseded','expired'].some(k=>row?.[k]!=null&&row[k]!==false);
 // Fresh timestamps alone do not make an explicitly non-market price a fresh market observation.
 // Share the existing use-basis gate, without granting permissions or hiding dated historical marks.
 const unsupportedFreshBasis=quoteStatus==='recent-unverified'&&!sourceObservationBasis(row);
 if(conflicting||withdrawn||unsupportedFreshBasis)quoteStatus='unknown';
 const missingReason=conflicting?'conflicting-quote-evidence':withdrawn||unsupportedFreshBasis?'observation-only-source':price===null?'invalid-price':!quoteSource?'missing-source':quoteAt===null?'missing-original-time':quoteAt>now?'future-original-time':invalidReceipt||receivedAt!==null&&(receivedAt>now||quoteAt>receivedAt)?'invalid-reception-time':crossDateRecent?'different-trade-date':quoteStatus==='stale'?'stale-original-time':receivedAt===null?'missing-received-time':null;
 return {quoteAt,quoteSource:quoteSource||null,source:quoteSource||null,receivedAt,tradeDate,mode,
   quoteAgeMs,quoteStatus,freshness:quoteStatus,missingReason,canTrade:false,canNotify:false,verifiedLive:false};
}
// Explicit observation/simulation sources cannot enter automatic execution.
// This predicate alone does not certify timing or grant use permissions.
// A preferred display alias must not erase an explicit negative mode.
function quoteModesAllowUse(row){
 return [row?.quoteMode,row?.mode].every(mode=>mode==null||
  typeof mode==='string'&&!/simulat|research|cost|carried|histor|import|fixture|mock|test|synthetic/i.test(mode)&&!nonMarketLabel(mode))&&
  ['priceBasis','adjustment','adjust','priceAdjustment'].every(key=>!Object.hasOwn(row||{},key)||row[key]==='unadjusted');
}
// Demo/paper/backtest tokens identify non-market prices; match complete tokens,
 // not incidental substrings of real provider names.
const nonMarketLabel=value=>typeof value==='string'&&/(?:^|[-_:/\.\s])(?:demo|paper|backtest|simulation|simulated|mock|fixture|test|synthetic|import(?:ed)?)(?:$|[-_:/\.\s])/i.test(value);
function nonMarketQuoteSource(row){
 const explicit=[row?.quoteSource,row?.quoteProvider];
 // Generic source may describe a strategy or funds stream. Only a recognised
 // price-provider alias may veto the explicit quote through this field.
 if(providerFamily(row?.source)&&row.source!==row.fundsSource)explicit.push(row.source);
 return explicit.some(value=>typeof value==='string'&&(/simulat|readOnlyBackup/i.test(value)||nonMarketLabel(value)));
}
const observationFlags=['simulated','readOnlyBackup','imported','fixture','mock','synthetic','retracted','withdrawn','revoked','invalidated','superseded','expired'];
const negativeQuoteDeclaration=(row,{ignoreConflict=false}={})=>['evidenceStatus','quoteStatus','quoteFreshness','freshness'].some(k=>typeof row?.[k]==='string'&&!(ignoreConflict&&/^(?:conflict|conflicting)$/i.test(row[k].trim()))&&/^(?:retracted|withdrawn|revoked|invalidated|superseded|expired|conflict|conflicting|simulation|simulated|synthetic|mock|fixture|demo|paper|backtest|stale|historical|future|unknown|not-realtime)$/i.test(row[k].trim()))||
 ['retractedAt','withdrawnAt','revokedAt','supersededAt','invalidatedAt','expiredAt',
  'quoteRetractedAt','quoteWithdrawnAt','quoteRevokedAt','quoteSupersededAt','quoteInvalidatedAt','quoteExpiredAt'].some(k=>row?.[k]!=null);
const commonUseFlags=[...observationFlags,'canTrade','tradable','suspended','halt'];
function quoteSourceIsLiveObservation(row){
 return !explicitQuoteConflict(row)&&sourceObservationBasis(row);
}
function sourceObservationBasis(row,options){
 return quoteModesAllowUse(row)&&!negativeQuoteDeclaration(row,options)&&!invalidBooleanFlags(row,observationFlags)&&
   !nonMarketQuoteSource(row)&&
   !observationFlags.some(flag=>row?.[flag]===true);
}
function quoteSourceAllowsUse(row){
 return !invalidBooleanFlags(row,['canTrade','tradable','suspended','halt'])&&row?.canTrade!==false&&quoteSourceIsLiveObservation(row)&&row?.tradable!==false&&row?.suspended!==true&&row?.halt!==true;
}
// Diagnostic denominator only: a genuine-looking attempt can have a conflicting
// quote. Never use this predicate to admit a price, trade or notification.
function quoteSourceIsLiveAttempt(row){
 return !invalidBooleanFlags(row,['canTrade','tradable','suspended','halt'])&&row?.canTrade!==false&&sourceObservationBasis(row,{ignoreConflict:true})&&row?.tradable!==false&&row?.suspended!==true&&row?.halt!==true;
}
// Use gates consume this exact row. Display projections never grant permissions.
function quoteUseEligibility(row,now=Date.now()){
 const view=quoteObservationView(row,now);
 const sameDay=view.quoteAt!==null&&view.tradeDate===aShareCalendarDate(now);
 const invalidUse=invalidBooleanFlags(row,commonUseFlags),invalidNotify=invalidBooleanFlags(row,['canNotify']);
 const eligible=view.quoteStatus==='recent-unverified'&&view.missingReason===null&&
   view.receivedAt!==null&&sameDay&&
   quoteSourceAllowsUse(row);
 const missingReason=view.missingReason||(view.quoteAt!==null&&!sameDay?'different-trade-date':
   invalidUse?'invalid-quote-use-flags':!eligible?'observation-only-source':invalidNotify?'invalid-notification-use-flag':row?.canTrade===false||row?.canNotify===false?'use-disabled-by-source':null);
 view.missingReason=missingReason;
 view.canTrade=eligible&&row?.canTrade===true;
 view.canNotify=eligible&&!invalidNotify&&row?.canTrade!==false&&row?.canNotify!==false&&(row?.canNotify===true||row?.canTrade===true);
 return view;
}
// Call while copying this row's price, before it becomes a scored pool row.
// Never look up a different snapshot by code or grant execution permission.
function quoteSnapshotFields(row){
 const validPrice=typeof row?.price==='number'&&Number.isFinite(row.price)&&row.price>0;
 const quoteAt=validPrice&&Number.isSafeInteger(row?.quoteAt)&&row.quoteAt>0&&row.quoteAt<=MAX_MARKET_INSTANT?row.quoteAt:null;
 const source=validPrice&&typeof row?.quoteSource==='string'?row.quoteSource.trim().slice(0,100):'';
 const receivedAt=validObservationTime(row?.receivedAt)?row.receivedAt:null;
 const flags=Object.fromEntries([...observationFlags,'tradable','suspended','halt']
   .filter(flag=>typeof row?.[flag]==='boolean').map(flag=>[flag,row[flag]]));
 const blockedSource=nonMarketQuoteSource(row);
 const blockedMode=!quoteModesAllowUse(row)||negativeQuoteDeclaration(row)||blockedSource;
 const invalidUse=invalidBooleanFlags(row,commonUseFlags),invalidNotify=invalidBooleanFlags(row,['canNotify']);
 return {quoteAt,quoteSource:source||null,receivedAt,
   ...(Object.hasOwn(row||{},'priceBasis')?{priceBasis:['unadjusted','qfq','hfq'].includes(row.priceBasis)?row.priceBasis:'unknown'}:{}),
   ...(row?.canTrade===false||blockedMode||invalidUse||row?.receivedAt!=null&&receivedAt===null?{canTrade:false}:{}),
   ...flags,...(explicitQuoteConflict(row)||row?.tradeDate!=null&&typeof row.tradeDate!=='string'?{sourceConflict:true}:{}),
   ...((negativeQuoteDeclaration(row)||blockedSource||invalidBooleanFlags(row,observationFlags))?{evidenceStatus:'invalidated'}:{}),
   ...(typeof (row?.quoteMode||row?.mode)==='string'?{quoteMode:row.quoteMode||row.mode}:{}),
   ...(typeof row?.mode==='string'&&typeof row?.quoteMode==='string'&&row.mode!==row.quoteMode?{mode:row.mode}:{}),
   ...(typeof row?.tradeDate==='string'?{tradeDate:row.tradeDate}:{}),
   ...(blockedMode||invalidUse||invalidNotify||row?.receivedAt!=null&&receivedAt===null?{canNotify:false}:typeof row?.canNotify==='boolean'?{canNotify:row.canNotify}:{})};
}
function fundsObservationView(row,now=Date.now()){
 if(!validObservationTime(now))throw Error('资金视图时钟无效');
 const value=typeof row?.mainInflow==='number'&&Number.isFinite(row.mainInflow)?row.mainInflow:null;
 const aliases=[row?.fundsSource,row?.upstream,...(row?.source===row?.quoteSource&&row?.fundsSource!=null?[]:[row?.source])].filter(v=>v!=null&&v!=='');
 const source=aliases.find(v=>typeof v==='string'&&v.trim())?.trim()||null;
 const identities=aliases.map(v=>typeof v==='string'?v.trim():null);
 const identityConflict=identities.some(v=>!v||v!==source);
 const unitAliases=[row?.fundsUnit,row?.unit].filter(v=>v!=null&&v!=='');
 const unit=unitAliases[0]??null;
 const amountAliases=[row?.mainInflowYuan,row?.netInflowYuan].filter(v=>v!=null);
 const rawAt=row?.fundsSourceTimestamp??row?.sourceTimestamp;
 const quoteAt=validObservationTime(rawAt)?rawAt:null;
 const rawReceived=row?.fundsRetrievedAt??row?.retrievedAt;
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
 // An explicitly withdrawn/invalidated funds record is not a supplier
 // estimate, including the receipt-only monitor path. Price-only conflict
 // and status aliases remain separate from the independent funds stream.
 const invalidationFlags=['retracted','withdrawn','revoked','invalidated','superseded','expired',
  'fundsRetracted','fundsWithdrawn','fundsRevoked','fundsInvalidated','fundsSuperseded','fundsExpired'];
 const invalidated=invalidBooleanFlags(row,invalidationFlags)||invalidationFlags.some(k=>row?.[k]===true)||
  ['retractedAt','withdrawnAt','revokedAt','invalidatedAt','supersededAt','expiredAt','fundsRetractedAt','fundsWithdrawnAt','fundsRevokedAt','fundsInvalidatedAt','fundsSupersededAt','fundsExpiredAt'].some(k=>row?.[k]!=null)||
  ['fundsEvidenceStatus','fundsStatus','fundsFreshness'].some(k=>typeof row?.[k]==='string'&&/^(?:retracted|withdrawn|revoked|invalidated|superseded|expired|conflict(?:ing)?|simulat(?:ed|ion)|synthetic|mock|fixture)$/i.test(row[k].trim()));
 let freshness='unknown',missingReason=null;
 if(conflict)missingReason='conflicting-funds-evidence';
 else if(invalidated)missingReason='invalidated-funds-evidence';
 else if(value===null)missingReason='missing-funds';
 else if(!source)missingReason='missing-source';
 else if(quoteAt===null)missingReason='missing-original-funds-time';
 else if(quoteAt>now){freshness='future';missingReason='future-original-time';}
 else if(rawReceived!=null&&receivedAt===null||receivedAt!==null&&(receivedAt>now||receivedAt<quoteAt)){
   freshness='future';missingReason='invalid-reception-time';
 }else if(now-quoteAt>15000){freshness='stale';missingReason='stale-original-time';}
 else if(tradeDate!==day(now)){freshness='stale';missingReason='different-trade-date';}
 else if(receivedAt===null)missingReason='missing-received-time';
 else freshness='recent-unverified';
 // Explicit provider withdrawal of current-use status cannot be overridden by
 // a fresh local clock. Historical reported amounts remain separately visible.
 const declaredNoncurrent=['fundsEvidenceStatus','fundsStatus','fundsFreshness'].filter(k=>typeof row?.[k]==='string').map(k=>row[k].trim().toLowerCase()).filter(s=>['stale','historical','future','unknown','not-realtime'].includes(s));
 if(!conflict&&!invalidated&&declaredNoncurrent.length){
   if(declaredNoncurrent.some(s=>s==='future'||s==='unknown'||s==='not-realtime'))freshness='unknown';
   else if(freshness==='recent-unverified')freshness='stale';
   missingReason=missingReason||'declared-noncurrent-funds';
 }
 const unsupportedSource=invalidBooleanFlags(row,['simulated','mock','fixture','synthetic','imported','fundsSynthetic'])||
  nonMarketLabel(source)||['fundsMode','fundsEvidenceStatus','fundsStatus','fundsFreshness'].some(k=>nonMarketLabel(row?.[k]))||
  !!source&&/simulat|mock|fixture|synthetic|(?:^|[-_:/\.\s])(?:test|import(?:ed)?|demo)(?:$|[-_:/\.\s])/i.test(source)||
  ['simulated','mock','fixture','synthetic','imported','fundsSynthetic'].some(k=>row?.[k]===true);
 // A historical amount remains displayable; only the separately qualified
 // value can be consumed as current funds analysis. Never convert missing to 0.
 const analysisMissingReason=missingReason||(unit!=='CNY'?'unknown-or-invalid-funds-unit':
   unsupportedSource?'observation-only-funds-source':
   !['vendor-order-size-estimate','vendor-active-order-estimate'].includes(row?.fundsMethod)?'unknown-funds-method':
   tradeDate!==day(now)?'different-trade-date':null);
 // A recent local retrieval of a cumulative estimate is a distinct use from
 // a recent vendor timestamp. Only the existing bounded funds monitor can opt
 // into this lesser evidence; never label it as source-verified real time.
 const receiptEligible=!conflict&&!invalidated&&!declaredNoncurrent.length&&value!==null&&!!source&&!unsupportedSource&&unit==='CNY'&&
   ['vendor-order-size-estimate','vendor-active-order-estimate'].includes(row?.fundsMethod)&&
   receivedAt!==null&&receivedAt<=now&&now-receivedAt<=15000&&day(receivedAt)===day(now)&&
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
function klineObservation(snapshot,rows,{targetDate='',cacheLayer='unknown',cacheAt=null,lastAttemptAt=null,now=Date.now()}={}){
 if(!validObservationTime(now))throw Error('K线视图时钟无效');
 const last=Array.isArray(rows)&&rows.length?rows[rows.length-1]:null;
 const rawDate=typeof last?.date==='string'?last.date:null;
 const parsed=/^\d{4}-\d{2}-\d{2}$/.test(rawDate||'')?Date.parse(rawDate+'T00:00:00Z'):NaN;
 const date=Number.isFinite(parsed)&&new Date(parsed).toISOString().slice(0,10)===rawDate?rawDate:null;
 const source=typeof snapshot?.src==='string'?snapshot.src:typeof snapshot?.source==='string'?snapshot.source:null;
 const receivedAt=validObservationTime(snapshot?.receivedAt)?snapshot.receivedAt:null;
 const future=date&&date>aShareCalendarDate(now);
 const finality=date?assessDailyBarFinality(date,{observedAt:receivedAt,now}):null;
 const metadataValid=require('./kline-source-continuity').dailyKlineMetadataValid(snapshot);
 const learningEligible=!!(finality?.usable&&receivedAt!==null&&metadataValid&&source&&snapshot?.adjust==='qfq'&&!future);
 const missingReason=!last?'missing-bars':!source?'missing-source':!date?'missing-bar-date':future?'future-bar-date':receivedAt>now?'future-received-time':targetDate&&date<targetDate?'source-behind-target':null;
 return {source,quoteAt:null,receivedAt,tradeDate:date,mode:'historical-bars',frequency:'1d',
   priceBasis:snapshot?.adjust||snapshot?.adjustment||snapshot?.priceBasis||'unverified',cacheLayer,
   ...(metadataValid&&snapshot?.amountUnit==='CNY'&&['reported','close-times-volume-estimate'].includes(snapshot?.amountMethod)?
     {amountUnit:'CNY',amountMethod:snapshot.amountMethod}:{}),
   dailyFinality:finality?.status??'unknown',dailyBarFinalityUsable:finality?.usable===true,learningEligible,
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
module.exports={quoteObservationView,quoteSnapshotFields,quoteSourceIsLiveObservation,quoteSourceAllowsUse,quoteSourceIsLiveAttempt,quoteUseEligibility,fundsObservationView,klineObservation,valuationObservation};
