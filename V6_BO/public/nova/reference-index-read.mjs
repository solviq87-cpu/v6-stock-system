import {payloadRejection, observationSimulated, isStrictDateString} from './muse-wiring-state.mjs';

const indexes = {
  sh:['sh000001','上证指数'], sz:['sz399001','深证成指'],
  cyb:['sz399006','创业板指'], kc50:['sh000688','科创50'],
};
const rowKeys = new Set(['quoteAt','quoteSource','source','receivedAt','tradeDate','mode',
  'quoteAgeMs','quoteStatus','freshness','missingReason','canTrade','canNotify','verifiedLive',
  'price','changePct','previousClose','code','name']);
const unverified = row => row?.canTrade === false && row.canNotify === false && row.verifiedLive === false;

// The expandable receipt may show unaffected siblings. Only a complete,
// same-day set may subsequently enter the closing snapshot.
export function indexReceiptRows(raw,now=Date.now()){
  if(raw?.ok!==true||raw.source!=='tencent-qt'||raw.crossValidated!==false||
     raw.asOfKind!=='retrieved-at-not-quote-time'||!unverified(raw)||
     !Array.isArray(raw.missing)||!raw.rejected||typeof raw.rejected!=='object'||
     !raw.items||typeof raw.items!=='object'||Array.isArray(raw.items)||
     observationSimulated('/api/reference-indexes',raw))return {};
  const receivedAt=Date.parse(raw.asOf);
  if(!Number.isSafeInteger(receivedAt)||receivedAt<=0||receivedAt>now||receivedAt>8e15)return {};
  const result={},rows=Object.values(raw.items);
  for(const [key,[code,name]] of Object.entries(indexes)){
    const row=raw.items[key];
    if(raw.missing.includes(key)||Object.hasOwn(raw.rejected,key)||
       !unverified(row)||Object.keys(row).some(k=>!rowKeys.has(k))||row.code!==code||row.name!==name||
       rows.filter(v=>v?.code===code).length!==1||
       row.quoteSource!=='tencent-index'||row.source!==row.quoteSource||row.mode!=='index-observation'||
       row.receivedAt!==receivedAt||!Number.isSafeInteger(row.quoteAt)||row.quoteAt<=0||row.quoteAt>receivedAt||
       row.tradeDate!==new Date(row.quoteAt+28800000).toISOString().slice(0,10)||
       row.quoteAgeMs!==receivedAt-row.quoteAt||row.quoteStatus!==row.freshness||
       !['stale','recent-unverified'].includes(row.quoteStatus)||
       (row.quoteAgeMs>15000&&row.quoteStatus!=='stale')||
       !Number.isFinite(row.price)||row.price<=0||!Number.isFinite(row.previousClose)||row.previousClose<=0||
       !Number.isFinite(row.changePct)||row.changePct!==Number(((row.price-row.previousClose)/row.previousClose*100).toFixed(2)))continue;
    result[key]=row;
  }
  return result;
}

// A dated closing receipt can answer a historical question. It never
// replaces the original quote object or its stale classification for live use.
export function projectReferenceIndexes(raw, day, now = Date.now()) {
  const checked=indexReceiptRows(raw,now);
  if(Object.keys(checked).length!==4||Object.keys(raw.items).length!==4||
     raw.missing.length||Object.keys(raw.rejected).length||
     typeof day!=='string'||day.length!==10||!isStrictDateString(day)||day!==raw.closeDay)return raw;
  const close = Date.parse(day+'T15:00:00+08:00');
  const items = {};
  for (const [key,row] of Object.entries(checked)) {
    if(row.tradeDate!==day||row.quoteAt<close||row.quoteAt>=close+9*3600000||
       row.quoteAgeMs<=15000||row.quoteStatus!=='stale'||row.missingReason!=='stale-original-time')return raw;
    const {quoteStatus,freshness,...facts} = row;
    items[key] = {...facts, originalTiming:{statusAtReceipt:quoteStatus, freshnessAtReceipt:freshness}};
  }
  const review = {...raw,items, historicalOnly:true, scope:'index-close-observations'};
  return payloadRejection(review) ? raw : review;
}

// Only bind complete closing receipts to the matching historical scan.
// A later retrieval does not change the scan's original knowledge cutoff.
export function indexCloseRows(raw, now=Date.now()){
  const review=projectReferenceIndexes(raw,raw?.closeDay,now);
  if(review===raw)return null;
  return Object.values(review.items).map(r=>({...r,key:r.code,at:r.quoteAt,
    priceType:'close',prevClose:r.previousClose,date:r.tradeDate,tradeDay:r.tradeDate,
    historicalOnly:true,decisionUsable:false}));
}

export function checkedIndexClose(state,day,now=Date.now()){
  const d=state?.dashboard, rows=d?.indices, clock=state?.marketClock;
  if(!d||d!==state.reviewDashboard||d.snapshotDay!==day||d.snapshotId!==state.closeScan?.snapshotId||
    !d.snapshotId||day!==state.localCloseBreadth?.day||clock?.trading!==false||
    !isStrictDateString(clock.day)||clock.day<day||clock.day!==new Date(now+28800000).toISOString().slice(0,10)||
    d.historicalOnly!==true||d.canTrade!==false||d.canNotify!==false||d.decisionUsable!==false||
    d.liveCertified!==false||!Array.isArray(rows)||rows.length!==4||
    !Number.isSafeInteger(d.indexObservedAt)||d.indexObservedAt>now)return null;
  const items={};
  for(const [i,[key,[code]]] of Object.entries(indexes).entries()){
    const row=rows[i];
    if(!row||row.key!==code||row.priceType!=='close'||row.at!==row.quoteAt||
       row.date!==day||row.tradeDay!==day||row.prevClose!==row.previousClose||
       row.historicalOnly!==true||row.decisionUsable!==false)return null;
    const {key:k,priceType,at,date,tradeDay,prevClose,historicalOnly,decisionUsable,originalTiming,...facts}=row;
    items[key]={...facts,quoteStatus:originalTiming?.statusAtReceipt,freshness:originalTiming?.freshnessAtReceipt};
  }
  const raw={ok:true,items,source:'tencent-qt',asOf:new Date(d.indexObservedAt).toISOString(),
    asOfKind:'retrieved-at-not-quote-time',canTrade:false,canNotify:false,verifiedLive:false,
    crossValidated:false,missing:[],rejected:{},closeDay:day};
  return projectReferenceIndexes(raw,day,now)===raw?null:rows;
}
