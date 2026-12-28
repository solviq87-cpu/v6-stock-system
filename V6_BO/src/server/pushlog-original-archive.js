'use strict';
// WB-TKO-08: original-record preservation used by the server projection and sender admission.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createSegmentedAuditStore}=require('../core/segmented-audit-store');
const {withAccountLock}=require('../core/account-process-lock');
const {readArchivedFeishuAdmission}=require('./feishu-archive-admission');
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?
 Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const recordHash=record=>crypto.createHash('sha256').update(JSON.stringify(canonical(record))).digest('hex');
const CEILINGS=Object.freeze({maxInputRecords:4096,maxInputBytes:8*1024*1024,maxRecordBytes:256*1024,
 maxPendingRecords:4096,maxPendingBytes:8*1024*1024,maxNodes:100000,maxDepth:32,maxScanEvents:4096,maxScanRecords:100000,
 maxScanBytes:136*1024*1024,maxScanMillis:2000});
function problem(code){return Object.assign(Error(code),{code});}
// Inspect data properties before JSON cloning: getters/toJSON, sparse arrays,
// cycles and non-JSON numbers must not silently change the retained identity.
function cloneRecord(record,limits,nodes){
 let bytes=0;const ancestors=new Set();
 const add=n=>{bytes+=n;if(bytes>limits.maxRecordBytes)throw problem('PUSHLOG_ORIGINAL_RECORD_LIMIT');};
 const string=value=>{if(Buffer.byteLength(value)>limits.maxRecordBytes-bytes)throw problem('PUSHLOG_ORIGINAL_RECORD_LIMIT');add(Buffer.byteLength(JSON.stringify(value)));};
 function clone(value,depth){
  if(++nodes.count>limits.maxNodes||depth>limits.maxDepth)throw problem('PUSHLOG_ORIGINAL_STRUCTURE_LIMIT');
  if(value===null){add(4);return null;}
  if(typeof value==='string'){string(value);return value;}
  if(typeof value==='boolean'){add(value?4:5);return value;}
  if(typeof value==='number'&&Number.isFinite(value)){add(Buffer.byteLength(JSON.stringify(value)));return value;}
  if(!value||typeof value!=='object'||ancestors.has(value))throw problem('PUSHLOG_ORIGINAL_JSON_REQUIRED');
  const array=Array.isArray(value),prototype=Object.getPrototypeOf(value);
  if(!array&&prototype!==Object.prototype&&prototype!==null)throw problem('PUSHLOG_ORIGINAL_JSON_REQUIRED');
  const keys=Reflect.ownKeys(value);
  if(keys.some(key=>typeof key!=='string')||keys.length>limits.maxNodes-nodes.count+1)throw problem('PUSHLOG_ORIGINAL_STRUCTURE_LIMIT');
  ancestors.add(value);add(2);const out=array?[]:Object.create(null);
  const own=key=>{const d=Object.getOwnPropertyDescriptor(value,key);if(!d||!Object.hasOwn(d,'value')||!d.enumerable)throw problem('PUSHLOG_ORIGINAL_JSON_REQUIRED');return d.value;};
  if(array){
   if(keys.length!==value.length+1||value.length>limits.maxNodes-nodes.count)throw problem('PUSHLOG_ORIGINAL_JSON_REQUIRED');
   for(let i=0;i<value.length;i++){if(i)add(1);out.push(clone(own(String(i)),depth+1));}
  }else{
   for(let i=0;i<keys.length;i++){const key=keys[i];if(i)add(1);string(key);add(1);out[key]=clone(own(key),depth+1);}
  }
  ancestors.delete(value);return out;
 }
 if(!record||typeof record!=='object'||Array.isArray(record))throw problem('PUSHLOG_ORIGINAL_RECORD_REQUIRED');
 const cloned=clone(record,0);return {record:cloned,bytes};
}
// Every admitted attempt needs one more event and one record for its result.
// Derive open reservations from the same locked scan across all segments.
// Only the matching phase and attempt can consume its slot.
function recordReservation(open,record) {
 const m=record?.extra?.deliveryReservation;
 if(!m||m.schemaVersion!==1||!Number.isSafeInteger(m.attemptNo)||m.attemptNo<1||
    !/^[0-9a-f]{32}$/.test(m.eventId))return;
 const id=JSON.stringify([m.eventId,m.attemptNo,m.recipientClass,m.channelRevision,m.authorityRevision,
                          m.authorityEpoch,m.messageSha256,m.capturedAt]);
 if(m.phase==='reserved')open.set(id,{sequence:m.sequence,at:m.at});
 const prior=open.get(id);
 if(!prior||m.sequence!==prior.sequence+1||m.at<prior.at||m.receiverConfirmed!==false)return;
 const status=m.phase==='receipt'?m.gatewayStatus:m.phase==='settled'?m.queueOutcome:null;
 if(['accepted','rejected','unknown'].includes(status))open.delete(id);
}
function createPushLogArchive(file,options={}){
 const limits={},storeOptions={...options};
 for(const [key,max]of Object.entries(CEILINGS)){
  limits[key]=options[key]??max;delete storeOptions[key];
  if(!Number.isSafeInteger(limits[key])||limits[key]<1||limits[key]>max)throw problem('PUSHLOG_ORIGINAL_BUDGET_INVALID');
 }
 file=path.resolve(file);const store=createSegmentedAuditStore(file,storeOptions);
 let pending=new Map(),pendingBytes=0,verifiedKeys=new Set(),verifiedHead=null,verifiedTotal=-1,busy=false;
 function capture(records){
  if(busy)throw problem('PUSHLOG_ORIGINAL_CAPTURE_BUSY');
  let buffered=false,result=null;busy=true;
  try{
   if(!Array.isArray(records)||records.length>limits.maxInputRecords)throw problem('PUSHLOG_ORIGINAL_INPUT_LIMIT');
   const staged=new Map(pending),occurrences=new Map(),nodes={count:0};let inputBytes=2,stagedBytes=pendingBytes;
   for(let i=0;i<records.length;i++){
    const descriptor=Object.getOwnPropertyDescriptor(records,String(i));
    if(!descriptor||!Object.hasOwn(descriptor,'value'))throw problem('PUSHLOG_ORIGINAL_JSON_REQUIRED');
    const cloned=cloneRecord(descriptor.value,limits,nodes);inputBytes+=cloned.bytes+(i?1:0);
    if(inputBytes>limits.maxInputBytes)throw problem('PUSHLOG_ORIGINAL_INPUT_LIMIT');
    const hash=recordHash(cloned.record),occurrence=(occurrences.get(hash)||0)+1;occurrences.set(hash,occurrence);
    const key=hash+':'+occurrence;
    const item={recordHash:hash,occurrence,record:cloned.record},bytes=Buffer.byteLength(JSON.stringify(item));
    const meta=cloned.record.extra?.deliveryReservation;
    // A single callback can use the slot already granted to its own attempt.
    // It remains bounded as input, even when the pending queue has no room.
    // Do not enqueue a competing log or claim it was committed with the result.
    if(records.length===1&&pending.size&&meta?.attemptNo>=1&&
       ['receipt','settled'].includes(meta.phase)&&bytes<=limits.maxPendingBytes){
     result={key,value:{item,bytes},eventId:meta.eventId,history:[]};
     continue;
    }
    if(!staged.has(key)){
     if(staged.size+1>limits.maxPendingRecords||stagedBytes+bytes>limits.maxPendingBytes)throw problem('PUSHLOG_ORIGINAL_PENDING_LIMIT');
     staged.set(key,{item,bytes});stagedBytes+=bytes;
    }
   }
   pending=staged;pendingBytes=stagedBytes;buffered=!result||pending.has(result.key);
   fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
   // The outer original guard serializes adapter scan+append; the unchanged
   // segmented store retains its own inner transaction guard. All writers of
   // this dedicated archive must use this adapter, not append to the store.
   return withAccountLock(file+'.capture',()=>{
    const wanted=new Set(pending.keys()),found=new Set();
    if(result)wanted.add(result.key);
    const open=new Map();
    let recordCount=0;
    return store.scanAndAppend({maxReadBytes:limits.maxScanBytes,maxEvents:limits.maxScanEvents,maxElapsedMs:limits.maxScanMillis,visit:event=>{
      if(event.kind!=='pushlog-original-records'||!Array.isArray(event.records)||!event.records.length)throw problem('PUSHLOG_ORIGINAL_ARCHIVE_INVALID');
      for(const item of event.records){
       if(++recordCount>limits.maxScanRecords)throw problem('PUSHLOG_ORIGINAL_SCAN_LIMIT');
       if(!item||!item.record||typeof item.record!=='object'||Array.isArray(item.record)||!Number.isSafeInteger(item.occurrence)||item.occurrence<1||item.recordHash!==recordHash(item.record))throw problem('PUSHLOG_ORIGINAL_RECORD_HASH_MISMATCH');
       recordReservation(open,item.record);
       if(result&&item.record.extra?.deliveryReservation?.eventId===result.eventId){
        if(result.history.length>=64)throw problem('PUSHLOG_ORIGINAL_RECEIPT_CAPACITY');
        result.history.push(item.record);
       }
       const key=item.recordHash+':'+item.occurrence;
       if(wanted.has(key)){if(found.has(key))throw problem('PUSHLOG_ORIGINAL_IDENTITY_DUPLICATED');found.add(key);}
      }
    }},(state,commit)=>{
    for(const key of found){const value=pending.get(key);if(pending.delete(key))pendingBytes-=value.bytes;}
    if(result&&!found.has(result.key)){
     const {eventId,history,value}=result;
     const before=readArchivedFeishuAdmission(history,eventId);
     const after=readArchivedFeishuAdmission([...history,value.item.record],eventId);
     const remaining=new Map(open);
     recordReservation(remaining,value.item.record);
     if(!before.ok||!before.incomplete||!after.ok||after.incomplete||remaining.size!==open.size-1)
      throw problem('PUSHLOG_ORIGINAL_RECEIPT_CAPACITY');
     // Preserve a verified callback on I/O failure if buffer capacity exists.
     if(!pending.has(result.key)&&pending.size<limits.maxPendingRecords&&pendingBytes+value.bytes<=limits.maxPendingBytes){
      pending.set(result.key,value);pendingBytes+=value.bytes;buffered=true;
     }
    }
    // Same full-record hash/occurrence means the same observed original, not a
    // newly certified send attempt. Mirror replay does not increase multiplicity.
    const entries=result?(found.has(result.key)?[]:[[result.key,result.value]]):[...pending];
    let offset=0,total=state.total,head=state.head;
    if(entries.length>limits.maxScanRecords-recordCount)throw problem('PUSHLOG_ORIGINAL_SCAN_LIMIT');
    while(offset<entries.length){
     if(total+1>limits.maxScanEvents)throw problem('PUSHLOG_ORIGINAL_SCAN_LIMIT');
     const batch=[];let count=0;
     let bytes=Buffer.byteLength(JSON.stringify([{sequence:total+1,previousHash:head,
      kind:'pushlog-original-records',records:[],fingerprint:'f'.repeat(64)}]));
     while(offset+count<entries.length){
      const candidate=entries[offset+count],nextBytes=bytes+candidate[1].bytes+(count?1:0);
      if(nextBytes>(storeOptions.maxBytes??8*1024*1024))break;
      batch.push(candidate);count++;bytes=nextBytes;
     }
     if(!batch.length)throw problem('PUSHLOG_ORIGINAL_EVENT_LIMIT');
     for(const [,value] of batch)recordReservation(open,value.item.record);
     if(total+1+open.size>limits.maxScanEvents||recordCount+count+open.size>limits.maxScanRecords){
      // A rejected dispatch was never admitted. Do not replay its reservation
      // as a pending dispatch or block an outstanding receipt from another job.
      for(const [key,v] of batch)if(v.item.record.extra?.deliveryReservation?.phase==='reserved'){
       pending.delete(key);pendingBytes-=v.bytes;buffered=false;
      }
      throw problem('PUSHLOG_ORIGINAL_RECEIPT_CAPACITY');
     }
     recordCount+=count;
     const event=commit({kind:'pushlog-original-records',records:batch.map(([,value])=>value.item)});
     total=event.sequence;head=event.fingerprint;offset+=count;
     for(const [key,value]of batch){found.add(key);if(pending.delete(key))pendingBytes-=value.bytes;}
    }
    verifiedKeys=found;verifiedHead=head;verifiedTotal=total;
    return true;
    });
   });
  }catch(error){
   if(error&&error.code==='AUDIT_SCAN_BUDGET')error=Object.assign(problem('PUSHLOG_ORIGINAL_SCAN_LIMIT'),{cause:error});
   verifiedKeys=new Set();verifiedHead=null;verifiedTotal=-1;
   try{error.pushLogInputBuffered=buffered;}catch{}
   throw error;
  }finally{busy=false;}
 }
 // Read-only consumer pass: provisional callbacks must not publish decisions.
 // Validate every original, including the unselected tail, before returning.
 function scanRecords(visit){
  if(typeof visit!=='function')throw problem('PUSHLOG_ORIGINAL_VISITOR_INVALID');
  let count=0;
  return store.scan({maxReadBytes:limits.maxScanBytes,maxEvents:limits.maxScanEvents,maxElapsedMs:limits.maxScanMillis,visit:event=>{
   if(event.kind!=='pushlog-original-records'||!Array.isArray(event.records)||!event.records.length)throw problem('PUSHLOG_ORIGINAL_ARCHIVE_INVALID');
   for(const item of event.records){
    if(++count>limits.maxScanRecords)throw problem('PUSHLOG_ORIGINAL_SCAN_LIMIT');
    if(!item||!item.record||typeof item.record!=='object'||Array.isArray(item.record)||!Number.isSafeInteger(item.occurrence)||item.occurrence<1||item.recordHash!==recordHash(item.record))throw problem('PUSHLOG_ORIGINAL_RECORD_HASH_MISMATCH');
    visit(item.record);
   }
  }});
 }
 function status(){return {pendingRecords:pending.size,pendingBytes,verifiedKeys:verifiedKeys.size,
  verifiedTotal,limits:{...limits}};}
 return {capture,status,scanRecords,read:store.read,storageFiles:store.storageFiles,rotate:store.rotate};
}
module.exports={createPushLogArchive,recordHash};
