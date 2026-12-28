'use strict';
// Persistence hooks for the existing FSQ queue. This module does not send,
// enqueue, retry, look up recipients, or grant permission to dispatch.
const crypto=require('node:crypto');
const phases=new Set(['queued','reserved','receipt','settled']);
const outcomes=new Set(['accepted','rejected','unknown']);
const phaseLabel={queued:'排队',reserved:'派发预留',receipt:'接口回执',settled:'队列结算'};
const instant=n=>Number.isSafeInteger(n)&&n>0&&n<=8640000000000000;
const revision=n=>Number.isSafeInteger(n)&&n>=0?n:null;
const unknown=info=>!String(info||'').trim()||/结果未知|未确认|超时|未回调|timeout|timed?\s*out|ETIMEDOUT|ESOCKETTIMEDOUT|socket|ECONN|EPIPE|ENOTFOUND|EAI_AGAIN|EHOST|ENET|网络异常|请求失败|Premature|aborted|断连|回执.*矛盾|HTTP\s+(?:408|5\d\d)\b/i.test(String(info));
function classify(ok,msg){return ok===true&&msg==='ok'?'accepted':ok!==true&&!unknown(msg)?'rejected':'unknown';}
const failedBefore={ok:false,msg:'通知档案不可用，该条未发送'};
const failedAfter={ok:false,msg:'送达结果未知：发送回执未能持久保存，未自动重发'};

function createFeishuArchiveAdmission({capture,text,binding,clock=Date.now,id=crypto.randomBytes(16).toString('hex')}={}){
 if(typeof capture!=='function'||typeof text!=='string'||!text||Buffer.byteLength(text)>8*1024*1024||
  binding?.recipientClass!=='private'||typeof clock!=='function'||!/^[a-f0-9]{32}$/.test(id))throw TypeError('invalid notification archive admission');
 const capturedAt=binding.capturedAt;if(!instant(capturedAt))throw TypeError('invalid notification archive clock');
 const scope=Object.freeze({schemaVersion:1,eventId:id,recipientClass:binding.recipientClass,
  channelRevision:revision(binding.channelRevision),authorityRevision:revision(binding.authorityRevision),authorityEpoch:revision(binding.authorityEpoch),
  capturedAt,messageSha256:crypto.createHash('sha256').update(text).digest('hex')});
 const title=(text.split('\n').find(x=>x.trim())||'通知').trim().slice(0,40);
 let sequence=0,attempt=0,queued=false,transportStarted=false,startedAttempt=0,approvedAttempt=0,faulted=false,faultAfterTransport=false,terminal=false,terminalResult=null;
 let lastAt=capturedAt,eligibilityCheckedAt=null,lastReceipt=null;
 const receipts=new Map();
 function persist(phase,outcome=null,attemptNo=attempt){
  if(faulted)return false;
  try{
   const at=clock();if(!instant(at)||at<lastAt)throw Error('notification archive clock invalid');
   const meta={...scope,sequence:sequence+1,phase,attemptNo,at,eligibilityCheckedAt,
    gatewayStatus:phase==='receipt'?outcome:null,queueOutcome:phase==='settled'?outcome:null,receiverConfirmed:false};
   const record={time:new Date(at).toISOString(),ts:at,status:'通知归档·'+phaseLabel[phase],title,extra:{deliveryReservation:meta}};
   if(capture([record])!==true)throw Error('notification archive not confirmed');
   sequence++;lastAt=at;return true;
  }catch{faulted=true;return false;}
 }
 function wrapOptions(options={}){
  return {...options,onQueued(info){
   if(queued||terminal||!persist('queued',null,0))return false;queued=true;
   return typeof options.onQueued==='function'?options.onQueued(info):true;
  },beforeSend(){
   if(!queued||terminal||faulted||attempt!==0)return {ok:false,why:failedBefore.msg};
   eligibilityCheckedAt=null;approvedAttempt=0;
   if(!persist('reserved',null,attempt+1))return {ok:false,why:failedBefore.msg};
   attempt++;
   // Persistence can take time. Keep the original quote/config/authority check
   // last, exactly once, immediately before the original transport callback.
   const checked=typeof options.beforeSend==='function'?options.beforeSend():true;
   if(checked!==true&&checked?.ok!==true)return checked;
   const at=clock();if(!instant(at)||at<lastAt)return {ok:false,why:'通知时钟异常，该条未发送'};
   eligibilityCheckedAt=at;approvedAttempt=attempt;return checked;
  }};
 }
 function transportStarting(){if(!queued||!attempt||approvedAttempt!==attempt||startedAttempt===attempt||faulted||terminal)return false;transportStarted=true;startedAttempt=attempt;return true;}
 function attemptResult(ok,msg){
  const outcome=classify(ok,msg);
  if(!transportStarted||startedAttempt!==attempt)return {...failedBefore};
  if(receipts.has(attempt))return receipts.get(attempt)===outcome?{ok,msg}:{...failedAfter};
  if(!persist('receipt',outcome)){faultAfterTransport=true;return {...failedAfter};}
  receipts.set(attempt,outcome);lastReceipt={attempt,outcome};return {ok,msg};
 }
 function settle(ok,msg){
  if(terminalResult)return {...terminalResult};
  if(faultAfterTransport)return {...failedAfter};
  let outcome=classify(ok,msg);
  // Transport never started: definite not-sent, even if the blocked reason
  // text mentions timeout/network words. Do not poison quota/dedup as unknown.
  if(!transportStarted&&outcome==='unknown'&&!lastReceipt){outcome='rejected';ok=false;msg=failedBefore.msg;}
  if(lastReceipt?.attempt===attempt&&lastReceipt.outcome==='accepted'&&outcome==='rejected'){outcome='unknown';ok=false;msg=failedAfter.msg;}
  // Only a persisted response from this attempt can establish acceptance.
  // A final callback alone is not evidence of a transport response.
  if(outcome==='accepted'&&(lastReceipt?.attempt!==attempt||lastReceipt.outcome!=='accepted')){
   outcome='unknown';ok=false;msg=failedAfter.msg;
  }
  terminal=true;
  if(!queued)return {...failedBefore};
  if(lastReceipt?.attempt!==attempt||lastReceipt.outcome!==outcome){
   if(!persist('settled',outcome))return transportStarted||outcome==='unknown'?{...failedAfter}:{...failedBefore};
  }
  terminalResult={ok,msg};return {...terminalResult};
 }
 return Object.freeze({eventId:id,wrapOptions,transportStarting,attemptResult,settle});
}

