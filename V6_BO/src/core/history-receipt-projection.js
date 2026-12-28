'use strict';
const {appendDataDiagnostic}=require('./data-archive-append');
// Offline only. Replay the exact bytes via the existing adapter; never allow a
// URL or a parsed stock in an archive to cause an outbound request.
const {createHash}=require('node:crypto');
const {fetchPublicStockHistory}=require('./public-stock-history');
const {inspectDailyHistory}=require('./history-session-inventory');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const {readEvents,digest,FLAGS}=require('./research-workspace-store');
const {queryAt}=require('./news-evidence-journal');
const {readResearchCalendar}=require('./research-calendar-source');
const {isAShareCalendarDate:day}=require('./a-share-calendar');
const protocol='fayo-daily-receipt-v1';
const hash=raw=>createHash('sha256').update(raw).digest('hex');
const clock=t=>Number.isSafeInteger(t)&&t>0&&t<=Date.now();

// This retired Sina response carries no security identifier in its body.
// Only the independently pinned original research receipt can bind it to a stock.
const legacyReceipt='042fd41c068be02d11110510239b1e507fc8385e65c13619867fb760dd490e5a';
function legacyBars(raw,receiptHash,knownAt){
 if(receiptHash!==legacyReceipt)throw Error('旧档案证券身份未绑定');
 const payload=JSON.parse(raw);
 if(payload.result.status.code!==0)throw Error('旧响应状态无效');
 return payload.result.data.map(x=>({date:x.day,open:+x.open,high:+x.high,low:+x.low,close:+x.close,volume:+x.volume,knownAt}));
}

async function verifyHistoryReceipt(bytes,{maxBytes=1024*1024}={}){
 // Existing archive/backfill callers retain 1MiB. The isolated daily-study
 // reader can opt into its original, separately bounded 30MiB input policy.
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>30*1024*1024)throw Error('日线原件读取限额无效');
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>maxBytes)throw Error('日线原件大小无效');
 if(!Buffer.from(bytes.toString('utf8')).equals(bytes))throw Error('日线原件编码无效');
 const receiptHash=hash(bytes),r=JSON.parse(bytes),{stock,rawEvidence:e,provider,retrievedAt,provenance:p}=r;
 if(r.schemaVersion!==1||r.sourceTimestamp!==null||p?.sourceTimestamp!==null||r.status!=='observed-unverified'||r.source!==provider||stock?.source!==provider||
    stock?.provider!==provider||r.priceBasis!=='unadjusted'||stock?.priceBasis!==r.priceBasis||
    !clock(retrievedAt)||!clock(r.startedAt)||r.startedAt>retrievedAt||stock.observedAt!==retrievedAt||
    p?.provider!==provider||p?.source!==provider||p?.retrievedAt!==retrievedAt||p?.firstObservedAt!==retrievedAt||
    p?.hashBasis!=='raw-response-bytes'||r.canTrade!==false||r.canNotify!==false||r.verifiedLive!==false||
    r.researchOnly!==true||[r,stock,p,e].some(v=>marketEvidenceAdverse(v,{historical:true}))||
    e?.encoding!=='base64'||typeof e.data!=='string'||!Array.isArray(stock.bars)||!stock.bars.length)
  throw Error('日线回执身份、状态或时间无效');
 const raw=Buffer.from(e.data,'base64');
 if(raw.toString('base64')!==e.data||raw.length!==e.byteLength||hash(raw)!==e.sha256||
    r.rawHash!==e.sha256||p.rawHash!==e.sha256)throw Error('日线原件哈希不符');
 if(provider==='sina'){
  if(digest(legacyBars(raw,receiptHash,retrievedAt))!==digest(stock.bars))throw Error('旧档案规范化不一致');
 }else{
  if(!['eastmoney','tencent'].includes(provider))throw Error('不支持的回执');
  const url=new URL(p.requestUrl);
  const historyDays=Number(provider==='eastmoney'?url.searchParams.get('lmt'):url.searchParams.get('param')?.split(',')[4]);
  if(provider==='eastmoney'){
   const rows=JSON.parse(raw)?.data?.klines;
   if(!Array.isArray(rows)||rows.some(line=>{
    const value=typeof line==='string'&&line.split(',')[6];
    return !value||!/^\d+(?:\.\d+)?$/.test(value)||!Number.isFinite(Number(value));
   }))throw Error('东财日线原始成交额不完整');
  }
  const replay=await fetchPublicStockHistory({provider,symbol:stock.symbol,historyDays},
   {now:()=>retrievedAt,requestJson:async target=>{
    if(target!==p.requestUrl)throw Error('原请求不符');
    return {raw};
   }});
  if(replay.status!==r.status||replay.futureCount||digest(replay.stock)!==digest(stock)||
     digest(replay.units)!==digest(r.units)||digest(replay.provenance)!==digest(p))
   throw Error('原件重放不一致');
 }
 return {receiptHash,rawHash:e.sha256,provider,symbol:stock.symbol,bars:stock.bars,retrievedAt,
  volumeUnit:r.units.volume,amountUnit:r.units.amount,priceBasis:r.priceBasis,receipt:r};
}

