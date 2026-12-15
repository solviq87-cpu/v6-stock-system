'use strict';
/**
 * Read-only precheck for T+ horizon review appends (batch 40, item 11).
 *
 * Trigger audit (2026-12-15): the due-append entry is real but in-process
 * only. server.js registers tracedInterval('daily-pick-review', tick,
 * 15000); daily-pick-runtime sweep() runs the 'daily-pick-update' job in
 * non-active phases at most once per 60s, rotating priority slots
 * 1/3/5/backlog/10/20; research-workspace-job resolves dueReviewDay and
 * appends via dailyReview({save:true}). No external cron/systemd timer
 * is deployed by this code, and none is enabled here: if the server
 * process is down, nothing appends. This precheck lets an operator see,
 * without writing, which horizon cohorts are due at `through`, whether
 * the frozen cohort day is present, and which day the next sweep would
 * pick. Manual append stays the existing authorized 'daily-pick-update'
 * job action; this module never writes, trades, or claims acceptance.
 */
const {isAShareCalendarDate}=require('./a-share-calendar');
const {horizons,rotation,dueReviewDay}=require('./pick-review-horizons');

function pickReviewHorizonPrecheck({tradeDates,availableDays,through,
    prioritySlot=0,after=''}={}){
 const dates=Array.isArray(tradeDates)
  ?[...new Set(tradeDates.filter(isAShareCalendarDate))].sort():[];
 const available=new Set(Array.isArray(availableDays)
  ?availableDays.filter(isAShareCalendarDate):[]);
 const validThrough=isAShareCalendarDate(through);
 const upto=validThrough?dates.filter(d=>d<=through):[];
 const lastIndex=upto.length-1;
 const rows=horizons.map(days=>{
  const cohortDay=lastIndex>=days?upto[lastIndex-days]:null;
  return{days,cohortDay,due:cohortDay!==null,
   cohortFrozen:cohortDay!==null&&available.has(cohortDay),
   status:cohortDay===null?'not-yet-due'
    :available.has(cohortDay)?'due-cohort-present':'due-cohort-missing'};
 });
 const next=validThrough
  ?dueReviewDay([...available],dates,{through,prioritySlot,after})
  :{day:null,backlog:true};
 return{schemaVersion:1,scope:'pick-review-horizon-precheck-read-only',
  through:validThrough?through:null,
  calendarSessions:upto.length,
  priorityHorizon:Number.isInteger(prioritySlot)
   ?rotation[prioritySlot]??null:null,
  horizons:rows,
  dueHorizons:rows.filter(r=>r.due).map(r=>r.days),
  missingCohorts:rows.filter(r=>r.status==='due-cohort-missing')
   .map(r=>r.days),
  nextSweepDay:next.day,nextSweepBacklog:next.backlog,
  automaticTrigger:{kind:'in-process-interval',intervalMs:15000,
   entry:'server.js tracedInterval daily-pick-review -> '+
    'dailyPickRuntime().tick() -> daily-pick-update job',
   sweepGate:'non-active phase, at most once per 60s, slot rotation '+
    rotation.map(h=>h??'backlog').join('/'),
   externalTimerDeployed:false,
   note:'server process down means no append; no timer is enabled here'},
  manualEntry:'authorized daily-pick-update job action '+
   '(research-workspace-job), appends via dailyReview save:true',
  writes:false,acceptanceClaimed:false,canTrade:false};
}
module.exports={pickReviewHorizonPrecheck};
