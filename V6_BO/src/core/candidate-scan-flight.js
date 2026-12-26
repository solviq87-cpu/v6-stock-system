'use strict';
// One running scan and one replaceable refresh per original runtime state.
// Risk patrols, account operations and durable events do not enter this queue.
const flights=new WeakMap();
function runCandidateScan(state,{follow=false}={},run){
 if(!state||typeof state!=='object'||typeof run!=='function')throw TypeError('invalid candidate scan');
 let flight=flights.get(state);
 if(!flight){flight={active:null,pending:null};flights.set(state,flight);}
 if(flight.pending){flight.pending.follow ||= Boolean(follow);return flight.pending.promise;}
 let resolve,reject;
 const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
 const job={follow:Boolean(follow),run,promise,resolve,reject};
 function start(next){
  flight.active=next;
  Promise.resolve().then(()=>next.run({follow:next.follow})).then(
   value=>finish(next,true,value),error=>finish(next,false,error));
 }
 function finish(completed,ok,value){
  const next=flight.pending;flight.pending=null;
  if(next)start(next);
  else{flight.active=null;flights.delete(state);}
  if(ok)completed.resolve(value);else completed.reject(value);
 }
 if(flight.active)flight.pending=job;else start(job);
 return promise;
}

// Bind the request before queueing. A delayed manual/startup scan must not
// inherit the next window. Historical reads use close-scan-runtime instead.
function candidateWindow(sessionAt,at){
 const {day,openDay,minute}=sessionAt(at);
 if(!openDay||!Number.isInteger(minute)||minute<565||minute>=690&&minute<780||minute>940)return null;
 const date=require('./a-share-calendar').aShareCalendarDate(at);
 if(!date||date.replaceAll('-','')!==day)return null;
 const phase=require('./market-snapshot-quote-time').chinaMarketWindowHint(at).window;
 return {date,phase};
}
function candidateLease(sessionAt,start){
 const initial=candidateWindow(sessionAt,start);
 let last=start,expired=!initial;
 return {date:initial?.date,current(at){
  if(expired)return false;
  const next=candidateWindow(sessionAt,at);
  expired=at<last||next?.date!==initial.date||next.phase!==initial.phase;
  last=at;
  return !expired;
 }};
}
module.exports={runCandidateScan,candidateLease};
