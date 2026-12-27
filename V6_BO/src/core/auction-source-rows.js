'use strict';
const {publicationQuote}=require('./quote-observation-view');
const {barOwnersMatch}=require('../strategy/kline-bar-validation');
const {isJunkName}=require('../../analysis');
const positive=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const adverse=['sourceConflict','quoteSourceConflict','conflict','retracted','withdrawn','revoked','invalidated','superseded','expired','simulated','synthetic','mock','fixture','imported'];

function sameEquity(row){
 return row.listingIdentityUnknown!==true&&
  (row.eastmoneyMarketId==null||row.eastmoneyMarketId===(row.code.startsWith('6')?1:0))&&
  barOwnersMatch({code:row.code,feed:{source:row.quoteSource}},[row]);
}
function capitalFields(row){
 const amount=key=>positive(row?.[key])&&(row[key+'Unit']==null||row[key+'Unit']==='CNY')&&
  (row[key+'Conflict']==null||row[key+'Conflict']===false)?row[key]:null;
 const floatCap=amount('floatCap'),mktcap=amount('mktcap');
 if(floatCap!==null&&mktcap!==null&&floatCap>mktcap)return {floatCap:null,mktcap:null};
 return {floatCap,mktcap};
}
function usableQuote(row,day,now){
 return row&&['eastmoney','tencent'].includes(row.quoteSource)&&!row.listingSupplement&&
  (row.day==null||row.day===day)&&
  (row.sourceAt==null||Number.isSafeInteger(row.sourceAt)&&row.quoteAt<=row.sourceAt&&row.sourceAt<=row.receivedAt)&&
  (row.knownAt==null||Number.isSafeInteger(row.knownAt)&&row.receivedAt<=row.knownAt&&row.knownAt<=now)&&
  sameEquity(row)&&publicationQuote(row,day,now);
}
// The opening field and accumulated turnover describe the auction only in the
// interval after matching and before continuous trading on this exchange day.
function auctionSourceRows(rows,phase,now,tape){
 const day=new Date(now+28800000).toISOString().slice(0,10),cutoff=Date.parse(day+'T09:25:00+08:00');
 const byCode=new Map(),duplicates=new Set();
 for(const row of rows){
  if(!row||typeof row.code!=='string'||!/^\d{6}$/.test(row.code))continue;
  if(byCode.has(row.code))duplicates.add(row.code);
  else byCode.set(row.code,row);
 }
 if(phase===3&&now>=cutoff&&now<cutoff+300000){
  return [...byCode.values()].filter(row=>{
   if(duplicates.has(row.code)||
      row.suspended===true||row.halt===true||[row.simulated,row.synthetic,row.mock,row.fixture,row.imported].includes(true)||
      [row.mode,row.quoteMode].some(value=>/mock|fixture|synthetic|simulat|histor|import/i.test(value))||
      !positive(row.open)||row.price!==row.open||!positive(row.preClose)||!positive(row.amount)||!positive(row.volume))return false;
   // A verified opening field is fixed until continuous trading starts.
   // Use the shared publication gate for the supplier's original clocks.
   // Preserve instant expiry and all denials on the projected row.
   return row.quoteAt>=cutoff&&usableQuote(row,day,now);
  }).map(row=>({...row,...capitalFields(row),auctionEvidenceKind:'provider-opening-field-before-continuous'}));
 }
 if(![1,2].includes(phase)||!tape||tape.day!==day||now<cutoff-600000||now>=cutoff)return [];
 const start=phase===2?cutoff-300000:cutoff-600000;
 if(!Array.isArray(tape.indicativeObserved))return [];
 return tape.indicativeObserved.filter(r=>r&&r.day===day&&typeof r.code==='string'&&/^(?:00|30|60|68)\d{4}$/.test(r.code)&&
  (r.symbol==null||r.symbol===r.code)&&sameEquity(r)&&!duplicates.has(r.code)&&['东方财富竞价分时','腾讯竞价分时'].includes(r.source)&&
  (r.source!=='腾讯竞价分时'||Number.isSafeInteger(r.preCloseQuoteAt)&&r.preCloseQuoteAt>=Date.parse(day+'T00:00:00+08:00')&&r.preCloseQuoteAt<=r.receivedAt)&&
  !adverse.some(k=>Object.hasOwn(r,k)&&r[k]!==false)&&!adverse.some(k=>r[k+'At']!=null)&&
  [r.quoteAt,r.receivedAt,r.knownAt].every(Number.isSafeInteger)&&r.quoteAt>=start&&r.quoteAt<=r.receivedAt&&r.receivedAt<=r.knownAt&&r.knownAt<=now&&
  now-r.quoteAt<=120000&&positive(r.price)&&positive(r.preClose)&&Number.isFinite(r.openPct)&&
  r.openPct===Math.round((r.price/r.preClose-1)*10000)/100).map(r=>{
   // Keep the dated tape observation even if the independent base quote is
   // missing, incompatible or was unavailable at this scan. Never re-date it.
   const row=byCode.get(r.code);
   const meta=row?.preClose===r.preClose&&usableQuote(row,day,now)?row:null;
   // The minute tape may carry yesterday's watch-list name. Preserve a
   // risk label from either admissible source for the existing ST/delist gate.
   const name=isJunkName(r.name)||!isJunkName(meta?.name)?r.name:meta.name;
   return {code:r.code,name,price:r.price,preClose:r.preClose,open:null,pct:r.openPct,volume:null,amount:null,
    turnover:null,sector:meta?.sector||null,...capitalFields(isJunkName(name)?null:meta),listedDate:meta?.listedDate??null,
    ...(r.source==='腾讯竞价分时'?{preCloseQuoteAt:r.preCloseQuoteAt}:{}),
    quoteSource:r.source==='腾讯竞价分时'?'tencent-auction':'eastmoney-auction',quoteAt:r.quoteAt,receivedAt:r.receivedAt,canNotify:false,canTrade:false,
    auctionEvidenceKind:'indicative-reference'};
  });
}
module.exports={auctionSourceRows};