function series(root,symbol,provider,asOf){
 const events=readEvents(root,{asOf});
 const own=events.filter(e=>e.kind==='diagnostic'&&e.data.protocol===protocol);
 if(own.length!==events.length)throw Error('历史回执须用独立私有分区');
 return {revision:events.length,rows:own.filter(e=>e.data.symbol===symbol&&e.data.provider===provider)};
}
function project(rows,from,to){
 const latest=new Map();
 for(const event of rows){
  for(const bar of event.data.receipt.stock.bars){
   if(bar.date<from||bar.date>to)continue;
   // Local arrival controls visibility. Within that visible set a late delivery
   // of an old capture cannot replace a newer observation of the same day.
   const retrievedAt=event.data.receipt.retrievedAt;
   if(latest.get(bar.date)?.retrievedAt>retrievedAt)continue;
   latest.set(bar.date,{bar,archiveHash:event.hash,recordedAt:event.recordedAt,rawHash:event.data.receipt.rawHash,retrievedAt});
  }
 }
 return [...latest.values()].sort((a,b)=>a.bar.date.localeCompare(b.bar.date));
}
function inspectSeries(rows,scope){
 const inputs=project(rows,scope.from,scope.to),availableAt=inputs.reduce((t,v)=>Math.max(t,v.recordedAt),0);
 const inventory=inspectDailyHistory({...scope,bars:inputs.map(x=>x.bar),availableAt:availableAt||scope.asOf,
  volumeUnit:'shares',amountUnit:scope.provider==='eastmoney'?'CNY':null,priceBasis:'unadjusted'});
 const lineage=inputs.map(({bar,retrievedAt,...ref})=>({date:bar.date,...ref}));
 return {...inventory,lineage,seriesHead:rows.at(-1)?.hash??null,generation:digest([inventory.generation,lineage]),protocol};
}
function readHistoryWindow({root,symbol,provider,from,to,asOf,universeHistory,calendarFile,seriesHead}){
 const {rows}=series(root,symbol,provider,asOf);
 // A millisecond may contain two commits. Pin the precise verified prefix
 // when re-reading a saved result, never extending its knowledge boundary.
 const index=seriesHead===undefined?rows.length-1:rows.findIndex(e=>e.hash===seriesHead);
 if(seriesHead!==undefined&&index<0)throw Error('指定的行情档案版本在该截点不可见');
 return inspectSeries(rows.slice(0,index+1),{symbol,provider,from,to,asOf,universeHistory,calendarFile});
}

async function archiveHistoryReceipt({root,bytes,calendarFile}){
 const {receiptHash,rawHash,provider,symbol,bars,retrievedAt,receipt}=await verifyHistoryReceipt(bytes);
 const now=Date.now(),{revision,rows}=series(root,symbol,provider,now);
 const existing=rows.find(e=>e.data.receiptHash===receiptHash);
 if(existing)return {reused:true,archiveHash:existing.hash,changedDates:[],...FLAGS};
 const previous=rows.at(-1);
 if(rows.some(e=>e.data.receipt.retrievedAt===retrievedAt))throw Error('拒绝同一时点冲突回执');
 const from=bars[0].date,to=bars.at(-1).date;
 const before=new Map(project(rows,from,to).map(x=>[x.bar.date,x]));
 const economic=({knownAt,...values})=>digest(values);
 const late=rows.some(e=>e.data.receipt.retrievedAt>retrievedAt);
 if(late&&!bars.some(b=>!before.has(b.date)))throw Error('拒绝无新增交易日的旧版回执');
 const changedDates=bars.filter(b=>{
  const prior=before.get(b.date);
  return !prior||retrievedAt>prior.retrievedAt&&economic(b)!==economic(prior.bar);
 }).map(b=>b.date);
 const checked=inspectDailyHistory({symbol,provider,from,to,asOf:now,bars,availableAt:retrievedAt,calendarFile,
  priceBasis:receipt.priceBasis,volumeUnit:receipt.units.volume,amountUnit:receipt.units.amount});
 const data={protocol,provider,symbol,receiptHash,rawHash,receipt,changedDates,
  supersedes:late?null:previous?.hash??null,...(late?{supplements:previous.hash}:{}),calendarHash:checked.calendarHash,barsHash:checked.barsHash};
 const event=appendDataDiagnostic(root,data,{requestId:receiptHash,expectedRevision:revision});
 return {archiveHash:event.hash,recordedAt:event.recordedAt,changedDates,supersedes:data.supersedes,reused:event.reused,...FLAGS};
}

