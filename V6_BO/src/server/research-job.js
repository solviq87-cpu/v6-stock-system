'use strict';
const {Worker}=require('node:worker_threads');
const workerBudget=require('./worker-admission-budget');
const runs=require('./research-run-state').createRunState();
let active=false;
function runResearchJob(payload,{timeoutMs=30000,owner=null}={}){
  if(active)return Promise.resolve({ok:false,error:'研究任务正在运行，请稍后重试'});
  const lease=workerBudget.tryAcquire('research');
  if(!lease)return Promise.resolve({ok:false,error:'研究任务正在运行，请稍后重试'});
  active=true;
  return new Promise(resolve=>{
    let worker,timer,done=false;
    const finish=async (result,stopReason)=>{if(done)return;done=true;clearTimeout(timer);
      receipt.stopping();
      await lease.stop(stopReason);
      receipt.finish(result?.ok,stopReason);
      active=false;resolve(result);
    };
    const receipt=runs.begin(owner,()=>finish({ok:false,error:'研究任务已取消'},'cancelled'));
    try{
      worker=lease.watch(new Worker(require.resolve('./research-worker'),lease.options(payload)));
      worker.once('message',finish);worker.once('error',()=>finish({ok:false,error:'研究任务执行失败'}));
      worker.once('exit',()=>{if(!done)finish({ok:false,error:'研究任务异常退出'});});
      timer=setTimeout(()=>finish({ok:false,error:'研究任务超过30秒限制'},'timeout'),timeoutMs);
    }catch{finish({ok:false,error:'研究任务无法启动'},'start-failed');}
  });
}
module.exports={readStatus:runs.read,cancel:runs.cancel,runResearchJob};
