'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {createSegmentedAuditStore}=require('../src/core/segmented-audit-store');
const {createPushLogArchive,recordHash}=require('../src/server/pushlog-original-archive');
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const row=i=>({ts:1796980000000+i,title:'isolated single-pass original '+i,status:'not sent'});
function fixture(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-single-scan-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return path.join(dir,'original.json');}
function history(file,n=18){const store=createSegmentedAuditStore(file,{maxBytes:1024});for(let i=0;i<n;i++){const record=row(i);store.append({kind:'pushlog-original-records',records:[{record,recordHash:recordHash(record),occurrence:1}]});}return store;}
function meter(file,fn){
 const open=fs.openSync,close=fs.closeSync,read=fs.readSync,tracked=new Set();let bytes=0,opens=0;
 fs.openSync=function(name,...args){const fd=open.call(fs,name,...args);if(String(name)===file||String(name).startsWith(file+'.segments/')){tracked.add(fd);opens++;}return fd;};
 fs.closeSync=function(fd,...args){tracked.delete(fd);return close.call(fs,fd,...args);};
 fs.readSync=function(fd,...args){const n=read.call(fs,fd,...args);if(tracked.has(fd))bytes+=n;return n;};
 try{return {value:fn(),get bytes(){return bytes;},get opens(){return opens;}};}finally{fs.openSync=open;fs.closeSync=close;fs.readSync=read;}
}

test('a new original validates history in a constant number of full passes, not once per historical event',t=>{
 const file=fixture(t),store=history(file),state=store.storageFiles();
 const beforeBytes=state.files.reduce((n,f)=>n+fs.statSync(f).size,0);
 const archive=createPushLogArchive(file,{maxBytes:1024});
 const measured=meter(file,()=>archive.capture([row(100)]));
 assert.equal(measured.value,true);
 assert.ok(measured.bytes<=4*beforeBytes+4096,'history read amplification: '+measured.bytes+' bytes for '+beforeBytes+' stored bytes');
 const records=[];for(const e of archive.read({limit:500}).events)records.push(...e.records.map(x=>x.record));
 assert.deepEqual(records,Array.from({length:18},(_,i)=>row(i)).concat(row(100)));
});

test('single-pass visitor observes the same verified ordered history, including rotated segments',t=>{
 const file=fixture(t),store=history(file),expected=store.read({limit:500}),seen=[];
 const measured=meter(file,()=>store.scan({visit:e=>seen.push([e.sequence,e.fingerprint])}));
 assert.deepEqual(seen,expected.events.map(e=>[e.sequence,e.fingerprint]));
 assert.equal(measured.value.verified,true);assert.equal(measured.value.total,expected.total);
 assert.equal(measured.value.bytesRead,measured.bytes);
 assert.equal(measured.opens,store.storageFiles().files.length);
});

test('byte budget is checked before source bytes are allocated or read, without altering the archive',t=>{
 const file=fixture(t),store=history(file),before=fs.readFileSync(file);let sourceBytes=0;
 const measured=meter(file,()=>{assert.throws(()=>store.scan({maxReadBytes:1,visit(){}}),e=>e.code==='AUDIT_SCAN_BUDGET');return true;});
 sourceBytes=measured.bytes;assert.equal(sourceBytes,0);assert.deepEqual(fs.readFileSync(file),before);
 assert.throws(()=>store.scan({maxEvents:1,visit(){}}),e=>e.code==='AUDIT_SCAN_BUDGET');
});

test('a corrupt late segment refuses the complete scan and cannot append or erase pending originals',t=>{
 const file=fixture(t),store=history(file),files=store.storageFiles().files;
 const target=files.at(-1),bytes=fs.readFileSync(target);bytes[Math.floor(bytes.length/2)]^=1;fs.writeFileSync(target,bytes);
 const hashes=new Map(files.map(f=>[f,digest(fs.readFileSync(f))]));
 const archive=createPushLogArchive(file,{maxBytes:1024});
 assert.throws(()=>archive.capture([row(101)]));assert.equal(archive.status().pendingRecords,1);
 for(const [f,h]of hashes)assert.equal(digest(fs.readFileSync(f)),h);
});

test('visitor failure is a failed scan and cannot mutate archived source or create a false verified checkpoint',t=>{
 const file=fixture(t),store=history(file),before=store.storageFiles().files.map(f=>[f,digest(fs.readFileSync(f))]);
 assert.throws(()=>store.scan({visit(){throw Error('isolated visitor refusal');}}),/visitor refusal/);
 for(const [f,h]of before)assert.equal(digest(fs.readFileSync(f)),h);
 let count=0;assert.equal(store.scan({visit(){count++;}}).verified,true);assert.equal(count,18);
 for(const options of [{visit:null},{maxReadBytes:0},{maxEvents:0}])assert.throws(()=>store.scan(options));
});

test('new originals cannot be committed past the same record budget required to read them later',t=>{
 const file=fixture(t),archive=createPushLogArchive(file,{maxScanRecords:1});
 assert.throws(()=>archive.capture([row(1),row(2)]),e=>e.code==='PUSHLOG_ORIGINAL_SCAN_LIMIT');
 assert.equal(fs.existsSync(file),false);assert.equal(archive.status().pendingRecords,2);
 const other=fixture(t),existing=createPushLogArchive(other,{maxScanRecords:1});
 assert.equal(existing.capture([row(1)]),true);const before=fs.readFileSync(other);
 assert.throws(()=>existing.capture([row(2)]),e=>e.code==='PUSHLOG_ORIGINAL_SCAN_LIMIT');
 assert.deepEqual(fs.readFileSync(other),before);assert.equal(existing.status().pendingRecords,1);
});
