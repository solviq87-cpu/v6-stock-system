'use strict';
const {appendDataDiagnostic}=require('../core/data-archive-append');
// One local, low-priority scheduler tick, never a second provider budget.
// A private immutable input plan is the queue. Re-read it on each tick;
// completion is the durable derived record, not merely a successful fetch.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {acquireAccountGuard}=require('../core/account-process-lock');
const {privateRoot,digest,readEvents,FLAGS}=require('../core/research-workspace-store');
const {readBoundedJson,readBoundedJsonEvidence,readBoundedEvidenceBytes}=require('../core/bounded-evidence-json');
const {inspectDailyHistory}=require('../core/history-session-inventory');
const {archiveHistoryReceipt,consumeHistory,historyReceiptProtocol}=require('../core/history-receipt-projection');
const {readResearchCalendar}=require('../core/research-calendar-source');
const {isAShareCalendarDate:day}=require('../core/a-share-calendar');
const {createHistoryBackfillBudget,chinaDay}=require('./history-backfill-budget');
const {aShareIdentity}=require('./kline-bar-validation');
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const sourcePath=(dir,task)=>path.join(dir,(task.follow?task.symbol:task.receiptHash)+'.json');
const policy={localOnly:true,rejectPublic:true,requireMode600:true,maxBytes:1024*1024};
const protocol='history-receipt-backfill-v1';
const sha=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const seriesId=task=>task.provider+':'+task.symbol;
const projectionKey=(task,calendarHash,head)=>digest([protocol,task,calendarHash,head]);

