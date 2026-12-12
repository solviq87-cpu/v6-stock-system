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
const {createHistoryBackfillBudget,chinaDay}=require('./history-backfill-budget');
const {aShareIdentity}=require('./kline-bar-validation');
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const sourcePath=(dir,task)=>path.join(dir,(task.follow?task.symbol:task.receiptHash)+'.json');
const policy={localOnly:true,rejectPublic:true,requireMode600:true,maxBytes:1024*1024};
const protocol='history-receipt-backfill-v1';

function readPlan(dir){
 const plan=readBoundedJson(path.join(dir,'plan.json'),policy);
 if(plan?.schemaVersion!==1||typeof plan.paused!=='boolean'||!day(plan.from)||plan.to!=='last-closed'&&(!day(plan.to)||plan.from>plan.to)||
    !['sina','eastmoney','tencent'].includes(plan.provider)||!Array.isArray(plan.tasks)||!plan.tasks.length||
    plan.tasks.length>60||!Number.isInteger(plan.dailyLimit)||plan.dailyLimit<0||plan.dailyLimit>60)throw Error('私有历史计划无效');
 const work=new Map();
 for(const {symbol,receiptHash,universeHistory=[],follow=false} of plan.tasks){
  if(typeof symbol!=='string'||!/^\d{6}$/.test(symbol)||typeof follow!=='boolean'||
     (follow?receiptHash!==undefined:typeof receiptHash!=='string'||!/^[a-f0-9]{64}$/.test(receiptHash)))
   throw Error('历史任务身份无效');
  const task={symbol,receiptHash,universeHistory,...(follow?{follow}:{}),from:plan.from,to:plan.to,provider:plan.provider};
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
function readHistoryStatus(root){
 const dir=privateRoot(root),{work,plan}=readPlan(dir),asOf=Date.now();
 const projections=readEvents(path.join(dir,'projections'),{asOf});
 const receipts=readEvents(path.join(dir,'receipts'),{asOf});
 const archive=new Map(receipts.map(e=>[e.hash,e.data.receiptHash]));
 const latest=new Map(),byKey=new Map();
 for(const e of projections){
  const {task,archiveHash}=e.data;
  if(e.data.protocol!==protocol||!archive.has(archiveHash)||archive.get(archiveHash)!==task.receiptHash)
   throw Error('历史结果缺少对应原件');
  byKey.set(e.requestId,e);
  latest.set(task.provider+':'+task.symbol,e);
 }
 const rows=[];
 for(const [symbol,task] of work){
  const exchange=aShareIdentity(symbol).exchange;
  const calendarPath=path.join(dir,exchange+'-calendar.json');
  const calendarFile=fs.existsSync(calendarPath)?calendarPath:undefined;
  const cal=readResearchCalendar({symbol,asOf,calendarFile});
  if(cal.status!=='available'){rows.push({symbol,status:'calendar-unavailable',reason:cal.reason});continue;}
  const to=task.to==='last-closed'?cal.tradeDates.findLast(d=>asOf>=Date.parse(d+'T15:30:00+08:00')):task.to;
  if(!to||to<task.from){rows.push({symbol,status:'no-closed-session'});continue;}
  const prior=latest.get(task.provider+':'+symbol);
  // The original immutable projections remain addressable. Do not attribute
  // them to a different window, calendar, universe or incoming revision.
  const file=sourcePath(dir,task);
  const receiptHash=task.follow?(fs.existsSync(file)?hash(readBoundedEvidenceBytes(file,policy).raw):null):task.receiptHash;
  const key=digest([protocol,{...task,receiptHash,to},cal.metadata.sha256]);
  const entry=byKey.get(key),current=!!entry;
  const r=current?entry.data:inspectDailyHistory({...task,asOf,to,calendarFile,availableAt:asOf,
   priceBasis:'unadjusted',volumeUnit:'shares',amountUnit:null});
  rows.push({symbol,status:current?'projected':!fs.existsSync(file)?'awaiting-evidence':'pending',
   resultHash:current?entry.hash:null,previousResultHash:current?entry.data.priorResultHash:prior?.hash??null,
   maxObserved:current?r.maxObserved:null,continuousThrough:current?r.continuousThrough:null,
   confirmedMissing:current?r.missing:null,expectedWithoutReceipt:current?null:r.missing,
   unknownMembership:r.unknown,restored:current?r.restored:[]});
 }
 return {asOf,paused:plan.paused||plan.dailyLimit===0,withinWindow:offHours(asOf),rows,...FLAGS};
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
  // A projection without its source chain is not an idle success, even if
  // the incoming file has already been moved to cold storage.
  const originals=new Map(readEvents(archive).map(e=>[e.hash,e.data.receiptHash]));
  if(previous.some(e=>!originals.has(e.data.archiveHash)||originals.get(e.data.archiveHash)!==e.data.task.receiptHash))
   throw Error('历史结果缺少对应原件');
  const completed=new Set(previous.map(e=>e.requestId)),keys=new Map(),retryKeys=new Map(),missingFiles=[],calendars=new Map();
  const calendarByExchange=new Map();
  for(const [code,task] of work){
   const {exchange}=aShareIdentity(code);
   const candidate=path.join(dir,exchange+'-calendar.json');
   const calendarFile=fs.existsSync(candidate)?candidate:undefined;
   calendars.set(code,calendarFile);
   if(!calendarByExchange.has(exchange))calendarByExchange.set(exchange,readResearchCalendar({symbol:code,asOf:at,calendarFile}));
   const cal=calendarByExchange.get(exchange);
   if(cal.status!=='available'){missingFiles.push({code,reason:cal.reason});continue;}
   if(plan.to==='last-closed'){
    task.to=cal.tradeDates.findLast(d=>at>=Date.parse(d+'T15:30:00+08:00'));
    if(!task.to||task.from>task.to){missingFiles.push({code,reason:'no-closed-session'});continue;}
   }
   const file=sourcePath(dir,task);
   if(task.follow){
    if(!fs.existsSync(file)){missingFiles.push({code,reason:'receipt-unavailable'});continue;}
    task.receiptHash=hash(readBoundedEvidenceBytes(file,policy).raw);
   }
   const key=digest([protocol,task,cal.metadata.sha256]);
   if(completed.has(key))continue;
   if(!fs.existsSync(file)){missingFiles.push({code,reason:'receipt-unavailable'});continue;}
   keys.set(code,key);
   // A new trading day alone cannot unlock three more attempts at bad bytes.
   retryKeys.set(code,digest([protocol,{...task,to:plan.to},cal.metadata.sha256]));
  }
  const budget=createHistoryBackfillBudget({file:path.join(dir,'offline-budget.json'),dailyLimit:plan.dailyLimit});
  if(!keys.size)return {status:missingFiles.length?'awaiting-evidence':'idle',missingFiles,...FLAGS};
  const reservation=budget.reserve([...keys.keys()],{limit:1,targetDate:plan.to==='last-closed'?chinaDay(at):plan.to,taskKeys:retryKeys});
  if(!reservation.codes.length)return {status:reservation.reason,nextBatchAt:reservation.nextBatchAt,missingFiles,...FLAGS};
  const code=reservation.codes[0],task=work.get(code),calendarFile=calendars.get(code);
  try{
   const {raw}=readBoundedEvidenceBytes(sourcePath(dir,task),policy);
   const receipt=JSON.parse(raw);
   if(hash(raw)!==task.receiptHash||
      receipt.stock?.symbol!==code||receipt.provider!==task.provider)throw Error('回执与任务身份不符');
   const window=receipt.stock.bars.filter(b=>b.date>=task.from&&b.date<=task.to);
   if(!window.length)throw Error('回执不覆盖目标窗口');
   const checked=inspectDailyHistory({...task,calendarFile,bars:window,asOf:at,availableAt:receipt.retrievedAt,
    priceBasis:receipt.priceBasis,volumeUnit:receipt.units.volume,amountUnit:receipt.units.amount});
   if(digest([protocol,task,checked.calendarHash])!==keys.get(code))throw Error('历史计划日历变更');
   const saved=await archiveHistoryReceipt({root:archive,bytes:raw,calendarFile});
   const {history,timeframes,consumerHash}=consumeHistory({...task,root:archive,calendarFile,asOf:Date.now()});
   if(history.calendarHash!==checked.calendarHash)throw Error('历史补算日历变更');
   const prior=previous.findLast(e=>e.data.task.symbol===code&&e.data.task.provider===task.provider);
   const restored=(prior?.data.missing??[]).filter(date=>history.sessions.some(s=>s.date===date&&s.status==='observed'));
   const data={protocol,task,archiveHash:saved.archiveHash,generation:history.generation,
    priorResultHash:prior?.hash??null,restored,
    calendarHash:history.calendarHash,asOf:history.asOf,consumerHash,timeframes,
    weeks:history.weeks,months:history.months,missing:history.missing,unknown:history.unknown,
    continuousThrough:history.continuousThrough,maxObserved:history.maxObserved,missingAmount:history.missingAmount};
   const event=appendEvent(results,'diagnostic',data,{requestId:keys.get(code),expectedRevision:previous.length});
   budget.finish(code,{success:true});
   return {status:'archived',code,archiveHash:saved.archiveHash,resultHash:event.hash,restored,
    continuousThrough:data.continuousThrough,missing:data.missing,unknown:data.unknown.length,...FLAGS};
  }catch(error){
   budget.finish(code,{reason:'offline-receipt-failed'});
   throw error;
  }
 }finally{fs.closeSync(guard);}
}
module.exports={runHistoryTick,readHistoryStatus};
