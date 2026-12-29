'use strict';
// Pure rule fixtures. All monetary observations below are synthetic unit
// inputs, never supplier evidence, a result archive or a delivery rehearsal.
const {archiveBook,security}=require('../../src/server/personal-daily-store');
const day='2026-12-25',compact=day.replaceAll('-','');
const stamp=t=>Date.parse(day+'T'+t+':00+08:00');
const now=stamp('16:00'),receivedAt=stamp('15:12');
const dates=archiveBook(now).dates.slice(-25);
const codes=['600000','600007','600008','600009','600010','600028','600036','600050'];
function fixture(levels=[1,2,3,1,1,2,7,2]){
 const n=levels.length,klines=new Map();
 const rows=levels.map((limitUpCount,i)=>{
  const code=codes[i],name=security(code).name;
  klines.set(code,{code,name,source:'offline-contract',priceBasis:'unadjusted',receivedAt:stamp('15:14'),
   rows:dates.map((date,j)=>({date,open:10,high:j===24?11:10.05,low:9.99,close:j===24?11:10,volume:1e6,pct:j===24?10:0}))});
  return {code,name,src:'em',price:11,pct:10,firstSeal:'095000',limitUpCount,
   mktCap:([29,200,500][i]??100)*1e8,floatCap:26e8,tradeDate:day,sourceTradeDate:day,receivedAt,batchId:3,
   sector:'固态电池',amount:8e8+i*1e7,sealAmount:5e8,breakCount:0,turnover:8,sourceDateStatus:'matched',
   researchEvidence:{tradeDate:day,source:'em',receivedAt},
   factEvidence:{kind:'provider-limit-up-pool-record',source:'em',tradeDate:day,observedAt:receivedAt},
   poolEvidence:{source:'em',tradeDate:compact,requestedDay:compact,receivedAt,
    scope:'eastmoney-limit-up-pool',reportedCount:n,returnedCount:n,uniqueCount:n}};
 });
 const receipt={status:'ready',requestedTradeDate:day,sourceTradeDate:day,receivedAt,batchId:3};
 return {day,ztDay:compact,ztDayProbed:true,ztPool:rows,ztPoolSourceStatus:receipt,ztPoolFetchOk:true,
  ztPoolFetchedAt:receivedAt,breadth:{avg:1.8,upRatio:65},klines,stocks:[]};
}
module.exports={fixture,day,compact,stamp,now,receivedAt,codes};
