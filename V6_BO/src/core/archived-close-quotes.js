'use strict';
const {readBoundedJson}=require('./bounded-evidence-json');
const {latestQuote}=require('./stock-measurements');
const {closeDisplayDay}=require('./closing-card-snapshot');
const {aShareCalendarDate,isAShareCalendarDate}=require('./a-share-calendar');

// This optional source is for closed-session detail views only. Never update
// a live quote, a strategy input, or an order book from a delayed receipt.
function archivedCloseQuotes(file,session,previousDay,now=Date.now()){
  if(!file||session?.trading!==false||typeof session.openDay!=='boolean'||
     !Number.isInteger(session.minute)||session.day!==aShareCalendarDate(now).replaceAll('-',''))return [];
  try{
    const day=closeDisplayDay(session,previousDay);
    if(!isAShareCalendarDate(day)||day>=aShareCalendarDate(now))return [];
    const rows=readBoundedJson(file,{maxBytes:128*1024,rejectPublic:true,localOnly:true,requireMode600:true});
    if(!Array.isArray(rows)||rows.length>20||new Set(rows.map(r=>r.code)).size!==rows.length)return [];
    const close=Date.parse(day+'T15:00:00+08:00');
    return rows.every(r=>typeof r.code==='string'&&/^(60|68|00|30)\d{4}$/.test(r.code)&&
      r.canTrade===false&&r.canNotify===false&&r.quoteSource==='tencent'&&r.priceBasis==='unadjusted'&&
      r.tradeDate===day&&r.quoteAt>=close&&r.quoteAt<close+9*3600000&&
      Number.isSafeInteger(r.receivedAt)&&r.receivedAt>=r.quoteAt&&r.receivedAt<=now&&
      latestQuote([r],r.code,now)===r) ? rows : [];
  }catch{return [];}
}
module.exports={archivedCloseQuotes};
