'use strict';
const fs=require('node:fs'),path=require('node:path');
const {startCloseRead}=require('./close-read-worker');
const {isMainThread,workerData,parentPort}=require('node:worker_threads');
const {isAShareCalendarDate}=require('../core/a-share-calendar');
const {buildCloseScan}=require('../core/close-market-scan');
const flags={historicalOnly:true,canTrade:false,canNotify:false,decisionUsable:false,
 liveCertified:false,completeForScope:false,fullMarketVerified:false};

// After restart a recovered quote shadows the same row in the dated
// search pool. Only attach a review handle to the identical original.
// Keep the search quote itself, never replace it with the daily close.
function recoveredSearchReview(scan, row, rows, version, receipt) {
 const bound=scan?.reportedBars?.get(row.code)?.quote;
 if(!bound||receipt?.status!=='historical-snapshot'||receipt.consumerKind!=='historical-recovery'||
    !version||receipt.consumerVersion!==version||receipt.persistedVersion!==version||
    row.tradeDate!==scan.day||row.canTrade!==false||row.canNotify!==false||
    !require('node:util').isDeepStrictEqual(row,bound))return null;
 const matches=rows.filter(x=>x?.code===row.code);
 if(matches.length!==1||matches[0]!==row)return null;
 return {closeDay:scan.day,closeSnapshotId:scan.snapshotId,historicalOnly:true,canTrade:false,canNotify:false};
}

