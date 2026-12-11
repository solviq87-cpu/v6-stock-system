'use strict';
// Derive only the private fixture preload. Original helper/core/tests are untouched.
function build(original){
 const edits=[];
 function one(before,after,label){
  if(original.split(before).length!==2)throw Error('DTL_PRELOAD_ANCHOR_'+label);
  original=original.replace(before,after);edits.push({label,before,after});
 }
 const workerFault=String.raw`
// DTL-only private disk worker injection; no other worker/main-thread fd changes.
if(!isMainThread&&require('node:worker_threads').workerData?.__v6ResearchWorkspaceJob===true){
 const {workerData,threadId}=require('node:worker_threads');
 if(workerData.action==='research-disk'&&workerData.operation==='save'&&workerData.__dtlFsyncFault===true){
  const fs=require('node:fs'),path=require('node:path');
  const expected=path.join(process.cwd(),'data','dtl-compound-cache');
  if(workerData.root!==expected||workerData.codes?.length!==1||workerData.codes[0]!=='600000')throw Error('DTL_DISK_FAULT_SCOPE');
  const trace=path.join(process.cwd(),'tmp','dtl-disk-trace.ndjson');
  const note=(event,extra={})=>fs.appendFileSync(trace,JSON.stringify({event,atNs:process.hrtime.bigint().toString(),pid:process.pid,threadId,...extra})+'\n',{mode:0o600});
  note('disk-worker-start');const sync=fs.fsyncSync;
  fs.fsyncSync=function(fd){
   let named=null;try{named=fs.readlinkSync('/proc/self/fd/'+fd);}catch{}
   if(named&&path.dirname(named)===expected&&/^\.600000\.\d+\.[a-f0-9]{16}\.tmp$/.test(path.basename(named))&&fs.fstatSync(fd).isFile()){
    note('synthetic-target-file-fsync-EIO',{targetLabel:'isolated-cache-temporary-file',scopeVerified:true,errnoLabel:'EIO'});
    throw Object.assign(Error('DTL isolated target file flush failure'),{code:'EIO'});
   }
   return sync.apply(this,arguments);
  };
 }
}
`;
 one("if(isMainThread&&process.send){",workerFault+"\nif(isMainThread&&process.send){",'disk-worker-only-fsync');
 one(" const holds=new Map();let runtime=null,dispatches=0,work=null,completion=null,resolveWork=null;",String.raw` const holds=new Map();let runtime=null,dispatches=0,work=null,completion=null,resolveWork=null;
 const dtl={cpuStarted:null,diskPrepared:false,diskAttempted:false};let dtlResolveCpu;
 const dtlCpuReady=new Promise(resolve=>{dtlResolveCpu=resolve;});
 const dtlCacheRoot=path.join(root,'data','dtl-compound-cache');
 const dtlFile=()=>{const file=path.join(dtlCacheRoot,'600000.json');if(!fs.existsSync(file))return null;const s=fs.lstatSync(file);return {sha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),bytes:s.size,ino:s.ino,mode:s.mode&0o777};};
 const dtlTrace=()=>{const file=path.join(root,'tmp','dtl-disk-trace.ndjson');return fs.existsSync(file)?fs.readFileSync(file,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];};`, 'private-state');
 one(" const start=ticks(),hash=crypto.createHash('sha256');let available=0;", " const dtlCpuStartNs=process.hrtime.bigint().toString();parentPort.postMessage({__dtlCpuStart:true,atNs:dtlCpuStartNs,threadId:require('node:worker_threads').threadId});\n const start=ticks(),hash=crypto.createHash('sha256');let available=0;",'real-cpu-start');
 one(" userCpuTicks:end.user-start.user,systemCpuTicks:end.system-start.system});`;", " cpuStartNs:dtlCpuStartNs,cpuEndNs:process.hrtime.bigint().toString(),userCpuTicks:end.user-start.user,systemCpuTicks:end.system-start.system});`;",'real-cpu-end');
 one("    worker.once('message',value=>finish(value));worker.once('error',()=>finish(null,'worker-error'));", "    worker.on('message',value=>{if(value?.__dtlCpuStart===true){dtl.cpuStarted=value;dtlResolveCpu(value);return;}void finish(value);});worker.once('error',()=>finish(null,'worker-error'));",'instrumentation-message-not-business-finish');
 one(" async function dispatch(op,input){",String.raw` async function dispatch(op,input){
  if(op==='dtl-cpu-ready')return dtlCpuReady;
  if(op==='dtl-state')return {cpuStarted:dtl.cpuStarted,cache:dtlFile(),cacheNames:fs.existsSync(dtlCacheRoot)?fs.readdirSync(dtlCacheRoot).sort():[],trace:dtlTrace(),atNs:process.hrtime.bigint().toString(),budget:budget.stats()};
  if(op==='dtl-disk'){
   if(typeof input.fault!=='boolean'||(input.fault?(!dtl.diskPrepared||dtl.diskAttempted):dtl.diskPrepared))throw Error('DTL_DISK_PHASE');
   if(input.fault)dtl.diskAttempted=true;
   const now=Date.now(),rows=Array.from({length:40},(_,i)=>({date:new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10),open:10,high:12,low:9,close:11,volume:1000}));
   const snapshot={rows,frequency:'1d',adjust:'qfq',receivedAt:now,finalized:true,name:input.fault?'DTL attempted newer snapshot':'DTL retained original snapshot'};
   const p={root:dtlCacheRoot,codes:['600000'],entries:[{code:'600000',snapshot,cachedAt:now}],action:'research-disk',operation:'save',workspaceRoot:path.join(root,'data','dtl-compound-workspace'),__dtlFsyncFault:input.fault};
   const startNs=process.hrtime.bigint().toString();
   const result=await require(path.join(root,'src/server/research-workspace-job')).runWorkspaceJob(p,{authorize:()=>p.root===dtlCacheRoot&&p.codes.length===1&&p.codes[0]==='600000'});
   if(!input.fault&&result.saved?.length===1)dtl.diskPrepared=true;
   return {startNs,endNs:process.hrtime.bigint().toString(),result,cache:dtlFile(),trace:dtlTrace(),budget:budget.stats()};
  }`, 'private-disk-dispatch');
 return {source:original,edits};
}
module.exports={build};
