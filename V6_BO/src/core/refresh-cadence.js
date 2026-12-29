'use strict';
// Single source of truth for refresh cadence (batch40 #12/#13).
//
// Three different clocks must not be conflated:
//  1. producerMs      - how often the scheduled producer actually runs/pulls.
//  2. sourceCadenceMs - market-source-cadence cooldown: supplier re-collection
//                       for that source key is reused inside this window even
//                       if a producer tick fires sooner.
//  3. panelBudgetMs   - browser-triggered recollection budget
//                       (panel-refresh-policy). Exceeding it degrades to the
//                       server cache; it is NOT a producer/pull countdown.
//
// UI countdowns may only be derived from a real producer/pull timestamp
// (see countdownState); a page read must never fabricate one. A ten-minute
// base cycle is not a freshness grant for any individual quote.
const REFRESH_LAYERS=Object.freeze({
 // 重点层 5s: market-tick signal scan incl. batch snapshot of watched codes.
 focus:Object.freeze({producerMs:5000,maxGapMs:10000,producer:'market-tick'}),
 // 板块层: the sectorsZT producer ticks every 10s (limit pools), while
 // sector-flow / CLS sources only re-collect every 60s. The often-quoted
 // "板块 60s" is the sector-flow source cadence, not the whole board tick.
 sectorFlow:Object.freeze({producerMs:10000,producer:'sectorsZT',sourceCadenceMs:60000}),
 limitPool:Object.freeze({producerMs:10000,producer:'sectorsZT',sourceCadenceMs:10000}),
 // 全市场基础层每十分钟一轮，实时用途仍须逐笔复查。
 allMarket:Object.freeze({producerMs:600000,producer:'allStocks'}),
 global:Object.freeze({producerMs:60000,producer:'global'}),
});
// market-source-cadence cooldown per source key, as passed by server.js.
const SOURCE_CADENCE_MS=Object.freeze({
 'industry-flow':REFRESH_LAYERS.sectorFlow.sourceCadenceMs,
 'concept-flow':REFRESH_LAYERS.sectorFlow.sourceCadenceMs,
 'cls-review-pool':REFRESH_LAYERS.sectorFlow.sourceCadenceMs,
 'limit-up-clock':REFRESH_LAYERS.limitPool.sourceCadenceMs,
 'limit-down-count':REFRESH_LAYERS.limitPool.sourceCadenceMs,
});
// Browser-triggered recollection budgets.
const PANEL_INTERVALS=Object.freeze({
 allStocks:REFRESH_LAYERS.allMarket.producerMs,
 global:REFRESH_LAYERS.global.producerMs,
 sectorsZT:REFRESH_LAYERS.sectorFlow.sourceCadenceMs,
 auction:60000,pre:120000,review:300000,nextplan:300000,myrules:360000,
 news:120000,pool:300000,bigmoney:60000,abmove:60000,strategycards:15000,
});
// Explicit account actions keep their prior authorization path and are not
// panel-budgeted; they must be named here, never silently unlimited.
const PANEL_UNBUDGETED=Object.freeze(['paper','holdings']);
// Countdown for one layer from real pull evidence only. Without a real
// lastStartedAt the state is unknown with null remaining time: callers must
// show "unknown", not a fabricated ticking countdown.
function countdownState(layer,{lastStartedAt=null,lastFinishedAt=null,lastOk=null,now=Date.now()}={}){
 const spec=REFRESH_LAYERS[layer];
 if(!spec)return {layer,status:'unknown-layer',producerMs:null,lastStartedAt:null,lastFinishedAt:null,lastOk:null,ageMs:null,nextDueAt:null,remainingMs:null,overdue:false};
 const started=Number.isSafeInteger(lastStartedAt)&&lastStartedAt>0?lastStartedAt:null;
 const finished=Number.isSafeInteger(lastFinishedAt)&&lastFinishedAt>0?lastFinishedAt:null;
 const at=Number.isSafeInteger(now)&&now>0?now:null;
 if(started===null||at===null||at<started)
  return {layer,status:'unknown',producerMs:spec.producerMs,lastStartedAt:started,lastFinishedAt:finished,lastOk:lastOk===true?true:lastOk===false?false:null,ageMs:null,nextDueAt:null,remainingMs:null,overdue:false};
 const nextDueAt=started+spec.producerMs;
 return {layer,status:at>=nextDueAt?'due':'waiting',producerMs:spec.producerMs,lastStartedAt:started,
  lastFinishedAt:finished,lastOk:lastOk===true?true:lastOk===false?false:null,
  ageMs:at-started,nextDueAt,remainingMs:Math.max(0,nextDueAt-at),overdue:at>nextDueAt};
}
// Use Shanghai wall-clock buckets to avoid drifting past a session open.
// The caller must pass the exchange calendar verdict independently.
function baseCollectionSlot(at,openDay){
 if(openDay!==true||!Number.isSafeInteger(at)||at<=0||at>8e15)return null;
 const window=require('./market-snapshot-quote-time').chinaMarketWindowHint(at);
 if(!window.continuousTradingWindowHint)return null;
 const period=REFRESH_LAYERS.allMarket.producerMs;
 return at-at%period;
}
function nextBaseDelay(at){
 const period=REFRESH_LAYERS.allMarket.producerMs;
 return period-at%period;
}
// With no fresh timed receipt, keep the original start-to-start cadence.
// A slower response followed by a fast one can otherwise re-read the same
// provider in less than one period. Space the next request, never the result.
function scheduleFocus(run,period,{now=()=>performance.now(),later=setTimeout}={}){
 let due=now()+period;
 async function dispatch(){
  const start=now();
  if(start<due)return later(dispatch,Math.ceil(due-start));
  due=start+period;
  let active=true;
  const noteReceipt=(ageMs,primaryAgeMs,reserveMs)=>{
   if(!active||!Number.isSafeInteger(ageMs)||ageMs<0)return;
   const at=now(),arrival=at-ageMs;
   if(arrival<=start)return;
   // Bound any deferral. A blocked/overdue callback still resumes at once
   // on settlement, without overlapping or queueing missed ticks.
   const limit=REFRESH_LAYERS.focus.maxGapMs;
   let latest=start+limit;
   if(Number.isSafeInteger(primaryAgeMs)&&primaryAgeMs>ageMs&&
      Number.isSafeInteger(reserveMs)&&reserveMs>0&&reserveMs<=limit-period){
    const first=at-primaryAgeMs;
    if(first>=start)latest=Math.min(latest,first+limit-reserveMs);
   }
   due=Math.max(due,Math.min(arrival+period,latest));
  };
  try{await run(noteReceipt);}
  catch{/* The enclosing scheduled trace records the failed callback. */}
  finally{active=false;later(dispatch,Math.max(1,Math.ceil(due-now())));}
 }
 return later(dispatch,period);
}
module.exports={scheduleFocus,nextBaseDelay,baseCollectionSlot,REFRESH_LAYERS,SOURCE_CADENCE_MS,PANEL_INTERVALS,PANEL_UNBUDGETED,countdownState};
