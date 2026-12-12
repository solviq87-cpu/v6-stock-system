'use strict';
// One local, low-priority scheduler tick, never a second provider budget.
// A private immutable input plan is the queue. Re-read it on each tick;
// completion is the durable derived record, not merely a successful fetch.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {acquireAccountGuard}=require('../core/account-process-lock');
const {privateRoot,digest,readEvents,appendEvent,FLAGS}=require('../core/research-workspace-store');
const {readBoundedJson,readBoundedEvidenceBytes}=require('../core/bounded-evidence-json');
const {inspectDailyHistory}=require('../core/history-session-inventory');
const {archiveHistoryReceipt,consumeHistory}=require('../core/history-receipt-projection');
const {readResearchCalendar}=require('../core/research-calendar-source');
const {isAShareCalendarDate:day}=require('../core/a-share-calendar');
const {createHistoryBackfillBudget}=require('./history-backfill-budget');
const policy={localOnly:true,rejectPublic:true,requireMode600:true,maxBytes:1024*1024};
const protocol='history-receipt-backfill-v1';

function readPlan(dir){
 const plan=readBoundedJson(path.join(dir,'plan.json'),policy);
 if(plan?.schemaVersion!==1||typeof plan.paused!=='boolean'||!day(plan.from)||!day(plan.to)||plan.from>plan.to||
    !['sina','eastmoney','tencent'].includes(plan.provider)||!Array.isArray(plan.tasks)||!plan.tasks.length||
    plan.tasks.length>60||!Number.isInteger(plan.dailyLimit)||plan.dailyLimit<0||plan.dailyLimit>60)throw Error('私有历史计划无效');
 const work=new Map();
 for(const {symbol,receiptHash,universeHistory=[]} of plan.tasks){
  if(typeof symbol!=='string'||!/^\d{6}$/.test(symbol)||typeof receiptHash!=='string'||!/^[a-f0-9]{64}$/.test(receiptHash))
   throw Error('历史任务身份无效');
  const task={symbol,receiptHash,universeHistory,from:plan.from,to:plan.to,provider:plan.provider};
  if(work.has(symbol)&&digest(work.get(symbol))!==digest(task))throw Error('同股任务冲突');
  work.set(symbol,task);
 }
 return {work,plan};
}
function offHours(at){
 const minute=Math.floor((at+8*3600000)%86400000/60000);
 // Conservative even on holidays. Stop before opening and closing workloads.
 return minute<480||minute>=1080;
}
async function runHistoryTick(root){
 const dir=privateRoot(root),guard=acquireAccountGuard(path.join(dir,'history-tick'));
 try{
  const {work,plan}=readPlan(dir);
  const at=Date.now();
  if(plan.paused||!plan.dailyLimit||!offHours(at))return {status:'paused',...FLAGS};
  const results=path.join(dir,'projections'),archive=path.join(dir,'receipts');
  const previous=readEvents(results);
  if(previous.some(e=>e.data.protocol!==protocol))throw Error('补采结果目录不匹配');
  const completed=new Set(previous.map(e=>e.requestId)),keys=new Map(),missingFiles=[];
  const calendarByExchange=new Map();
  for(const [code,task] of work){
   const {exchange}=require('./kline-bar-validation').aShareIdentity(code);
   if(!calendarByExchange.has(exchange))calendarByExchange.set(exchange,readResearchCalendar({symbol:code,asOf:at}));
   const cal=calendarByExchange.get(exchange);
   if(cal.status!=='available'){missingFiles.push({code,reason:cal.reason});continue;}
   const key=digest([protocol,task,cal.metadata.sha256]);
   if(completed.has(key))continue;
   const file=path.join(dir,task.receiptHash+'.json');
   if(!fs.existsSync(file)){missingFiles.push({code,reason:'receipt-unavailable'});continue;}
   keys.set(code,key);
  }
  const budget=createHistoryBackfillBudget({file:path.join(dir,'offline-budget.json'),dailyLimit:plan.dailyLimit});
  if(!keys.size)return {status:missingFiles.length?'awaiting-evidence':'idle',missingFiles,...FLAGS};
  const reservation=budget.reserve([...keys.keys()],{limit:1,targetDate:plan.to,taskKeys:keys});
  if(!reservation.codes.length)return {status:reservation.reason,missingFiles,...FLAGS};
  const code=reservation.codes[0],task=work.get(code);
  try{
   const {raw}=readBoundedEvidenceBytes(path.join(dir,task.receiptHash+'.json'),policy);
   const receipt=JSON.parse(raw);
   if(crypto.createHash('sha256').update(raw).digest('hex')!==task.receiptHash||
      receipt.stock?.symbol!==code||receipt.provider!==task.provider)throw Error('回执与任务身份不符');
   const window=receipt.stock.bars.filter(b=>b.date>=task.from&&b.date<=task.to);
   if(!window.length)throw Error('回执不覆盖目标窗口');
   inspectDailyHistory({...task,bars:window,asOf:at,availableAt:receipt.retrievedAt,
    priceBasis:receipt.priceBasis,volumeUnit:receipt.units.volume,amountUnit:receipt.units.amount});
   const saved=await archiveHistoryReceipt({root:archive,bytes:raw});
   const {history,timeframes,consumerHash}=consumeHistory({...task,root:archive,asOf:Date.now()});
   const data={protocol,task,archiveHash:saved.archiveHash,generation:history.generation,
    calendarHash:history.calendarHash,asOf:history.asOf,consumerHash,timeframes,
    weeks:history.weeks,months:history.months,missing:history.missing,unknown:history.unknown,
    continuousThrough:history.continuousThrough,maxObserved:history.maxObserved,missingAmount:history.missingAmount};
   const event=appendEvent(results,'diagnostic',data,{requestId:keys.get(code),expectedRevision:previous.length});
   budget.finish(code,{success:true});
   return {status:'archived',code,archiveHash:saved.archiveHash,resultHash:event.hash,
    continuousThrough:data.continuousThrough,missing:data.missing,unknown:data.unknown.length,...FLAGS};
  }catch(error){
   budget.finish(code,{reason:'offline-receipt-failed'});
   throw error;
  }
 }finally{fs.closeSync(guard);}
}
module.exports={runHistoryTick};
