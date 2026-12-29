'use strict';
// One worker serves the same immutable dated view to the scanner, list
// and review. No timer polls a vendor. Idle workers do not keep Node alive.
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const {createResearchReadReply}=require('./research-read-reply');
const {check,mergeBatch,DailyInputError}=require('./personal-daily-store');

const {createPools,rootOf}=require('./personal-pools');
const {createDailyScheduler,restoreFor}=require('./personal-daily-scheduler');
if(!isMainThread&&workerData?.role==='owner-daily'){
 const daily=require('./personal-daily').createPersonalDaily(workerData.file,{restore:restoreFor(workerData.file,workerData.engine)});
 parentPort.on('message',({id,query})=>{
  try{parentPort.postMessage({id,status:200,result:query.operation==='pools'
    ?require('../selection/scan').scan(rootOf(workerData.file),query.now,query.activeDigest,query.indices):daily.read(query)});}
  catch(error){
   const supplied=error instanceof DailyInputError;
   parentPort.postMessage({id,status:supplied?422:503,
    result:{ok:false,error:supplied?error.message:'日线读取失败，请核对私有档案和交易日历'}});
  }
 });
}

function createDailyRoute(file,{engine='personal.6',onChange,interval,consume,binding,marketOwner}={}){
 const inbox=require('./personal-inbox').createInbox(file,binding);
 const pools=createPools({file,engine,read,consume,onChange,activeDigest:()=>market.activeDigest(),index:()=>market.index()});
 const market=require('./personal-market').marketCycle(rootOf(file),{owner:marketOwner,focus:()=>pools.focus()});
 const scheduler=createDailyScheduler({file,engine,read,market,onChange,interval,consume,inbox,pools,updated:()=>epoch++});
 let worker,id=0,epoch=0;
 const pending=new Map();
 function stop(current){
  if(!current||worker!==current)return;
  worker=null;
  for(const entry of pending.values())entry.reject(Error('daily worker stopped'));
  pending.clear();
  void current.terminate().catch(()=>{});
 }
 function start(){
  const w=new Worker(__filename,{workerData:{role:'owner-daily',file,engine}});
  w.on('message',({id,status,result})=>{
   if(w!==worker)return;
   const entry=pending.get(id);
   if(!entry)return;
   pending.delete(id);
   entry.resolve({status,result});
   if(!pending.size)w.unref();
  });
  w.on('error',()=>stop(w));
  w.on('exit',()=>stop(w));
  return w;
 }
 function read(query){
  const key=JSON.stringify([epoch,query]);
  for(const entry of pending.values())if(entry.key===key)return entry.job;
  check(pending.size<12,'日线正在处理，请稍后再试');
  worker??=start();
  worker.ref();
  const entry={key};
  entry.job=new Promise((resolve,reject)=>{Object.assign(entry,{resolve,reject});});
  pending.set(++id,entry);
  worker.postMessage({id,query});
  return entry.job;
 }
 async function serve({req,res,u,body,owner,device,canImport:permitted}){
  const reply=createResearchReadReply(res,owner);
  if(!owner())return reply(403,{ok:false,locked:true});
  try{
   const dir=require('node:path').dirname(file);
   const prefs=require('node:path').join(dir,'personal-push-preferences.json');
   const {readPreferences,savePreferences,readDeliveryHistory}=require('./personal-delivery');
   const q=u.searchParams,canImport=()=>scheduler.primary()&&permitted();
   if(u.pathname==='/api/selection/pools'){
    if(req.method!=='GET')return reply(405,{ok:false});
    check(!q.size,'选股批次不接受外部参数');
    const {firstObservations,riskBasis,...published}=pools.view(scheduler.primary);
    if(published.marketRisk){
     const {turnoverHistory,...summary}=published.marketRisk;
     published.marketRisk=summary;
    }
    // Keep departed records private. Only the original entry for the
    // same pool and security can supply a same-day price comparison.
    const first=new Map((firstObservations||[]).map(r=>[r.poolId+'|'+r.code,r]));
    if(first.size)published.pools=published.pools.map(p=>p.status==='retained'?p:{...p,items:p.items.map(r=>{
     const past=first.get(p.id+'|'+r.code);
     if(!past||past.name!==r.name||past.day!==r.day||past.strategyVersion!==r.strategyVersion||
       past.selectedAt>=r.selectedAt||!past.entry)return r;
     return {...r,firstEntry:{...past.entry,at:past.selectedAt,signalId:past.signalId}};
    })});
    return reply(200,published);
   }
   if(req.method==='GET'&&q.get('view')==='rules'){
    check(q.size===1,'策略查询不接受其它参数');
    return reply(200,{ok:true,rules:require('../selection/research').catalogView()});
   }
   if(req.method==='GET'&&q.get('view')==='preferences'){
    check(q.size===1,'偏好查询不接受其它参数');
    const preferences=readPreferences(prefs);
    let history;
    try{history=readDeliveryHistory(require('node:path').join(dir,'personal-delivery.json'));}catch{history=null;}
    return reply(200,{ok:true,preferences,history,writable:canImport()});
   }
   if(req.method==='POST'){
    if(!canImport())return reply(403,{ok:false,error:'只能在本人安装的本机工作台导入'});
    check(!q.size,'导入参数请放在请求正文');
    let input;
    try{input=JSON.parse(body);}catch{throw new DailyInputError('导入内容无效');}
    if(input?.action==='preferences'){
     check(Object.keys(input).length===2&&input.preferences&&owner()&&canImport(),'通知偏好参数无效');
     try{return reply(200,{ok:true,preferences:savePreferences(prefs,input.preferences,()=>owner()&&canImport())});}
     catch(e){
      if(e.code==='CONFLICT')return reply(409,{ok:false,error:'偏好已更新，请重新读取'});
      if(e.code==='INVALID')throw new DailyInputError('通知偏好无效');
      throw e;
     }
    }
    if(input?.action==='inbox'){
     check(Object.keys(input).every(k=>['action','enabled','confirmed'].includes(k)),'收件目录参数无效');
     const result=inbox.configure(input,device,canImport);
     if(result.enabled)void scheduler.changed();
     return reply(200,result);
    }
    // Local, synchronous compare-and-swap under the established owner guard.
    // Recheck after parsing and again before replacing a private file.
    const result=mergeBatch(file,input,Date.now(),()=>owner()&&canImport());
    if(result.added){epoch++;void scheduler.changed();}
    return reply(200,{ok:true,...result});
   }
   if(req.method!=='GET'){
    res.setHeader('Allow','GET, POST');
    return reply(405,{ok:false,error:'请求方式无效'});
   }
   const keys=['kind','version','day','view'];
   for(const key of q.keys())check(keys.includes(key)&&q.getAll(key).length===1&&q.get(key).length<=64,
    '日线查询字段重复或无效');
   check(!q.has('view')||['scan','review'].includes(q.get('view')),'日线视图无效');
   const startEpoch=epoch;
   const {status,result}=await read({kind:q.get('kind')??undefined,version:q.get('version')??undefined,
    day:q.get('day')??undefined,view:q.get('view')??'scan'});
   if(epoch!==startEpoch)return reply(409,{ok:false,error:'档案已更新，请重新读取'});
   return reply(status,{...result,canImport:canImport()});
  }catch(e){
   const supplied=e instanceof DailyInputError;
   return reply(supplied?422:503,{ok:false,error:supplied?e.message:'档案读写失败，原记录保持不变'});
  }
 }
 return {serve,start:scheduler.start,status:scheduler.status,writable:scheduler.primary,close(){scheduler.close();stop(worker);}};
}
module.exports={createDailyRoute};
