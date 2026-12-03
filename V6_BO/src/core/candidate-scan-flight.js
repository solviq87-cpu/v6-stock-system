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
module.exports={runCandidateScan};
