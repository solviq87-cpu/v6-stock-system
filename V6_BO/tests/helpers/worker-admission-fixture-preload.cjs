'use strict';
// Test-only IPC in a private full-server copy. No HTTP or production control
// surface is installed by this helper; every business request uses server.js.
const {isMainThread,Worker}=require('node:worker_threads');
if(isMainThread&&process.send){
 const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
 const {performance}=require('node:perf_hooks');
 const root=process.cwd(),budget=require(path.join(root,'src/server/worker-admission-budget'));
 const holds=new Map();let runtime=null,dispatches=0,work=null,completion=null,resolveWork=null;
 const threadTicks=()=>{const raw=fs.readFileSync('/proc/thread-self/stat','utf8'),parts=raw.slice(raw.lastIndexOf(')')+2).split(' ');
  return {user:Number(parts[11]),system:Number(parts[12])};};
 const measured=()=>({cpu:process.cpuUsage(),threadCpuTicks:threadTicks(),usage:process.resourceUsage(),rss:process.memoryUsage().rss,
  monotonicMs:performance.now(),budget:budget.stats(),logicalCpus:require('node:os').availableParallelism()});
 const sources=()=>Object.fromEntries(['server.js','src/server/worker-admission-budget.js','src/server/public-factor-job.js',
  'src/strategy/public-factor-features.js','src/server/advanced-account-risk-job.js'].map(file=>[
   file,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex')]));
 const workerSource=`const {parentPort,workerData}=require('node:worker_threads');
 const fs=require('node:fs'),crypto=require('node:crypto');require(workerData.budget);
 function ticks(){const raw=fs.readFileSync('/proc/thread-self/stat','utf8'),parts=raw.slice(raw.lastIndexOf(')')+2).split(' ');
 return {user:Number(parts[11]),system:Number(parts[12])};}
 const analyze=require(workerData.factors).analyzePublicFactors;
 const start=ticks(),hash=crypto.createHash('sha256');let available=0;
 for(let i=0;i<workerData.repetitions;i++){const result=analyze(workerData.payload);
 if(result.observations.every(row=>row.status==='available'))available++;hash.update(JSON.stringify(result));}
 const end=ticks();parentPort.postMessage({id:workerData.id,digest:hash.digest('hex'),available,
 userCpuTicks:end.user-start.user,systemCpuTicks:end.system-start.system});`;
 function startWork(input){
  if(work&&!work.complete)throw Error('fixture work already active');
  if(!Number.isSafeInteger(input.jobs)||input.jobs<1||input.jobs>8||!Number.isSafeInteger(input.repetitions)||input.repetitions<1||input.repetitions>128)throw Error('fixture work bound');
  work={complete:false,before:measured(),after:null,sourceHashes:sources(),results:[],maxBackground:0,maxRisk:0,maxRss:0,errors:[]};
  completion=new Promise(resolve=>{resolveWork=resolve;});
  let next=0,active=0;
  const observe=()=>{const value=measured();work.maxBackground=Math.max(work.maxBackground,value.budget.background.active);
   work.maxRisk=Math.max(work.maxRisk,value.budget.risk.active);work.maxRss=Math.max(work.maxRss,value.rss);};
  const pump=()=>{
   while(next<input.jobs){
    const id=next,kind=id%2?'research':'public-factor',lease=budget.tryAcquire(kind);if(!lease)break;
    next++;active++;
    const worker=lease.watch(new Worker(workerSource,{eval:true,...lease.options({id,repetitions:input.repetitions,payload:input.payload,
     budget:path.join(root,'src/server/worker-admission-budget'),factors:path.join(root,'src/server/public-factor-job')})}));
    observe();let finished=false;
    const finish=async(result,error)=>{if(finished)return;finished=true;observe();await lease.stop();active--;
     if(error)work.errors.push(error);else work.results.push(result);observe();
     if(next===input.jobs&&active===0){work.after=measured();work.complete=true;resolveWork(work);return;}pump();};
    worker.once('message',value=>finish(value));worker.once('error',()=>finish(null,'worker-error'));
    worker.once('exit',()=>{if(!finished)void finish(null,'worker-exit');});
   }
   if(active===0&&next<input.jobs){work.errors.push('admission-unavailable');work.after=measured();work.complete=true;resolveWork(work);}
  };
  pump();return {started:true,...measured()};
 }
 async function dispatch(op,input){
  if(op==='hold'){
   const lease=budget.tryAcquire(input.kind);if(!lease)return {accepted:false};
   const worker=lease.watch(new Worker("const {parentPort}=require('node:worker_threads');parentPort.on('message',()=>{});parentPort.postMessage('ready');",{eval:true,...lease.options({})}));
   await new Promise((resolve,reject)=>{worker.once('message',resolve);worker.once('error',reject);});
   holds.set(input.handle,{lease,worker});return {accepted:true,...measured()};
  }
  if(op==='release'){const value=holds.get(input.handle);if(value){await value.lease.stop();holds.delete(input.handle);}return measured();}
  if(op==='try'){const lease=budget.tryAcquire(input.kind);if(lease)await lease.stop();return {accepted:Boolean(lease)};}
  if(op==='stats')return measured();
  if(op==='risk'){
   const requestAt=Date.now(),day=require(path.join(root,'src/core/a-share-calendar')).aShareCalendarDate(requestAt);
   const pending=require(path.join(root,'src/server/advanced-account-risk-job')).runAdvancedAccountRiskJob({
    root:path.join(root,'data','order-accounts'),requestAt,day,marketOpen:true,continuous:true,replica:false,quotes:{}});
   const admitted=budget.stats().risk.active;if(work)work.maxRisk=Math.max(work.maxRisk,admitted);
   return {admitted,result:await pending};
  }
  if(op==='pressure-replay'){
   // All files and workers belong to this disposable service. Keep the actual
   // quote timestamps. An expired batch must stop before strategy evaluation.
   const workspace=require(path.join(root,'src/server/research-workspace-job'));
   const {createMarketBatchEvidence}=require(path.join(root,'src/core/market-batch-evidence'));
   const rows=JSON.parse(fs.readFileSync(path.join(root,'replay.json'))).snapshot.stocks;
   const jobs=[0,1].map(i=>workspace.runWorkspaceJob({action:'home-account-read',
    root:path.join(root,'data','pick-'+i),manualRoot:path.join(root,'data','manual-'+i)}));
   await Promise.resolve();
   const advanced=dispatch('risk',{});
   const pending=budget.scanPressure();
   const batch=createMarketBatchEvidence({scanPressure:budget.scanPressure,active:()=>true,
    candidates:()=>[],readHistory:()=>new Map(),readFunds:()=>null,prior:()=>null});
   for(let i=0;i<rows.length;i+=100)await batch.onBatch(rows.slice(i,i+100),{provider:'tencent'});
   await batch.finish();
   const at=Date.now(),version=require(path.join(root,'src/server/market-snapshot-runtime')).snapshotVersionOf({at,rows});
   const {result:r}=batch.commit(rows,version,Date.now());
   r.stockSnapshotAt=at;
   const risk=await advanced;
   const dashboard=require(path.join(root,'src/core/dashboard-view')).dashboardView({stocks:rows,stocksAt:at,stocksVersion:version});
   return {dashboard,acquisition:r,pending,completed:(await Promise.all(jobs)).map(j=>j.ok),admitted:risk.admitted,
    status:risk.result.status,canTrade:risk.result.canTrade,writesAccount:risk.result.writesAccount,
    waitingAfter:workspace.waitingReads(),rows:r.received,errors:r.errors,elapsedMs:at-r.startedAt,
    stale:r.staleAtPublication,assessed:r.assessedInBatches,timings:r.batchTimings.map(t=>({
     returned:t.returned,pressure:t.pressure,screening:t.screening,wait:t.workStartedAt-t.enqueuedAt,
     processing:t.completedAt-t.workStartedAt,read:t.strategyReadAt}))};
  }
  if(op==='optional-jobs'){
   const read=name=>require(path.join(root,'src/server',name));
   return Promise.all([
    read('research-job').runResearchJob({}),read('adaptive-research-job').runAdaptiveJob({}),
    read('research-workspace-job').runWorkspaceJob({action:'shortline',root:path.join(root,'data','fixture-research')}),
    read('public-factor-job').runPublicFactorJob({}),read('linked-intelligence-job').runLinkedIntelligenceJob({}),
    read('learning-runtime-job').runLearningRuntimeJob({})
   ]);
  }
  if(op==='demand'){
   if(!runtime){
    const job=require(path.join(root,'src/server/research-workspace-job')).runWorkspaceJob;
    runtime=require(path.join(root,'src/server/daily-pick-runtime')).createDailyPickRuntime({
     enabled:()=>true,session:at=>({openDay:false,minute:970,calendarKnown:true,
      day:require(path.join(root,'src/core/a-share-calendar')).aShareCalendarDate(at)}),
     options:()=>({root:path.join(root,'data','fixture-pick-review'),workspaceRoot:path.join(root,'data','fixture-research')}),
     job:(...args)=>{dispatches++;return job(...args);}});
   }
   const first=runtime.tick(),second=runtime.tick(),coalesced=first===second;
   try{await first;await second;return {ok:true,coalesced,dispatches};}
   catch{await second.catch(()=>{});return {ok:false,coalesced,dispatches};}
  }
  if(op==='work-start')return startWork(input);
  if(op==='work-wait')return completion;
  if(op==='work-status'){if(work){const sample=measured();work.maxRss=Math.max(work.maxRss,sample.rss);}return work;}
  throw Error('unknown fixture command');
 }
 process.on('message',async message=>{
  try{const result=await dispatch(message.op,message.input||{});process.send({id:message.id,result});}
  catch{process.send({id:message.id,error:'fixture command failed'});}
 });
}
