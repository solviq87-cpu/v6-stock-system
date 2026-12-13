'use strict';
// Descriptive follow-up only. Keep the preregistered 1/3/5 research protocol unchanged.
const {isAShareCalendarDate}=require('./a-share-calendar');
const horizons=Object.freeze([1,3,5,10,20]);
// Preserve the original three priority slots and backlog slot. Rotate longer cohorts
// through the existing minute sweep; never create another timer or fetch worker.
const rotation=Object.freeze([1,3,5,null,10,20]);
// DTL 14.b/53.e/09.j/09.p: the research read window must contain a full
// cohort span PLUS the longest horizon. Reading only the last 20 sessions
// truncated every 20-session window before it could mature (the earliest
// readable cohort was 19 sessions old, so its T+20 target was always in the
// future) and halved the mature T+10 cohort. Horizons/thresholds unchanged.
const cohortSessions=20;
const maxHorizonSessions=Math.max(...horizons);
const readWindowSessions=cohortSessions+maxHorizonSessions;
// Distinct chronological sessions at or before `through`, bounded to the
// read window. Duplicate/out-of-order/invalid calendar rows never inflate
// or reorder the denominator; a short calendar yields a short window
// (disclosed by the caller), never fabricated sessions.
function reviewExpectedDays(tradeDates,through){
 if(!isAShareCalendarDate(through)||!Array.isArray(tradeDates))return [];
 return [...new Set(tradeDates.filter(d=>isAShareCalendarDate(d)&&d<=through))].sort().slice(-readWindowSessions);
}
function reviewReadWindowDisclosure(expectedDays){
 const days=Array.isArray(expectedDays)?expectedDays:[];
 return {basis:'cohort-plus-max-horizon-v1',cohortSessions,maxHorizonSessions,readWindowSessions,
  previousReadWindowSessions:cohortSessions,expectedDays:days.length,
  from:days[0]??null,through:days.at(-1)??null,
  calendarShortfallSessions:Math.max(0,readWindowSessions-days.length),
  comparability:'period-means-and-fingerprints-not-comparable-to-pre-change-20-session-read-window'};
}
function nextReviewSlot(slot){return Number.isInteger(slot)&&slot>=0&&slot<rotation.length?(slot+1)%rotation.length:0;}
function dueReviewDay(days,tradeDates,{after='',through,prioritySlot=3}){
 // Count distinct chronological sessions; never mature a cohort with duplicates.
 if(!isAShareCalendarDate(through)||!Array.isArray(days)||!Array.isArray(tradeDates)||
  !Array.from(days).every(isAShareCalendarDate)||!Array.from(tradeDates).every(isAShareCalendarDate)||after!==''&&!isAShareCalendarDate(after))return {day:null,backlog:true};
 const available=[...new Set(days.filter(d=>d<=through))].sort(),dates=[...new Set(tradeDates.filter(d=>d<=through))].sort();
 const last=dates.at(-1),i=dates.indexOf(last);
 const horizon=Number.isInteger(prioritySlot)?rotation[prioritySlot]:null;
 const focused=horizon&&i>=horizon?dates[i-horizon]:null;
 if(focused&&available.includes(focused))return {day:focused,backlog:false};
 return {day:available.find(d=>d>after)||available[0]||null,backlog:true};
}
// Historical receipts contain the original first three horizons. Match by the
// recorded horizon, never borrow a shorter observation for a longer window.
function savedWindow(windows,days){
 if(!Array.isArray(windows))return undefined;
 const matches=windows.filter(w=>w?.days===days);
 return matches.length===1?matches[0]:undefined;
}
module.exports={horizons,rotation,cohortSessions,maxHorizonSessions,readWindowSessions,reviewExpectedDays,reviewReadWindowDisclosure,nextReviewSlot,dueReviewDay,savedWindow};
