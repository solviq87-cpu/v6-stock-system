#!/usr/bin/env node
'use strict';
// SYS23/C07. Only the original archive's local persistence callbacks. No queue,
// address, network, transport, credentials, notification or market needed.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const mod=name=>require(path.resolve('src/server',name));
const {createPushLogArchive}=mod('pushlog-original-archive');
const {createFeishuArchiveAdmission,readArchivedFeishuAdmission}=mod('feishu-archive-admission');
function sample(limits,other,outcome,restart=false){
 const before=outcome==='blocked';
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-receipt-'));
 try{
  const file=path.join(root,'original.json');
  let archive=createPushLogArchive(file,limits),at=Date.now()-10000;
  const capture=records=>archive.capture(records);
  const event=id=>createFeishuArchiveAdmission({capture,text:'isolated checks '+id,clock:()=>++at,id:id.repeat(32),
    binding:{capturedAt:at,recipientClass:'private',authorityRevision:1,channelRevision:1,authorityEpoch:1}});
  const primary=event('a'),hooks=primary.wrapOptions({beforeSend:()=>!before});
  assert.equal(hooks.onQueued(),true);
  assert.equal(hooks.beforeSend(),!before);
  if(!before)assert.equal(primary.transportStarting(),true);
  let ok;
  if(other==='queued')ok=event('b').wrapOptions({}).onQueued();
  if(other==='log')try{ok=capture([{ts:++at,status:'isolated unrelated log'}]);}catch{ok=false;}
  const pending=archive.status().pendingRecords;
  if(restart)archive=createPushLogArchive(file,limits);
  const result=outcome==='accepted'?[true,'ok']:outcome==='unknown'?[false,'timeout']:[false,'blocked'];
  if(!before)primary.attemptResult(...result);
  const final=primary.settle(...result);
  const rows=[];
  createPushLogArchive(file,limits).scanRecords(r=>rows.push(r));
  const read=readArchivedFeishuAdmission(rows,primary.eventId);
  assert.ok(read.ok&&read.canSend===false&&read.canRetry===false&&read.receiverConfirmed===false);
  if(other!=='none')assert.equal(ok,false);
  const phases=rows.flatMap(r=>r.extra?.deliveryReservation?.eventId===primary.eventId?[r.extra.deliveryReservation.phase]:[]);
  const expected=before?'rejected':outcome;
  const valid=read.status===expected&&!read.incomplete&&final.ok===(expected==='accepted')&&
    phases.join(',')==='queued,reserved,'+(before?'settled':'receipt');
  return {limits,other,outcome,restart,pending,status:read.status,incomplete:read.incomplete,phases,valid};
 }finally{fs.rmSync(root,{recursive:true,force:true});}
}
const controls=[],races=[];
for(const limits of [{maxScanRecords:3},{maxScanEvents:3,maxBytes:1024},
  {maxScanRecords:3,maxPendingRecords:1},{maxScanEvents:3}]){
 for(const outcome of ['accepted','blocked','rejected','unknown']){
  controls.push(sample(limits,'none',outcome));
  for(const other of ['queued','log']){
   // Reopen the archive between contention and recording the same callback.
   controls.push(sample(limits,other,outcome,true));
   races.push(sample(limits,other,outcome));
  }
 }
}
assert.ok(controls.every(row=>row.valid));
const lost=races.filter(row=>!row.valid);
console.log(JSON.stringify({isolatedCallbacks:true,externalNotifications:0,controls:controls.length,
  contended:races.length,failed:lost.length,failures:lost},null,2));
if(lost.length)process.exitCode=1;