function summary(scan){
 const {day,knownAt,snapshotId,counts,ruleCoverage,sources,market}=scan;
 const index=scan.benchmark,last=index?.records?.at(-1),prior=index?.records?.at(-2);
 const shanghai=index?.symbol==='sh000001'&&index.source==='tencent-index'&&last?.tradeDate===day&&
   prior?.tradeDate===scan.priorDay&&Number.isFinite(last.shanghaiClose)&&last.shanghaiClose>0&&
   Number.isFinite(prior.shanghaiClose)&&prior.shanghaiClose>0&&index.retrievedAt<=knownAt?
   {symbol:index.symbol,source:index.source,day,priorDay:prior.tradeDate,close:last.shanghaiClose,
    prior:prior.shanghaiClose,receivedAt:index.retrievedAt,hash:index.rawHash}:null;
 const indexPath=scan.indexPath;
 const pathEvidence=shanghai&&indexPath?.lastDate===day&&indexPath.indexHash===shanghai.hash?{indexPath}:{};
 return {...flags,...(scan.downside?{downside:scan.downside}:{}),...pathEvidence,...(shanghai?{shanghai}:{}),...(scan.explanations?{ruleEvidenceVersion:1}:{}),day,knownAt,snapshotId,counts,ruleCoverage,sources,market,chartable:scan.reportedBars?.size,priorDay:scan.priorDay,shortHistories:scan.shortBars?.slice(0,50),turnoverConflicts:scan.excluded?.slice(0,50),turnoverChecks:scan.reconciled?.slice(0,50),sectorLeaders:scan.sectors?.top||[]};
}
// Only attach historical evidence to the HTTP copy, never to the live
// strategy context. A retained session always takes precedence.
function display(state,breadth,scan){
 if(!scan||!breadth||state.marketClock?.trading!==false||state.closeSession?.archiveOnlyRead!==true||
   scan.day!==breadth.day||state.closeSession.day!==scan.day||!isAShareCalendarDate(scan.day)||
   // Retained market snapshots use YYYYMMDD. Compare only the two native
   // encodings without changing either clock or replacing a retained dashboard.
   (state.snapshotDay!=null&&state.snapshotDay!==''&&state.snapshotDay!==scan.day&&
    state.snapshotDay!==scan.day.replaceAll('-',''))||
   !scan.market||Object.entries(scan.market).some(([key,value])=>breadth[key]!==value)||
   breadth.observed!==scan.counts.observed||breadth.observed!==breadth.adv+breadth.dec+breadth.flat)return {};
 if(scan.kind==='close-input-gap'){
  const {day,knownAt,market,counts}=scan;
  if(counts.evaluated!==0||knownAt>Date.now()||counts.roster!==breadth.total)return {};
  return {closeInputGap:{kind:scan.kind,day,knownAt,market,counts,...flags}};
 }
 const closeScan=summary(scan),session=state.closeSession,cards=session.cards;
 const result={closeScan};
 if(scan.trendBoards)result.closeTrendBoards={...flags,...scan.trendBoards,
  day:scan.day,snapshotId:scan.snapshotId,knownAt:scan.knownAt};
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
 if(!scan||scan.kind==='close-input-gap'||!['matches','quant','scores'].includes(kind))return fail('暂无该日收盘计算');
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
 const items=list.slice(offset,end).map((x,i)=>({...x,
  ...(scan.explanations?{ruleEvidence:{...scan.explanations.get(x.code),snapshotId:scan.snapshotId}}:{}),
  hit:x.hit.map(h=>({...h,id:String(h.id)})),tradeDate:scan.day,...(ranked?{rank:offset+i+1}:{score:x.rawScore})}));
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
 let active=null,pending=null,lastKey=null,closed=false,retry=null;
 // A normal boot can publish the close report while the first scan is
 // reading it. Coalesce invalidations instead of waiting for the next poll.
 function schedule(delay=1000){
  if(closed||pending||retry)return;
  retry=setTimeout(()=>{retry=null;refresh();},delay);
  retry.unref();
 }
 // Publication metadata can change while sector inputs remain identical.
 // Revalidate the dated projection on a file change, not on every request.
 let retained;
 const revision=day=>[day,require('../core/local-close-breadth').closeArchiveStamp(path.join(directory,day+'.json')),...archiveFiles.map(f=>{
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
 // Directory metadata catches atomic replacement but not writes to an
 // existing inode. Keep one unreferenced watcher per input directory, never
 // stat thousands of bars in a request. Rebind after a directory swap.
 const watches=new Map();
 let historyRevision=0;
 function invalidate(){
  if(closed)return;
  historyRevision++;
  schedule();
 }
 function historyStamp(dir){
  const key=stamp(dir),identity=key.split('/').slice(0,2).join('/');
  const previous=watches.get(dir);
  if(previous?.identity!==identity){
   previous?.watcher?.close();
   watches.delete(dir);
   try{
    const watcher=fs.watch(dir,{persistent:false},(event,name)=>{
     if(name==null||/^\d{6}\.json$/.test(name))invalidate();
    });
    watches.set(dir,{identity,watcher});
    watcher.on('error',()=>{
     if(watches.get(dir)?.watcher!==watcher)return;
     watches.set(dir,{identity});watcher.close();
     warn('CLOSE_HISTORY_WATCH');invalidate();
    });
   }catch{watches.set(dir,{identity});warn('CLOSE_HISTORY_WATCH');}
  }
  return key;
 }
 const generation=day=>[day,priorDayOf(day),source(day),...histories.map(historyStamp),historyRevision].join('|');
 let failures=0,observedDay,epoch=0;
 // Losing a date invalidates its object identity even if the wall clock
 // returns to that same date before the pending worker finishes.
 function currentDay(){
  const candidate=dayOf(),day=isAShareCalendarDate(candidate)?candidate:null;
  if(day!==observedDay){
   observedDay=day;epoch++;active=null;lastKey=null;failures=0;
   if(retry){clearTimeout(retry);retry=null;}
  }
  return day;
 }
 function current(){
  if(closed)return null;
  try{
   const before=epoch,day=currentDay();
   if(active&&active.day===day&&generation(day)===lastKey)
    return active.knownAt<=Date.now()?active:null;
   if(day&&(active||epoch!==before))schedule();
  }catch{schedule();}
  return null;
 }
 // A diagnostic is never visible to strategy, paging, learning or chart readers.
 function read(){
  const value=current();
  return value?.kind==='close-input-gap'?null:value;
 }
 function refresh(){
  if(closed)return;
  try{
   const day=currentDay(),ticket=epoch;
   if(!day||pending)return;
   const key=generation(day);
   if(key===lastKey&&active&&active.kind!=='close-input-gap')return;
   const task=startCloseRead(__filename,{kind:'close-market',directory,histories,day,priorDay:priorDayOf(day),sectors:retained.sectors},120000);
   pending=task;
   task.result.then(scan=>{
    if(closed)return;
    if(scan?.day!==day)throw Error('收盘日期无效');
    if(day!==currentDay()||ticket!==epoch||generation(day)!==key)return;
    if(!Number.isSafeInteger(scan.knownAt)||scan.knownAt>Date.now())throw Error('收盘回执尚未到可知时点');
    active=scan;lastKey=key;failures=0;
   }).catch(error=>{
    if(!closed){failures++;warn(error.code||'CLOSE_FAILED');}
   }).finally(()=>{
    pending=null;
    if(closed)return;
    try{
     if(day!==currentDay()||ticket!==epoch||generation(day)!==key){failures=0;schedule();}
     else if(failures>0&&failures<=3)schedule(1000*2**(failures-1));
    }catch{warn('CLOSE_SOURCE_CHANGED');}
   });
  }catch(error){
   warn(error.code||'CLOSE_INPUT');
   if(error.code==='CLOSE_BUSY'&&++failures<=3)schedule(1000*2**(failures-1));
  }
 }
 const timer=setInterval(()=>{
  // Retry a full read on the existing poll if file events are unavailable.
  for(const dir of histories){
   if(!watches.get(dir)?.watcher){watches.delete(dir);historyRevision++;}
  }
  refresh();
 },300000);timer.unref();
 setImmediate(refresh);
 function chart(code,day,snapshotId){
  const scan=read();
  if(snapshotId!=null&&(!scan||scan.snapshotId!==snapshotId||scan.day!==day||!scan.reportedBars.has(code)))
   throw Error('收盘批次已变更，或该证券没有经核验的实报日线');
  if(!scan||scan.day!==day)return null;
  return require('../core/close-market-scan').reportedHistory(scan,histories,code);
 }
 // Only the installed, pinned desktop archive may supply name/code lookup
 // and price-only history. Never publish it to reportedBars or live caches.
 function localContext(scan){
  if(!scan||process.env.V6_LOCAL_READONLY_MARKET!=='1'||scan!==read())return null;
  return require('../core/local-close-breadth').localReviewContext({
   marketClock:{trading:false},closeSession:{day:scan.day,archiveOnlyRead:true}
  },directory);
 }
 function localSymbols(scan){
  const ctx=localContext(scan);
  if(!ctx)return [];
  const pinned=require('../../config/close-membership-receipts.json')[scan.day]?.history;
  const symbols=[];
  for(const code of Object.keys(pinned||{})){
   const row=ctx.minuteReference(code);
   if(row&&typeof row.name==='string'&&row.name.length<=64)symbols.push({code,name:row.name});
  }
  return symbols;
 }
 function localHistory(code,requestedDay){
  if(process.env.V6_LOCAL_READONLY_MARKET!=='1')return null;
  const scan=read();
  if(!scan||requestedDay!=null&&requestedDay!==scan.day||scan.reportedBars.has(code))return null;
  const day=scan.day,ctx=localContext(scan);
  const quote=ctx?.minuteReference(code);
  if(!quote)return null;
  const {selectHistory}=require('../core/close-market-scan');
  const now=Date.now(),history=selectHistory(histories,quote,day,now)?.k;
  if(history?.src!=='tx'||history.amountMethod!=='close-times-volume-estimate')return null;
  const {comparableHistory,matchingVolume}=require('../core/local-close-review');
  const rows=comparableHistory(quote,history,day,now),last=rows?.at(-1);
  if(!last||!matchingVolume(quote,history,last)||['open','high','low'].some(key=>last[key]!==quote[key])||
     read()!==scan)throw Error('本地历史日线与收盘原件不一致');
  return {history,rows,name:quote.name,estimatedOnly:true,meta:{cacheLayer:'disk',targetDate:day}};
 }
 return {read,refresh,chart,localSymbols,localHistory,display:(state,breadth)=>display(state,breadth,current()),close:()=>{closed=true;active=null;
  for(const {watcher} of watches.values())watcher?.close();
  watches.clear();pending?.cancel();clearInterval(timer);clearTimeout(retry);}};
}
if(!isMainThread&&workerData?.kind==='close-market'){
 const {directory,histories,day}=workerData;
 try{
  parentPort.postMessage(buildCloseScan(directory,histories,day,Date.now(),workerData.sectors,workerData.priorDay));
 }catch(e){
  if(e.code!=='CLOSE_NO_INPUTS'||!e.gap)throw e;
  parentPort.postMessage({kind:'close-input-gap',...e.gap});
 }
}
module.exports={createCloseScanRuntime,recoveredSearchReview,summary,page,display};
