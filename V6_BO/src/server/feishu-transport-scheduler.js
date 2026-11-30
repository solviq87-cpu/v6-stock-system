'use strict';

const {performance}=require('node:perf_hooks');

// This gate shares only request-start capacity. Each caller keeps its own
// queue, receipt watchdog and authorization checks; a hung ordinary request
// must not hold the security lane's next available platform slot.
function createFeishuTransportScheduler({minGap=1200,maxQueuedPerKey=64,maxKeys=128,
  now=()=>performance.now(),setTimer=setTimeout,clearTimer=clearTimeout}={}){
  if(!Number.isSafeInteger(minGap)||minGap<1||!Number.isSafeInteger(maxQueuedPerKey)||maxQueuedPerKey<1||
    !Number.isSafeInteger(maxKeys)||maxKeys<1||[now,setTimer,clearTimer].some(fn=>typeof fn!=='function'))
    throw TypeError('invalid Feishu transport scheduler options');
  const states=new Map(),counts={granted:0,rejected:0,callbackErrors:0};
  let lastClock=null,faulted=false;
  const rank=value=>value==='P0'?0:value==='P1'?1:value==='P2'?2:3;

  function reject(job,message,outcome='blocked'){
    if(job.settled)return;
    job.settled=true;counts.rejected++;
    const callback=job.reject;job.run=null;job.reject=null;
    try{callback(message,outcome);}catch{counts.callbackErrors++;}
  }
  function fail(message){
    if(faulted)return;
    faulted=true;
    const pending=[];
    for(const state of states.values()){
      if(state.timer){const timer=state.timer;state.timer=null;try{clearTimer(timer.id);}catch{}}
      pending.push(...state.jobs);state.jobs=[];
    }
    states.clear();
    for(const job of pending)reject(job,message);
  }
  function time(){
    let at;try{at=now();}catch{}
    if(!Number.isFinite(at)||at<0||lastClock!==null&&at<lastClock){
      fail('飞书出站时钟不可用，未发送');return null;
    }
    lastClock=at;return at;
  }
  function arm(key,state,delay){
    if(state.timer||faulted)return;
    const timer={id:null};state.timer=timer;
    try{timer.id=setTimer(()=>{
      if(state.timer!==timer||states.get(key)!==state)return;
      state.timer=null;pump(key,state);
    },Math.max(0,Math.ceil(delay)));}
    catch{state.timer=null;fail('飞书出站调度不可用，未发送');}
  }
  function pump(key,state){
    if(state.pumping||faulted)return;
    const at=time();if(at===null)return;
    const wait=state.lastAt===null?0:Math.max(0,minGap-(at-state.lastAt));
    if(wait>0){arm(key,state,wait);return;}
    if(!state.jobs.length){states.delete(key);return;}
    const job=state.jobs.shift();
    state.pumping=true;state.lastAt=at;counts.granted++;
    // Claim this slot before calling user code, including reentrant enqueue.
    job.settled=true;
    const run=job.run,failed=job.reject;job.run=null;job.reject=null;
    try{run();}catch{
      // A throwing transport callback can already have performed I/O.
      // Never release its slot or advertise an automatic safe retry.
      counts.rejected++;
      try{failed('结果未知：飞书出站调用异常','unknown');}catch{counts.callbackErrors++;}
    }finally{
      state.pumping=false;
      // Retain the bot's last start until its interval has elapsed, then
      // release idle history. Raw keys never appear in diagnostics.
      if(!faulted){const end=time();if(end!==null){
        // Authorization/signing may do synchronous work before starting I/O.
        // Counting from its return is conservative; counting from the earlier
        // slot grant could put two actual request starts too close together.
        state.lastAt=end;arm(key,state,minGap);
      }}
    }
  }

  function schedule({key,priority='P2',run,reject:rejected}={}){
    const job={priority:rank(priority),run,reject:typeof rejected==='function'?rejected:()=>{},settled:false};
    if(faulted){reject(job,'飞书出站调度不可用，未发送');return false;}
    if(typeof key!=='string'||!key||key.length>512||typeof run!=='function'||typeof rejected!=='function'){
      reject(job,'飞书出站请求无效，未发送');return false;
    }
    const at=time();if(at===null){reject(job,'飞书出站时钟不可用，未发送');return false;}
    let state=states.get(key);
    if(!state){
      if(states.size>=maxKeys){reject(job,'飞书出站通道已满，未发送');return false;}
      state={jobs:[],lastAt:null,timer:null,pumping:false};states.set(key,state);
    }
    let dropped=null;
    if(state.jobs.length>=maxQueuedPerKey){
      const lowest=state.jobs.at(-1).priority;
      const index=lowest>0&&lowest>=job.priority?state.jobs.findIndex(item=>item.priority===lowest):-1;
      if(index<0){reject(job,'飞书出站队列已满，未发送');return false;}
      [dropped]=state.jobs.splice(index,1);
    }
    const index=state.jobs.findIndex(item=>item.priority>job.priority);
    state.jobs.splice(index<0?state.jobs.length:index,0,job);
    // Insert first so a rejected callback cannot exceed the queue bound.
    if(dropped)reject(dropped,'飞书出站队列已满，该条未发送');
    if(!state.timer)pump(key,state);
    return true;
  }
  return {schedule,stats:()=>({...counts,keys:states.size,
    queued:[...states.values()].reduce((sum,state)=>sum+state.jobs.length,0),faulted})};
}

module.exports={createFeishuTransportScheduler};
