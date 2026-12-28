#!/usr/bin/env node
'use strict';
// #168 SYS31 REPORT10. Reproduce the six distinct workspace reads
// from a 195-minute run. Inject a known worker-only startup cost without
// changing the original queue, retry timing, authorization or result.
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const threads=require('node:worker_threads'),OriginalWorker=threads.Worker;
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'workspace-six-'));
const lag=path.join(tmp,'latency.cjs'),root=path.join(tmp,'research');
fs.writeFileSync(lag,"'use strict'; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,760);");
let started=0,live=0,peak=0;
threads.Worker=class extends OriginalWorker{
 constructor(file,options){
  const delayed=options?.workerData?.__v6ResearchWorkspaceJob===true;
  super(file,delayed?{...options,execArgv:['--require',lag]}:options);
  if(delayed){
   started++;peak=Math.max(peak,++live);
   this.once('exit',()=>live--);
  }
 }
};
(async()=>{
 try{
  const jobs=req('./src/server/research-workspace-job');
  const fixed=Date.now();
  function get(limit,active=()=>true){
   const payload={action:'view',root,query:{limit},archive:false,accounts:{},quotes:[],now:fixed,export:false};
   return jobs.readWorkspaceReceipt(payload,{active,read:value=>jobs.runWorkspaceJob(value,{connected:active})});
  }
  const start=performance.now(),requests=[1,2,3,4,5,6].map(x=>get(x));
  const revoked=await get(7,()=>false);
  assert.equal(revoked.httpStatus,403);
  const values=await Promise.all(requests);
  const got=values.map(r=>r.httpStatus??(r.ok?200:422));
  const burstWorkers=started;
  const retry=await get(8);
  assert.equal(retry.ok,true);assert.equal(jobs.waitingReads(),0);
  assert.equal(live,0);assert.equal(peak,1);
  console.log(JSON.stringify({isolated:true,workerLagMs:760,received:got,
   busy:values.filter(v=>v.code==='WORKSPACE_BUSY').length,burstWorkers,
   peak,revoked:revoked.httpStatus,recovered:retry.ok,totalMs:Math.round(performance.now()-start)}));
  assert.ok(got.every(v=>v===200),'one of the six authorized workspace reads was refused');
  assert.equal(burstWorkers,6);
 }finally{threads.Worker=OriginalWorker;fs.rmSync(tmp,{recursive:true,force:true});}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
