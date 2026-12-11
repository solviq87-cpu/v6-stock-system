'use strict';
// WB-TKO-08: bounded adapter candidate only. No production caller is wired here.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createSegmentedAuditStore}=require('../core/segmented-audit-store');
const {withAccountLock}=require('../core/account-process-lock');
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?
 Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const recordHash=record=>crypto.createHash('sha256').update(JSON.stringify(canonical(record))).digest('hex');
const CEILINGS=Object.freeze({maxInputRecords:4096,maxInputBytes:8*1024*1024,maxRecordBytes:256*1024,
 maxPendingRecords:4096,maxPendingBytes:8*1024*1024,maxNodes:100000,maxDepth:32,maxScanEvents:4096,maxScanRecords:100000});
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
  let buffered=false;busy=true;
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
    if(!staged.has(key)){
     const item={recordHash:hash,occurrence,record:cloned.record},bytes=Buffer.byteLength(JSON.stringify(item));
     if(staged.size+1>limits.maxPendingRecords||stagedBytes+bytes>limits.maxPendingBytes)throw problem('PUSHLOG_ORIGINAL_PENDING_LIMIT');
     staged.set(key,{item,bytes});stagedBytes+=bytes;
    }
   }
   pending=staged;pendingBytes=stagedBytes;buffered=true;
   fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
   // The outer original guard serializes adapter scan+append; the unchanged
   // segmented store retains its own inner transaction guard. All writers of
   // this dedicated archive must use this adapter, not append to the store.
   return withAccountLock(file+'.capture',()=>{
    const state=store.storageFiles();
    if(state.total>limits.maxScanEvents)throw problem('PUSHLOG_ORIGINAL_SCAN_LIMIT');
    const wanted=new Set(pending.keys()),found=new Set();
    const cacheValid=state.head===verifiedHead&&state.total===verifiedTotal;
    if(cacheValid){
     for(const key of wanted)if(verifiedKeys.has(key))found.add(key);
    }
    if(!cacheValid||found.size!==wanted.size){
     found.clear();let sequence=0,recordCount=0;
     while(sequence<state.total){
      // One event, not all history, is retained by the adapter at a time.
      const page=store.read({afterSequence:sequence,limit:1});
      if(page.total!==state.total||page.events.length!==1)throw problem('PUSHLOG_ORIGINAL_ARCHIVE_CHANGED');
      const event=page.events[0];
      if(event.kind!=='pushlog-original-records'||!Array.isArray(event.records)||!event.records.length)throw problem('PUSHLOG_ORIGINAL_ARCHIVE_INVALID');
      for(const item of event.records){
       if(++recordCount>limits.maxScanRecords)throw problem('PUSHLOG_ORIGINAL_SCAN_LIMIT');
       if(!item||!item.record||typeof item.record!=='object'||Array.isArray(item.record)||!Number.isSafeInteger(item.occurrence)||item.occurrence<1||item.recordHash!==recordHash(item.record))throw problem('PUSHLOG_ORIGINAL_RECORD_HASH_MISMATCH');
       const key=item.recordHash+':'+item.occurrence;
       if(wanted.has(key)){if(found.has(key))throw problem('PUSHLOG_ORIGINAL_IDENTITY_DUPLICATED');found.add(key);}
      }
      sequence=event.sequence;
     }
    }
    for(const key of found){const value=pending.get(key);pending.delete(key);pendingBytes-=value.bytes;}
    // Same full-record hash/occurrence means the same observed original, not a
    // newly certified send attempt. Mirror replay does not increase multiplicity.
    const entries=[...pending];let offset=0,total=state.total,head=state.head;
    while(offset<entries.length){
     if(total+1>limits.maxScanEvents)throw problem('PUSHLOG_ORIGINAL_SCAN_LIMIT');
     const batch=[];let count=0;
     while(offset+count<entries.length&&count<100){
      const candidate=[...batch,entries[offset+count]],records=candidate.map(([,value])=>value.item);
      const bytes=Buffer.byteLength(JSON.stringify([{sequence:total+1,previousHash:head,
       kind:'pushlog-original-records',records,fingerprint:'f'.repeat(64)}]));
      if(bytes>(storeOptions.maxBytes??8*1024*1024))break;
      batch.push(entries[offset+count]);count++;
     }
     if(!batch.length)throw problem('PUSHLOG_ORIGINAL_EVENT_LIMIT');
     const event=store.append({kind:'pushlog-original-records',records:batch.map(([,value])=>value.item)});
     total=event.sequence;head=event.fingerprint;offset+=count;
     for(const [key,value]of batch){found.add(key);pending.delete(key);pendingBytes-=value.bytes;}
    }
    const after=store.storageFiles();verifiedKeys=found;verifiedHead=after.head;verifiedTotal=after.total;
    return true;
   });
  }catch(error){
   verifiedKeys=new Set();verifiedHead=null;verifiedTotal=-1;
   try{error.pushLogInputBuffered=buffered;}catch{}
   throw error;
  }finally{busy=false;}
 }
 function status(){return {pendingRecords:pending.size,pendingBytes,verifiedKeys:verifiedKeys.size,
  verifiedTotal,limits:{...limits}};}
 return {capture,status,read:store.read,storageFiles:store.storageFiles,rotate:store.rotate};
}
module.exports={createPushLogArchive,recordHash};
