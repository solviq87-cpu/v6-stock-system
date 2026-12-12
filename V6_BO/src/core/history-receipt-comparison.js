'use strict';
const {verifyHistoryReceipt}=require('./history-receipt-projection');
const {inspectDailyHistory}=require('./history-session-inventory');
const {compareMarketFeeds}=require('./market-feed-consensus');
const {FLAGS}=require('./research-workspace-store');

// Comparability of the price windows never licenses a fallback. Both receipts
// must cover the whole requested trading calendar, even if both omit one date.
async function compareHistoryReceipts({primary,secondary,from,to,asOf,calendarFile}){
 const observations=[];
 for(const bytes of [primary,secondary]){
  const r=await verifyHistoryReceipt(bytes);
  const bars=r.bars.filter(b=>b.date>=from&&b.date<=to);
  const check=inspectDailyHistory({...r,bars,from,to,asOf,calendarFile,availableAt:r.retrievedAt});
  const feed={source:'imported',provider:r.provider,datasetId:r.receiptHash,asOf:to,observedAt:r.retrievedAt,
   volumeUnit:r.volumeUnit,priceAdjustment:{mode:r.priceBasis},
   ...(r.amountUnit?{amountUnit:r.amountUnit,amountBasis:'actual-unadjusted-turnover'}:{}),
   stocks:[{symbol:r.symbol,bars}]};
  observations.push({check,feed});
 }
 const [a,b]=observations;
 if(a.check.symbol!==b.check.symbol||a.check.calendarHash!==b.check.calendarHash||
    a.check.upstream===b.check.upstream)throw Error('证券、日历或上游身份不可比较');
 const refs=observations.map(({check,feed})=>({provider:feed.provider,observedAt:feed.observedAt,
  receiptHash:feed.datasetId,calendarHash:check.calendarHash,count:feed.stocks[0].bars.length,
  gaps:check.sessions.filter(s=>s.status!=='observed').map(s=>s.date),amountMissing:check.missingAmount.length}));
 const observationSkewMs=Math.abs(a.feed.observedAt-b.feed.observedAt);
 const base={from,to,asOf,refs,observationSkewMs,symbol:a.check.symbol,permissionGranted:false,
  verifiedIndependent:false,allowMixing:false,...FLAGS};
 if(refs.some(r=>r.gaps.length))return {...base,status:'incomplete-calendar-window'};
 if(observationSkewMs>300000)return {...base,status:'incompatible-observation-times'};
 if(a.feed.amountUnit!==b.feed.amountUnit)return {...base,status:'incompatible-amount-coverage'};
 if(refs.some(r=>r.count<32))return {...base,status:'insufficient-history'};
 const result=compareMarketFeeds(a.feed,b.feed);
 return {...base,status:result.consensus?'numeric-agreement-only':'conflict',result};
}
module.exports={compareHistoryReceipts};
