'use strict';
// Preserve original records before the bounded pushlog projection is changed.
// The existing segmented audit store owns locking, hashes, fsync and capacity.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createSegmentedAuditStore}=require('../core/segmented-audit-store');
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?
 Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const recordHash=record=>crypto.createHash('sha256').update(JSON.stringify(canonical(record))).digest('hex');
function createPushLogArchive(file,options={}) {
 const store=createSegmentedAuditStore(file,options),seen=new Set(),pending=new Map();let indexed=0;
 function capture(records) {
  if(!Array.isArray(records))throw Error('PUSHLOG_ORIGINAL_ARRAY_REQUIRED');
  // Clone before compaction can mutate n/note/lastTs. Failed writes remain queued
  // in memory; no live snapshot is allowed to overwrite their disk originals.
  const occurrences=new Map();
  for(const original of records){
   const record=JSON.parse(JSON.stringify(original)),hash=recordHash(record),occurrence=(occurrences.get(hash)||0)+1;occurrences.set(hash,occurrence);
   const key=hash+':'+occurrence;
   if(!seen.has(key))pending.set(key,{recordHash:hash,occurrence,record});
  }
  fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
  const state=store.storageFiles();
  while(indexed<state.total){
   const page=store.read({afterSequence:indexed,limit:500});
   if(page.total!==state.total||!page.events.length)throw Error('PUSHLOG_ORIGINAL_ARCHIVE_CHANGED');
   for(const event of page.events){
    if(event.kind!=='pushlog-original-records'||!Array.isArray(event.records)||!event.records.length)throw Error('PUSHLOG_ORIGINAL_ARCHIVE_INVALID');
    for(const item of event.records){
     if(!item||!Number.isSafeInteger(item.occurrence)||item.occurrence<1||item.recordHash!==recordHash(item.record))throw Error('PUSHLOG_ORIGINAL_RECORD_HASH_MISMATCH');
     seen.add(item.recordHash+':'+item.occurrence);
    }
    indexed=event.sequence;
   }
  }
  for(const hash of seen)pending.delete(hash);
  // Equal rows within an input retain their observed multiplicity; replaying
  // a mirror cannot certify a new attempt or collapse duplicate source rows.
  // Batches avoid one full-chain rewrite per original row. The existing store
  // rotates its bounded active segment and rejects overflow without deleting it.
  const entries=[...pending];
  for(let i=0;i<entries.length;i+=100){
   const batch=entries.slice(i,i+100);
   store.append({kind:'pushlog-original-records',records:batch.map(([,item])=>item)});
   for(const [hash] of batch){seen.add(hash);pending.delete(hash);}
  }
  return true;
 }
 return {capture,read:store.read,storageFiles:store.storageFiles,rotate:store.rotate};
}
module.exports={createPushLogArchive,recordHash};
