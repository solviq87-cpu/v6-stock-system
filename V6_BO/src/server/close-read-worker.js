'use strict';
const {Worker}=require('node:worker_threads');
const budget=require('./worker-admission-budget');

// Only for pure reads. A disconnected HTTP client cannot cancel another
// reader's work, and the lease remains held until the worker really exits.
function startCloseRead(file,payload,timeoutMs){
 const lease=budget.tryAcquire('close-review');
 if(!lease)throw Object.assign(Error('收盘复核工作槽繁忙'),{code:'CLOSE_BUSY'});
 let settled=false,timer,finish;
 const result=new Promise((resolve,reject)=>{
  finish=async (error,value,reason)=>{
   if(settled)return;
   settled=true;
   clearTimeout(timer);
   await lease.stop(reason);
   if(error)reject(error);else resolve(value);
  };
  try{
   const worker=lease.watch(new Worker(file,lease.options(payload)));
   worker.once('message',value=>finish(null,value));
   worker.once('error',()=>finish(Error('收盘复核计算异常')));
   worker.once('exit',()=>finish(Error('收盘复核提前退出')));
   timer=setTimeout(()=>finish(Object.assign(Error('收盘复核超时'),{code:'CLOSE_TIMEOUT'}),null,'timeout'),timeoutMs);
   timer.unref();
  }catch{finish(Error('收盘复核无法启动'),null,'start-failed');}
 });
 return {result,cancel:()=>finish(Error('收盘复核已取消'),null,'cancelled')};
}

function sharedRead(pending,key,start,signal){
 signal?.throwIfAborted();
 let job=pending.get(key);
 if(!job){
  const task=start();
  job={cancel:task.cancel,session:task.session,readBoards:task.readBoards,readers:new Set()};
  pending.set(key,job);
  function settle(error,value){
   if(pending.get(key)!==job)return;
   pending.delete(key);
   if(!error)try{task.validate(value);}catch(e){error=e;}
   for(const reader of job.readers)reader.finish(error,value);
  }
  task.result.then(value=>settle(null,value),error=>settle(error));
 }
 return new Promise((resolve,reject)=>{
  const reader={finish(error,value){
   signal?.removeEventListener('abort',abort);
   job.readers.delete(reader);
   if(error)reject(error);else resolve(value);
  }};
  function abort(){
   reader.finish(signal.reason||Error('读取已取消'));
   if(!job.readers.size&&pending.get(key)===job){
    pending.delete(key);
    job.cancel();
   }
  }
  job.readers.add(reader);
  signal?.addEventListener('abort',abort,{once:true});
  if(signal?.aborted)abort();
 });
}
module.exports={startCloseRead,sharedRead};
