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
function readAuctionArchive(files){
 const rows=new Map(),conflicts=new Set();
 let readable=0,unavailableArchives=0;
 for(const file of files){
  let records;
  try{
   records=readBoundedJson(file,{maxBytes:32*1024*1024,localOnly:true,rejectPublic:true});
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

// Distinguish the first archived indication from a post-match observation.
// A later opening cannot retroactively change the first signal's evidence.
function auctionReviewScope(row,now=Date.now()){
 const day=auctionDay(row?.date),e=row?.auctionSignalEvidence;
 if(!day||typeof row.code!=='string'||!/^\d{6}$/.test(row.code)||e?.status!=='observed-unverified'||
    ![1,2,3].includes(e.phase)||![now,e.quoteAt,e.receivedAt,e.observedAt,e.recordedAt].every(Number.isSafeInteger)||
    !(e.price>0&&Number.isFinite(e.price))||e.quoteAt>e.receivedAt||e.receivedAt>e.observedAt||
    e.observedAt>e.recordedAt||e.recordedAt>now||e.code!=null&&e.code!==row.code)return 'unknown';
 const {retainableQuote}=require('./quote-observation-view');
 const cutoff=Date.parse(day.iso+'T09:25:00+08:00'),start=cutoff+(e.phase-3)*300000;
 if(e.quoteAt<start||e.observedAt>=start+300000||e.recordedAt>=Date.parse(day.iso+'T00:00:00+08:00')+86400000||
    ![row,e].every(x=>retainableQuote(x)&&(x.tradeDate==null||x.tradeDate===day.iso)))return 'unknown';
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

module.exports={auctionReviewProjection,auctionReviewScope,auctionReviewQuery,readAuctionArchive,selectAuctionReview};