// Bind event revisions to the actual decision clock, not to their headline
// date. Knowledge of a late correction never changes an earlier event view.
function eventWindow({root,symbol,provider,from,to,newsRoot,decisionAt,calendarFile,universeHistory}){
 if(!clock(decisionAt)||!day(to)||typeof newsRoot!=='string'||!newsRoot)throw Error('事件窗口无效');
 const history=readHistoryWindow({root,symbol,provider,from,to,asOf:decisionAt,calendarFile,universeHistory});
 const news=queryAt(newsRoot,{symbol,asOf:decisionAt,limit:200});
 if(news.nextOffset!==null)throw Error('事件版本超过单次范围，拒绝截断');
 const calendar=readResearchCalendar({symbol,asOf:decisionAt,calendarFile});
 if(calendar.metadata.sha256!==history.calendarHash)throw Error('事件匹配期间日历变更');
 const events=news.rows.filter(e=>e.current).map(e=>{
  const x=e.evidence,firstOpen=calendar.tradeDates.find(d=>Date.parse(d+'T09:30:00+08:00')>=e.recordedAt)??null;
  const session=history.sessions.find(s=>s.date===firstOpen);
  return {source:x.source,eventId:x.eventId,revision:x.sourceRevisionId,url:x.url,publishedAt:x.publishedAt,
   receivedAt:x.receivedAt,revisedAt:x.revisedAt,recordedAt:e.recordedAt,eventHash:e.eventHash,supersedes:x.supersedes,
   status:e.supportStatus,firstOpen,matchedBar:session?.status==='observed'&&e.eligibleForResearchSupport?
    history.lineage.find(v=>v.date===firstOpen):null};
 });
 return {history,events,newsHead:news.headHash,decisionAt,generation:digest([history.generation,news.headHash,decisionAt]),...FLAGS};
}

// Feed the existing research consumers using local commit times. Incomplete
// minute shards and disputed sessions remain diagnostics only.
function consumeHistory({minuteRoot,financialRoots,...scope}){
 const {buildMultiTimeframeEvidence,buildFinancialHealthEvidence}=require('./evolution-market-evidence');
 const {readTurnoverSession}=require('../research/shortline-minute-archive');
 const history=readHistoryWindow(scope),{symbol:code,asOf}=history;
 const cal=readResearchCalendar({symbol:code,asOf,calendarFile:scope.calendarFile});
 if(cal.metadata.sha256!==history.calendarHash)throw Error('消费期间日历变更');
 const calendar={...cal.metadata,knownAt:cal.metadata.knowledgeAvailableAt,tradeDates:cal.tradeDates};
 const refs=new Map(history.lineage.map(r=>[r.date,r]));
 const bars=history.sessions.filter(s=>s.status==='observed').map(({bar})=>{
  const ref=refs.get(bar.date);
  return {...bar,code,source:history.provider,priceBasis:history.priceBasis,period:'day',
   recordedAt:ref.recordedAt,availableAt:ref.recordedAt,revisionId:ref.archiveHash};
 });
 const minutes=[];
 if(minuteRoot!==undefined){
  const day=history.sessions.at(-1).date;
  for(const period of ['1m','5m']){
   const r=readTurnoverSession(minuteRoot,{day,code,period,observedAtMs:asOf});
   minutes.push({day,period,status:r.status,inputHash:r.rows?digest(r.rows):null});
   if(r.status==='available')for(const bar of r.rows){
    // Minute shards lack an explicit price basis in legacy captures.
    if(bar.priceBasis===history.priceBasis)bars.push({...bar,recordedAt:r.capturedAt});
   }
  }
 }
 const timeframes=buildMultiTimeframeEvidence({archive:{bars},calendar,code,asOf});
 let financials,financialMissing='未指定原财报档案';
 if(financialRoots!==undefined){
  const {evidenceRoot,observationRoot}=financialRoots;
  if(![evidenceRoot,observationRoot].every(p=>typeof p==='string'&&require('node:path').isAbsolute(p)))throw Error('财报档案路径无效');
  const reader=require('./decision-evidence').createDecisionFinancialReader({evidenceRoot,observationRoot,ttlMs:0});
  const result=reader.read([code],{now:asOf});
  financials=result.byCode[code];
  financialMissing=result.missingByCode[code]??null;
 }
 const fundamentals=buildFinancialHealthEvidence({financials,code,asOf});
 return {history,minutes,timeframes,fundamentals,financialMissing,consumerHash:digest([history.generation,minutes,timeframes,fundamentals,financialMissing]),...FLAGS};
}
module.exports={historyReceiptProtocol:protocol,verifyHistoryReceipt,archiveHistoryReceipt,readHistoryWindow,eventWindow,consumeHistory};
