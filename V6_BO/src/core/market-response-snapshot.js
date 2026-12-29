'use strict';
// Completed public scan responses are display evidence, never execution state.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {quoteSnapshotFields,quoteObservationView,quoteMeasureFields,volumeAtRead}=require('./quote-observation-view');
const {writePrivateSettings}=require('../server/settings-paths');
const kinds=new Set(['quant','auction']),boards=new Set(['all','main','gem']);
const forbidden=/secret|token|password|credential|cookie|account|cash|balance|holding|webhook|private|sentinel/i;
const fields=['asOf','board','totalScanned','scanCoverage','candidateCount','count','items','sectorView','note','auctionEvidence','isSnapshot','completeForScope','completeForBoard'];
const completeness=new Set(['completeForScope','completeForBoard']);
const MAX_BYTES=16*1024*1024;
const dayOf=at=>Number.isSafeInteger(at)&&at>0&&at<8e15?new Date(at+28800000).toISOString().slice(0,10).replaceAll('-',''):'';
const validDay=day=>typeof day==='string'&&/^\d{8}$/.test(day)&&dayOf(Date.parse(day.slice(0,4)+'-'+day.slice(4,6)+'-'+day.slice(6)+'T04:00:00Z'))===day;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const digest=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const denied=new Set(['canTrade','canNotify','verifiedLive','certifiedLive','canTrain','autoPromotion','canExecute']);
function clean(v,depth=0){
 if(depth>16)return undefined;
 if(v==null||typeof v==='string'||typeof v==='boolean')return v;
 if(typeof v==='number')return Number.isFinite(v)?v:null;
 if(Array.isArray(v))return v.slice(0,8000).map(x=>clean(x,depth+1)).filter(x=>x!==undefined);
 if(typeof v!=='object')return undefined;
 const result={};
 for(const [key,value] of Object.entries(v)){
  if(forbidden.test(key)||['__proto__','constructor','prototype'].includes(key))continue;
  const next=clean(value,depth+1);
  if(next!==undefined)result[key]=denied.has(key)?false:next;
 }
 return result;
}
function copyResponse(value){
 return Object.fromEntries(fields.filter(k=>Object.hasOwn(value,k)&&(!completeness.has(k)||typeof value[k]==='boolean')).map(k=>[k,clean(value[k])]));
}
function belongs(row,board){
 return object(row)&&typeof row.code==='string'&&/^\d{6}$/.test(row.code)&&
  (board==='all'||(board==='main'?/^(00|60)\d{4}$/:/^30\d{4}$/).test(row.code));
}
function validRows(rows,board){
 return Array.isArray(rows)&&rows.length<=8000&&
  Array.from(rows,(row,i)=>Object.hasOwn(rows,i)&&belongs(row,board)).every(Boolean)&&
  new Set(rows.map(row=>row.code)).size===rows.length;
}
const validClock=at=>Number.isSafeInteger(at)&&at>0&&at<8e15;
function validResponse(response,board,day,kind){
 return object(response)&&response.board===board&&validDay(day)&&dayOf(response.asOf)===day&&
  !response.locked&&!response.needAuth&&!response.error&&!response.snapshotRetained&&!response.displayOnly&&!response.boardFallback&&
  validRows(response.items,board)&&response.items.length>0&&
  (kind!=='quant'||require('./candidate-scan-coverage').quantHitCountAligned(response))&&
  (response.sectorView==null||Array.isArray(response.sectorView)&&response.sectorView.length<=8000&&
   Array.from(response.sectorView,(group,i)=>Object.hasOwn(response.sectorView,i)&&object(group)&&validRows(group.picks,'all')).every(Boolean));
}
// Detect contradictory copies of an explicitly comparable original quote.
// Never borrow timestamps or overwrite a historical selection price. Different
// providers, timestamps, bases and modes are separate evidence, not conflicts.
function markComparableQuoteConflicts(result){
 const buckets=new Map();
 for(const rows of [result.items,...(result.sectorView||[]).map(group=>group.picks)]){
  for(const row of rows){
   if(!validClock(row.quoteAt)||row.quoteAt>result.asOf||!row.quoteSource||
    !['unadjusted','qfq','hfq'].includes(row.priceBasis)||typeof row.price!=='number'||!Number.isFinite(row.price)||row.price<=0)continue;
   const mode=row.quoteMode??row.mode??null,currency=row.currency??null;
   if(mode!==null&&typeof mode!=='string'||currency!==null&&typeof currency!=='string')continue;
   const key=JSON.stringify([row.code,row.quoteSource,row.quoteAt,row.priceBasis,mode,currency]);
   let bucket=buckets.get(key);
   if(!bucket){bucket={price:row.price,rows:[]};buckets.set(key,bucket);}
   if(bucket.price!==row.price)bucket.priceConflict=true;
   const m=quoteMeasureFields(row);
   if(m.volumeShares!=null){
    bucket.shares??=m.volumeShares;
    if(bucket.shares!==m.volumeShares)bucket.volumeConflict=true;
   }
   if(m.amount!=null&&m.amountMethod==='reported'&&m.amountUnit==='CNY'){
    bucket.amount??=m.amount;
    if(bucket.amount!==m.amount)bucket.amountConflict=true;
   }
   bucket.rows.push(row);
  }
 }
 for(const bucket of buckets.values())if(bucket.priceConflict||bucket.volumeConflict||bucket.amountConflict)for(const row of bucket.rows){
  row.sourceConflict=true;
  if(bucket.priceConflict)row.snapshotPriceConflict=true;
  if(bucket.volumeConflict)row.snapshotVolumeConflict=true;
  if(bucket.amountConflict)row.snapshotAmountConflict=true;
 }
}
function sanitizeResponse(response){
 const result=copyResponse(response);
 // Retain the quote for display/audit, but never let time passing rehabilitate
 // evidence which did not yet exist at the frozen scan time.
 const freezeRow=row=>{
  const fields=quoteSnapshotFields(row);
  const clockConflict=[row.quoteAt,row.vendorQuoteAt,row.receivedAt].some(t=>t!=null&&(!validClock(t)||t>response.asOf))||
    row.quoteAt!=null&&row.vendorQuoteAt!=null&&row.quoteAt!==row.vendorQuoteAt||
    fields.quoteAt!==null&&fields.receivedAt!==null&&fields.quoteAt>fields.receivedAt;
  return {...clean(row),...fields,...(clockConflict?{sourceConflict:true,snapshotTimeConflict:true}:{}),
    canTrade:false,canNotify:false,verifiedLive:false,canTrain:false};
 };
 // Use original rows for clock diagnostics, not their sanitized copies.
 result.items=response.items.map(freezeRow);
 if(Array.isArray(response.sectorView))result.sectorView=response.sectorView.map(group=>({...clean(group),picks:group.picks.map(freezeRow)}));
 markComparableQuoteConflicts(result);
 return result;
}
function readFile(file){
 let fd;
 try{
  fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0));
  const before=fs.fstatSync(fd);
  if(!before.isFile()||before.size>MAX_BYTES)throw Error('invalid snapshot file');
  // Read the original bounded length plus one byte to reject growth.
  const bytes=Buffer.alloc(before.size+1);let total=0;
  while(total<bytes.length){const n=fs.readSync(fd,bytes,total,bytes.length-total,total);if(!n)break;total+=n;}
  const after=fs.fstatSync(fd),current=fs.lstatSync(file);
  if(total!==before.size||after.size!==before.size||before.mtimeMs!==after.mtimeMs||before.ctimeMs!==after.ctimeMs||
   current.isSymbolicLink()||current.dev!==after.dev||current.ino!==after.ino||current.size!==after.size||
   current.mtimeMs!==after.mtimeMs||current.ctimeMs!==after.ctimeMs)throw Error('snapshot changed during read');
  const raw=bytes.subarray(0,total),text=raw.toString('utf8');
  if(!Buffer.from(text,'utf8').equals(raw))throw Error('snapshot invalid UTF-8');
  return JSON.parse(text);
 }finally{if(fd!==undefined)fs.closeSync(fd);}
}
function createMarketResponseSnapshot({file,clock=Date.now,onError=()=>{}}={}){
 let saved={};
 // Diagnostics must never turn a rejected snapshot into a new generation.
 const report=code=>{try{onError(code);}catch{}};
 if(file)try{
  const parsed=readFile(file);
  if(!object(parsed)||![1,2].includes(parsed.schemaVersion)||!object(parsed.entries)||
    parsed.schemaVersion===2&&digest({schemaVersion:2,entries:parsed.entries})!==parsed.fingerprint)
   throw Error('snapshot schema or fingerprint invalid');
  for(const [key,entry] of Object.entries(parsed.entries)){
   const parts=key.split(':'),[kind,board]=parts;
   if(parts.length!==2||!kinds.has(kind)||!boards.has(board)||!validResponse(entry?.response,board,entry?.day,kind)){
    report('market-response-snapshot-read');continue;
   }
   saved[key]={day:entry.day,response:sanitizeResponse(entry.response)};
  }
 }catch(error){if(error.code!=='ENOENT')report('market-response-snapshot-read');}
 function remember(kind,board,response,{day,now=clock()}={}){
  if(!kinds.has(kind)||!boards.has(board)||!dayOf(now)||day>dayOf(now)||!validResponse(response,board,day,kind)||response.asOf>now)return false;
  const key=kind+':'+board,old=saved[key];
  if(old&&(old.day>day||(old.day===day&&old.response.asOf>=response.asOf)))return false;
  const next={day,response:sanitizeResponse(response)};
  const entries={...saved,[key]:next};
  if(file){
   try{
    const payload={schemaVersion:2,entries},data=JSON.stringify({...payload,fingerprint:digest(payload)});
    if(Buffer.byteLength(data,'utf8')>MAX_BYTES)throw Error('snapshot too large');
    fs.mkdirSync(path.dirname(file),{recursive:true});
    // Reuse the existing fsynced, read-back-verified writer and rollback boundary.
    // Do not publish an in-memory generation when persistence was rejected.
    writePrivateSettings(file,data);
   }catch{report('market-response-snapshot-write');return false;}
  }
  saved=entries;return true;
 }
 function read(kind,board,{max=20,now=clock()}={}){
  if(!kinds.has(kind)||!boards.has(board)||!dayOf(now))return null;
  const available=e=>e&&e.day<=dayOf(now)&&e.response.asOf<=now;
  const exact=saved[kind+':'+board],all=saved[kind+':all'];
  // Prefer the newest available completed scan, with an exact board winning
  // only ties. A filtered all-market scan is explicitly incomplete for board.
  const entry=available(exact)&&(!available(all)||exact.response.asOf>=all.response.asOf)?exact:available(all)?all:null;
  if(!entry)return null;
  const isExact=entry===exact,result=copyResponse(entry.response);
  // Identity belongs to the stored scan, not the current read time, limit or
  // requested board. It is not the universe/live execution version.
  const scanSnapshotVersion=digest({kind,day:entry.day,response:entry.response});
  const scanSnapshotBoard=entry.response.board;
  const scanSnapshotAsOf=entry.response.asOf;
  const limit=Number.isFinite(max)?Math.max(1,Math.min(50,Math.floor(max))):20;
  const retainedRow=row=>{
   const view=quoteObservationView(row,now);
   const display=kind==='quant'?volumeAtRead(row,now,true):row;
   return {...display,quoteStatus:view.quoteStatus,quoteAgeMs:view.quoteAgeMs,quoteFreshness:view.freshness,
    scanSnapshotVersion,scanSnapshotBoard,scanSnapshotAsOf,
    canTrade:false,canNotify:false,verifiedLive:false,canTrain:false,snapshotDisplayOnly:true};
  };
  const matching=result.items.filter(row=>belongs(row,board));
  const snapshotAvailableCount=matching.length;
  result.items=matching.slice(0,limit).map(retainedRow);
  result.sectorView=(result.sectorView||[]).map(group=>({...group,picks:group.picks.filter(row=>belongs(row,board)).map(retainedRow)})).filter(group=>group.picks.length);
  return {...result,board,isSnapshot:true,snapshotRetained:true,snapshotDay:entry.day,
   scanSnapshotVersion,scanSnapshotBoard,scanSnapshotAsOf,snapshotAvailableCount,snapshotReturnedCount:result.items.length,
   snapshotAgeMs:now-result.asOf,snapshotSameDay:entry.day===dayOf(now),snapshotFreshness:'historical-display-only',
   canTrade:false,canNotify:false,verifiedLive:false,canTrain:false,displayOnly:true,
   ...((kind==='auction'||!isExact)?{count:kind==='auction'&&!result.items.length?null:result.items.length}:{}),
   ...(kind==='auction'&&!isExact?{candidateCount:null,zeroHitsVerified:false}:{}),
   ...(!isExact?{sourceBoard:'all',completeForBoard:false,completeForScope:false,boardFallback:true}:{}),
   note:`休市保留 ${entry.day.slice(0,4)}-${entry.day.slice(4,6)}-${entry.day.slice(6)} 完成的扫描结果。${!isExact?'当前板块从已保存的全部市场结果筛选，覆盖范围以现有记录为准。':''}${result.note||''}`};
 }
 return {remember,read};
}
module.exports={createMarketResponseSnapshot,belongs};
