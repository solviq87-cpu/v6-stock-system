'use strict';

const {aShareCalendarDate,isAShareCalendarDate}=require('./a-share-calendar');
const {latestQuote}=require('./stock-measurements');

// The caller supplies validated close-only archive rows. Keep their
// coverage separate from current quotes, account valuation, and alerts.
function riskWorkbenchCloseCoverage(rows,now){
  if(!Number.isSafeInteger(now)||now<=0||now>=8e15||!Array.isArray(rows)||!rows.length||rows.length>20)return null;
  const day=rows[0]?.tradeDate;
  if(!isAShareCalendarDate(day)||day>=aShareCalendarDate(now))return null;
  const close=Date.parse(day+'T15:00:00+08:00');
  if(!rows.every(row=>typeof row?.code==='string'&&/^(60|68|00|30)\d{4}$/.test(row.code)&&row.tradeDate===day&&
    row.quoteSource==='tencent'&&row.priceBasis==='unadjusted'&&row.canTrade===false&&row.canNotify===false&&
    Number.isFinite(row.price)&&row.price>0&&Number.isSafeInteger(row.quoteAt)&&row.quoteAt>=close&&row.quoteAt<close+9*3600000&&
    Number.isSafeInteger(row.receivedAt)&&row.receivedAt>=row.quoteAt&&row.receivedAt<=now&&latestQuote([row],row.code,now)===row))return null;
  if(new Set(rows.map(row=>row.code)).size!==rows.length)return null;
  return {source:'tencent',day,sampleCount:rows.length,latestQuoteAt:Math.max(...rows.map(row=>row.quoteAt)),
    latestReceivedAt:Math.max(...rows.map(row=>row.receivedAt)),asOf:now,historicalOnly:true,canTrade:false,canNotify:false};
}

module.exports={riskWorkbenchCloseCoverage};
