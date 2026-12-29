'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {acquireAccountGuard}=require('../core/account-process-lock');
const {readBoundedJsonEvidence}=require('../core/bounded-evidence-json');
const {writePrivateSettings}=require('./settings-paths');
const {closeAt,closeWindow,nextDay}=require('./personal-daily-store');
const hash=x=>createHash('sha256').update(x).digest('hex');

// Keep the original f70ee237 trend scheduler's exclusion and fault boundary.
// One timer reconciles the owner files and the independently gated provider.
const _taskBusy = new Map();   // name -> { startedAt, warned }
function guard(name, fn) {
  const invoke = async (observed, ...a) => {
    const at = _taskBusy.get(name);
    if (at !== undefined) {
      if (!at.warned && Date.now() - at.startedAt >= 15 * 60 * 1000) {
        at.warned = true;
        console.error(`[guard:${name}] 任务超过15分钟仍未结束，保留互斥锁`);
      }
      return;
    }
    _taskBusy.set(name, { startedAt: Date.now(), warned: false });
    // ⛔ catch 不能省：setInterval 回调返回的 promise 没有任何人接，
    //    任务未在本地捕获异常就可能触发全局致命退出；必须保留任务级捕获。
    //    周期性任务的正确语义是"这轮失败、下轮再来"，不是把异常抛给空气。
    try { return await fn(...a); }
    catch (e) { console.error(`[guard:${name}]`, "本轮任务异常，已隔离，等待下一轮");
      if (observed) throw Error('scheduled task failed');
    }
    finally { _taskBusy.delete(name); }
  };
  const guarded=(...args)=>invoke(false,...args);
  Object.defineProperty(guarded,'tracedCall',{value:()=>invoke(true)});
  return guarded;
}

