'use strict';
// One lazy worker serves the same immutable dated view to the list, chart
// and review. No timer polls a vendor. Idle workers do not keep Node alive.
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const {createResearchReadReply}=require('./research-read-reply');
const {check,mergeBatch,DailyInputError}=require('./personal-daily-store');

if(!isMainThread&&workerData?.role==='owner-daily'){
 const daily=require('./personal-daily').createPersonalDaily(workerData.file);
 parentPort.on('message',({id,query})=>{
  try{parentPort.postMessage({id,status:200,result:daily.read(query)});}
  catch(error){
   const supplied=error instanceof DailyInputError;
   parentPort.postMessage({id,status:supplied?422:503,
    result:{ok:false,error:supplied?error.message:'日线读取失败，请核对私有档案和交易日历'}});
  }
 });
}

function createDailyRoute(file){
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
  const w=new Worker(__filename,{workerData:{role:'owner-daily',file}});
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
 async function serve({req,res,u,body,owner,canImport,changed}){
  const reply=createResearchReadReply(res,owner);
  if(!owner())return reply(403,{ok:false,locked:true});
  try{
   const chart=u.pathname==='/api/kline',q=u.searchParams;
   if(!chart&&req.method==='POST'){
    if(!canImport())return reply(403,{ok:false,error:'只能在本人安装的本机工作台导入'});
    check(!q.size,'导入参数请放在请求正文');
    let input;
    try{input=JSON.parse(body);}catch{throw new DailyInputError('导入内容无效');}
    // Local, synchronous compare-and-swap under the established owner guard.
    // Recheck after parsing and again before replacing a private file.
    const result=mergeBatch(file,input,Date.now(),()=>owner()&&canImport());
    if(result.added){epoch++;changed?.();}
    return reply(200,{ok:true,...result});
   }
   if(req.method!=='GET'){
    res.setHeader('Allow',chart?'GET':'GET, POST');
    return reply(405,{ok:false,error:'请求方式无效'});
   }
   const keys=chart?['scope','kind','version','day','code','period']:['kind','version','day','view'];
   for(const key of q.keys())check(keys.includes(key)&&q.getAll(key).length===1&&q.get(key).length<=64,
    '日线查询字段重复或无效');
   if(chart)check(q.get('scope')==='daily'&&q.get('period')==='day','仅支持同档案日线');
   else check(!q.has('view')||['scan','review'].includes(q.get('view')),'日线视图无效');
   const startEpoch=epoch;
   const {status,result}=await read({kind:q.get('kind')??undefined,version:q.get('version')??undefined,
    day:q.get('day')??undefined,view:chart?'chart':q.get('view')??'scan',code:q.get('code')??undefined});
   if(epoch!==startEpoch)return reply(409,{ok:false,error:'档案已更新，请重新读取'});
   return reply(status,{...result,canImport:canImport()});
  }catch(e){
   const supplied=e instanceof DailyInputError;
   return reply(supplied?422:503,{ok:false,error:supplied?e.message:'档案读写失败，原记录保持不变'});
  }
 }
 return {serve,close:()=>stop(worker)};
}
module.exports={createDailyRoute};
