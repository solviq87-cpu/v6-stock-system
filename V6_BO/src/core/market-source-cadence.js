'use strict';

// Share provider snapshots across consumers in the same session. A failed
// attempt also counts towards the cadence. The wire governor owns 403/429.
const MAX_SLOTS=1024,MAX_ID_LENGTH=160;
function createMarketSourceCadence(clock=Date.now){
 const slots=new Map();
 // All providers use one wall clock. A rollback or invalid reading is not a
 // new session, a fresh observation or permission to bypass the cooldown.
 let highWater=-1;
 function readClock(){
  let now;try{now=clock();}catch{return null;}
  if(!Number.isSafeInteger(now)||now<0||now<highWater)return null;
  highWater=now;return now;
 }
 const clockFailure=()=>({status:'rejected',reason:Error('行情采集时钟无效或倒退'),reused:false,finishedAt:null});
 function read(key,session,minIntervalMs,collect){
  // Reject invalid inputs before they can dispatch or reserve a cooldown.
  if(typeof key!=='string'||!key.trim()||key.length>MAX_ID_LENGTH||typeof session!=='string'||!session.trim()||session.length>MAX_ID_LENGTH||
     !Number.isSafeInteger(minIntervalMs)||minIntervalMs<0||typeof collect!=='function')
   return Promise.resolve({status:'rejected',reason:Error('行情采集参数无效'),reused:false,finishedAt:null});
  const now=readClock();
  if(now===null)return Promise.resolve(clockFailure());
  const prior=slots.get(key);
  // Never evict an active or cooling-down provider to admit a new key.
  if(!prior&&slots.size>=MAX_SLOTS)return Promise.resolve({status:'rejected',reason:Error('行情来源缓存容量已满'),reused:false,finishedAt:null});
  // Every consumer of a provider/session inherits the strictest observed cadence.
  if(prior?.session===session)minIntervalMs=prior.minIntervalMs=Math.max(prior.minIntervalMs,minIntervalMs);
  if(prior?.pending){
   if(prior.session===session)return prior.pending.then(result=>({...result,reused:true}));
   return prior.pending.then(()=>read(key,session,minIntervalMs,collect));
  }
  if(prior?.session===session&&now>=prior.startedAt&&now-prior.startedAt<minIntervalMs)
   return Promise.resolve({...prior.result,reused:true});
  const slot={session,startedAt:now,minIntervalMs,dispatchedAt:null};
  slots.set(key,slot);
  slot.pending=Promise.resolve().then(async()=>{
   // Scheduling and the actual supplier attempt may be separated by a delay.
   // Recheck immediately before dispatch and count cooldown from that attempt.
   const dispatchedAt=readClock();
   if(dispatchedAt===null)return clockFailure();
   slot.startedAt=dispatchedAt;slot.dispatchedAt=dispatchedAt;
   let result;
   try{result={status:'fulfilled',value:await collect(),reused:false};}
   catch(reason){result={status:'rejected',reason,reused:false};}
   const finishedAt=readClock();
   return finishedAt===null?clockFailure():{...result,finishedAt};
  }).then(result=>{
   // Keep the cached envelope private, including during concurrent reuse.
   slot.result=Object.freeze({...result});slot.pending=null;
   return slot.result;
  });
  return slot.pending.then(result=>({...result}));
 }
 // Read-only transport health; a fulfilled callback is not verified evidence.
 read.health=key=>{
  const slot=slots.get(key);if(!slot)return null;
  const status=slot.pending?(slot.dispatchedAt===null?'queued':'collecting'):
   slot.result?.finishedAt===null?'clock-unverified':slot.result?.status==='fulfilled'?'callback-fulfilled':'callback-rejected';
  // nextEligibleAt derives from the real dispatch time, so a countdown built
  // on it tracks actual supplier collection, not a page read.
  return {session:slot.session,status,minIntervalMs:slot.minIntervalMs,dispatchedAt:slot.dispatchedAt,
   finishedAt:slot.result?.finishedAt??null,
   nextEligibleAt:slot.dispatchedAt===null?null:slot.dispatchedAt+slot.minIntervalMs,
   evidenceVerified:false,canTrade:false};
 };
 return read;
}

module.exports={createMarketSourceCadence};
