'use strict';
// Current-input inspection can be expensive; keep it off the quote polling thread.
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const workerBudget=require('./worker-admission-budget');
let active=false;
function runLearningRuntimeJob({probeModel=false}={}){
 if(typeof probeModel!=='boolean')return Promise.resolve({ok:false,httpStatus:400,error:'运行检查参数无效'});
 if(active)return Promise.resolve({ok:false,httpStatus:503,error:'运行检查正在进行，请稍后重试'});
 const lease=workerBudget.tryAcquire('learning-runtime');
 if(!lease)return Promise.resolve({ok:false,httpStatus:503,error:'运行检查正在进行，请稍后重试'});
 active=true;
 return new Promise(resolve=>{
  let worker,timer,settled=false;
  const finish=async (result,stopReason)=>{
   if(settled)return;settled=true;clearTimeout(timer);
   await lease.stop(stopReason);active=false;resolve(result);
  };
  try{
   worker=lease.watch(new Worker(__filename,lease.options({kind:'learning-runtime',probeModel})));
   worker.once('message',result=>finish(result));
   worker.once('error',()=>finish({ok:false,httpStatus:503,error:'运行检查未完成，请稍后重试'}));
   worker.once('exit',()=>finish({ok:false,httpStatus:503,error:'运行检查已停止，请稍后重试'}));
   timer=setTimeout(()=>finish({ok:false,httpStatus:503,error:'运行检查超过时限，请缩小私有研究输入后重试'},'timeout'),15000);
  }catch{void finish({ok:false,httpStatus:503,error:'运行检查无法启动'},'start-failed');}
 });
}
if(!isMainThread&&workerData?.kind==='learning-runtime'){
 Promise.resolve().then(()=>require('../core/learning-runtime-preflight').inspectLearningRuntime({probeModel:workerData.probeModel}))
  .then(result=>parentPort.postMessage({ok:true,result}))
  .catch(()=>parentPort.postMessage({ok:false,httpStatus:422,error:'运行配置或私有研究证据无法核对'}));
}
module.exports={runLearningRuntimeJob};
