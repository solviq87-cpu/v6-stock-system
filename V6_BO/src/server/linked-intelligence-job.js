'use strict';
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const workerBudget=require('./worker-admission-budget');
// Only original literal validation messages may cross the private worker's
// HTTP boundary. Native parser/filesystem errors can contain archive contents
// and absolute paths, even when the editor remains authorized.
const validationMessages=new Set([
 '所选交易日与可知日线截止日不一致','需要不晚于当前的明确研究时点','需要1至20只股票','股票代码必须为唯一六位代码',
 'persist必须为布尔值','研究记忆尚未配置','需要明确、递增且无重复的交易日历',
 '股票代码或历史上限无效','历史来源或研究证据存在冲突','历史证券身份不一致',
 'K线日期无效、重复或倒序','历史K线来源或完成状态存在冲突','OHLCV无效',
 '成交额无效','价格口径不一致','历史提供者不一致','决策时间或最少样本数无效',
 'K线日期不在显式交易日历','股票代码无效','历史查询上限或时间无效',
 '研究时点或样本门槛无效','股票代码或历史数量无效','需要明确递增且无重复的交易日历',
 '历史OHLCV或日期无效','历史价格口径或来源不一致'
]);
let active=false;
function runLinkedIntelligenceJob(payload,{memoryRoot,action='analyze'}={}){
 if(active)return Promise.resolve({ok:false,code:'WORKSPACE_BUSY',error:'联动研究任务正在运行'});
 const lease=workerBudget.tryAcquire('linked-intelligence');
 if(!lease)return Promise.resolve({ok:false,code:'WORKSPACE_BUSY',error:'联动研究任务正在运行'});
 active=true;
 return new Promise(resolve=>{
  let worker,timer,done=false;
  const finish=async (result,stopReason)=>{if(done)return;done=true;clearTimeout(timer);await lease.stop(stopReason);active=false;resolve(result);};
  try{
   worker=lease.watch(new Worker(__filename,lease.options({kind:'linked-intelligence',payload,memoryRoot,action})));
   worker.once('message',finish);worker.once('error',()=>finish({ok:false,error:'联动研究未完成'}));
   worker.once('exit',()=>finish({ok:false,error:'联动研究已停止'}));
   timer=setTimeout(()=>finish({ok:false,code:'LINKED_TIMEOUT',error:'联动研究超过时限'},'timeout'),15000);
  }catch{finish({ok:false,error:'无法启动联动研究'},'start-failed');}
 });
}
if(!isMainThread&&workerData?.kind==='linked-intelligence'){
 try{
  const result=workerData.action==='read-memory'
   ?require('../core/stock-intelligence-memory').readStockMemory(workerData.memoryRoot,workerData.payload.symbol,{limit:20})
   :require('../core/linked-market-intelligence').buildLinkedIntelligence(workerData.payload,{memoryRoot:workerData.memoryRoot});
  parentPort.postMessage({ok:true,result});
 }
 catch(e){parentPort.postMessage({ok:false,error:validationMessages.has(e?.message)?e.message:
  '联动研究输入或私有档案校验失败，原记录保留'});}
}
module.exports={runLinkedIntelligenceJob};
