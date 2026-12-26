'use strict';
// Independent capacity exercise. No sender, destinations, gateway, user data, or network.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const here=path.resolve('src'),{createPushLogArchive,recordHash}=require(path.join(here,'server/pushlog-original-archive.js')),
 {createFeishuArchiveAdmission,readArchivedFeishuAdmission}=require(path.join(here,'server/feishu-archive-admission.js'));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'evidence-archive-'));
const digest=bytes=>crypto.createHash('sha256').update(typeof bytes==='object'&&!Buffer.isBuffer(bytes)?JSON.stringify(bytes):bytes).digest('hex');
const simulated=i=>({kind:'synthetic-audit-no-send',synthetic:true,index:i});
const raw={recordedAt:new Date().toISOString(),sha:process.env.AUDIT_SHA,node:process.version,source:'Synthetic capacity prefixes. Only phase transitions call the original persistence modules, never the transport.',externalDispatches:0,outcomes:[],growth:[]};
function prepare(n,file){
 // Construct a bounded, synthetic prefix in a new temporary file. Verify against
 // native append for the first event, and against the entire native reader.
 const events=[];let prev=null;
 for(let sequence=1;sequence<=n;sequence++){
  const record=simulated(sequence),payload={sequence,previousHash:prev,kind:'pushlog-original-records',records:[{recordHash:recordHash(record),occurrence:1,record}]};
  prev=digest(payload);events.push({...payload,fingerprint:prev});
 }
 if(n>0)assert.deepEqual(events[0],raw.first);
 fs.writeFileSync(file,JSON.stringify({schemaVersion:1,events}),{flag:'wx',mode:0o600});
 const api=createPushLogArchive(file),xs=[];
 const state=api.scanRecords(row=>{assert.equal(row.index,xs.length+1);xs.push(row);});
 assert.equal(state.verified,true);assert.equal(state.total,n);assert.equal(xs.length,n);
 return api;
}
function probe(start,rotate){
 const file=path.join(temp,'start-'+start+'-'+rotate+'.json');
 let api=prepare(start,file);
 if(rotate)api.rotate();
 const captures=[];
 const id=String(start).padStart(32,'0'),now=1798153200000;
 const admission=createFeishuArchiveAdmission({capture:rows=>{try{const ok=api.capture(rows);captures.push({ok,total:api.status().verifiedTotal});return ok;}
  catch(e){captures.push({ok:false,code:e.code,buffered:e.pushLogInputBuffered});throw e;}},
  text:'synthetic capacity exercise, no transport',id,clock:()=>now,binding:{recipientClass:'private',capturedAt:now,channelRevision:0,authorityEpoch:0,authorityRevision:0}});
 const hooks=admission.wrapOptions(),queued=hooks.onQueued({queuedAt:now});
 // These are pure admission hooks. No transport implementation is loaded.
 const reserved=queued===true?hooks.beforeSend():false;
 const gate=reserved===true&&admission.transportStarting(),modeled=gate?admission.attemptResult(true,'ok'):null;
 const settled=gate?admission.settle(true,'ok'):null;
 const left=api.status().pendingRecords;
 const recovered=createPushLogArchive(file),items=[];
 const final=recovered.scanRecords(row=>{if(!row.synthetic)items.push(row);});
 const status=readArchivedFeishuAdmission(items,id);
 const beforeHead=final.head;const duplicate=recovered.capture([simulated(1)]);const files=recovered.storageFiles();
 assert.equal(duplicate,true);assert.equal(files.head,beforeHead);assert.equal(files.total,final.total);
 return {start,rotate,queued,reserved,gate,modeled,settled,left,captures,verified:final.verified,total:final.total,afterRestart:status.status,retry:status.canRetry,receiver:status.receiverConfirmed,verifiedDuplicate:duplicate,bytes:final.bytesRead,segments:files.files.length-1,head:final.head};
}
try{
 const sample=createPushLogArchive(path.join(temp,'base.json'));
 assert.equal(sample.capture([simulated(1)]),true);raw.first=sample.read().events[0];raw.max=sample.status().limits;
 for(const n of [1,128,1024,4096]){
  const file=path.join(temp,'bench'+n+'.json'),api=prepare(n,file);
  const times=[];let meta;
  for(let i=0;i<31;i++){const t=performance.now();meta=api.scanRecords(()=>{});times.push(+(performance.now()-t).toFixed(3));}
  const v=[...times].sort((a,b)=>a-b);const q=p=>v[Math.ceil(v.length*p)-1];raw.growth.push({n,bytes:meta.bytesRead,p50:q(.5),p95:q(.95),p99:q(.99),samples:times});
 }
 for(const [n,r] of [[4092,false],[4093,false],[4094,false],[4095,false],[4096,false],[4094,true],[4096,true]])raw.outcomes.push(probe(n,r));
 console.log(JSON.stringify(raw,null,1));
}finally{fs.rmSync(temp,{force:true,recursive:true});}
