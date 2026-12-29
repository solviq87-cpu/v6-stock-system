'use strict';

const {isDeepStrictEqual}=require('node:util');
const {readBoundedJson}=require('./bounded-evidence-json');
const {isAShareCalendarDate,aShareCalendarDate}=require('./a-share-calendar');

function auctionDay(value){
 if(typeof value!=='string'||!/^\d{8}$|^\d{4}-\d{2}-\d{2}$/.test(value))return null;
 const compact=value.replaceAll('-','');
 const iso=compact.slice(0,4)+'-'+compact.slice(4,6)+'-'+compact.slice(6);
 return isAShareCalendarDate(iso)?{compact,iso}:null;
}

function auctionReviewQuery(params,credential,isTradingDay,now=Date.now()){
 const code=params.get('code'),day=auctionDay(params.get('date'));
 if([...params.keys()].some(key=>!['code','date','token','_'].includes(key)||params.getAll(key).length!==1)||
    params.has('token')&&params.get('token')!==credential||params.has('_')&&!/^\d{13}$/.test(params.get('_'))||!/^\d{6}$/.test(code||'')||
    !day||day.iso>aShareCalendarDate(now)||!isTradingDay(day.iso))return null;
 return {code,date:day.compact};
}

// The historical HTTP reader leaves the active producer and durable repair alone.
function readAuctionArchive(files,{privateOnly=false}={}){
 const rows=new Map(),conflicts=new Set();
 let readable=0,unavailableArchives=0;
 for(const file of files){
  let records;
  try{
   records=readBoundedJson(file,{maxBytes:32*1024*1024,localOnly:true,rejectPublic:true,requireMode600:privateOnly});
   if(!Array.isArray(records))throw Error('竞价信号留档格式无效');
  }catch(error){
   if(error.code!=='ENOENT')unavailableArchives++;
   continue;
  }
  readable++;
  for(const row of records){
   const day=auctionDay(row?.date);
   if(!day||typeof row?.code!=='string'||!/^\d{6}$/.test(row.code))continue;
   const key=day.compact+'|'+row.code;
   if(conflicts.has(key))continue;
   if(!rows.has(key))rows.set(key,row);
   else if(!isDeepStrictEqual(rows.get(key),row)){rows.delete(key);conflicts.add(key);}
  }
 }
 if(unavailableArchives&&!readable)throw Error('竞价信号留档暂不可读取');
 return {unavailableArchives,records:[...rows.values()].sort((a,b)=>auctionDay(a.date).compact.localeCompare(auctionDay(b.date).compact)),conflicts};
}

function selectAuctionReview(archive,{code,date}){
 const key=date+'|'+code;
 if(archive.conflicts.has(key))return {ok:false,status:'archive-conflict',code,date,
  error:'同股同日存在多份竞价记录，待核对原始时点'};
 const signal=archive.records.find(row=>row.code===code&&auctionDay(row.date).compact===date);
 if(!signal&&archive.unavailableArchives)return {ok:false,status:'archive-incomplete',code,date,
  error:'部分竞价留档不可读，尚不能核对此股当日信号'};
 if(!signal)return {ok:false,status:'archive-unavailable',code,date,
  error:'未找到该日竞价信号留档（可能早于留档启用日，或当日未进强势池）'};
 return {ok:true,code,date,signal,...(archive.unavailableArchives?{archiveCoverage:'partial'}:{})};
}

// Extra aliases cannot move an observation to an earlier time, another day or another exchange.
function matchingAuctionClock(x,day,code,receivedAt,knownBy){
 return [x.date,x.day].every(d=>d==null||auctionDay(d)?.iso===day)&&
  (x.eastmoneyMarketId==null||x.eastmoneyMarketId===(code.startsWith('6')?1:0))&&
  (x.sourceAt==null||Number.isSafeInteger(x.sourceAt)&&x.sourceAt>0&&x.sourceAt<=receivedAt&&aShareCalendarDate(x.sourceAt)===day)&&
  [x.knownAt,x.availableAt].every(t=>t==null||Number.isSafeInteger(t)&&t>=receivedAt&&t<=knownBy);
}

