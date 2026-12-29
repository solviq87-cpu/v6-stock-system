'use strict';
// Pure replay of hash-checked, owner-local evidence. Never fetch, disclose
// identifiers, or treat a HTTP response or recent quote as provider approval.
const {aShareCalendarDate,isAShareCalendarDate}=require('../src/core/a-share-calendar');
const {tradeDay}=require('../src/core/settled-calendar');
const {REFRESH_LAYERS}=require('../src/core/refresh-cadence');
const {QUOTE_NOTIFY_MAX_AGE_MS,baseQuoteEligibility}=require('../src/core/quote-evidence');
const {chinaMarketWindowHint}=require('../src/core/market-snapshot-quote-time');
const {auctionSourceRows}=require('../src/core/auction-source-rows');
const {originalPage,segment}=require('../src/selection/market-intake');
const {inspectQuote}=require('../src/selection/qualification');
const validCode=c=>typeof c==='string'&&/^\d{6}$/.test(c);
const validHash=h=>typeof h==='string'&&/^[a-f0-9]{64}$/.test(h);
const stamp=t=>Number.isSafeInteger(t)&&t>0&&t<8e15;
const time=t=>stamp(t)&&(segment(t)==='matched'||chinaMarketWindowHint(t).continuousTradingWindowHint);
const measured=(values,limitMs=null)=>{
 if(!values.length)return null;
 const sorted=values.slice().sort((a,b)=>a-b);
 const percentile=n=>sorted[Math.ceil(n*sorted.length)-1];
 return {samples:sorted.length,p50Ms:percentile(.5),p95Ms:percentile(.95),limitMs,
  overLimitRatio:limitMs===null?null:sorted.filter(n=>n>limitMs).length/sorted.length};
};
function interval(map,key,at,out){
 if(map.has(key))out.push(at-map.get(key));
 map.set(key,at);
}
function layer(){
 return {pages:0,scans:0,completed:0,rows:0,rejected:0,assigned:0,quotes:0,unique:new Set(),eligible:0,
  first:0,completeRounds:0,partialRounds:0,requested:0,missingRequested:0,nonadvancing:0,
  durations:[],scanMs:[],firstScanMs:[],starts:[],receipts:[],updates:[],age:[],publishedAge:[],
  missing:{amount:0,volume:0,speed:0,turnover:0,floatCap:0,volumeRatio:0,fundsSourceTimestamp:0},
  lastStart:new Map(),lastReceipt:new Map(),lastSource:new Map()};
}
function report(a,kind){
 if(!a.pages)return null;
 const focus=kind==='focus',normal=kind==='continuous';
 const limit=focus?REFRESH_LAYERS.focus.maxGapMs:normal?REFRESH_LAYERS.allMarket.producerMs:null;
 const measuredRounds=a.completeRounds+a.partialRounds;
 return {pages:a.pages,rows:a.rows,rejectedRows:a.rejected,usableObservations:a.quotes,
  uniqueStocks:a.unique.size,sourceEligible:a.quotes?a.eligible:null,
  missingFields:a.quotes?a.missing:null,missingSessionProof:a.assigned-a.quotes,
  pairedScans:a.scans,processedPoolScans:a.scans?a.completed:null,
  // Only responses have start and finish clocks. An aborted request has
  // no page, so the network timeout fraction cannot be inferred here.
  requestMs:measured(a.durations,focus?2500:7000),requestTimeoutRatio:null,
  receiptToScanMs:measured(a.scanMs),sourceAgeAtReceipt:measured(a.age,QUOTE_NOTIFY_MAX_AGE_MS),
  sourceAgeAtCompletion:measured(a.publishedAge,QUOTE_NOTIFY_MAX_AGE_MS),
  ...(focus?{requested:a.requested,missingRequested:a.missingRequested,unchangedOrOlder:a.nonadvancing,
    targetMs:REFRESH_LAYERS.focus.producerMs,perStockRequestGap:measured(a.starts,limit),
    perStockReceiptGap:measured(a.receipts,limit),perStockSourceGap:measured(a.updates,limit)}:
   {roundStarts:a.first,roundStartGap:measured(a.starts,limit),firstPageToScanMs:measured(a.firstScanMs),
    rosterCompleteRounds:measuredRounds?a.completeRounds:null,rosterIncompleteRounds:measuredRounds?a.partialRounds:null})};
}
function readPage(record,day,now){
 const {sample:s,type}=record,focus=type==='focus';
 if(!s||!time(s.startedAt)||!time(s.receivedAt)||s.startedAt>s.receivedAt||s.receivedAt>now||
    aShareCalendarDate(s.startedAt)!==day||segment(s.startedAt)!==segment(s.receivedAt))return null;
 const url=new URL(s.target);
 if(focus){
  if(!Array.isArray(s.requested)||!s.requested.length||s.requested.length>220||
    !s.requested.every(validCode)||new Set(s.requested).size!==s.requested.length)return null;
  const ids=s.requested.slice().sort().map(c=>(c[0]==='6'?'1.':'0.')+c);
  if(url.searchParams.get('secids')!==ids.join(','))return null;
 }else if(s.requested!=null||!Number.isSafeInteger(s.pn)||s.pn<1||
   url.searchParams.get('pn')!==String(s.pn)||typeof s.last!=='boolean')return null;
 const rows=originalPage(s,day,now);
 // originalPage already validated and bounded these exact bytes. Keep a
 // denominator for rejected identities and timestamps before projection.
 const {diff,total}=JSON.parse(Buffer.from(s.original,'base64').toString('utf8')).data;
 if(focus&&(diff.length!==total||diff.some(q=>!s.requested.includes(q?.f12))))return null;
 const codes=new Set(),duplicates=new Set();
 for(const r of diff)if(codes.has(r?.f12))duplicates.add(r?.f12);else codes.add(r?.f12);
 return {raw:diff.length,rows:rows.filter(q=>!duplicates.has(q.code))};
}
function producer(scan,id){
 const rows=Array.isArray(scan?.pools)?scan.pools.filter(p=>p?.id===id):[];
 const p=rows[0];
 return rows.length===1&&['partial','complete'].includes(p.status)&&
  Number.isSafeInteger(p.observed)&&p.observed>=0?p:null;
}
function applyPage(record,page,scan,a,hits){
 const {sample:s,type}=record,focus=type==='focus',window=segment(s.startedAt),matched=window==='matched';
 const rows=matched?auctionSourceRows(page.rows,3,s.receivedAt):
  page.rows.filter(r=>baseQuoteEligibility(r,s.receivedAt).screeningEligible);
 a.pages++;a.rows+=page.raw;a.assigned+=page.rows.length;a.rejected+=page.raw-page.rows.length;
 a.durations.push(s.receivedAt-s.startedAt);
 if(scan){
  a.scans++;a.scanMs.push(scan.completedAt-s.receivedAt);
  if(producer(scan,matched?'auction':'intraday'))a.completed++;
 }
 if(!focus){
  if(s.pn===1){
   a.first++;interval(a.lastStart,window,s.startedAt,a.starts);
   if(scan)a.firstScanMs.push(scan.completedAt-s.receivedAt);
  }
  const round=scan?.round;
  if(s.last&&round?.receivedAt===s.receivedAt&&round.pages===s.pn&&round.total===s.total&&
     Number.isSafeInteger(scan.roster)&&scan.roster>0&&typeof round.complete==='boolean'){
   if(round.complete&&round.disputed===0&&round.received===scan.roster&&round.total===scan.roster)a.completeRounds++;
   else a.partialRounds++;
  }
 }else{
  a.requested+=s.requested.length;a.missingRequested+=s.requested.length-rows.length;
  for(const code of s.requested){
   const key=window+code;
   interval(a.lastStart,key,s.startedAt,a.starts);
   const hit=hits.get(key);
   if(hit&&hit.at<=s.startedAt&&hit.request==null)hit.request=s.startedAt;
  }
 }
 for(const q of rows){
  a.quotes++;a.unique.add(q.code);a.age.push(q.receivedAt-q.quoteAt);
  if(scan)a.publishedAge.push(scan.completedAt-q.quoteAt);
  if(inspectQuote(q,q.receivedAt).sourceEligible)a.eligible++;
  for(const k of Object.keys(a.missing))if(!Number.isFinite(q[k]))a.missing[k]++;
  if(!focus)continue;
  const key=window+q.code;
  interval(a.lastReceipt,key,q.receivedAt,a.receipts);
  if(a.lastSource.get(key)>=q.quoteAt){a.nonadvancing++;continue;}
  interval(a.lastSource,key,q.quoteAt,a.updates);
  const hit=hits.get(key);
  if(hit&&hit.at<=s.startedAt&&q.quoteAt>=hit.at&&q.receivedAt-q.quoteAt<=QUOTE_NOTIFY_MAX_AGE_MS&&hit.checked==null)
   hit.checked=q.receivedAt;
 }
}
function summarize(records,day,now){
 if(!Array.isArray(records)||!isAShareCalendarDate(day)||!stamp(now))throw Error('复验输入或时点无效');
 const open=tradeDay(day),groups={auction:layer(),continuous:layer(),focus:layer()};
 const scans=new Map(),captures=[],hashes=new Map(),hits=new Map();
 let rejected=0,unpairedScans=0,movementChecks=0,indexRecords=0;
 for(const record of records){
  if(record?.type==='index'){indexRecords++;continue;}
  if(!open||!validHash(record?.packetHash)){rejected++;continue;}
  const {type,packetHash:key,completedAt:t}=record;
  if(type==='scan'){
   if(record.day!==day||!time(t)||t>now||aShareCalendarDate(t)!==day||record.round?.active!==true){
    unpairedScans++;continue;
   }
   if(!scans.has(key))scans.set(key,[]);
   scans.get(key).push(record);
  }else if(type==='base'||type==='focus'){
   hashes.set(key,(hashes.get(key)||0)+1);captures.push(record);
  }else rejected++;
 }
 captures.sort((a,b)=>(a.sample?.startedAt||0)-(b.sample?.startedAt||0));
 for(const record of captures){
  let page;
  try{if(hashes.get(record.packetHash)===1)page=readPage(record,day,now);}catch{ /* invalid original */ }
  if(!page){rejected++;continue;}
  const s=record.sample,window=segment(s.startedAt),focus=record.type==='focus';
  const match=scans.get(record.packetHash)?.filter(r=>r.completedAt>=s.receivedAt&&segment(r.completedAt)===window&&
    (focus||r.round.receivedAt===s.receivedAt&&r.round.pages===s.pn)).sort((a,b)=>a.completedAt-b.completedAt)[0];
  if(match){
   scans.delete(record.packetHash);
   const move=producer(match,'movement'),list=match.abnormal;
   if(window!=='matched'&&move&&Array.isArray(list)&&list.length===move.observed&&
     list.every(validCode)&&new Set(list).size===list.length&&(list.length||move.status==='complete')){
    movementChecks++;
    for(const code of list){
     const key=window+code;
     if(!hits.has(key)||hits.get(key).at>match.completedAt)hits.set(key,{at:match.completedAt});
    }
   }
  }
  applyPage(record,page,match,focus?groups.focus:window==='matched'?groups.auction:groups.continuous,hits);
 }
 for(const group of scans.values())unpairedScans+=group.length;
 const delays=k=>measured([...hits.values()].filter(x=>x[k]!=null).map(x=>x[k]-x.at),REFRESH_LAYERS.focus.maxGapMs);
 return {day,records:records.length-indexRecords,rejected,unpairedScans,
  auction:report(groups.auction,'auction'),continuous:report(groups.continuous,'continuous'),focus:report(groups.focus,'focus'),
  abnormal:movementChecks?{movementChecks,distinctHits:hits.size,hitToRequest:delays('request'),hitToFreshReceipt:delays('checked'),
   withoutFreshReceipt:[...hits.values()].filter(x=>x.checked==null).length}:null,delivery:null};
}
module.exports={summarize};
