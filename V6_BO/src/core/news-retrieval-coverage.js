'use strict';
// Bounded diagnostics for the existing two-column feed, not a new collector or
// an immutable history/absence certificate. This module performs no file/network I/O.
const crypto=require('node:crypto'),{sourceTime}=require('./news-evidence-journal');
const SOURCE='eastmoney-fast-news',SCOPE='two-configured-fast-news-columns-only',MAX_ATTEMPTS=32,MAX_BYTES=32768;
const MODES=new Set(['seed-limited-pagination','refresh-latest']);
const STATUSES=new Set(['returned-rows','returned-empty-array','schema-unavailable','transport-failed','provider-restricted','budget-rejected']);
const ERRORS=new Set(['RESTRICTED','STATE_UNAVAILABLE','QUEUE_FULL','QUEUE_TIMEOUT','TIMEOUT','CONNECTION','BAD_JSON','HTTP_ERROR','UNKNOWN']);
const ENDS=new Set(['continuation-provided','empty','missing-cursor','repeated-cursor','page-budget','page-error','refresh-single-page']);
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const hash=x=>crypto.createHash('sha256').update(typeof x==='string'?x:JSON.stringify(canonical(x))).digest('hex');
const clone=x=>JSON.parse(JSON.stringify(x));
const time=x=>Number.isSafeInteger(x)&&x>0&&x<=8e15;
const count=x=>Number.isSafeInteger(x)&&x>=0;
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function cursor(value){
 if(value===undefined||value===null||value==='')return{empty:true,sha256:null,length:0};
 if(typeof value!=='string'&&!(typeof value==='number'&&Number.isFinite(value)))return{empty:false,sha256:null,length:null};
 const text=String(value);return{empty:false,sha256:text.length<=512?hash(text):null,length:text.length};
}
function errorClass(e){
 if(e?.stateUnavailable===true)return{status:'budget-rejected',errorCode:'STATE_UNAVAILABLE',httpStatus:null};
 if(e?.code==='MARKET_RESTRICTED')return{status:'provider-restricted',errorCode:'RESTRICTED',httpStatus:[403,429].includes(e.statusCode??e.status)?e.statusCode??e.status:null};
 if(e?.code==='MARKET_QUEUE_FULL'||e?.code==='MARKET_QUEUE_TIMEOUT')return{status:'budget-rejected',errorCode:e.code==='MARKET_QUEUE_FULL'?'QUEUE_FULL':'QUEUE_TIMEOUT',httpStatus:null};
 const knownHttp=/^market HTTP ([45]\d\d)$/.exec(typeof e?.message==='string'?e.message:'');
 return{status:'transport-failed',errorCode:knownHttp?'HTTP_ERROR':e?.message==='bad market json'?'BAD_JSON':e?.message==='market timeout'||['ETIMEDOUT','ABORT_ERR'].includes(e?.code)?'TIMEOUT':['ECONNRESET','ENOTFOUND','ECONNREFUSED','EPIPE'].includes(e?.code)?'CONNECTION':'UNKNOWN',httpStatus:knownHttp?Number(knownHttp[1]):null};
}
function publicationSpan(rows,finishedAt){
 let min=null,max=null,known=0;
 for(const row of rows.slice(0,2000)){try{const t=sourceTime(row?.showTime);if(!time(t)||t>finishedAt)continue;known++;min=min===null?t:Math.min(min,t);max=max===null?t:Math.max(max,t);}catch{}}
 return{min,max,unknownCount:rows.length-known,truncated:rows.length>2000};
}
function coherent(a){
 const {id,...body}=a,p=a.sourcePublicationSpan,returned=a.status.startsWith('returned-');
 if(id!==hash(body)||(p.min===null)!==(p.max===null)||p.min!==null&&p.min>p.max||a.returnedRows!==null&&(a.returnedRows>0xffffffff||p.unknownCount>a.returnedRows))return false;
 if(a.returnedRows!==null){
  const known=a.returnedRows-p.unknownCount;
  if((known>0)!==(p.min!==null)||p.truncated!==(a.returnedRows>2000)||p.unknownCount<Math.max(0,a.returnedRows-2000))return false;
 }else if(p.truncated)return false;
 if(returned)return a.errorCode===null&&a.httpStatus===null&&a.returnedRows!==null&&(a.status==='returned-rows'?a.returnedRows>0:a.returnedRows===0&&p.min===null&&p.unknownCount===0);
 return a.returnedRows===null&&a.paginationEnd==='page-error'&&p.min===null&&p.max===null&&p.unknownCount===0&&(a.status==='schema-unavailable'?a.errorCode===null&&a.httpStatus===null:a.errorCode!==null);
}
function validAttempt(a,now){
 return exact(a,['id','sequence','operationMode','column','pageSize','pageOrdinal','cursor','requestedDateRange','requestedAt','finishedAt','status','errorCode','httpStatus','returnedRows','paginationEnd','sourcePublicationSpan'])&&sha(a.id)&&count(a.sequence)&&a.sequence>0&&MODES.has(a.operationMode)&&[101,104].includes(a.column)&&a.pageSize===100&&Number.isSafeInteger(a.pageOrdinal)&&a.pageOrdinal>=0&&a.pageOrdinal<=2&&
  (a.operationMode!=='refresh-latest'||a.pageOrdinal===0)&&exact(a.cursor,['empty','sha256','length'])&&typeof a.cursor.empty==='boolean'&&(a.cursor.sha256===null||sha(a.cursor.sha256))&&(a.cursor.length===null||count(a.cursor.length))&&
  (!a.cursor.empty||a.cursor.sha256===null&&a.cursor.length===0)&&a.requestedDateRange===null&&time(a.requestedAt)&&time(a.finishedAt)&&a.finishedAt>=a.requestedAt&&a.finishedAt<=now&&STATUSES.has(a.status)&&(a.errorCode===null||ERRORS.has(a.errorCode))&&(a.httpStatus===null||Number.isSafeInteger(a.httpStatus)&&a.httpStatus>=400&&a.httpStatus<=599)&&
  (a.returnedRows===null||count(a.returnedRows))&&ENDS.has(a.paginationEnd)&&exact(a.sourcePublicationSpan,['min','max','unknownCount','truncated'])&&(a.sourcePublicationSpan.min===null||time(a.sourcePublicationSpan.min)&&a.sourcePublicationSpan.min<=a.finishedAt)&&(a.sourcePublicationSpan.max===null||time(a.sourcePublicationSpan.max)&&a.sourcePublicationSpan.max<=a.finishedAt)&&count(a.sourcePublicationSpan.unknownCount)&&typeof a.sourcePublicationSpan.truncated==='boolean'&&coherent(a);
}
function createTracker({now=Date.now}={}){
 let attempts=[],sequence=0,droppedAttempts=0,recordingIssues=0,status='unknown',persistedThroughSequence=null,restored=false;
 function restore(snapshot){
  attempts=[];sequence=0;droppedAttempts=0;recordingIssues=0;persistedThroughSequence=null;restored=false;status='unknown';
  if(snapshot===undefined||snapshot===null){status='unknown';return;}
  try{
   const at=now();if(!exact(snapshot,['schemaVersion','sourceId','sequence','droppedAttempts','recordingIssues','snapshotAt','attempts'])||snapshot.schemaVersion!==1||snapshot.sourceId!==SOURCE||!count(snapshot.sequence)||!count(snapshot.droppedAttempts)||!count(snapshot.recordingIssues)||!time(snapshot.snapshotAt)||snapshot.snapshotAt>at||!Array.isArray(snapshot.attempts)||snapshot.attempts.length>MAX_ATTEMPTS||Buffer.byteLength(JSON.stringify(snapshot))>MAX_BYTES)throw Error();
   let previous=0;for(const a of snapshot.attempts){if(!validAttempt(a,at)||a.sequence<=previous||a.sequence>snapshot.sequence)throw Error();previous=a.sequence;}
   attempts=clone(snapshot.attempts);sequence=snapshot.sequence;droppedAttempts=snapshot.droppedAttempts;recordingIssues=snapshot.recordingIssues;persistedThroughSequence=sequence;restored=true;status=attempts.length?'recent-attempts':'unknown';
  }catch{attempts=[];sequence=0;droppedAttempts=0;recordingIssues=0;persistedThroughSequence=null;status='invalid-snapshot';}
 }
 function snapshot(){
  if(status==='invalid-snapshot'||!attempts.length)return null;
  return{schemaVersion:1,sourceId:SOURCE,sequence,droppedAttempts,recordingIssues,snapshotAt:now(),attempts:clone(attempts)};
 }
 function record({column,pageSize,sortEnd,context={},requestedAt,finishedAt,result,error}={}){
  try{
   if(![101,104].includes(column)||pageSize!==100||!MODES.has(context.operationMode)||!Number.isSafeInteger(context.pageOrdinal)||context.pageOrdinal<0||context.pageOrdinal>2||context.operationMode==='refresh-latest'&&context.pageOrdinal!==0||!time(requestedAt)||!time(finishedAt)||finishedAt<requestedAt||finishedAt>now()||sequence>=Number.MAX_SAFE_INTEGER)throw Error();
   const rows=result?.data?.fastNewsList,values=Array.isArray(rows)?rows:null,next=result?.data?.sortEnd;
   const outcome=error?errorClass(error):values?{status:values.length?'returned-rows':'returned-empty-array',errorCode:null,httpStatus:null}:{status:'schema-unavailable',errorCode:null,httpStatus:null};
   const paginationEnd=error||!values?'page-error':!values.length?'empty':context.operationMode==='refresh-latest'?'refresh-single-page':!next?'missing-cursor':context.seenCursors instanceof Set&&context.seenCursors.has(String(next))?'repeated-cursor':context.pageOrdinal===2?'page-budget':'continuation-provided';
   const body={sequence:++sequence,operationMode:context.operationMode,column,pageSize,pageOrdinal:context.pageOrdinal,cursor:cursor(sortEnd),requestedDateRange:null,requestedAt,finishedAt,...outcome,returnedRows:values?values.length:null,paginationEnd,sourcePublicationSpan:values?publicationSpan(values,finishedAt):{min:null,max:null,unknownCount:0,truncated:false}};
   const a={id:hash(body),...body};if(!validAttempt(a,now()))throw Error();attempts.push(a);status='recent-attempts';
   while(attempts.length>MAX_ATTEMPTS||Buffer.byteLength(JSON.stringify(snapshot()))>MAX_BYTES){attempts.shift();droppedAttempts++;}
   return true;
  }catch{recordingIssues++;return false;}
 }
 function markPersisted(){if(status!=='invalid-snapshot'&&attempts.length)persistedThroughSequence=sequence;}
 function project({asOf=now(),now:observedAt=now()}={}){
  if(!time(asOf)||!time(observedAt)||asOf>observedAt)throw Error('新闻检索诊断时点无效');
  const visible=attempts.filter(a=>a.finishedAt<=asOf),known=status==='recent-attempts',responses=visible.filter(a=>a.returnedRows!==null);
  return{schemaVersion:1,status,sourceId:SOURCE,scope:SCOPE,asOf,observedAt,
   counts:{retained:known?attempts.length:null,visible:known?visible.length:null,returnedRows:responses.length?responses.reduce((n,a)=>n+a.returnedRows,0):null,failedPages:known?visible.filter(a=>!a.status.startsWith('returned-')).length:null},
   retention:{maxAttempts:MAX_ATTEMPTS,maxBytes:MAX_BYTES,droppedAttempts:known?droppedAttempts:null,earliestRetainedAt:attempts[0]?.requestedAt??null,recordingIssues,notCompleteHistory:true},
   persistence:{status:known?(persistedThroughSequence===sequence?'snapshot-confirmed':'memory-not-confirmed'):'unknown',persistedThroughSequence,restoredDiagnosticSnapshot:restored,immutableHistoryProof:false},
   attempts:clone(visible).reverse(),logicalPageAttemptsOnly:true,physicalAttemptCount:null,physicalStartAt:null,requestedDateRange:null,
   completeWebsiteCoverage:false,completeMarketCoverage:false,historicalCoverageCertified:false,absenceClaim:null,researchOnly:true,canTrade:false,canNotify:false,
   notes:['仅原配置的两个快讯栏目；不是公告/全站/全市场完整检索。','返回行时间范围不是请求起止日期；近3日为本地过滤。','em.get内部可能重试；逻辑页尝试不是物理HTTP次数或受理凭据。','可变有界诊断快照；旧无凭据和已裁剪历史均未知。']};
 }
 return{restore,snapshot,record,markPersisted,project};
}
module.exports={createTracker,MAX_ATTEMPTS,MAX_BYTES};