// Distinguish the first archived indication from a post-match observation.
// A later opening cannot retroactively change the first signal's evidence.
function auctionReviewScope(row,now=Date.now()){
 const day=auctionDay(row?.date),e=row?.auctionSignalEvidence;
 if(!day||typeof row.code!=='string'||!/^\d{6}$/.test(row.code)||e?.status!=='observed-unverified'||
    ![1,2,3].includes(e.phase)||![now,e.quoteAt,e.receivedAt,e.observedAt,e.recordedAt].every(Number.isSafeInteger)||
    !(e.price>0&&Number.isFinite(e.price))||e.quoteAt>e.receivedAt||e.receivedAt>e.observedAt||
    e.observedAt>e.recordedAt||e.recordedAt>now||e.code!=null&&e.code!==row.code)return 'unknown';
 if(!require('./limit-pool-observation').retainedDiscovery(row,day.iso,now))return 'unknown';
 const {retainableQuote}=require('./quote-observation-view');
 const cutoff=Date.parse(day.iso+'T09:25:00+08:00'),start=cutoff+(e.phase-3)*300000;
 if(e.quoteAt<start||e.observedAt>=start+300000||e.recordedAt>=Date.parse(day.iso+'T00:00:00+08:00')+86400000||
    ![row,e].every(x=>matchingAuctionClock(x,day.iso,row.code,e.receivedAt,e.recordedAt)&&retainableQuote(x)&&(x.tradeDate==null||x.tradeDate===day.iso)))return 'unknown';
 if(e.phase===3)return e.kind==='provider-opening-field-before-continuous'&&['tencent','eastmoney'].includes(e.source)?'opening':'unknown';
 return e.kind==='indicative-reference'&&['eastmoney-auction','tencent-auction'].includes(e.source)&&
   e.observedAt-e.quoteAt<=120000?'indicative':'unknown';
}

// Historical minute buckets have no independent receipt clock. Never feed
// them into the first-observation signal, the next-day sample or scoring.
function auctionReviewProjection(row,now=Date.now()){
 const reviewScope=auctionReviewScope(row,now);
 const result=(status,extra={})=>({reviewScope,minuteArchive:{status,...extra}});
 const ticks=row?.ticks;
 if(ticks==null)return result('missing');
 const bars=ticks.bars,day=auctionDay(row.date);
 if(reviewScope==='unknown'||!Array.isArray(bars)||!bars.length||bars.length>11)return result('invalid');
 const {retainableQuote}=require('./quote-observation-view');
 const belongs=x=>x&&retainableQuote(x)&&(x.code==null||x.code===row.code)&&
  (x.tradeDate==null||x.tradeDate===day.iso)&&(x.date==null||auctionDay(x.date)?.iso===day.iso);
 if(!belongs(ticks))return result('invalid');
 const cutoff=row.auctionSignalEvidence.recordedAt;
 let last='',gaps=0;
 const minutes=[];
 for(const b of bars){
  if(!belongs(b)||typeof b.t!=='string'||!/^09:(1[5-9]|2[0-5])$/.test(b.t)||b.t<=last||
     Date.parse(day.iso+'T'+b.t+':00+08:00')>cutoff||
     ![b.price,b.low,b.high].every(v=>Number.isFinite(v)&&v>0)||b.low>b.price||b.price>b.high)return result('invalid');
  if(last)gaps+=Number(b.t.slice(3))-Number(last.slice(3))-1;
  last=b.t;
  minutes.push({t:b.t,price:b.price,low:b.low,high:b.high});
 }
 return result('archived',{minutes,gaps,preClose:Number.isFinite(ticks.preClose)&&ticks.preClose>0?ticks.preClose:null});
}

