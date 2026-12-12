'use strict';
// Read-only candidate for klineBackfill's existing reservation and write
// boundaries. A file mtime or a current universe is never an observation.
const {createHash}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const {dailySessionScope}=require('../core/history-session-inventory');
const {dailyKlineMetadataValid,dailyProviderRowsValid,dailyKlineResearchEvidenceValid,
 auditKlineSourceContinuity}=require('../core/kline-source-continuity');
const {readResearchCalendar}=require('../core/research-calendar-source');
const {aShareCalendarDate,isAShareCalendarDate,assessDailyBarFinality}=require('../core/a-share-calendar');
const {barOwnersMatch,aShareIdentity}=require('./kline-bar-validation');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {readBoundedJsonEvidence,readBoundedJson}=require('../core/bounded-evidence-json');
const {digest,FLAGS,privateRoot}=require('../core/research-workspace-store');
const {POLICY}=require('./history-backfill-budget');
const sha=b=>createHash('sha256').update(b).digest('hex');
const providers={em:'eastmoney',tx:'tencent',ths:'ths'};
const policy={rejectPublic:true,localOnly:true,maxBytes:1024*1024};

function observationClocks(row){
 return ['knownAt','firstKnownAt','recordedAt','retrievedAt','availableAt','receivedAt','observedAt']
  .filter(k=>Object.hasOwn(row,k)).map(k=>row[k]);
}
function inspectCachedSessions({symbol,snapshot,from,to,asOf,calendarFile,universeHistory}){
 const scope=dailySessionScope({symbol,from,to,asOf,calendarFile,universeHistory});
 const rows=snapshot===null?[]:snapshot?.rows;
 const availableAt=snapshot?.receivedAt;
 const byDate=new Map();
 if(snapshot!==null){
  if(!Array.isArray(rows)||rows.length>500||!Number.isSafeInteger(availableAt)||availableAt<=0||availableAt>asOf||
     typeof snapshot.src!=='string'||!Object.hasOwn(providers,snapshot.src)||snapshot.frequency!=='1d'||
     snapshot.adjust!=='qfq'||!dailyKlineMetadataValid(snapshot,{expectedBasis:'qfq'})||
     !dailyProviderRowsValid(rows,availableAt)||!barOwnersMatch({symbol},[snapshot,...rows])||
     snapshot.volumeUnit!=='lots'||snapshot.sharesPerLot!==100||snapshot.amountUnit!=='CNY'||
     snapshot.amountMethod!==(snapshot.src==='tx'?'close-times-volume-estimate':'reported')||
     snapshot.adjustmentVersion!=null&&(typeof snapshot.adjustmentVersion!=='string'||!snapshot.adjustmentVersion.trim()||snapshot.adjustmentVersion.length>128))
   throw Error('日K缓存身份、原取得时间、量额或价格口径无效');
  const provider=providers[snapshot.src];
  for(const r of [snapshot,...rows]){
   if(marketEvidenceAdverse(r,{historical:true})||r.src!=null&&r.src!==snapshot.src||
      [r.source,r.provider].some(s=>s!=null&&s!==provider&&s!==snapshot.src)||
      ['sharesPerLot','volumeUnit','amountUnit','amountMethod','adjustmentVersion'].some(k=>r[k]!=null&&r[k]!==snapshot[k]))
    throw Error('日K缓存来源或行元数据不一致');
  }
  const window=rows.filter(r=>r.date>=from&&r.date<=to);
  const quality=auditKlineSourceContinuity({expectedDates:scope.dates,primaryBars:window});
  if(quality.unexpectedDates.length)throw Error('日K缓存含非交易日');
  for(const r of window){
   if(r.vol!=null&&r.vol!==r.volume||r.amount!=null&&(!Number.isFinite(r.amount)||r.amount<0)||
      ['amp','turnover','pct','chg'].some(k=>r[k]!=null&&!Number.isFinite(r[k]))||
      r.amp<0||r.turnover<0||r.rebuilt!=null&&typeof r.rebuilt!=='boolean'||
      ['sourceTimestamp','quoteAt'].some(k=>r[k]!=null&&(!Number.isSafeInteger(r[k])||r[k]>availableAt||aShareCalendarDate(r[k])!==r.date)))
    throw Error('日K缓存可选字段冲突');
   if(observationClocks(r).some(t=>!Number.isSafeInteger(t)||t<=0||t>availableAt||aShareCalendarDate(t)<r.date))
    throw Error('日K取得时点冲突');
   byDate.set(r.date,r);
  }
 }
 const missing=[],unknown=[],unsettled=[],review=[],estimatedAmount=[],absentAmount=[],suspended=[];
 let continuousThrough=null,blocked=false;
 for(const {date,master,outside} of scope.sessions){
  const row=byDate.get(date);
  if(!master)unknown.push(date);
  let covered=true;
  if(row&&(outside||master&&(master.isST!==row.isST&&row.isST!=null||master.suspended!==row.suspended&&row.suspended!=null||
     master.suspended&&row.volume!==0||row.limitPct!=null&&row.limitPct!==master.limitPct)))
   throw Error('日K缓存与当日证券身份冲突');
  if(outside){
   if(!blocked)continuousThrough=date;
   continue;
  }
  if(master?.suspended)suspended.push(date);
  else if(!row){
   covered=false;
   if(snapshot?.dayRowDropped?.date===date)review.push(date);
   else if(master)missing.push(date);
  }else{
   const last=row===rows.at(-1);
   if(row.rebuilt||row.suspended||row.volume===0||last&&(snapshot.dayRowRebuilt||snapshot.dayRowAdjMismatch||snapshot.dayRowUnverified)){
    covered=false;review.push(date);
   }else if(!dailyKlineResearchEvidenceValid(last?snapshot:{},{rows:[row],observedAt:availableAt,now:asOf})||
      [...observationClocks(row),...(last?observationClocks(snapshot):[])].some(t=>!assessDailyBarFinality(date,{observedAt:t,now:asOf}).usable)||
      [row.sourceTimestamp,row.quoteAt,...(last?[snapshot.sourceTimestamp,snapshot.quoteAt]:[])]
       .some(t=>t!=null&&(!Number.isSafeInteger(t)||t<Date.parse(date+'T15:00:00+08:00')||
        t>availableAt||aShareCalendarDate(t)!==date))){
    covered=false;unsettled.push(date);
   }
   if(snapshot.amountMethod==='close-times-volume-estimate'&&row.amount!=null)estimatedAmount.push(date);
   else if(row.amount==null||row.volume>0&&row.amount===0)absentAmount.push(date);
  }
  if(!covered||!master)blocked=true;
  if(!blocked)continuousThrough=date;
 }
 const candidateDates=[...missing,...unsettled.filter(d=>!unknown.includes(d))].sort();
 const status=candidateDates.length?'needs-receipt':review.length||unsettled.length?'review':
  unknown.length?'unknown-membership':'dates-covered';
 return {symbol,status,from,to,asOf,exchange:scope.exchange,calendarHash:scope.calendar.metadata.sha256,
  membershipHash:digest(scope.sessions.map(({date,master})=>[date,master])),
  source:snapshot?providers[snapshot.src]:null,receivedAt:availableAt??null,priceBasis:snapshot?.adjust??null,
  adjustmentVersion:snapshot?.adjustmentVersion??null,amountMethod:snapshot?.amountMethod??null,
  maxObserved:[...byDate.keys()].at(-1)??null,continuousThrough,candidateDates,missing,unsettled,review,unknown,suspended,
  estimatedAmount,absentAmount,verifiedExternal:false,learningEligible:false,canRequest:false,...FLAGS};
}

