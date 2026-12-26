// Interleave two independent archive writers under the original native lock.
// No client, HTTP transport, user configuration or sender.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),os=require('node:os');
const {createFeishuArchiveAdmission:make,readArchivedFeishuAdmission:read}=require(path.resolve('src/server/feishu-archive-admission.js'));
const {createPushLogArchive:archive}=require(path.resolve('src/server/pushlog-original-archive.js'));
const root=fs.mkdtempSync(path.join(os.tmpdir(),'reservation-check-')),now=1798153200000;
try{
 for(const limit of ['maxScanEvents','maxScanRecords'])for(const n of [5,6]){
  const target=path.join(root,limit+n+'.json'),get=()=>archive(target,{[limit]:n});
  function request(id){
   const api=get(),eventId=id.repeat(32);
   const a=make({capture:rows=>api.capture(rows),clock:()=>now,text:'isolated no-send',id:eventId,
    binding:{recipientClass:'private',capturedAt:now,channelRevision:0,authorityRevision:0,authorityEpoch:0}});
   const hooks=a.wrapOptions();assert.ok(hooks.onQueued({queuedAt:now}));
   return {api,eventId,a,hooks};
  }
  const x=request('a'),y=request('b');
  assert.equal(x.hooks.beforeSend(),true);assert.equal(x.a.transportStarting(),true);
  get().rotate();
  const other=y.hooks.beforeSend()===true&&y.a.transportStarting();
  assert.equal(other,n===6);assert.equal(y.api.status().pendingRecords,0);
  if(other)assert.equal(y.a.attemptResult(true,'ok').ok,true);
  else {assert.equal(get().capture([{note:'one remaining'}]),true);assert.throws(()=>get().capture([{note:'no free slot while A pending'}]),/CAPACITY/);}
  assert.equal(x.a.attemptResult(true,'ok').ok,true);
  const opened=get(),log=[];const receipt=opened.scanRecords(row=>log.push(row)),one=read(log,x.eventId),two=read(log,y.eventId);
  assert.equal(one.status,'accepted');assert.equal(two.status,other?'accepted':'unknown');
  assert.equal(one.receiverConfirmed,false);assert.equal(two.canRetry,false);
  console.log(JSON.stringify({limit,n,other,total:receipt.total,one:one.status,two:two.status,receiverConfirmed:one.receiverConfirmed,retry:two.canRetry}));
 }
}finally{fs.rmSync(root,{recursive:true,force:true});}
