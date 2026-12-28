'use strict';
// The original score compares reported turnover amounts. Direction of share
// volume is a separate observation with no points, training or trading rights.
const {aShareCalendarDate,isAShareCalendarDate}=require('./a-share-calendar');
const {dailySecurityIdentity,dailyEvidenceAvailable,dailyKlineResearchEvidenceValid,createSettledDailyResearchFilter}=require('./kline-source-continuity');
const {dailyMeasureFields,quoteMeasureFields}=require('./quote-observation-view');
const {reportedAmountRows}=require('./kline-score-rows');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const {evidenceTimestamp}=require('./research-evidence-timing');
const clock=value=>Number.isSafeInteger(value)&&value>0&&value<8e15;
function available(row,cutoff){
 if(!row||typeof row!=='object'||Array.isArray(row)||!dailyEvidenceAvailable(row,cutoff)||
    row.stale===true||row.partial===true||row.suspended===true||row.halt===true)return false;
 for(const key of ['revisedAt','capturedAt','observedAt','receivedAt','publishedAt']){
  if(row[key]==null)continue;
  const at=evidenceTimestamp(row[key]);
  if(!clock(at)||at>cutoff)return false;
 }
 return true;
}
function preceding(rows,day,previousTradeDay){
 if(typeof previousTradeDay!=='function')return false;
 try{
  for(let i=rows.length-1;i>=0;i--){
   const expected=previousTradeDay(new Date(day+'T12:00:00+08:00'));
   if(!isAShareCalendarDate(expected)||expected>=day||rows[i].date!==expected)return false;
   day=expected;
  }
  return true;
 }catch{return false;}
}
function preBreakoutVolume({stock,rows,meta,now,previousTradeDay}){
 const code=stock?.code;
 const empty=(reason,amount={volToday:null,vol5:null,volRatio:null})=>({...amount,
  contraction:{code,status:'unavailable',reason,contracted:null,researchOnly:true}});
 if(!clock(now)||!Array.isArray(rows)||!/^\d{6}$/.test(code)||!meta)return empty('missing-receipt');
 const day=aShareCalendarDate(now),snapshot=meta.snapshot;
 if(!snapshot||meta.cacheLayer!=null&&!['memory','disk','source','partial-source'].includes(meta.cacheLayer)||
    !available(snapshot,now)||dailySecurityIdentity(snapshot,code,rows)==='conflict'||
    rows.some(x=>x?.code!=null&&x.code!==code||x?.symbol!=null&&x.symbol!==code||x?.date>day))
  return empty('history-conflict');
 // Ignore today's partial bar. A prior-day cache already ends at the
 // latest complete session, so its final bar stays in both denominators.
 const prior=rows.at(-1)?.date===day?rows.slice(0,-1):rows;
 const cutoff=snapshot.receivedAt??now;
 const five=reportedAmountRows(prior.slice(-5),snapshot,5);
 const reported=row=>!quoteMeasureFields(row).amountStatus&&!row.fieldIssues?.f6&&
  Number.isFinite(row.amount)&&row.amount>=0;
 const volToday=reported(stock)?stock.amount:null;
 const vol5=clock(cutoff)&&!quoteMeasureFields(snapshot).amountStatus&&five.length===5&&
  (!previousTradeDay||preceding(five,day,previousTradeDay))&&
  five.every(r=>available(r,cutoff)&&!marketEvidenceAdverse(r,{historical:true})&&reported(r))
   ?five.reduce((total,r)=>total+r.amount,0)/5:null;
 const ratio=vol5>0&&volToday>0?volToday/vol5:null;
 const amount={volToday,vol5,volRatio:Number.isFinite(ratio)?+ratio.toFixed(2):null};
 const bars=prior.slice(-20);
 if(bars.length!==20||!clock(snapshot.receivedAt)||!['em','tx','ths'].includes(snapshot.src)||
    dailySecurityIdentity(snapshot,code,bars)!=='matched')return empty('missing-receipt',amount);
 if(!preceding(bars,day,previousTradeDay))return empty('session-gap',amount);
 if(!dailyKlineResearchEvidenceValid(snapshot,{rows:bars,observedAt:cutoff,now})||
    createSettledDailyResearchFilter(now)({...snapshot,rows:bars}).length!==20||
    quoteMeasureFields(snapshot).volumeStatus||snapshot.volumeUnitConflict===true||
    snapshot.volumeMethod!=null&&snapshot.volumeMethod!=='reported')
   return empty('history-conflict',amount);
 let prior15Shares=0,recent5Shares=0;
 for(const [index,bar] of bars.entries()){
  const m=dailyMeasureFields(bar,snapshot);
  if(!available(bar,cutoff)||marketEvidenceAdverse(bar,{historical:true})||
     bar.src!=null&&bar.src!==snapshot.src||bar.volumeMethod!=null&&bar.volumeMethod!=='reported'||bar.fieldIssues?.f5||bar.tradeDate!=null&&bar.tradeDate!==bar.date||
     m.volumeStatus!=='reported'||!Number.isSafeInteger(m.volumeShares)||m.volumeShares<=0)
    return empty('volume-unavailable',amount);
  if(index<15)prior15Shares+=m.volumeShares;
  else recent5Shares+=m.volumeShares;
 }
 if(!Number.isSafeInteger(prior15Shares)||!Number.isSafeInteger(recent5Shares*3))return empty('volume-unavailable',amount);
 return {...amount,contraction:{code,status:'observed',source:snapshot.src,receivedAt:cutoff,
  start:bars[0].date,recentStart:bars[15].date,end:bars.at(-1).date,prior15Shares,recent5Shares,
  contracted:recent5Shares*3<prior15Shares,researchOnly:true}};
}
module.exports={preBreakoutVolume};