// Recovery observation only. An incomplete reservation is unknown, not proof
// that its network call did not occur. This reader never authorizes a replay.
function readArchivedFeishuAdmission(records,eventId){
 const fail=reason=>({ok:false,reason,canSend:false,canRetry:false,receiverConfirmed:false});
 if(!Array.isArray(records)||records.length>64||!/^[a-f0-9]{32}$/.test(eventId||''))return fail('INVALID_ARCHIVE_INPUT');
 const selected=records.filter(r=>r?.extra?.deliveryReservation?.eventId===eventId).map(r=>r.extra.deliveryReservation);
 if(!selected.length)return fail('ARCHIVE_NOT_OBSERVED');
 selected.sort((a,b)=>a.sequence-b.sequence);
 let previous=null,activeAttempt=0,activeReceipt=null,settled=null;
 const seen=new Map(),identity=['eventId','recipientClass','channelRevision','authorityRevision','authorityEpoch','capturedAt','messageSha256'];
 const keys=['schemaVersion',...identity,'sequence','phase','attemptNo','at','eligibilityCheckedAt','gatewayStatus','queueOutcome','receiverConfirmed'];
 for(const row of selected){
  if(Object.keys(row).length!==keys.length||keys.some(k=>!Object.hasOwn(row,k))||
   row.schemaVersion!==1||!phases.has(row.phase)||!Number.isSafeInteger(row.sequence)||row.sequence<1||
   !instant(row.at)||!instant(row.capturedAt)||row.at<row.capturedAt||row.receiverConfirmed!==false||
   row.eligibilityCheckedAt!==null&&(!instant(row.eligibilityCheckedAt)||row.eligibilityCheckedAt<row.capturedAt||row.eligibilityCheckedAt>row.at)||
   !['public','private','email'].includes(row.recipientClass)||!/^[a-f0-9]{64}$/.test(row.messageSha256||'')||
   !Number.isSafeInteger(row.attemptNo)||row.attemptNo<0||row.attemptNo>3||
   ['channelRevision','authorityRevision','authorityEpoch'].some(k=>row[k]!==null&&revision(row[k])!==row[k])||
   row.gatewayStatus!==null&&!outcomes.has(row.gatewayStatus)||row.queueOutcome!==null&&!outcomes.has(row.queueOutcome))return fail('ARCHIVE_INVALID');
  const encoded=JSON.stringify(keys.map(k=>row[k]));
  if(seen.has(row.sequence)){if(seen.get(row.sequence)!==encoded)return fail('ARCHIVE_CONFLICT');continue;}
  if(row.sequence!==(previous?.sequence||0)+1||previous&&(row.at<previous.at||identity.some(k=>row[k]!==previous[k])))return fail('ARCHIVE_CONFLICT');
  if(row.sequence===1&&(row.phase!=='queued'||row.attemptNo!==0)||row.phase==='queued'&&row.sequence!==1||
   row.phase==='receipt'&&(!row.attemptNo||row.gatewayStatus===null)||row.phase!=='receipt'&&row.gatewayStatus!==null||
   row.phase==='settled'&&row.queueOutcome===null||row.phase!=='settled'&&row.queueOutcome!==null)return fail('ARCHIVE_CONFLICT');
  if(row.phase==='reserved'){
   if(settled!==null||row.attemptNo!==activeAttempt+1||activeAttempt&&activeReceipt!=='rejected'||row.eligibilityCheckedAt!==null)return fail('ARCHIVE_CONFLICT');
   activeAttempt=row.attemptNo;activeReceipt=null;
  }else if(row.phase==='receipt'){
   if(row.attemptNo!==activeAttempt||activeReceipt!==null||!instant(row.eligibilityCheckedAt)||settled!==null&&settled!=='unknown')return fail('ARCHIVE_CONFLICT');
   activeReceipt=row.gatewayStatus;
  }else if(row.phase==='settled'){
   if(settled!==null||row.attemptNo!==activeAttempt||row.queueOutcome==='accepted'&&activeReceipt!=='accepted'||activeReceipt==='accepted'&&row.queueOutcome==='rejected')return fail('ARCHIVE_CONFLICT');
   settled=row.queueOutcome;
  }
  seen.set(row.sequence,encoded);previous=row;
 }
 return {ok:true,eventId,attemptCount:activeAttempt,status:settled||activeReceipt||'unknown',gatewayStatus:activeReceipt,
  incomplete:settled===null&&activeReceipt===null,canSend:false,canRetry:false,receiverConfirmed:false};
}
// Only the pre-existing daily-report predicate may use title + original day.
// This does not turn a title into a stock signal identity or dispatch authority.
function archivedDailyReportHold(archive,{matches,day,dayOf,isOutRecord}={}){
 if(typeof archive?.scanRecords!=='function'||typeof matches!=='function'||typeof dayOf!=='function'||typeof isOutRecord!=='function'||typeof day!=='string')throw TypeError('invalid daily archive lookup');
 let held=false;const groups=new Map();
 archive.scanRecords(record=>{
  if(!matches(String(record?.title||'')))return;
  if(isOutRecord(record)&&dayOf(record.ts)===day)held=true;
  const meta=record?.extra?.deliveryReservation;
  if(!meta||dayOf(meta.capturedAt)!==day)return;
  if(!groups.has(meta.eventId)){
   if(groups.size>=4096)throw Error('daily archive lookup exceeds event budget');
   groups.set(meta.eventId,[]);
  }
  const rows=groups.get(meta.eventId);if(rows.length>=64)throw Error('daily archive lookup exceeds row budget');rows.push(record);
 });
 for(const [id,rows]of groups){
  const state=readArchivedFeishuAdmission(rows,id);if(!state.ok)throw Error('daily archive state invalid');
  // An explicit gateway refusal still consumed the single permitted
  // dispatch. A local veto before transport has no gateway receipt.
  if(state.attemptCount>0&&(state.status!=='rejected'||state.gatewayStatus==='rejected'))held=true;
 }
 return held;
}
module.exports={createFeishuArchiveAdmission,readArchivedFeishuAdmission,archivedDailyReportHold};
