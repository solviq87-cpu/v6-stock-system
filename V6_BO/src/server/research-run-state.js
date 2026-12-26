'use strict';
const {createHash,randomUUID}=require('node:crypto');
// A single receipt per existing worker slot. Never retain a session token,
// payload, report or raw worker error. A restart cannot certify old jobs.
function createRunState(){
 let latest=null;
 const key=owner=>typeof owner==='string'&&owner?createHash('sha256').update(owner).digest('hex'):null;
 function begin(owner,stop){
  const run={owner:key(owner),stop,receipt:{id:randomUUID(),state:'running',startedAt:Date.now(),finishedAt:null}};
  latest=run;
  return {
   stopping(){run.stop=null;run.receipt.state='stopping';},
   finish(ok,reason){
    run.stop=null;
    run.receipt.state=reason==='cancelled'?'cancelled':reason==='timeout'?'timeout':ok===true?'completed':'failed';
    run.receipt.finishedAt=Date.now();
   }
  };
 }
 function read(owner){
  const id=key(owner);
  return id&&latest?.owner===id?{...latest.receipt}:null;
 }
 async function cancel(owner,id){
  if(!id||read(owner)?.id!==id||!latest.stop)return false;
  await latest.stop();
  return true;
 }
 return {begin,read,cancel};
}
module.exports={createRunState};
