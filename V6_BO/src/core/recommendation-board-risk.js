'use strict';
// This is a read-only veto, not a new score, market collector or price source.
const A=require('../../analysis');
const {observedTime}=require('./research-calendar-source');
const {barOwnersMatch}=require('../strategy/kline-bar-validation');
const {quoteUseEligibility}=require('./quote-observation-view');
const {isAShareCalendarDate}=require('./a-share-calendar');
const clockFields=['firstKnownAt','knownAt','availableAt','receivedAt','recordedAt','retrievedAt','revisedAt'];
const sourceFields=['observedAt','sourceTimestamp','quoteAt'];
const tailCache=new WeakMap();
const day=at=>new Date(at+28800000).toISOString().slice(0,10);
const date=value=>{const text=typeof value==='string'?value:Number.isSafeInteger(value)?String(value):'';const d=/^\d{8}$/.test(text)?text.slice(0,4)+'-'+text.slice(4,6)+'-'+text.slice(6):text;return isAShareCalendarDate(d)?d:null;};
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const freeze=value=>{if(value&&typeof value==='object'){for(const item of Object.values(value))freeze(item);Object.freeze(value);}return value;};
function clocks(row,now,closeAt=null){
 const times=[];
 for(const key of [...sourceFields,...clockFields]){
  if(!Object.hasOwn(row,key))continue;
  if(row[key]===null&&['sourceTimestamp','quoteAt'].includes(key))continue;
  const at=observedTime(row[key]);
  if(!Number.isFinite(at)||at>now||closeAt!==null&&clockFields.includes(key)&&key!=='revisedAt'&&at<closeAt)return null;
  times.push(at);
 }
 return times.length?Math.max(...times):null;
}
const invalid=row=>['synthetic','simulated','mock','fixture','retracted','withdrawn','revoked','superseded','sourceConflict','conflict'].some(k=>row[k]===true)||
 ['withdrawn','retracted','revoked','superseded','conflict','simulated','synthetic','mock','fixture'].includes(row.status);
