'use strict';
// One dated denominator for all daily producers. Only the replayed roster
// defines membership. A count, a cached flag or a copied roster cannot.
// Coverage confers no strategy, delivery, learning or provider permissions.
const {verifiedBoardCoverage}=require('./ranked-roster');
const {knownOnMarketDay,isAShareCalendarDate}=require('../core/a-share-calendar');
const {tradeDay,nextDay}=require('../core/settled-calendar');
const {dailySecurityIdentity,dailyProviderRowsValid,dailyKlineMetadataValid,
 dailyKlineResearchEvidenceValid}=require('../core/kline-source-continuity');
const {levelWindow}=require('../core/decision-market-input');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {barOwnersMatch}=require('../strategy/kline-bar-validation');
const {historicalInput}=require('../server/personal-risk');
const {closeAt}=require('../server/personal-daily-store');

function snapshotMatchesLast(k,last){
 if(last.name!=null&&last.name!==k.name)return false;
 for(const [field,value] of Object.entries({price:last.close,close:last.close,pct:last.pct,pctChange:last.pct,
  open:last.open,high:last.high,low:last.low,volume:last.volume})){
  if(k[field]!=null&&k[field]!==value||last[field]!=null&&last[field]!==value)return false;
 }
 return true;
}
function original(row,day,source,unit){
 return !historicalInput(row)&&!marketEvidenceAdverse(row,{historical:true})&&
  (row.kind==null||row.kind==='provider')&&
  [row.tradeDate,row.day,row.date].every(value=>value==null||value===day)&&
  [row.src,row.source].every(value=>value==null||value===source)&&
  (row.volumeUnit==null||row.volumeUnit===unit)&&(row.amountUnit==null||row.amountUnit==='CNY');
}
function covered(k,code,roster,now,next){
 const {day}=roster,listed=roster.listedDates.get(code);
 if(!k||k.code!==code||!k.name||k.name!==roster.names.get(code)||!isAShareCalendarDate(listed))return false;
 const {rows,receivedAt,sourceAt,volumeUnit}=k,source=k.source??k.src;
 if(typeof source!=='string'||!source.trim()||/^(?:mock|synthetic|fixture|simulated|unknown)$/i.test(source.trim())||
    !original(k,day,source,volumeUnit)||!knownOnMarketDay(receivedAt,day,now)||
    !knownOnMarketDay(sourceAt,day,receivedAt)||sourceAt<closeAt(day)||
    k.sourceTimestamp!=null&&k.sourceTimestamp!==sourceAt||
    volumeUnit!=='shares'&&!(volumeUnit==='lots'&&k.sharesPerLot===100)||
    dailySecurityIdentity(k,code)!=='matched'||!barOwnersMatch(k,rows)||
    !dailyProviderRowsValid(rows,receivedAt)||rows[0].date<listed||
    !dailyKlineMetadataValid(k)||!dailyKlineResearchEvidenceValid(k,{observedAt:receivedAt,now}))return false;
 const last=rows.at(-1);
 if(last.date!==day||!Number.isFinite(last.pct)||last.volume<=0||!snapshotMatchesLast(k,last))return false;
 const window=levelWindow([k,...rows],code,receivedAt,now);
 if(!window||window.validUntil<=now)return false;
 return rows.every((r,i)=>{
  if(!Number.isSafeInteger(r.volume)||!original(r,r.date,source,volumeUnit)||
     i&&next(rows[i-1].date)!==r.date)return false;
  const at=r.sourceAt??r.sourceTimestamp;
  return at==null||knownOnMarketDay(at,r.date,sourceAt)&&at>=closeAt(r.date)&&
   (r.sourceTimestamp==null||r.sourceTimestamp===at)&&(r.receivedAt==null||at<=r.receivedAt);
 });
}
function dailyCoverage(S,now){
 try{
  const {day,klines}=S,roster=S.dailyRoster??S.roster;
  if(!knownOnMarketDay(now,day,now)||!tradeDay(day)||historicalInput(S)||marketEvidenceAdverse(S)||
    roster?.day!==day||!verifiedBoardCoverage(roster,now)||!(klines instanceof Map)||!klines.size||
    klines.size!==roster.codes.size||klines.size!==roster.names.size||klines.size!==roster.listedDates.size)return false;
  const following=new Map();
  function next(date){
   if(!following.has(date))following.set(date,nextDay(date));
   return following.get(date);
  }
  let basis;
  for(const code of roster.codes){
   const k=klines.get(code),declared=k?.priceBasis??k?.adjust??k?.adjustment;
   if(basis==null)basis=declared;
   if(!['unadjusted','qfq'].includes(basis)||declared!==basis||!covered(k,code,roster,now,next))return false;
  }
  return true;
 }catch{return false;}
}
module.exports={dailyCoverage,snapshotMatchesLast};
