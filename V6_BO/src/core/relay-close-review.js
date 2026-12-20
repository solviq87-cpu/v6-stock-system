'use strict';

const {pairedClosePrices}=require('./close-review-evidence');

function relayCloseReview(report,context,day,now=Date.now()){
 const paired=pairedClosePrices(report,context,day,now);
 if(!paired)return null;
 const sealed=new Map(report.sealed.records.map(row=>[row.symbol,row]));
 const buckets=new Map(),items=[];
 let unknownLevel=0;
 for(const quote of paired.items){
  if(quote.kind!=='sealed')continue;
  const row=sealed.get(quote.code),level=row?.consecutiveLimits;
  if(!Number.isSafeInteger(level)||level<1){
   unknownLevel++;
   continue;
  }
  const breakCount=Number.isSafeInteger(row.breakCount)&&row.breakCount>=0?row.breakCount:null;
  const industry=typeof row.industry==='string'&&row.industry.trim()?row.industry:null;
  items.push({...quote,level,breakCount,industry});
  buckets.set(level,(buckets.get(level)||0)+1);
 }
 const counts=[...buckets].sort(([a],[b])=>a-b).map(([level,count])=>({level,count}));
 return {
  day,source:paired.source,poolReceivedAt:paired.poolReceivedAt,knownAt:paired.knownAt,
  sealed:paired.sealed,excludedBroken:paired.broken,unknownLevel,counts,items,
  levelBasis:'eastmoney-reported-consecutive-limits',historicalOnly:true,intradayTimeVerified:false,
  fullMarketVerified:false,canTrade:false,canNotify:false,decisionUsable:false
 };
}

module.exports={relayCloseReview};
