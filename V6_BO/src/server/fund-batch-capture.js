'use strict';
// Keep the received adapter receipt before its non-enumerable coverage crosses
// a JSON/worker boundary. This queue never changes the live funds decision.
const {createHash}=require('node:crypto');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {digest}=require('../core/research-workspace-store');
const MAX_BYTES=2*1024*1024,MAX_PENDING=8,MAX_STATUS=64;
function createFundBatchCapture({root,rosterRoot,runJob,canWrite,authority=()=>0,clock=Date.now,
 setTimer=setTimeout,clearTimer=clearTimeout}={}){
 const pending=[],records=new Map();let running=false,timer=null,sequence=0,closed=false;
 const allowed=token=>{try{return !closed&&canWrite()===true&&authority()===token;}catch{return false;}};
 const update=(id,value)=>{const r=records.get(id);if(r)Object.assign(r,value);};
 const trim=()=>{for(const [id,r] of records){if(records.size<=MAX_STATUS)break;if(!['queued','saving','waiting'].includes(r.status))records.delete(id);}};
 async function drain(){
  if(closed||running||!pending.length)return;
  if(timer){clearTimer(timer);timer=null;}
  running=true;
  try{
   while(pending.length&&!closed){
    const item=pending[0];
    if(!allowed(item.token)){update(item.id,{status:'cancelled'});pending.shift();continue;}
    update(item.id,{status:'saving'});
    let result;
    try{result=await runJob(item.payload,{authorize:()=>allowed(item.token)});}catch{result=null;}
    if(closed)return;
    if(result?.code==='WORKSPACE_BUSY'){
     update(item.id,{status:'waiting'});
     timer=setTimer(()=>{timer=null;void drain();},1000);timer?.unref?.();break;
    }
    if(result?.httpStatus===409&&++item.conflicts<=3){update(item.id,{status:'waiting'});continue;}
    const r=result?.result;
    const verified=result?.ok===true&&r?.status==='archived'&&/^[a-f0-9]{64}$/.test(r.archiveHash||'')&&
     Number.isSafeInteger(r.asOf)&&r.asOf>0&&r.asOf===item.payload.coverage.finishedAt&&r.adapterStatus===item.payload.coverage.status&&
     Number.isSafeInteger(r.recordedAt)&&r.recordedAt>=r.asOf&&r.recordedAt<=clock()&&r.day===aShareCalendarDate(r.asOf);
    update(item.id,verified?{status:'archived',archiveHash:r.archiveHash,recordedAt:r.recordedAt,day:r.day,asOf:r.asOf}:
     {status:result?.httpStatus===403?'cancelled':'unavailable'});
    pending.shift();trim();
   }
  }finally{running=false;}
 }
 function capture({eligible,rows=[],coverage=rows.fundsCoverage,consumers=[]}={}){
  const id='fund-batch-'+(++sequence);let capturedAt,token;
  try{capturedAt=clock();token=authority();}catch{records.set(id,{id,status:'invalid-capture'});trim();return id;}
  records.set(id,{id,status:'queued',capturedAt});trim();
  if(!Number.isSafeInteger(capturedAt)||capturedAt<=0){update(id,{status:'invalid-capture'});return id;}
  if(!allowed(token)){update(id,{status:closed?'cancelled':'not-authorized'});return id;}
  if(pending.length>=MAX_PENDING){update(id,{status:'capacity-rejected'});return id;}
  try{
   if(rows.fundsCoverage!==undefined&&coverage!==rows.fundsCoverage&&
    digest(structuredClone(coverage))!==digest(structuredClone(rows.fundsCoverage)))throw Error('receipt conflict');
   const payload=structuredClone({action:'fund-batch-archive',root,rosterRoot,eligible,rows:[...rows],coverage,consumers});
   if(!coverage||Buffer.byteLength(JSON.stringify(payload))>MAX_BYTES)throw Error('capture size');
   // Preserve the exact capture and original receipt, not a later mutable row.
   const captureHash=createHash('sha256').update(JSON.stringify(payload)).digest('hex');
   update(id,{captureHash,asOf:coverage.finishedAt});pending.push({id,payload,token,conflicts:0});
   void drain();
  }catch{update(id,{status:'invalid-capture'});}
  return id;
 }
 return {capture,status(id){const r=records.get(id);return r?{...r}:{status:id?'not-retained':'not-received'};},
  close(){closed=true;if(timer)clearTimer(timer);timer=null;for(const item of pending)update(item.id,{status:'cancelled'});pending.length=0;}};
}
module.exports={createFundBatchCapture,MAX_BYTES,MAX_PENDING};
