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
// (see countdownState); a page read must never fabricate one. Values below
// preserve the pre-existing production intervals exactly; this module only
// centralises them so panel, source cadence and timers cannot drift apart.
const REFRESH_LAYERS=Object.freeze({
 // 重点层 5s: market-tick signal scan incl. batch snapshot of watched codes.
 focus:Object.freeze({producerMs:5000,producer:'market-tick'}),
 // 板块层: the sectorsZT producer ticks every 10s (limit pools), while
 // sector-flow / CLS sources only re-collect every 60s. The often-quoted
 // "板块 60s" is the sector-flow source cadence, not the whole board tick.
 sectorFlow:Object.freeze({producerMs:10000,producer:'sectorsZT',sourceCadenceMs:60000}),
 limitPool:Object.freeze({producerMs:10000,producer:'sectorsZT',sourceCadenceMs:10000}),
 // 全市场层 90s: full-A snapshot producer.
 allMarket:Object.freeze({producerMs:90000,producer:'allStocks'}),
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
// Browser-triggered recollection budgets (unchanged production values).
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
module.exports={REFRESH_LAYERS,SOURCE_CADENCE_MS,PANEL_INTERVALS,PANEL_UNBUDGETED,countdownState};
