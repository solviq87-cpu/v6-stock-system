'use strict';
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const workerBudget=require('./worker-admission-budget');
const {requestCommit,answerCommit}=require('./worker-commit-permit');
const {noticeAuthorityVersion}=require('../research/shortline-notice-scheduler');
const denied=()=>({ok:false,httpStatus:403,code:'WORKSPACE_AUTH_REVOKED',error:'原采集授权或主实例角色已变化'});
const active=new Set();
const busy=()=>Promise.resolve({ok:false,code:'WORKSPACE_BUSY',error:'股票观察任务正在运行'});
// C26 reads status, the public sector archive and a stock's existing history
// concurrently. Serialize at most one of each, without holding worker slots
// while waiting. Neither capture jobs nor automatic work join this queue.
const readers=new Set();
let readTail=null;
function runStockObservationJob(payload,options={},permission={}){
 const action=options.action;
 if(options.jobGroup!=null||permission.authorize!==undefined||
    !['status','read-public-sectors','read'].includes(action))
   return runWorker(payload,options,permission);
 if(readers.has(action))return busy();
 const epoch=noticeAuthorityVersion(),input={...payload},settings={...options};
 const start=()=>epoch===noticeAuthorityVersion()?runWorker(input,settings):denied();
 readers.add(action);
 const task=Promise.resolve(readTail?readTail.then(start):start())
  .then(result=>epoch===noticeAuthorityVersion()?result:denied())
  .finally(()=>{
    readers.delete(action);
    if(readTail===task)readTail=null;
  });
 readTail=task;
 return task;
}
function runWorker(payload,options,{authorize}={}){
 const group=options.jobGroup==='automatic'?'automatic':'interactive';
 // Automated selection research cannot infer permission merely from an
 // unchanged role epoch. Require the existing caller's explicit authority.
 if(group==='automatic'&&typeof authorize!=='function')return Promise.resolve(denied());
 const guarded=group==='automatic'||authorize!==undefined,epoch=guarded?noticeAuthorityVersion():null;
 let revoked=false;
 const allowed=()=>{
  if(!guarded)return true;
  try{if(epoch!==noticeAuthorityVersion()||authorize!==undefined&&authorize()!==true||epoch!==noticeAuthorityVersion())revoked=true;}
  catch{revoked=true;}
  return !revoked;
 };
 if(!allowed())return Promise.resolve(denied());
 if(active.has(group))return busy();
 const lease=workerBudget.tryAcquire('stock-observation');
 if(!lease)return busy();
 active.add(group);
 return new Promise(resolve=>{
  let worker,timer,done=false,progress=null;
  const permit=guarded?new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT):null;
  const finish=async result=>{if(done)return;done=true;clearTimeout(timer);try{await lease.stop();}finally{
   // A failed diagnostic write must not turn an already-stopped worker into a
   // permanently busy group, or replace its original failure with a rejection.
   if(!options.action&&options.workspaceRoot&&!result.ok&&result.code!=='WORKSPACE_AUTH_REVOKED'&&allowed()){
    try{result.diagnosticId=require('../core/research-workspace').saveDiagnostic(options,{symbol:payload?.symbol||null,provider:payload?.provider||null,status:'failed',stages:progress||[],errorCode:'CAPTURE_JOB_FAILED',retry:'原始档案保留；检查最后阶段后使用原入口重试'},guarded?allowed:undefined);
     if(!result.diagnosticId)result.diagnosticStatus='unavailable';}
    catch{result={...result,diagnosticId:null,diagnosticStatus:'unavailable'};}
   }
   active.delete(group);resolve(allowed()?result:denied());}};
  try{worker=lease.watch(new Worker(__filename,lease.options({payload,options,permit,__v6StockObservationJob:true})));
   worker.on('message',message=>{if(guarded&&message?.__v6CenterCommitAuthorization===true){answerCommit(permit,!done&&allowed());return;}if(message?.progress){progress=message.progress;return;}void finish(message);});worker.once('error',()=>finish({ok:false,error:'股票观察任务未完成'}));
   worker.once('exit',()=>finish({ok:false,error:'股票观察任务已停止'}));
   timer=setTimeout(()=>finish({ok:false,error:'股票观察任务超过55秒'}),55000);
  }catch{finish({ok:false,error:'无法启动股票观察任务'});}
 });
}
if(!isMainThread&&workerData?.__v6StockObservationJob===true){
 const {payload,options,permit}=workerData;
 let revoked=false;
 const assertCurrent=options.jobGroup==='automatic'||permit?()=>{
  if(!revoked&&requestCommit(permit,parentPort))return true;
  revoked=true;throw Object.assign(Error('采集授权已撤销'),{code:'WORKSPACE_AUTH_REVOKED'});
 }:undefined;
 const stages=[],capture=!options.action&&!!options.workspaceRoot;
 const onResearchStage=(stage,status)=>{const now=Date.now();if(status==='started')stages.push({stage,status,startedAt:now});else{const row=stages.findLast(r=>r.stage===stage&&r.status==='started');if(row)Object.assign(row,{status,finishedAt:now,durationMs:Math.max(0,now-row.startedAt)});}parentPort.postMessage({progress:stages});};
 Promise.resolve().then(()=>assertCurrent?.()).then(()=>options.action==='status'
  ?require('../core/stock-observation-monitor').readStockResearchStatus(options)
  :options.action==='read-public-sectors'
  ?require('../core/public-sector-research').readPublicSectorResearch(options.publicSectorRoot)
  :options.action==='capture-public-sectors'
  ?require('../core/public-sector-research').capturePublicSectorResearch(options.publicSectorRoot,payload,{assertCurrent})
  :options.action==='sector'
  ?require('../core/stock-observation-research').sectorCaptureResearch({captureRoot:options.sectorCaptureRoot,calendarFile:options.calendarFile,asOf:Date.now(),sectorIds:payload.sectorIds,directoryOnly:payload.directoryOnly===true})
  :options.action==='read'
  ?require('../core/stock-observation-research').readStockObservationResearch(payload,payload.provider==='sina'?
     {...options,verifiedSinaBars:require('./repair-pattern-observation-reader').verifiedSinaBars}:options)
  :require('../core/stock-observation-research').observeStock(payload,{...options,assertCurrent,...(capture?{onResearchStage}:{})}))
 .then(result=>{
  assertCurrent?.();
  if(!options.action&&options.workspaceRoot&&result?.stock){
   onResearchStage('封存研究工作区','started');
   try{result.workspace=require('../core/research-workspace').saveObservation(result,options,{stages,beforeCommit:assertCurrent});onResearchStage('封存研究工作区','completed');}
   catch{onResearchStage('封存研究工作区','failed');result.workspace={status:'failed',error:'研究工作区封存失败，原始观察与研究档案保留'};}
  }
  if(capture){const complete=result?.stock&&result?.analysis&&result?.workspace?.status==='saved'&&result?.memory?.status!=='failed'&&result?.researchFollowups?.status!=='blocked';
   result.workspaceDiagnosticId=require('../core/research-workspace').saveDiagnostic(options,{symbol:payload.symbol,provider:result?.stock?.provider||payload.provider||null,runId:result.workspace?.runId||null,status:complete?'completed':'partial',stages,blockers:result.readiness?.blockers||[]},assertCurrent);}
  assertCurrent?.();parentPort.postMessage({ok:true,result});
 }).catch(()=>parentPort.postMessage(revoked?denied():{ok:false,error:'股票参数、存储或研究输入无效'}));
}
module.exports={runStockObservationJob};
