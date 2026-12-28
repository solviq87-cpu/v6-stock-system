'use strict';

const {aShareCalendarDate,MAX_MARKET_INSTANT}=require('./a-share-calendar');
const {normalizeDay}=require('./limit-reason-evidence');
const validTime=at=>Number.isSafeInteger(at)&&at>0&&at<=MAX_MARKET_INSTANT;

function parseThsRealhead(text,code,receivedAt){
 const wire=/^\s*quotebridge_v6_realhead_hs_(\d{6})_last\(([\s\S]*)\);?\s*$/.exec(text);
 if(!wire||wire[1]!==code)return null;
 const items=JSON.parse(wire[2])?.items;
 if(!items||typeof items!=='object'||Array.isArray(items))return null;
 const clock=/^(\d{4}-\d{2}-\d{2}) ([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(items.updateTime||'');
 const day=clock&&normalizeDay(clock[1]);
 const at=day?Date.parse(day+'T'+clock[2]+':'+clock[3]+':'+(clock[4]||'00')+'+08:00'):null;
 const matched=validTime(at)&&validTime(receivedAt)&&at<=receivedAt;
 // A minute timestamp identifies the minute, not its first second.
 return {items,providerUpdatedAt:matched?at:null,providerTradeDate:matched?day:null,
  providerTimePrecision:matched?(clock[4]===undefined?'minute':'second'):null};
}

function thsSnapshotThrough(row){
 return row.providerUpdatedAt+(row.providerTimePrecision==='minute'?59999:999);
}
function currentThsSnapshot(row,now=Date.now()){
 const at=row?.providerUpdatedAt;
 const precision=row?.providerTimePrecision;
 return validTime(at)&&validTime(now)&&validTime(row.retrievedAt)&&at<=row.retrievedAt&&row.retrievedAt<=now&&
  (precision===undefined||precision==='minute'&&at%60000===0||precision==='second'&&at%1000===0)&&
  now-at<=180000&&aShareCalendarDate(at)===aShareCalendarDate(now)&&row.providerTradeDate===aShareCalendarDate(at);
}

function validActiveObservation(row,code,at){
 return row?.code===code&&row.source==='ths'&&row.upstream==='ths'&&
  row.fundsMethod==='vendor-active-order-estimate'&&row.sourceTimestamp===null&&
  Number.isFinite(row.netAmt)&&Number.isFinite(row.activePct)&&Math.abs(row.activePct)<=100&&
  currentThsSnapshot(row,at);
}
function sameActiveObservation(original,current,at){
 return !!original&&validActiveObservation(current,original.code,at)&&
  ['retrievedAt','providerUpdatedAt','providerTradeDate','providerTimePrecision','netAmt','activePct']
   .every(k=>current[k]===original[k]);
}
module.exports={parseThsRealhead,thsSnapshotThrough,currentThsSnapshot,validActiveObservation,sameActiveObservation};
