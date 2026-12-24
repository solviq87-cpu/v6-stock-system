'use strict';
// A three-session intraday change needs three *completed* preceding sessions
// and a price at the endpoint. Do not manufacture a fourth daily bar.
const {retainableQuote,quoteMeasureFields,quoteUseEligibility,QUOTE_NOTIFY_MAX_AGE_MS}=require('./quote-observation-view');
const {aShareCalendarDate}=require('./a-share-calendar');
const {dailyKlineMetadataValid,dailyKlineResearchEvidenceValid,sameQuotedPrice}=require('./kline-source-continuity');

function intradayMoveEvidence(q,k,{now,previous,continuous}){
 const stop=reason=>({reason});
 if(!continuous(now))return stop('outsideContinuousSession');
 if(!q||!quoteUseEligibility(q,now).canNotify||!continuous(q.quoteAt))return stop('unusableQuote');
 const date=aShareCalendarDate(q.quoteAt);
 if(q.tradeDate!==date||q.priceBasis!=='unadjusted'||!['eastmoney','tencent'].includes(q.quoteSource)||
   !(quoteMeasureFields(q).volumeShares>0&&Number.isFinite(q.preClose)&&q.preClose>0)||
   q.volumeUnitConflict||q.conflict||q.rebuilt||q.exRights||q.corporateAction)return stop('quoteBasis');
 if(!k||!Array.isArray(k.rows)||k.adjust!=='qfq'||k.frequency!=='1d'||!['em','tx','ths'].includes(k.src)||
    !Number.isSafeInteger(k.receivedAt)||k.receivedAt>q.quoteAt)return stop('historyUnavailableAtTick');
 const end=k.rows.at(-1)?.date===date?k.rows.length-1:k.rows.length;
 const rows=k.rows.slice(Math.max(0,end-3),end);
 if(rows.length!==3)return stop('shortHistory');
 if(!dailyKlineMetadataValid(k,{expectedBasis:'qfq',rows})||
    !dailyKlineResearchEvidenceValid(k,{rows,observedAt:k.receivedAt,now})||
    [k,...rows].some(r=>r.code!=null&&r.code!==q.code||r.symbol!=null&&r.symbol!==q.code||
      r.tradable===false||['mock','synthetic','fixture','simulated','retracted','withdrawn','invalidated','imported',
       'suspended','halt','sourceConflict','quoteSourceConflict','conflict','exRights','corporateAction'].some(key=>r[key])||
      ['knownAt','availableAt'].some(key=>r[key]!=null&&(!Number.isSafeInteger(r[key])||r[key]<=0||r[key]>q.quoteAt))))
   return stop('historyUnverified');
 let cursor=date;
 for(let i=2;i>=0;i--){
   const bar=rows[i];cursor=previous(cursor);
   if(!cursor||bar.date!==cursor)return stop('sessionGap');
   if(!Number.isFinite(bar.close)||bar.close<=0||!Number.isFinite(bar.volume)||bar.volume<=0)return stop('invalidDailyInput');
 }
 if(!sameQuotedPrice(rows[2].close,q.preClose))return stop('previousCloseMismatch');
 return {start:rows[0],endPrice:q.price,endDay:date,expiresAt:q.quoteAt+QUOTE_NOTIFY_MAX_AGE_MS,
  historyThrough:rows[2].date,source:k.src,receivedAt:k.receivedAt};
}
// A provider can serve a dated intraday candle even after settlement.
// A retained closing observation can veto contradictory evidence. It cannot
// fill an absent bar, confer freshness or grant signal eligibility.
function closingMoveConflict(q,k,now){
 const last=k.rows.at(-1);
 if(!q||!last||q.tradeDate!==last.date||q.priceBasis!=='unadjusted'||
    !['eastmoney','tencent'].includes(q.quoteSource)||!retainableQuote(q)||
    !Number.isSafeInteger(q.quoteAt)||q.quoteAt<Date.parse(last.date+'T15:00:00+08:00')||
    !Number.isSafeInteger(q.receivedAt)||q.receivedAt<q.quoteAt||q.receivedAt>now||
    aShareCalendarDate(q.quoteAt)!==last.date||!Number.isFinite(q.price)||q.price<=0)return null;
 const prev=k.rows.at(-2)?.close;
 if(q.exRights||q.corporateAction||k.dayRowAdjMismatch||
    Number.isFinite(q.preClose)&&q.preClose>0&&Number.isFinite(prev)&&!sameQuotedPrice(prev,q.preClose))
   return 'closingBasisConflict';
 if(!sameQuotedPrice(last.close,q.price))return 'closingPriceConflict';
 const shares=quoteMeasureFields(q).volumeShares;
 if(shares>0){
   const daily=require('./stock-measurements').dailyBar(last,k);
   // A-share adapters may round to whole lots. Do not compare two
   // differently timed post-close totals for equality (late trades).
   if(daily.volumeShares!=null&&shares-daily.volumeShares>=100&&k.receivedAt>=q.quoteAt)
     return 'closingVolumeConflict';
 }
 return null;
}
module.exports={intradayMoveEvidence,closingMoveConflict};
