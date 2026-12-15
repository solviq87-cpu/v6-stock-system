'use strict';
// Browser-triggered recollection reuses the server cache between admitted runs.
// This is separate from the wire-level supplier budget and grants no feed rights.
// Budgets come from refresh-cadence (SSOT); exceeding a budget degrades to
// the cached result with an explicit retry time, it never triggers a pull.
const {PANEL_INTERVALS,PANEL_UNBUDGETED}=require('./refresh-cadence');
const INTERVALS=PANEL_INTERVALS;
function createPanelRefreshPolicy({now=Date.now}={}){
 const starts=new Map();
 return {admit(name){
  const interval=INTERVALS[name];
  if(!interval){
   // Only explicitly named account actions bypass the panel budget; an
   // unknown module must not silently become unlimited recollection.
   if(PANEL_UNBUDGETED.includes(name))
    return {allowed:true,retryAfterMs:0,budgeted:false,degraded:false,intervalMs:null,nextAllowedAt:null};
   return {allowed:false,retryAfterMs:0,budgeted:false,degraded:true,reason:'unknown-panel-module',intervalMs:null,nextAllowedAt:null};
  }
  const at=now();
  if(!Number.isSafeInteger(at)||at<=0)
   return {allowed:false,retryAfterMs:interval,budgeted:true,degraded:true,reason:'clock-invalid',intervalMs:interval,nextAllowedAt:null};
  const previous=starts.get(name);
  if(previous!==undefined&&(at<previous||at-previous<interval)){
   const retryAfterMs=at<previous?interval:interval-(at-previous);
   return {allowed:false,retryAfterMs,budgeted:true,degraded:true,reason:'budget-exceeded',intervalMs:interval,nextAllowedAt:at+retryAfterMs};
  }
  starts.set(name,at);
  return {allowed:true,retryAfterMs:0,budgeted:true,degraded:false,intervalMs:interval,nextAllowedAt:at+interval};
 }};
}
module.exports={createPanelRefreshPolicy,INTERVALS};
