'use strict';
// A three-session intraday change needs three *completed* preceding sessions
// and a price at the endpoint. Do not manufacture a fourth daily bar.
const {quoteMeasureFields,quoteUseEligibility,QUOTE_NOTIFY_MAX_AGE_MS}=require('./quote-observation-view');
const {aShareCalendarDate}=require('./a-share-calendar');
const {dailyKlineMetadataValid,dailyKlineResearchEvidenceValid}=require('./kline-source-continuity');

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
 if(Math.abs(rows[2].close-q.preClose)>=0.005)return stop('previousCloseMismatch');
 return {start:rows[0],endPrice:q.price,endDay:date,expiresAt:q.quoteAt+QUOTE_NOTIFY_MAX_AGE_MS,
  historyThrough:rows[2].date,source:k.src,receivedAt:k.receivedAt};
}
module.exports={intradayMoveEvidence};