function auditCachePlan({root,cacheRoot,asOf=Date.now()}){
 const dir=privateRoot(root),cache=privateRoot(cacheRoot);
 if(dir===cache||!fs.existsSync(cache))throw Error('日K缓存目录不可用');
 const plan=readBoundedJson(path.join(dir,'plan.json'),{...policy,requireMode600:true});
 if(!Number.isSafeInteger(asOf)||asOf<=0||asOf>Date.now()||plan?.schemaVersion!==1||!isAShareCalendarDate(plan.from)||
    plan.to!=='last-closed'&&(!isAShareCalendarDate(plan.to)||plan.to<plan.from)||!Array.isArray(plan.tasks)||!plan.tasks.length||plan.tasks.length>POLICY.batchLimit)
  throw Error('日K缓存核对计划无效或超限');
 const tasks=new Map();
 for(const {symbol,universeHistory=[]} of plan.tasks){
  if(typeof symbol!=='string'||!/^\d{6}$/.test(symbol)||tasks.has(symbol)&&digest(tasks.get(symbol))!==digest(universeHistory))
   throw Error('日K缓存任务身份无效或同股冲突');
  tasks.set(symbol,universeHistory);
 }
 const rows=[];
 for(const [symbol,universeHistory] of tasks){
  const file=path.join(cache,symbol+'.json');
  let receipt;
  try{receipt=readBoundedJsonEvidence(file,policy);}
  catch(error){
   if(error.code!=='ENOENT'){rows.push({symbol,status:'invalid-cache'});continue;}
  }
  if(receipt&&(!receipt.data||typeof receipt.data!=='object'||Array.isArray(receipt.data))){
   rows.push({symbol,status:'invalid-cache'});continue;
  }
  const cacheHash=receipt?sha(receipt.raw):null;
  try{
   const {exchange}=aShareIdentity(symbol),filename=path.join(dir,exchange+'-calendar.json');
   const calendarFile=fs.existsSync(filename)?filename:undefined;
   const calendar=readResearchCalendar({symbol,asOf,calendarFile});
   if(calendar.status!=='available'){rows.push({symbol,cacheHash,status:'calendar-unavailable'});continue;}
   const to=plan.to==='last-closed'?calendar.tradeDates.findLast(d=>asOf>=Date.parse(d+'T15:30:00+08:00')):plan.to;
   const report=inspectCachedSessions({symbol,from:plan.from,to,asOf,calendarFile,universeHistory,snapshot:receipt?receipt.data:null});
   if(report.calendarHash!==calendar.metadata.sha256)throw Error('日历读取期间变化');
   rows.push({...report,cacheHash});
  }catch{rows.push({symbol,cacheHash,status:'unusable-evidence'});}
 }
 return {asOf,rows,canRequest:false,learningEligible:false,...FLAGS};
}
module.exports={inspectCachedSessions,auditCachePlan};