function readMatchedPrints(directory,day,wanted,now){
 const byCode=new Map();
 if(!directory)return byCode;
 let rows;
 try{
  rows=readBoundedJson(require('node:path').join(directory,day+'.json'),{maxBytes:256*1024,localOnly:true,rejectPublic:true});
  if(!Array.isArray(rows))throw Error('invalid auction prints');
 }catch(error){return error.code==='ENOENT'?byCode:null;}
 const at=Date.parse(day+'T09:25:00+08:00');
 for(const r of rows){
  if(!wanted.has(r?.code))continue;
  const knownAt=r.printKnownAt??r.knownAt;
  if(byCode.has(r.code)||r.day!==day||r.source!=='腾讯逐笔成交与当日分时'||r.quoteAt!==at||
     !Number.isSafeInteger(knownAt)||!Number.isSafeInteger(r.knownAt)||knownAt<at||knownAt>r.knownAt||r.knownAt>now||
     aShareCalendarDate(knownAt)!==day||!Number.isFinite(r.price)||r.price<=0||!Number.isFinite(r.openPct)||
     !Number.isSafeInteger(r.lots)||r.lots<=0||!Number.isSafeInteger(r.amountYuan)||r.amountYuan<=0||
     !require('../research/auction-cutoff').openingUnits(r)||
     Math.abs(r.amountYuan-r.lots*100*r.price)>100*r.price||!require('./quote-observation-view').retainableQuote(r)){
    byCode.set(r.code,null);continue;
  }
  byCode.set(r.code,{source:r.source,quoteAt:at,knownAt,price:r.price,lots:r.lots,
    ...(r.volumeShares===undefined?{}:{volumeShares:r.volumeShares}),amountYuan:r.amountYuan,openPct:r.openPct});
 }
 return byCode;
}

// A single original full-market publication, never a path, a minute bar,
// an execution price or an input to next-day performance.
function auctionFollowups(signals,{stocks,stocksAt:at,stocksVersion:version},now=Date.now(),directory=null){
 const {baseQuoteEligibility}=require('./quote-observation-view');
 const wanted=new Set(signals.map(row=>row.code)),index=new Map();
 const available=Array.isArray(stocks)&&Number.isSafeInteger(at)&&at>0&&at<=now&&
   typeof version==='string'&&/^[a-f0-9]{64}$/.test(version);
 if(available)for(const q of stocks){
  if(wanted.has(q?.code))index.set(q.code,index.has(q.code)?null:q);
 }
 const prints=available&&signals.some(r=>r?.auctionSignalEvidence?.phase<3)?
   readMatchedPrints(directory,aShareCalendarDate(at),wanted,now):new Map();
 return signals.map(row=>{
  const scope=auctionReviewScope(row,now);
  const missing=reason=>({status:'unknown',reason});
  if(scope==='unknown')return missing('opening-required');
  const e=row.auctionSignalEvidence,day=auctionDay(row.date).iso;
  if(!available||aShareCalendarDate(at)!==day)return missing('same-day-required');
  const indicative=scope==='indicative';
  const print=indicative?prints?.get(row.code):undefined;
  if(indicative&&!print)return missing(!prints?'print-unreadable':print===null?'print-conflict':'opening-required');
  const q=index.get(row.code);
  if(q===null)return missing('duplicate');
  if(!q||q.tradeDate!==day||q.quoteSource!==(indicative?'tencent':e.source)||q.priceBasis!=='unadjusted'||
     !matchingAuctionClock(q,day,row.code,q.receivedAt,at)||
     q.listingSupplement||q.imported||q.fixture||!baseQuoteEligibility(q,at).screeningEligible)
    return missing('quote-ineligible');
  if(q.quoteAt<=e.recordedAt)return missing('before-record');
  if(q.open!==(print?.price??e.price)||!Number.isFinite(q.preClose)||q.preClose<=0||
     row.ticks?.preClose!=null&&row.ticks.preClose!==q.preClose)return missing('basis-conflict');
  const gap=(q.open/q.preClose-1)*100,change=(q.price/q.open-1)*100;
  if(print&&Math.round(gap*100)/100!==print.openPct)return missing('basis-conflict');
  if(!Number.isFinite(gap)||!Number.isFinite(change))return missing('basis-conflict');
  return {status:'historical-observation',code:q.code,day,source:q.quoteSource,priceBasis:q.priceBasis,
   ...(print?{matchedPrint:print}:{}),availableAt:Math.max(at,print?.knownAt??0),
   snapshotVersion:version,publishedAt:at,quoteAt:q.quoteAt,receivedAt:q.receivedAt,open:q.open,price:q.price,
   preClose:q.preClose,openingGapPct:+gap.toFixed(6),fromOpenPct:+change.toFixed(6),
   direction:q.price<q.open?'below':q.price>q.open?'above':'flat',
   researchOnly:true,canTrade:false,canNotify:false};
 });
}
module.exports={auctionReviewProjection,auctionReviewScope,auctionReviewQuery,readAuctionArchive,selectAuctionReview,auctionFollowups};
