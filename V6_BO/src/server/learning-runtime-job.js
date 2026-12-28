'use strict';
// Current-input inspection can be expensive; keep it off the quote polling thread.
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const workerBudget=require('./worker-admission-budget');
let active=false;
let lastSuccessfulCheck=null;
function capacity(){
 const budget=workerBudget.stats();
 const {active,maxWorkers}=budget.background;
 const job=budget.jobs.find(entry=>entry.type==='learning-runtime');
 return {scope:budget.scope,active,maxWorkers:budget.adaptiveAdmission.maxNewBackgroundWorkers??maxWorkers,
  declaredOldGenerationSizeMb:job.declaredOldGenerationSizeMb,admitted:job.admitted,rejected:job.rejected,
  paused:budget.optionalAdmission.pausedKinds.includes('learning-runtime')||
    budget.runtimeOptionalAdmission.pausedKinds.includes('learning-runtime'),
  hostCapacityCertified:false};
}
// A clock rollback must not expose a future success on either response.
function visibleSuccess(cutoff=Date.now()){
 return lastSuccessfulCheck&&Number.isSafeInteger(cutoff)&&lastSuccessfulCheck.checkedAt<=cutoff&&
   lastSuccessfulCheck.checkedAt<=Date.now()?{...lastSuccessfulCheck}:null;
}
function refused(httpStatus,error,reason){
 return {ok:false,httpStatus,error,reason,capacity:capacity(),lastSuccessfulCheck:visibleSuccess()};
}
function runLearningRuntimeJob({probeModel=false}={}){
 if(typeof probeModel!=='boolean')return Promise.resolve({ok:false,httpStatus:400,error:'运行检查参数无效'});
 if(active)return Promise.resolve(refused(503,'运行检查正在进行，请稍后重试','busy'));
 const lease=workerBudget.tryAcquire('learning-runtime');
 if(!lease){
  const reason=capacity().paused?'paused':'capacity-unavailable';
  return Promise.resolve(refused(503,reason==='paused'?'研究运行检查已暂停':'研究工作进程容量暂不可用，请稍后重试',reason));
 }
 active=true;
 return new Promise(resolve=>{
  let worker,timer,settled=false;
  const finish=async (result,stopReason)=>{
   if(settled)return;settled=true;clearTimeout(timer);
   await lease.stop(stopReason);active=false;
   if(!result.ok){resolve(refused(result.httpStatus,result.error,result.reason));return;}
   const report=result.result;
   if(report.overall==='ready-for-research'&&Number.isSafeInteger(report.checkedAt)&&report.checkedAt>0&&report.checkedAt<=Date.now()&&
      report.configuration?.status==='configured'&&['preview-ready','unchanged'].includes(report.current?.status)&&
      (report.model?.status==='verified'&&report.model.checkedAt===report.checkedAt||!probeModel&&report.model?.status==='disabled'))
    lastSuccessfulCheck={checkedAt:report.checkedAt,kind:probeModel?'model-digest':'research-preflight'};
   resolve({...result,result:{...report,capacity:capacity(),lastSuccessfulCheck:visibleSuccess(report.checkedAt),productionReady:null}});
  };
  try{
   worker=lease.watch(new Worker(__filename,lease.options({kind:'learning-runtime',probeModel})));
   worker.once('message',result=>finish(result));
   worker.once('error',()=>finish({ok:false,httpStatus:503,error:'运行检查未完成，请稍后重试',reason:'worker-error'}));
   worker.once('exit',()=>finish({ok:false,httpStatus:503,error:'运行检查已停止，请稍后重试',reason:'worker-exit'}));
   timer=setTimeout(()=>finish({ok:false,httpStatus:503,error:'运行检查超过时限，请缩小私有研究输入后重试',reason:'timeout'},'timeout'),15000);
  }catch{void finish({ok:false,httpStatus:503,error:'运行检查无法启动',reason:'start-failed'},'start-failed');}
 });
}
if(!isMainThread&&workerData?.kind==='learning-runtime'){
 Promise.resolve().then(()=>require('../core/learning-runtime-preflight').inspectLearningRuntime({probeModel:workerData.probeModel}))
  .then(result=>parentPort.postMessage({ok:true,result}))
  .catch(()=>parentPort.postMessage({ok:false,httpStatus:422,error:'运行配置或私有研究证据无法核对',reason:'invalid-evidence'}));
}
module.exports={runLearningRuntimeJob};