function cachedDaily(row,history,now,{isTradeDay,previousTradeDay}={}){
 const rows=history?.rows;
 const unknown=reason=>({status:'unknown',reason,evidence:null});
 if(!Array.isArray(rows)||!rows.length)return unknown('missing-cached-daily-history');
 if(typeof isTradeDay!=='function'||typeof previousTradeDay!=='function')return unknown('missing-original-trading-calendar');
 const today=day(now),tail=rows.slice(-8);
 let signature;
 try{signature=JSON.stringify([row.code,row.name,today,now>=Date.parse(today+'T15:00:00+08:00'),history.code,history.symbol,history.src,history.source,...sourceFields.map(k=>history[k]),...clockFields.map(k=>history[k]),tail]);}catch{return unknown('invalid-cached-daily-history');}
 const prior=tailCache.get(rows);if(prior?.signature===signature&&(prior.asOf===now||prior.result.status==='observed'&&now>=prior.asOf))return prior.result;
 const inspect=()=>{
  if(!record(history)||invalid(history)||!barOwnersMatch({code:row.code},[history,...tail]))return unknown('conflicting-cached-history-identity-or-state');
  const declared=[...sourceFields,...clockFields].some(k=>Object.hasOwn(history,k)&&!(history[k]===null&&['sourceTimestamp','quoteAt'].includes(k)));
  const received=clocks(history,now);
  if(declared&&received===null)return unknown('invalid-cached-history-availability');
  const usable=[];let previous=null;
  for(const bar of tail){
   if(!record(bar)||!date(bar.date))return unknown('invalid-cached-history-date');
   const d=date(bar.date);
   if(previous&&d<=previous)return unknown('unordered-or-duplicate-cached-history');previous=d;
   if(d>today)return unknown('future-cached-history-date');
   const final=['complete','closed','isClosed','final'];
   const unfinished=final.some(k=>Object.hasOwn(bar,k)&&bar[k]!==true);
   // The current unfinished bar cannot erase yesterday's completed four-board run.
   if(d===today&&(now<Date.parse(d+'T15:00:00+08:00')||unfinished||!final.some(k=>bar[k]===true)))continue;
   if(unfinished||invalid(bar)||bar.suspended===true||bar.corporateAction===true)return unknown('incomplete-or-invalid-completed-bar');
   let open;
   try{open=isTradeDay(new Date(d+'T12:00:00+08:00'));}catch{return unknown('calendar-unavailable');}
   if(open!==true)return unknown('non-session-cached-bar');
   if(!['open','high','low','close','pct'].every(k=>typeof bar[k]==='number'&&Number.isFinite(bar[k]))||
      ['open','high','low','close'].some(k=>bar[k]<=0)||bar.high<Math.max(bar.open,bar.close,bar.low)||bar.low>Math.min(bar.open,bar.close))return unknown('invalid-cached-bar-values');
   const known=clocks(bar,now,Date.parse(d+'T15:00:00+08:00'));
   if([...sourceFields,...clockFields].some(k=>Object.hasOwn(bar,k)&&!(bar[k]===null&&['sourceTimestamp','quoteAt'].includes(k)))&&known===null)return unknown('invalid-completed-bar-availability');
   usable.push({bar,date:d,known});
  }
  if(!usable.length)return unknown('missing-completed-session');
  let expected;
  try{expected=usable.at(-1).date===today?today:previousTradeDay(new Date(today+'T12:00:00+08:00'));}catch{return unknown('calendar-unavailable');}
  if(!expected||usable.at(-1).date!==expected)return unknown('stale-cached-completed-session');
  // Check the bounded tail's exchange-session adjacency, not natural-day distance.
  for(let i=usable.length-1;i>0;i--){
   let preceding;try{preceding=previousTradeDay(new Date(usable[i].date+'T12:00:00+08:00'));}catch{return unknown('calendar-unavailable');}
   if(preceding!==usable[i-1].date)return unknown('missing-cached-trading-session');
  }
  const count=A.limitUpStreak(usable.map(x=>x.bar),usable.length-1,row.code,row.name,.5,0);
  return {status:'observed',reason:null,evidence:{basis:'original-cached-daily-streak',source:typeof (history.src??history.source)==='string'?history.src??history.source:null,
   tradeDate:usable.at(-1).date,consecutiveLimitUps:count,atLeast:count===usable.length,
   sourceObservedAt:null,knownAt:Math.max(received||0,...usable.map(x=>x.known||0))||null,
   receiptStatus:received===null?'legacy-clock-unverified':'explicit-clock-observed',originalDates:usable.map(x=>x.date)}};
 };
 const result=freeze(inspect());tailCache.set(rows,{signature,asOf:now,result});return result;
}
function assessRecommendationBoardRisk(row,{history,now=Date.now(),isTradeDay,previousTradeDay}={}){
 const code=typeof row?.code==='string'?row.code:null,evidence=[],missing=[];
 if(!record(row)||!/^\d{6}$/.test(code||'')||!Number.isFinite(observedTime(now)))return freeze({schemaVersion:1,code,status:'unknown',blocked:false,maximumKnownConsecutive:null,reviewedAt:null,evidence:[],missing:['invalid-security-or-review-clock'],sourceAuthenticityCertified:false,canTrade:false});
 const daily=cachedDaily(row,history,now,{isTradeDay,previousTradeDay});
 if(daily.evidence)evidence.push(daily.evidence);else missing.push(daily.reason);
 // Only the established consecutive-board field on this exact eligible original
 // quote is accepted. lb, scores and N-days/M-boards are not equivalent evidence.
 if(Object.hasOwn(row,'limitUpCount')){
  const n=row.limitUpCount,use=quoteUseEligibility(row,now);
  if(Number.isSafeInteger(n)&&n>=0&&row.streakCont!==false&&use.canNotify===true)evidence.push({basis:'same-original-quote-limitUpCount',source:use.quoteSource,tradeDate:use.tradeDate,consecutiveLimitUps:n,atLeast:false,sourceObservedAt:use.quoteAt,knownAt:use.receivedAt});
  else missing.push('unverified-original-quote-board-count');
 }
 const frozen=row.boardRiskEvidence;
 if(record(frozen)&&frozen.schemaVersion===1&&frozen.code===code&&Number.isSafeInteger(frozen.reviewedAt)&&frozen.reviewedAt<=now&&Array.isArray(frozen.evidence)){
  const latest=daily.evidence?.tradeDate;
  for(const item of frozen.evidence){
   if(!record(item)||!['original-cached-daily-streak','same-original-quote-limitUpCount'].includes(item.basis)||!date(item.tradeDate)||item.tradeDate>day(now)||
      !Number.isSafeInteger(item.consecutiveLimitUps)||item.consecutiveLimitUps<0||item.knownAt!==null&&(!Number.isFinite(observedTime(item.knownAt))||item.knownAt>now)||
      item.sourceObservedAt!==null&&(!Number.isFinite(observedTime(item.sourceObservedAt))||item.sourceObservedAt>now))continue;
   // A genuinely later completed close can confirm a break; a lower simultaneous
   // source or an unfinished current bar cannot erase an already-known veto.
   if(latest&&latest>item.tradeDate)continue;
   const closeAt=Date.parse(item.tradeDate+'T15:00:00+08:00');
   if(latest===item.tradeDate&&Number.isSafeInteger(item.sourceObservedAt)&&item.sourceObservedAt<closeAt&&
      Number.isSafeInteger(daily.evidence.knownAt)&&daily.evidence.knownAt>=closeAt)continue;
   if(!evidence.some(e=>JSON.stringify(e)===JSON.stringify(item)))evidence.push({...item});
  }
 }
 const maximum=evidence.length?Math.max(...evidence.map(e=>e.consecutiveLimitUps)):null,blocked=maximum!==null&&maximum>=4;
 return freeze({schemaVersion:1,code,status:blocked?'blocked':maximum===null?'unknown':'observed-below-exclusion',blocked,maximumKnownConsecutive:maximum,
  reviewedAt:now,evidence,missing:[...new Set(missing)],sourceAuthenticityCertified:false,canTrade:false});
}
module.exports={assessRecommendationBoardRisk};
