// Private fixture component-load mapping only; original core/helper bytes unchanged.
'use strict';
function build(original){
 let source=original;const edits=[];
 const worker=String.raw`const {parentPort,workerData}=require('node:worker_threads'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
 require(workerData.budget);const root=process.cwd(),role=workerData.role,flag=new Int32Array(workerData.startFlag);
 const sha=x=>crypto.createHash('sha256').update(x).digest('hex'),ns=()=>process.hrtime.bigint().toString();
 const ticks=()=>{const raw=fs.readFileSync('/proc/thread-self/stat','utf8'),p=raw.slice(raw.lastIndexOf(')')+2).split(' ');return {user:Number(p[11]),system:Number(p[12])};};
 let replay,provenance,D,S,K;if(role==='backtest'){({replayPaperAccount:replay,auditPaperReplayProvenance:provenance}=require(path.join(root,'src/core/paper-replay')));}else{D=require(path.join(root,'src/core/research-workspace-decision'));S=require(path.join(root,'src/core/research-workspace-store'));K=require(path.join(root,'src/core/research-knowledge-index'));}
 parentPort.postMessage({kind:'ready',role,atNs:ns()});Atomics.wait(flag,0,0,10000);
 if(Atomics.load(flag,0)!==1)throw Error('THREE_START_GATE_NOT_RELEASED');
 const startNs=ns(),cpu=ticks(),result={role,startNs,inputSha256:sha(JSON.stringify(workerData.input)),algorithmStarted:true};
 parentPort.postMessage({kind:'algorithm-start',role,startNs});
 try{
  if(role==='backtest'){
   const report=replay(workerData.input);const raw=JSON.stringify(report);fs.writeFileSync(path.join(root,'tmp','three-backtest.raw.json'),raw,{flag:'wx',mode:0o600});
   result.mode=report.mode;result.signals=report.signals.length;result.equityRows=report.equity.length;result.orders=report.orders.length;result.filled=report.orders.filter(x=>x.status==='filled').length;result.provenanceAudit=provenance(report);result.accountReconciliationOk=report.accountReconciliation.ok;result.canTrade=report.canTrade;result.reportSha256=sha(raw);result.paperMetricsAreSynthetic=true;
  }else{
   const workspace=path.join(root,'data','three-learning'),processed=[];result.analysisAttempts=0;result.knowledgeAttempts=0;
   for(let i=0;i<workerData.input.length;i++){
    result.analysisAttempts++;const decision=D.buildWorkspaceDecision(workerData.input[i]);const source=S.appendEvent(workspace,'analysis',decision,{requestId:'three_source_'+i,now:Date.now()});
    result.knowledgeAttempts++;const at=Date.now(),saved=K.saveKnowledge(workspace,{action:'record-knowledge',requestId:'three_knowledge_'+i,expectedRevision:i,value:{sourceId:source.hash,previousId:null,validUntil:at+60000}},{now:at,beforeCommit:()=>workspace===path.join(root,'data','three-learning')});
    const asOf=Date.now(),context=K.readKnowledgeForDecision(workspace,{symbol:decision.symbol,provider:decision.provider,priceBasis:decision.priceBasis,decisionAt:saved.recordedAt,asOf});
    processed.push({sourceId:source.hash,recordId:saved.hash,sourceRecordedAt:source.recordedAt,knowledgeRecordedAt:saved.recordedAt,available:context.available,opposition:context.rows.map(x=>x.oppositionCount),canTrain:context.canTrain,canTrade:context.canTrade});
   }
   result.processed=processed;result.analysisSaved=processed.length;result.knowledgeSaved=processed.length;result.availableContexts=processed.filter(x=>x.available>0).length;result.events=S.readEvents(workspace).length;result.trained=0;result.autoPromotions=0;
  }
  result.success=true;
 }catch(e){result.success=false;result.error={name:e.name,code:e.code??null,message:'original algorithm rejected or failed; details retained privately'};fs.writeFileSync(path.join(root,'tmp','three-'+role+'-error.private.json'),JSON.stringify({name:e.name,code:e.code,message:e.message,stack:e.stack}),{flag:'wx',mode:0o600});}
 const end=ticks();result.endNs=ns();result.threadCpuTicks={user:end.user-cpu.user,system:end.system-cpu.system};parentPort.postMessage({kind:'algorithm-result',role,result});`;
 function one(before,after,label){if(source.split(before).length!==2)throw Error('THREE_PATCH_ANCHOR_'+label);source=source.replace(before,after);edits.push({label,before,after});}
 const ops=String.raw`
  if(op==='three-start'){
   if(three)throw Error('THREE_SINGLE_GROUP');const startFlag=new SharedArrayBuffer(4),roles=[['backtest','research',input.history],['learning','learning-runtime',input.knowledgeInputs]];
   three={startFlag,ready:[],starts:[],results:[],pending:2};threeReady=new Promise(r=>{readyResolve=r;});threeDone=new Promise(r=>{doneResolve=r;});
   for(const [role,kind,data]of roles){
    const lease=budget.tryAcquire(kind);if(!lease){three.ready.push({kind:'admission-rejected',role,atNs:process.hrtime.bigint().toString()});three.results.push({role,success:false,algorithmStarted:false,reason:'original-admission-rejected'});if(--three.pending===0)doneResolve(three.results);continue;}
    const worker=lease.watch(new Worker(THREE_WORKER_SOURCE,{eval:true,...lease.options({role,input:data,startFlag,budget:path.join(root,'src/server/worker-admission-budget')})}));let ended=false;
    const finish=async value=>{if(ended)return;ended=true;await lease.stop();three.results.push(value);if(--three.pending===0)doneResolve(three.results);};
    worker.on('message',value=>{if(value.kind==='ready'){three.ready.push(value);if(three.ready.length===2)readyResolve(three.ready);}else if(value.kind==='algorithm-start')three.starts.push(value);else if(value.kind==='algorithm-result')void finish(value.result);});
    worker.once('error',()=>{three.ready.push({kind:'worker-error',role});readyResolve(three.ready);void finish({role,success:false,algorithmStarted:false,reason:'actual-worker-error'});});worker.once('exit',()=>{if(!ended){readyResolve(three.ready);void finish({role,success:false,algorithmStarted:false,reason:'actual-worker-exit'});}});
   }
   if(three.ready.length===2)readyResolve(three.ready);return {created:true,budget:budget.stats()};
  }
  if(op==='three-ready')return threeReady;
  if(op==='three-release'){
   if(!three||three.ready.length!==2||three.ready.some(x=>x.kind!=='ready'))throw Error('THREE_READY_REJECTED');
   const third=budget.tryAcquire('public-factor'),thirdAdmitted=Boolean(third);if(third)await third.stop();
   const atNs=process.hrtime.bigint().toString();Atomics.store(new Int32Array(three.startFlag),0,1);Atomics.notify(new Int32Array(three.startFlag),0,2);return {atNs,thirdAdmitted,budget:budget.stats()};
  }
  if(op==='three-state')return {atNs:process.hrtime.bigint().toString(),ready:three?.ready,starts:three?.starts,results:three?.results,budget:budget.stats()};
  if(op==='three-wait')return threeDone;
`;
 one(" const holds=new Map();let runtime=null,dispatches=0,work=null,completion=null,resolveWork=null;", " const holds=new Map();let runtime=null,dispatches=0,work=null,completion=null,resolveWork=null;let three=null,threeReady=null,threeDone=null,readyResolve=null,doneResolve=null;",'private-three-state');
 one(" async function dispatch(op,input){", " const THREE_WORKER_SOURCE="+JSON.stringify(worker)+";\n async function dispatch(op,input){"+ops,'actual-backtest-and-learning-workers');return {source,edits,workerSource:worker};
}
module.exports={build};
