'use strict';
// Synthetic test data only. The real auction selector supplies the phase label.
// Quoted prices are separate inputs from the gap against which we check them.
const {auctionSourceRows}=require('../src/core/auction-source-rows');
const assert=require('node:assert/strict');
const DAY='2026-12-25',NEXT='2026-12-28'; // Friday to the next exchange session.
const stamp=(d,t)=>Date.parse(d+'T'+t+'+08:00');
function opening(price,day=NEXT){
 const quoteAt=stamp(day,'09:25:20'),receivedAt=stamp(day,'09:25:25');
 const rows=auctionSourceRows([{code:'600001',tradeDate:day,quoteSource:'eastmoney',quoteAt,receivedAt,
  preClose:10,price,open:price,volume:10000,amount:10000*price}],3,receivedAt);
 assert.equal(rows.length,1);
 return rows[0];
}
function auction(price,pct,extra={}){
 const t=stamp(NEXT,'09:25:30');
 return {code:'600001',phase:'auction-0925',tradeDate:NEXT,asOf:t,knownAt:t,
  prevClose:10,openGapPct:pct,openGapUnit:'percent',auctionEvidence:opening(price),...extra};
}
function continuous(day,code,preClose,open,price,extra={}){
 const t=stamp(day,'09:45:00');
 return {code,quoteSource:'tencent',tradeDate:day,preClose,open,price,
  volume:40000,quoteAt:t-2000,receivedAt:t-1000,knownAt:t,...extra};
}
function post(previous){
 const t=stamp(NEXT,'09:45:00');
 return {code:'600001',tradeDate:NEXT,asOf:t,phase:'post-open',prevClose:10,openPrice:9.45,
  knownAt:t,openGapPct:-5.5,openGapUnit:'percent',previous,
  postOpenEvidence:continuous(NEXT,'600001',10,9.45,9.25)};
}
module.exports={DAY,NEXT,stamp,opening,auction,continuous,post};
