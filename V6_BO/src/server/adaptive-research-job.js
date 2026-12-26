'use strict';
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const workerBudget=require('./worker-admission-budget');
if(!isMainThread){try{parentPort.postMessage({ok:true,result:require('../core/adaptive-market-lab').runAdaptiveResearch(workerData)});}catch(e){parentPort.postMessage({ok:false,error:String(e.message).slice(0,200)});}}
const runs=require('./research-run-state').createRunState();
let active=false;
function runAdaptiveJob(payload,{timeoutMs=30000,owner=null}={}){
 if(active)return Promise.resolve({ok:false,error:'自适应研究任务正在运行'});
 const lease=workerBudget.tryAcquire('adaptive-research');
 if(!lease)return Promise.resolve({ok:false,error:'自适应研究任务正在运行'});active=true;
 return new Promise(resolve=>{let worker,timer,done=false;const finish=async (result,stopReason)=>{if(done)return;done=true;clearTimeout(timer);
      receipt.stopping();
      await lease.stop(stopReason);
      receipt.finish(result?.ok,stopReason);
      active=false;resolve(result);
    };
    const receipt=runs.begin(owner,()=>finish({ok:false,error:'研究任务已取消'},'cancelled'));
 try{worker=lease.watch(new Worker(__filename,lease.options(payload)));worker.once('message',finish);worker.once('error',()=>finish({ok:false,error:'自适应研究执行失败'}));worker.once('exit',()=>{if(!done)finish({ok:false,error:'自适应研究异常退出'});});timer=setTimeout(()=>finish({ok:false,error:'自适应研究超过时限'},'timeout'),timeoutMs);}catch{finish({ok:false,error:'自适应研究无法启动'},'start-failed');}
 });
}
module.exports={readStatus:runs.read,cancel:runs.cancel,runAdaptiveJob};
