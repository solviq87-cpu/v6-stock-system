// Private-only additions to the inherited compound preload; no core/helper mutation.
'use strict';
const inherited=require('./compound-worker-preload.cjs');
function build(original){
 const base=inherited.build(original);let source=base.source;const edits=[...base.edits];
 const worker=String.raw`const {parentPort,workerData}=require('node:worker_threads');
 const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
 require(workerData.budget);const {scanUniverse}=require(workerData.scanner);
 function ticks(){const raw=fs.readFileSync('/proc/thread-self/stat','utf8'),p=raw.slice(raw.lastIndexOf(')')+2).split(' ');return Number(p[11])+Number(p[12]);}
 const inputSha256=crypto.createHash('sha256').update(JSON.stringify(workerData.stocks)).digest('hex');
 const startNs=process.hrtime.bigint().toString(),cpu=ticks();parentPort.postMessage({kind:'scan-start',startNs,inputSha256});
 try{const result=scanUniverse({stocks:workerData.stocks,now:workerData.now,maxAgeMs:900000,requireReal:false});
 const endNs=process.hrtime.bigint().toString(),raw=JSON.stringify(result);fs.writeFileSync(path.join(process.cwd(),'tmp','five-fault-scan.raw.json'),raw,{flag:'wx',mode:0o600});
 parentPort.postMessage({kind:'scan-result',startNs,endNs,inputSha256,resultSha256:crypto.createHash('sha256').update(raw).digest('hex'),cpuTicks:ticks()-cpu,total:result.total,eligible:result.eligible,rejected:result.rejected,simulated:result.simulated,counts:{usable:result.items.filter(x=>x.quality.usable).length,fresh:result.items.filter(x=>x.quality.fresh).length},canTrade:false,synthetic:true});
 }catch(e){parentPort.postMessage({kind:'scan-failed',startNs,endNs:process.hrtime.bigint().toString(),name:e.name,message:e.message});}`;
 const addition=String.raw`
 let fiveMarket=null,fiveMarketReady=null,fiveMarketDone=null,fiveMarketResolve=null,fiveReadyResolve=null;
 const fiveNow=()=>process.hrtime.bigint().toString();
`;
 function one(before,after,label){if(source.split(before).length!==2)throw Error('FIVE_PATCH_ANCHOR_'+label);source=source.replace(before,after);edits.push({label,before,after});}
 one(" const holds=new Map();let runtime=null,dispatches=0,work=null,completion=null,resolveWork=null;", " const holds=new Map();let runtime=null,dispatches=0,work=null,completion=null,resolveWork=null;"+addition,'five-private-state');
 const ops=String.raw`
  if(op==='five-market-start'){
   if(fiveMarket||!Array.isArray(input.stocks)||input.stocks.length!==600)throw Error('FIVE_SCAN_BOUND');
   const lease=budget.tryAcquire('public-factor');if(!lease)throw Error('FIVE_SCAN_ADMISSION');
   fiveMarketReady=new Promise(r=>{fiveReadyResolve=r;});fiveMarketDone=new Promise(r=>{fiveMarketResolve=r;});fiveMarket={atNs:fiveNow(),completed:false};
   const worker=lease.watch(new Worker(MARKET_WORKER_SOURCE,{eval:true,...lease.options({stocks:input.stocks,now:input.now,budget:path.join(root,'src/server/worker-admission-budget'),scanner:path.join(root,'src/strategy/universe-scanner')})}));
   let ended=false;const finish=async(value)=>{if(ended)return;ended=true;await lease.stop();fiveMarket.completed=true;fiveMarket.result=value;fiveMarketResolve(value);};
   worker.on('message',value=>{if(value.kind==='scan-start'){fiveMarket.start=value;fiveReadyResolve(value);}else void finish(value);});
   worker.once('error',()=>{fiveReadyResolve({kind:'scan-start-failed'});void finish({kind:'scan-worker-error',endNs:fiveNow()});});
   worker.once('exit',()=>{if(!ended){fiveReadyResolve({kind:'scan-start-failed'});void finish({kind:'scan-worker-exit',endNs:fiveNow()});}});
   return {started:true,atNs:fiveMarket.atNs};
  }
  if(op==='five-market-ready')return fiveMarketReady;
  if(op==='five-market-wait')return fiveMarketDone;
  if(op==='five-backlog'){
   const run=require(path.join(root,'src/server/research-workspace-job')).runWorkspaceJob;
   const atNs=fiveNow(),events=[];const tasks=[0,1].map(i=>run({action:'daily-pick-read',root:path.join(root,'data','five-fault-picks-'+i),workspaceRoot:path.join(root,'data','five-fault-workspace-'+i)},{authorize:()=>false}).then(value=>{events.push({id:i,settledNs:fiveNow(),ok:value?.ok??null,code:value?.code??null});return value;}));
   const overflow=await run({action:'daily-pick-read',root:path.join(root,'data','five-fault-picks-overflow'),workspaceRoot:path.join(root,'data','five-fault-overflow')},{authorize:()=>false});
   const overflowNs=fiveNow();await Promise.allSettled(tasks);return {enqueuedNs:atNs,overflowNs,overflow:{ok:overflow?.ok??null,code:overflow?.code??null},events,finishedNs:fiveNow()};
  }
`;
 one(" async function dispatch(op,input){", " const MARKET_WORKER_SOURCE="+JSON.stringify(worker)+";\n async function dispatch(op,input){"+ops,'five-original-scanner-and-workspace-tail');
 return {source,edits};
}
module.exports={build};
