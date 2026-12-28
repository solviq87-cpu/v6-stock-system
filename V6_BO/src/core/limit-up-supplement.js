'use strict';
const {sameQuotedPrice}=require('./kline-source-continuity');

// Price equality identifies a candidate only. An undated intraday snapshot is
// not evidence that the stock remained sealed at the requested session's close.
function eligibleSupplementRows(rows, requestedDay, now = Date.now()) {
  const day = String(requestedDay || '').replace(/-/g, '');
  if (!/^\d{8}$/.test(day) || !Number.isSafeInteger(now) || now <= 0) return [];
  const start = Date.parse(`${day.slice(0,4)}-${day.slice(4,6)}-${day.slice(6,8)}T00:00:00+08:00`);
  if (!Number.isFinite(start) || start > now ||
      new Date(start + 8 * 3600000).toISOString().slice(0,10).replace(/-/g,'') !== day) return [];
  const close = start + 15 * 3600000;
  return (Array.isArray(rows) ? rows : []).filter(row => {
    const at = row?.quoteAt, received = row?.receivedAt;
    if (!Number.isSafeInteger(at) || !Number.isSafeInteger(received) || at <= 0 ||
        at > received || received > now || at < start || at >= start + 86400000 ||
        typeof row.quoteSource !== 'string' || !row.quoteSource.trim()) return false;
    // After close, only a same-session closing observation can supplement it.
    // During the session, the existing 15-second original-time boundary applies.
    return now >= close ? at >= close : now - at <= 15000;
  });
}

// A sealed quote proves today only. Use the original streak algorithm on
// previous settled sessions, including one confirmed break and its baseline.
// The provisional last candle (including a stale intraday close) is irrelevant.
function supplementStreakEvidence(row,history,day,{previous,derive,now=Date.now()}){
  const gap=reason=>({limitUpCount:null,streak:null,streakEvidence:null,streakMissingReason:reason});
  const {aShareCalendarDate}=require('./a-share-calendar');
  const {dailyKlineMetadataValid,dailyKlineResearchEvidenceValid,dailyProviderRowsValid}=require('./kline-source-continuity');
  if(!row||row.src!=='derive'||row.sourceConflict||row.simulated||row.mock||row.fixture||
     row.suspended||row.halt||row.exRights||row.corporateAction||!eligibleSupplementRows([row],day,now).length||
     aShareCalendarDate(row.quoteAt)!==row.tradeDate||row.priceBasis!=='unadjusted'||
     !Number.isFinite(row.preClose)||row.preClose<=0)return gap('unverifiedQuote');
  if(!history?.rows?.length)return gap('missingHistory');
  if(!['em','tx','ths'].includes(history.src)||history.adjust!=='qfq'||history.frequency!=='1d'||
     history.rows.at(-1).date>row.tradeDate||!Number.isSafeInteger(history.receivedAt)||
     history.receivedAt<=0||history.receivedAt>now||aShareCalendarDate(history.receivedAt)>row.tradeDate)return gap('historyBasis');
  const past=history.rows.at(-1).date===row.tradeDate?history.rows.slice(0,-1):history.rows;
  const last=past.at(-1);
  if(!last||last.date!==previous(row.tradeDate))return gap('wrongSession');
  if(!sameQuotedPrice(last.close,row.preClose))return gap('previousCloseMismatch');
  const n=derive(past,row.code,row.name,day);
  if(!Number.isSafeInteger(n)||n<1||past.length<n+1)return gap('shortHistory');
  const rows=past.slice(-n-1);
  if(!dailyKlineMetadataValid(history,{expectedBasis:'qfq',rows})||!dailyProviderRowsValid(rows,now)||
     !dailyKlineResearchEvidenceValid(history,{rows,observedAt:history.receivedAt,now})||
     [history,...rows].some(r=>r.code!=null&&r.code!==row.code||r.symbol!=null&&r.symbol!==row.code||
       r.mock||r.simulated||r.synthetic||r.fixture||r.sourceConflict||r.retracted||r.invalidated||
       r.halt||r.suspended||r.exRights||r.corporateAction))return gap('unverifiedHistory');
  for(let i=rows.length-1;i>0;i--){
    if(rows[i-1].date!==previous(rows[i].date))return gap('sessionGap');
    if(!Number.isFinite(rows[i].pct)||!(rows[i].volume>0&&rows[i-1].volume>0))return gap('missingDailyInput');
  }
  return {limitUpCount:n,streak:n,streakMissingReason:null,
    streakEvidence:{source:history.src,receivedAt:history.receivedAt,through:last.date,
      breakDay:rows[1].date,quoteAt:row.quoteAt,quoteSource:row.quoteSource}};
}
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
