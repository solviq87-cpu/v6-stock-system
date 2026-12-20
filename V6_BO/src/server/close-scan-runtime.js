'use strict';
const fs=require('node:fs'),path=require('node:path');
const {Worker,isMainThread,workerData,parentPort}=require('node:worker_threads');
const {isAShareCalendarDate}=require('../core/a-share-calendar');
const {buildCloseScan}=require('../core/close-market-scan');
const flags={historicalOnly:true,canTrade:false,canNotify:false,decisionUsable:false,
 liveCertified:false,completeForScope:false,fullMarketVerified:false};

function summary(scan){
 const {day,knownAt,snapshotId,counts,ruleCoverage,sources,market}=scan;
 return {...flags,day,knownAt,snapshotId,counts,ruleCoverage,sources,market,chartable:scan.reportedBars?.size,priorDay:scan.priorDay,shortHistories:scan.shortBars?.slice(0,50),turnoverConflicts:scan.excluded?.slice(0,50),turnoverChecks:scan.reconciled?.slice(0,50),sectorLeaders:scan.sectors?.top||[]};
}
// Only attach historical evidence to the HTTP copy, never to the live
// strategy context. A retained session always takes precedence.
function display(state,breadth,scan){
 if(!scan||!breadth||state.marketClock?.trading!==false||state.closeSession?.archiveOnlyRead!==true||
   scan.day!==breadth.day||state.closeSession.day!==scan.day||state.snapshotDay&&state.snapshotDay!==scan.day||
   !scan.market||Object.entries(scan.market).some(([key,value])=>breadth[key]!==value)||
   breadth.observed!==scan.counts.observed||breadth.observed!==breadth.adv+breadth.dec+breadth.flat)return {};
 const closeScan=summary(scan),session=state.closeSession,cards=session.cards;
 const result={closeScan};
 if(cards?.matches?.ok===false&&cards.matches.status==='not-ready'&&cards.matches.scope==='quant-picks-six-rules'){
  result.reviewSession={...session,tradeDate:scan.day,historicalOnly:true,canTrade:false,canNotify:false,
   matchesArchiveAvailable:false,
   cards:{...cards,matches:page(scan,'matches')}};
 }
 const rows=scan.candidates.slice(0,50).map(x=>({code:x.code,name:x.name,price:x.price,pct:x.pct,
  score:x.score,source:x.quoteSource,quoteAt:x.quoteAt,receivedAt:x.receivedAt,tradeDate:scan.day,...flags}));
 result.reviewDashboard={...flags,snapshotDay:scan.day,source:breadth.source,observedAt:breadth.quoteAt,
  knownAt:scan.knownAt,rows,scored:scan.counts.scored,snapshotId:scan.snapshotId,
  mood:{upRatio:100*breadth.adv/breadth.observed,observed:breadth.observed,adv:breadth.adv,
   scope:breadth.scope,note:'仅含当日有量证券，候选为盘后独立评分前 50 名'}};
 return result;
}
function page(scan,kind,limit=50,cursor='',frozen=null){
 const fail=error=>({ok:false,error,...flags});
 if(!scan||!['matches','quant','scores'].includes(kind))return fail('暂无该日收盘计算');
 if(!Number.isSafeInteger(limit)||limit<1||limit>100)return fail('分页数应为 1 至 100');
 const ranked=kind==='scores',list=ranked?scan.candidates:scan.items;
 const prefix=kind+'-'+scan.snapshotId+'-';
 let offset=0;
 if(cursor){
  if(!cursor.startsWith(prefix)||!/^\d{1,4}$/.test(cursor.slice(prefix.length)))return fail('分页来源或快照已变化');
  offset=Number(cursor.slice(prefix.length));
  if(offset<=0||offset>=list.length||prefix+offset!==cursor)return fail('分页位置无效');
 }
 const end=Math.min(offset+limit,list.length),hasMore=end<list.length;
 const items=list.slice(offset,end).map((x,i)=>({...x,hit:x.hit.map(h=>({...h,id:String(h.id)})),tradeDate:scan.day,...(ranked?{rank:offset+i+1}:{score:x.rawScore})}));
 const meta=summary(scan);
 const note=ranked?'按原精选池预筛，调用独立个股综合评分。缺项不补中性分，不代表实盘入选。':
  '盘后按原日线条件复算，非盘中冻结名单。缺少完整排名、板块或日线时只统计已证实的命中。';
 return {ok:true,...flags,kind,source:'dated-close-scan',scope:ranked?'prescreen-score-stock':'close-quant-six-rules',
  ...(kind==='quant'&&frozen?.marketFrozen===true&&typeof frozen.freezeUnavailable==='boolean'&&
   typeof frozen.snapshotRetained==='boolean'?{marketFrozen:true,freezeUnavailable:frozen.freezeUnavailable,
    snapshotRetained:false,originalSnapshotRetained:frozen.snapshotRetained}:{}),
  snapshotId:scan.snapshotId,snapshotDay:kind==='quant'?scan.day.replaceAll('-',''):scan.day,asOf:scan.knownAt,scan:meta,board:'all',boardFallback:false,
  totalScanned:scan.counts.evaluated,totalStocks:list.length,count:list.length,
  ...(ranked?{evidence:{candidateRows:list.length,sourceRows:scan.counts.prescreened,sourceAt:scan.knownAt,
    source:'scoreStock',weighting:'observed-only',missing:['independent-market-regime']}}:{totalSignals:scan.totalSignals}),
  offset,limit,items,hasMore,nextCursor:hasMore?prefix+end:null,note};
}
const stamp=file=>{const st=fs.lstatSync(file,{bigint:true});return [st.dev,st.ino,st.ctimeNs,st.size].join('/');};
// A worker owns disk IO and CPU. GET requests only page an immutable generation.
// Cache directories may receive new files while the next generation is built.
function createCloseScanRuntime({directory,histories,dayOf,priorDayOf=()=>null,archiveFiles=[],sectorsOf=()=>null,warn=()=>{}}){
 let active=null,pending=false,lastKey=null,activeSource=null,closed=false,retry=null;
 // A normal boot can publish the close report while the first scan is
 // reading it. Coalesce invalidations instead of waiting for the next poll.
 function schedule(){
  if(closed||pending||retry)return;
  retry=setTimeout(()=>{retry=null;refresh();},1000);
  retry.unref();
 }
 // Publication metadata can change while sector inputs remain identical.
 // Revalidate the dated projection on a file change, not on every request.
 let retained;
 const revision=day=>[day,stamp(path.join(directory,day+'.json')),...archiveFiles.map(f=>{
  try{return stamp(f);}catch(e){if(e.code==='ENOENT')return '-';throw e;}
 })].join('|');
 function source(day){
  const key=revision(day);
  if(retained?.key!==key){
   const sectors=sectorsOf(day);
   if(revision(day)!==key)throw Error('复盘资料正在更新');
   const digest=require('node:crypto').createHash('sha256').update(JSON.stringify(sectors??null)).digest('hex');
   retained={key,sectors,id:[...key.split('|',2),digest].join('|')};
  }
  return retained.id;
 }
 function read(){
  try{
   if(active&&active.day===dayOf()){
    if(source(active.day)===activeSource)return active;
    schedule();
   }
  }catch{}
  return null;
 }
 function refresh(){
  if(closed||pending)return;
  try{
   const day=dayOf();
   if(!isAShareCalendarDate(day)){active=null;lastKey=null;return;}
   const priorDay=priorDayOf(day),original=source(day),key=[day,priorDay,original,...histories.map(stamp)].join('|');
   if(key===lastKey&&active)return;
   const worker=new Worker(__filename,{workerData:{kind:'close-market',directory,histories,day,priorDay,sectors:retained.sectors}});
   pending=true;
   const timeout=setTimeout(()=>worker.terminate(),120000);
   timeout.unref();
   worker.once('message',scan=>{
    try{
     if(scan.day===day&&day===dayOf()&&original===source(day)){
      active=scan;activeSource=original;lastKey=key;
     }
    }catch{warn();}
   });
   worker.once('error',warn);
   worker.once('exit',()=>{
    clearTimeout(timeout);pending=false;
    try{if(dayOf()===day&&source(day)!==original)schedule();}catch{warn();}
   });
   worker.unref();
  }catch{warn();}
 }
 const timer=setInterval(refresh,300000);timer.unref();
 setImmediate(refresh);
 function chart(code,day,snapshotId){
  const scan=read();
  if(snapshotId!=null&&(!scan||scan.snapshotId!==snapshotId||scan.day!==day||!scan.reportedBars.has(code)))
   throw Error('收盘批次已变更，或该证券没有经核验的实报日线');
  if(!scan||scan.day!==day)return null;
  return require('../core/close-market-scan').reportedHistory(scan,histories,code);
 }
 return {read,refresh,chart,close:()=>{closed=true;clearInterval(timer);clearTimeout(retry);}};
}
if(!isMainThread&&workerData?.kind==='close-market'){
 const {directory,histories,day}=workerData;
 parentPort.postMessage(buildCloseScan(directory,histories,day,Date.now(),workerData.sectors,workerData.priorDay));
}
module.exports={createCloseScanRuntime,summary,page,display};