function stamp(file){
 try{
  const s=fs.lstatSync(file,{bigint:true});
  if(!s.isFile())throw Error('档案路径无效');
  return [s.dev,s.ino,s.size,s.ctimeNs,s.mtimeNs].join(':');
 }catch(e){if(e.code==='ENOENT')return '-';throw e;}
}
const limits={localOnly:true,rejectPublic:true,requireMode600:true,maxBytes:64*1024*1024};
function checkpointPath(file,kind,day){
 return path.join(path.dirname(file),'personal-observations',kind+'-'+day+'.json');
}
function readCheckpoint(file,kind,day){
 const target=checkpointPath(file,kind,day);
 if(stamp(target)==='-')return null;
 const {data}=readBoundedJsonEvidence(target,limits);
 if(!data?.body||hash(JSON.stringify(data.body))!==data.sha256||
    data.body.kind!==kind||data.body.scan?.day!==day||data.body.scan.canNotify!==false||
    data.body.scan.canTrade!==false||data.body.scan.learningEligible!==false||
    !Number.isSafeInteger(data.body.completedAt)||data.body.completedAt>Date.now())
  throw Error('日线检查点校验失败');
 return data.body;
}
// The worker validates the source book first. Never load a checkpoint as
// an independent data feed, even when its checksum matches.
function restoreFor(file,engine){
 return (book,day)=>{
  const saved=readCheckpoint(file,book.kind,day);
  if(saved?.engine!==engine||saved.version!==book.version)return null;
  return saved.scan;
 };
}
function stale(day){
 if(!day)return null;
 const next=nextDay(day);
 return next?Date.now()>=closeAt(next):null;
}
function createDailyScheduler({file,engine,read,consume,inbox,pools,updated,onChange=()=>{},market,interval=require('../core/refresh-cadence').REFRESH_LAYERS.focus.producerMs}){
 const dir=path.dirname(file);
 const empty={day:null,kind:null,count:null,completedAt:null,fullMarket:false,canNotify:false};
 let state={...empty,status:'idle'},fd,timer,observed=null,closed=false,dirty=false;
 const key='personal-daily:'+file;
 function originals(){
  const target=path.join(dir,'personal-originals');
  try{
   if(!fs.lstatSync(target).isDirectory())throw Error('日线原件目录无效');
   return hash(fs.readdirSync(target).sort().filter(n=>/^[a-f0-9]{64}$/.test(n))
    .map(n=>n+':'+stamp(path.join(target,n))).join('/'));
  }catch(error){if(error.code==='ENOENT')return '-';throw error;}
 }
 const source=()=>[closeWindow(Date.now()),stamp(file),originals(),stamp(path.join(__dirname,'../../config/personal-archive-20261225.json.gz')),
  stamp(path.join(__dirname,'../../config/personal-names-20261229.json.gz'))].join('/');
 const primary=()=>{
  if(fd==null||closed)return false;
  try{
   const a=fs.fstatSync(fd),b=fs.lstatSync(file+'.guard');
   return b.isFile()&&b.nlink===1&&a.dev===b.dev&&a.ino===b.ino;
  }catch{return false;}
 };
 function capture(result,review,startedAt,expected){
  const {ok,kind,version,source:label,importedAt,days,localVersion,localAvailable,nameDay,priceBasis,...scan}=result;
  const body={engine,kind,version,source:label,receivedAt:importedAt,sourceAt:null,
   startedAt,completedAt:Date.now(),scan,review};
  const text=JSON.stringify({body,sha256:hash(JSON.stringify(body))});
  if(Buffer.byteLength(text)>limits.maxBytes||body.completedAt<startedAt)throw Error('检查点时钟或大小异常');
  const target=checkpointPath(file,kind,scan.day);
  const parent=path.dirname(target);
  fs.mkdirSync(parent,{recursive:true,mode:0o700});
  if(!fs.lstatSync(parent).isDirectory())throw Error('检查点目录无效');
  writePrivateSettings(target,text,{beforeRename(){
   if(!primary()||source()!==expected)throw Error('日线写入依据变化');
  }});
  return body;
 }
 async function scan(){
  if(closed)return;
  try{
   if(fd==null){
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    if(!fs.lstatSync(dir).isDirectory())throw Error('私有目录异常');
    fd=acquireAccountGuard(file);
   }
   if(!primary())throw Error('锁身份异常');
   // Recover the last committed batch before admitting any pending file.
   if(observed===null&&inbox)dirty=true;
   else if(inbox?.poll(primary,changed)){updated();dirty=true;}
   const current=source();
   if(current===observed)return;
   state={...empty,status:'running'};
   const startedAt=Date.now(),first=await read({});
   if(first.status!==200)throw Error('未能完成扫描');
   const r=first.result;
   let saved=readCheckpoint(file,r.kind,r.day);
   const restored=saved?.engine===engine&&saved.version===r.version;
   if(!restored){
    const review=await read({kind:r.kind,version:r.version,day:r.day,view:'review'});
    if(review.status!==200)throw Error('复盘未完成');
    if(!primary()||current!==source()){dirty=true;return;}
    saved=capture(r,review.result,startedAt,current);
   }
   if(!primary()||current!==source()){dirty=true;return;}
   observed=current;
   state={...empty,status:r.status,day:r.day,kind:r.kind,scope:r.scope,assessed:r.assessed,
    count:r.count,completedAt:saved.completedAt,restored};
   const publication={kind:saved.kind,day:saved.scan.day,completedAt:saved.completedAt,
    steadyUp:saved.scan.steadyUp};
   const result=await consume?.(publication);
   if(result)state.delivery={status:result.status,reason:result.reason,receiverConfirmed:false};
   onChange();
  }catch(error){
   observed=null;dirty=false;
   const wasReady=state.completedAt!=null;
   state={...empty,status:error.lockCode==='ACCOUNT_BUSY'?'standby':'error'};
   if(wasReady)onChange();
  }
 }
 let draining;
 const drain=guard(key,async()=>{
  do{dirty=false;await scan();if(primary())await pools?.poll(primary,changed);}while(dirty&&!closed);
 });
 // Producers await the entire drain, even if fs.watch woke it first.
 // A late change after the final iteration starts a new drain.
 function run(){
  if(!draining)draining=drain().finally(()=>{
   draining=null;
   if(dirty&&!closed)return run();
  });
  return draining;
 }
 function start(){
  if(timer||closed)return;
  timer=setInterval(()=>{if(primary())market?.poll(primary,changed);void run();},interval);
  timer.unref();
  return run().then(()=>{if(primary())market?.poll(primary,changed);});
 }
 function changed(){dirty=true;return run();}
 function close(){
  closed=true;clearInterval(timer);inbox?.close();pools?.close();
  if(fd!=null)fs.closeSync(fd);
  fd=null;
 }
 return {start,changed,close,primary,status:()=>({...state,stale:stale(state.day),market:market?.status(),inbox:inbox?.view()})};
}
module.exports={createDailyScheduler,restoreFor,readCheckpoint};
