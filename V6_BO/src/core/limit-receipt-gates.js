'use strict';
// Shared evidence contract for limit maps and the fourteen-condition consumer.
const stamp=v=>Number.isSafeInteger(v)&&v>0&&v<8e15;
function day(value){
 if(typeof value!=='string')return null;
 const d=/^\d{8}$/.test(value)?value.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'):value;
 return /^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d?d:null;
}
const chinaDay=at=>stamp(at)?new Date(at+28800000).toISOString().slice(0,10):null;
function bounds(date,now){return day(date)===date&&stamp(now)&&date<=chinaDay(now);}
// Observation-only output does not excuse artificial or conflicting inputs.
const rejected=row=>!!row&&(
 ['simulated','synthetic','fixture','mock','imported','readOnlyBackup','sourceConflict','conflict'].some(k=>row[k]===true)||
 row.evidenceStatus==='conflict'||row.quoteStatus==='conflict'||
 [row.quoteSource,row.source,row.quoteMode,row.mode].some(v=>typeof v==='string'&&/simulat|synthetic|fixture|mock|replay|backtest|demo|import|readOnlyBackup|(?:^|[-_.:/\s])test(?:$|[-_.:/\s])/i.test(v))
);
const closeTime=date=>Date.parse(date+'T15:00:00+08:00');
function retainedPoolRow(row,date,now){
 const f=row?.factEvidence;
 return bounds(date,now)&&!rejected(row)&&!rejected(f)&&row?.src==='em'&&row.sourceDateStatus==='matched'&&day(row.sourceTradeDate)===date&&
  day(row.tradeDate)===date&&f?.kind==='provider-limit-up-pool-record'&&f.source==='em'&&day(f.tradeDate)===date&&
  stamp(row.receivedAt)&&row.receivedAt<=now&&chinaDay(row.receivedAt)>=date&&f.observedAt===row.receivedAt;
}
function usableBoardReceipt(value,cutoff){
 const {dailyEvidenceAvailable}=require('./kline-source-continuity');
 return [value,value?.factEvidence,value?.quality,value?.feed].every((x,i)=>i&&x==null||
   dailyEvidenceAvailable(x,cutoff)&&!rejected(x)&&
   (x.receivedAt==null||stamp(x.receivedAt)&&x.receivedAt<=cutoff));
}
module.exports={stamp,day,chinaDay,bounds,rejected,closeTime,retainedPoolRow,usableBoardReceipt};