function readPlan(dir){
 const plan=readBoundedJson(path.join(dir,'plan.json'),policy);
 if(plan?.schemaVersion!==1||typeof plan.paused!=='boolean'||!day(plan.from)||plan.to!=='last-closed'&&(!day(plan.to)||plan.from>plan.to)||
    !['sina','eastmoney','tencent'].includes(plan.provider)||!Array.isArray(plan.tasks)||!plan.tasks.length||
    plan.tasks.length>60||!Number.isInteger(plan.dailyLimit)||plan.dailyLimit<0||plan.dailyLimit>60)throw Error('私有历史计划无效');
 const work=new Map();
 let repairCount=0;
 for(const {symbol,receiptHash,universeHistory=[],follow=false,repairs={}} of plan.tasks){
  if(typeof symbol!=='string'||!/^\d{6}$/.test(symbol)||typeof follow!=='boolean'||
     (follow?receiptHash!==undefined:!sha(receiptHash)))
   throw Error('历史任务身份无效');
  if(!repairs||typeof repairs!=='object'||Array.isArray(repairs)||
     (repairCount+=Object.keys(repairs).length)>60||Object.entries(repairs).some(([date,h])=>
      !day(date)||date<plan.from||plan.to!=='last-closed'&&date>plan.to||!sha(h)))throw Error('补缺索引无效');
  // Delivery hints are outside the calculation identity: adding one may
  // repair a gap, but cannot in itself invalidate an existing projection.
  const task={repairs,input:{symbol,receiptHash,universeHistory,...(follow?{follow}:{}),from:plan.from,to:plan.to,provider:plan.provider}};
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

// A missing or damaged committed record invalidates the shared chain. A
// missing incoming file is only a problem for the instrument that needs it.
function snapshot(dir,asOf){
 const results=path.join(dir,'projections'),archive=path.join(dir,'receipts');
 const previous=readEvents(results,{asOf}),originals=new Map(),heads=new Map(),byHash=new Map();
 for(const e of readEvents(archive,{asOf})){
  if(e.kind!=='diagnostic'||e.data.protocol!==historyReceiptProtocol||e.requestId!==e.data.receiptHash)
   throw Error('历史回执分区不匹配');
  originals.set(e.requestId,e);heads.set(seriesId(e.data),e.hash);byHash.set(e.hash,e);
 }
 const latest=new Map(),byKey=new Map();
 for(const e of previous){
  const {task,archiveHash,calendarHash,seriesHead}=e.data;
  if(e.kind!=='diagnostic'||e.data.protocol!==protocol)throw Error('补采结果目录不匹配');
  const original=byHash.get(archiveHash),head=byHash.get(seriesHead??archiveHash);
  if(!original||original.data.receiptHash!==task.receiptHash||seriesId(original.data)!==seriesId(task)||
     !head||seriesId(head.data)!==seriesId(task)||head.sequence<original.sequence||head.recordedAt>e.data.asOf)
   throw Error('历史结果缺少对应原件');
  const key=projectionKey(task,calendarHash,head.hash);
  // Existing v1 records only referenced the primary input. They may be
  // reused at that exact head, never after an unseen append to this series.
  if(e.requestId!==(seriesHead===undefined?digest([protocol,task,calendarHash]):key))
   throw Error('补采结果身份不一致');
  byKey.set(key,e);latest.set(seriesId(task),e);
 }
 return {results,archive,revision:previous.length,originals,heads,latest,byKey};
}

function schedule(dir,{plan,work},state,at){
 const jobs=new Map(),rows=[],missingFiles=[],calendars=new Map();
 for(const [symbol,{input,repairs}] of work){
  function defer(status,reason){
   rows.push({symbol,status,reason});
   missingFiles.push({code:symbol,reason});
  }
  const {exchange}=aShareIdentity(symbol);
  const candidate=path.join(dir,exchange+'-calendar.json');
  const calendarFile=fs.existsSync(candidate)?candidate:undefined;
  if(!calendars.has(exchange))calendars.set(exchange,readResearchCalendar({symbol,asOf:at,calendarFile}));
  const cal=calendars.get(exchange);
  if(cal.status!=='available'){defer('calendar-unavailable',cal.reason);continue;}
  const to=plan.to==='last-closed'?cal.tradeDates.findLast(d=>at>=Date.parse(d+'T15:30:00+08:00')):plan.to;
  if(!to||to<input.from){defer('no-closed-session','no-closed-session');continue;}
  const file=sourcePath(dir,input),task={...input,to};
  if(task.follow){
   try{task.receiptHash=hash(readBoundedEvidenceBytes(file,policy).raw);}
   catch(error){
    if(error.code==='ENOENT'){
     rows.push({symbol,task,calendarFile,prior:state.latest.get(seriesId(task)),status:'awaiting-evidence'});
     missingFiles.push({code:symbol,reason:'receipt-unavailable'});
    }
    else defer('invalid-evidence','invalid-evidence');
    continue;
   }
  }
  const id=seriesId(task),prior=state.latest.get(id),head=state.heads.get(id);
  const calendarHash=cal.metadata.sha256;
  const current=head&&state.byKey.get(projectionKey(task,calendarHash,head));
  const primary=state.originals.get(task.receiptHash);
  const row={symbol,task,calendarFile,prior,current};
  rows.push(row);
  let target=file,repairDate,repairHash;
  if(current){
   row.status='projected';
   // No scan of private directories, no work for an unknown membership or
   // suspension, no guessing an affected day from the filename.
   for(const date of current.data.missing){
    const h=repairs[date];
    if(!h)continue;
    if(state.originals.has(h)){
     // It is already in the verified prefix but this gap still exists.
     missingFiles.push({code:symbol,date,reason:'repair-mismatch'});continue;
    }
    const pathForDate=sourcePath(dir,{receiptHash:h});
    if(!fs.existsSync(pathForDate)){
     missingFiles.push({code:symbol,date,reason:'repair-unavailable'});continue;
    }
    repairDate=date;repairHash=h;target=pathForDate;
    break;
   }
   if(!repairDate)continue;
   row.repairDate=repairDate;
  }else if(!primary&&!fs.existsSync(file)){
   row.status='awaiting-evidence';
   missingFiles.push({code:symbol,reason:'receipt-unavailable'});continue;
  }
  row.status='pending';
  // A new trading day alone cannot buy more attempts against bad bytes.
  const retryKey=digest([protocol,{...task,to:plan.to},calendarHash,...(repairDate?[repairDate,repairHash]:[])]);
  jobs.set(symbol,{...row,calendarHash,primary,target,repairDate,repairHash,retryKey,head});
 }
 return {jobs,rows,missingFiles};
}

function readHistoryStatus(root){
 const dir=privateRoot(root),config=readPlan(dir),{plan}=config,asOf=Date.now();
 const pending=schedule(dir,config,snapshot(dir,asOf),asOf);
 const rows=pending.rows.map(({symbol,task,status,reason,calendarFile,current,prior,repairDate})=>{
  if(!task)return {symbol,status,reason};
  const r=current?current.data:inspectDailyHistory({...task,asOf,calendarFile,availableAt:asOf,
   priceBasis:'unadjusted',volumeUnit:'shares',amountUnit:null});
  return {symbol,status,repairDate,resultHash:current?current.hash:null,seriesHead:current?r.seriesHead??r.archiveHash:null,
   previousResultHash:current?current.data.priorResultHash:prior?.hash??null,
   maxObserved:current?r.maxObserved:null,continuousThrough:current?r.continuousThrough:null,
   confirmedMissing:current?r.missing:null,expectedWithoutReceipt:current?null:r.missing,
   unknownMembership:r.unknown,restored:current?r.restored:[]};
 });
 return {asOf,paused:plan.paused||plan.dailyLimit===0,withinWindow:offHours(asOf),rows,missingFiles:pending.missingFiles,...FLAGS};
}

async function processJob(job,state,at){
 const {task,calendarFile,calendarHash,primary,target,repairDate,repairHash,prior,head}=job;
 // Resume an interrupted projection from its durable original even after
 // the delivery file has moved. A new input still has to pass full replay.
 const delivery=repairDate||!primary?readBoundedJsonEvidence(target,policy):null;
 const raw=delivery?.raw,receipt=delivery?delivery.data:primary.data.receipt;
 if(raw&&hash(raw)!==(repairHash??task.receiptHash)||
    receipt?.stock?.symbol!==task.symbol||receipt.provider!==task.provider||!Array.isArray(receipt.stock.bars))throw Error('回执与任务身份不符');
 const window=receipt.stock.bars.filter(b=>b.date>=task.from&&b.date<=task.to);
 if(repairDate&&!window.some(b=>b.date===repairDate))throw Error('补采原件未覆盖指定缺口');
 if(!window.length)throw Error('回执不覆盖目标窗口');
 const checked=inspectDailyHistory({...task,calendarFile,bars:window,asOf:at,availableAt:receipt.retrievedAt,
  priceBasis:receipt.priceBasis,volumeUnit:receipt.units.volume,amountUnit:receipt.units.amount});
 if(checked.calendarHash!==calendarHash)throw Error('历史计划日历变更');
 const saved=raw?await archiveHistoryReceipt({root:state.archive,bytes:raw,calendarFile}):null;
 const archiveHash=primary?.hash??saved.archiveHash;
 const {history,timeframes,consumerHash}=consumeHistory({...task,root:state.archive,calendarFile,asOf:Date.now()});
 if(history.calendarHash!==calendarHash||history.seriesHead!==(saved?.archiveHash??head))throw Error('历史补算期间证据变更');
 const restored=(prior?.data.missing??[]).filter(date=>history.sessions.some(s=>s.date===date&&s.status==='observed'));
 const data={protocol,task,archiveHash,seriesHead:history.seriesHead,generation:history.generation,
  priorResultHash:prior?.hash??null,restored,calendarHash,asOf:history.asOf,consumerHash,timeframes,
  weeks:history.weeks,months:history.months,missing:history.missing,unknown:history.unknown,
  continuousThrough:history.continuousThrough,maxObserved:history.maxObserved,missingAmount:history.missingAmount};
 const requestId=projectionKey(task,calendarHash,history.seriesHead);
 const event=appendDataDiagnostic(state.results,data,{requestId,expectedRevision:state.revision});
 return {status:'archived',code:task.symbol,archiveHash,seriesHead:history.seriesHead,resultHash:event.hash,restored,
  continuousThrough:data.continuousThrough,missing:data.missing,unknown:data.unknown.length,...FLAGS};
}

async function runHistoryTick(root){
 const dir=privateRoot(root),guard=acquireAccountGuard(path.join(dir,'history-tick'));
 try{
  const config=readPlan(dir),{plan}=config,at=Date.now();
  if(plan.paused||!plan.dailyLimit||!offHours(at))return {status:'paused',...FLAGS};
  const state=snapshot(dir,at);
  const {jobs,missingFiles}=schedule(dir,config,state,at);
  if(!jobs.size)return {status:missingFiles.length?'awaiting-evidence':'idle',missingFiles,...FLAGS};
  const budget=createHistoryBackfillBudget({file:path.join(dir,'offline-budget.json'),dailyLimit:plan.dailyLimit});
  const taskKeys=new Map([...jobs].map(([code,job])=>[code,job.retryKey]));
  const reservation=budget.reserve([...jobs.keys()],{limit:1,targetDate:plan.to==='last-closed'?chinaDay(at):plan.to,taskKeys});
  if(!reservation.codes.length)return {status:reservation.reason,nextBatchAt:reservation.nextBatchAt,missingFiles,...FLAGS};
  const code=reservation.codes[0];
  try{
   const result=await processJob(jobs.get(code),state,at);
   budget.finish(code,{success:true});
   return {...result,missingFiles};
  }catch(error){
   budget.finish(code,{reason:'offline-receipt-failed'});
   throw error;
  }
 }finally{fs.closeSync(guard);}
}
module.exports={runHistoryTick,readHistoryStatus};
