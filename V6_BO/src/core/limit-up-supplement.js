'use strict';
const {eligibleSupplementRows,supplementStreakEvidence}=require('./limit-supplement-evidence');
module.exports = {eligibleSupplementRows,supplementStreakEvidence};

// A comparison of archived provider membership with the matched closing
// snapshot. This never updates the provider list, streaks or strategy inputs.
function compareClosingLimits({roster,day,rows,receivedAt,providerRows,providerMeta,derive,minimumListingDays,now=Date.now()}){
 const close=Date.parse(day+'T15:00:00+08:00');
 if(!Number.isSafeInteger(minimumListingDays)||minimumListingDays<0||!Number.isSafeInteger(close)||!Number.isSafeInteger(now)||now<close||
    !Number.isSafeInteger(receivedAt)||receivedAt<close||receivedAt>now||
    receivedAt>=close+9*3600000||providerMeta?.receivedAt>=close+9*3600000||roster?.day!==day||roster.changes?.status==='differences-pending'||!(roster.codes instanceof Set)||
    !(roster.listedDates instanceof Map)||!roster.codes.size||!Array.isArray(rows)||
    providerMeta?.tradeDate!==day||!Array.isArray(providerRows)||
    typeof derive!=='function')return null;
 const {eastmoneyPoolReceipt,auditLimitPoolRows}=require('./limit-review-pool');
 const {dailyEvidenceAvailable}=require('./kline-source-continuity');
 // The original single-source caller supplied an unnamed EM receipt.
 const receipt=eastmoneyPoolReceipt(providerMeta.source===undefined&&providerMeta.sources==null?
  {...providerMeta,source:'eastmoney'}:providerMeta,day,now);
 if(!receipt)return null;
 const em=providerRows.filter(r=>r?.src==='em');
 if(!auditLimitPoolRows(em,receipt).providerComplete||
   em.some(r=>r.receivedAt!==receipt.receivedAt||!dailyEvidenceAvailable(r,now)||r.priceConflict===true)||
   em.some(r=>!roster.codes.has(r.code)||r.tradeDate!==day||r.sourceTradeDate!==day||
      r.sourceDateStatus!=='matched'||!Number.isFinite(r.price)||r.price<=0))return null;
 const byCode=new Map();
 for(const row of rows){
  if(!roster.codes.has(row?.code))continue;
  if(byCode.has(row.code)){byCode.set(row.code,null);continue}
  const listed=roster.listedDates.get(row.code);
  const eligible=listed&&listed<=day&&row.priceBasis==='unadjusted'&&row.tradeDate===day&&
    row.quoteAt>=close&&row.receivedAt<=receivedAt&&row.volume>0&&dailyEvidenceAvailable(row,now)&&
    Number.isFinite(row.price)&&row.price>0&&Number.isFinite(row.preClose)&&row.preClose>0&&
    ![row.halt,row.suspended,row.simulated,row.mock,row.fixture,row.synthetic,row.conflict,row.priceConflict].includes(true);
  byCode.set(row.code,eligible?row:null);
 }
 // A second wrapper around the same publisher is not corroboration.
 // Catalogue identities only separate sources; they cannot certify rights,
 // independent feeds or live freshness. Resolve once per observed route.
 const {resolveEvidenceUpstream}=require('./data-source-lineage');
 const routes=new Map(),publishers=new Set();
 let sameUpstream=0,unverifiedUpstream=0;
 const sample=eligibleSupplementRows([...byCode.values()].filter(Boolean),day,receivedAt).filter(row=>{
  const key=row.quoteSource;
  if(!routes.has(key)){
   try{routes.set(key,resolveEvidenceUpstream(key));}
   catch{routes.set(key,null);}
  }
  const route=routes.get(key);
  if(!route?.ok||[row.upstreamGroup,row.quoteUpstreamGroup].some(x=>x!==undefined&&x!==route.group)){
   unverifiedUpstream++;return false;
  }
  if(route.group==='eastmoney'){sameUpstream++;return false;}
  if(route.dataClass!=='a-share-quote'||route.adapter!=='public-quote-probe'||route.market!=='CN'){
   unverifiedUpstream++;return false;
  }
  publishers.add(route.group);return true;
 });
 const valid=new Map(sample.map(r=>[r.code,r]));
 let matched=0,conflicting=0;
 for(const row of em){
  const quote=valid.get(row.code);
  if(row.clsObservation?.price!=null&&row.clsObservation.price!==row.price)conflicting++;
  else if(quote){if(quote.price===row.price)matched++;else conflicting++}
 }
 const seasoned=sample.filter(r=>{
  const start=Date.parse(roster.listedDates.get(r.code)+'T15:00:00+08:00');
  return Number.isFinite(start)&&close-start>=minimumListingDays*86400000;
 });
 const extra=derive(seasoned,em).map(r=>({
  code:r.code,name:r.name,tradeDate:day,price:r.price,preClose:r.preClose,pct:r.pct,
  quoteAt:r.quoteAt,receivedAt:r.receivedAt,quoteSource:r.quoteSource,
  canTrade:false,canNotify:false,src:'derive',limitUpCount:null,streakMissingReason:'未核对连续前序交易日'
 }));
 return {day,receivedAt,source:'eastmoney',providerReceivedAt:receipt.receivedAt,
  retained:receipt.status==='retained'||providerMeta.status==='retained'||em.some(r=>r.heldRecord===true),
  quotePublishers:[...publishers].sort(),sameUpstream,unverifiedUpstream,verifiedIndependent:false,
  reported:em.length,matched,conflicting,
  unknown:em.length-matched-conflicting,compared:sample.length,screened:seasoned.length,listed:roster.codes.size,extra,
  canTrade:false,canNotify:false,fullMarketCertified:false};
}
module.exports.compareClosingLimits=compareClosingLimits;
