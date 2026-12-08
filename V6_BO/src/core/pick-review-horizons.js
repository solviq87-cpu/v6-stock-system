'use strict';
// Descriptive follow-up only. Keep the preregistered 1/3/5 research protocol unchanged.
const horizons=Object.freeze([1,3,5,10,20]);
// Preserve the original three priority slots and backlog slot. Rotate longer cohorts
// through the existing minute sweep; never create another timer or fetch worker.
const rotation=Object.freeze([1,3,5,null,10,20]);
const {isAShareCalendarDate}=require('./a-share-calendar');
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
module.exports={horizons,rotation,nextReviewSlot,dueReviewDay,savedWindow};
