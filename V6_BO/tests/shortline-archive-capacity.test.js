'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {MAX_ARCHIVE_BYTES:MAX,WARN_REMAINING_BYTES:WARN,CRITICAL_REMAINING_BYTES:CRITICAL,STAMP_BUFFER_BYTES,capacityState,safeCapacityState,encodeArchive,archiveStamp,receiptCapacityState,extendedArchiveHeadroom}=require('../src/research/shortline-archive-capacity');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
function fixture(t,raw='原始数据'){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-capacity-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,'research.json');fs.writeFileSync(file,raw,{mode:0o600});return {root,file};
}
test('capacity thresholds are exact byte counts, not estimates or caller supplied statuses',()=>{
 const limits=require('node:buffer').constants;
 assert.equal(MAX,Math.min(limits.MAX_LENGTH,3*limits.MAX_STRING_LENGTH));
 assert.equal(capacityState(150*1024*1024+1),'normal');
 for(const [n,expected] of [[0,'normal'],[MAX-WARN-1,'normal'],[MAX-WARN,'warning'],[MAX-CRITICAL-1,'warning'],[MAX-CRITICAL,'critical'],[MAX-1,'critical'],[MAX,'full'],[MAX+1,'over-limit']])assert.equal(capacityState(n),expected);
 for(const n of [null,undefined,'1',-1,1.5,NaN,Infinity])assert.equal(capacityState(n),null);
 assert.equal(safeCapacityState('private path'),null);
});
test('single serialization preserves the original UTF-8 envelope, field order and digest',()=>{
 const state={scope:'live',revision:1,schemaVersion:1,notes:[{text:'研究📈',missing:undefined}],market:[null,2],unknown:{flag:false}};
 const legacy=JSON.stringify({digest:sha(JSON.stringify(state)),state}),r=encodeArchive(state);
 assert.equal(r.raw,legacy);assert.equal(r.bytes,Buffer.byteLength(legacy));assert.equal(r.archiveCapacityState,'normal');assert.equal(JSON.parse(r.raw).digest,sha(JSON.stringify(state)));
});
test('archive beyond the removed 150 MiB quota can be serialized without changing the envelope',()=>{
 const baseline=encodeArchive({payload:''}).bytes,size=150*1024*1024+1;
 const packet=encodeArchive({payload:'x'.repeat(size-baseline)});
 assert.equal(packet.bytes,size);assert.equal(packet.archiveCapacityState,'normal');
 assert.equal(Buffer.byteLength(packet.raw),size);
});
test('weekly source stamp remains identical to the previous complete-byte SHA contract',t=>{
 const raw=encodeArchive({scope:'live',revision:2,notes:[{text:'复盘😀'}]}).raw,{file}=fixture(t,raw);
 assert.deepEqual(archiveStamp(file),{sha256:sha(raw),bytes:Buffer.byteLength(raw)});
 assert.equal(fs.readFileSync(file,'utf8'),raw);
});
test('large source stamp is bounded and reads exact bytes without rewriting the source',t=>{
 const {file}=fixture(t,''),block=Buffer.alloc(STAMP_BUFFER_BYTES,0xe4),h=crypto.createHash('sha256'),fd=fs.openSync(file,'w');
 try{for(let i=0;i<151;i++){fs.writeSync(fd,block);h.update(block);}fs.writeSync(fd,Buffer.from('尾'));h.update('尾');}finally{fs.closeSync(fd);}
 const before=fs.statSync(file);assert.deepEqual(archiveStamp(file),{sha256:h.digest('hex'),bytes:151*STAMP_BUFFER_BYTES+3});
 assert.equal(fs.statSync(file).mtimeMs,before.mtimeMs);
});
test('weekly source stamp rejects empty, public, symlink, oversized and non-regular files',t=>{
 const {root,file}=fixture(t);fs.chmodSync(file,0o644);assert.throws(()=>archiveStamp(file));fs.chmodSync(file,0o600);
 const link=path.join(root,'link');fs.symlinkSync(file,link);assert.throws(()=>archiveStamp(link));assert.throws(()=>archiveStamp(root));
 fs.truncateSync(file,MAX+1);assert.throws(()=>archiveStamp(file));fs.truncateSync(file,0);assert.throws(()=>archiveStamp(file));
});
test('only bounded status codes cross the archive receipt boundary',()=>{
 assert.equal(receiptCapacityState({ok:true,result:{revision:2,archiveCapacityState:'critical'}}),'critical');
 assert.equal(receiptCapacityState({ok:false,httpStatus:413,code:'MARKET_ARCHIVE_CAPACITY',archiveCapacityState:'over-limit'}),'over-limit');
 for(const v of [true,{},null,{ok:true,result:{revision:2,archiveCapacityState:'/private/path'}},{ok:true,result:{archiveCapacityState:'critical'}},{ok:true,result:{revision:0,archiveCapacityState:'critical'}},{ok:true,result:{revision:2,archiveCapacityState:'over-limit'}},{ok:true,error:'conflict',result:{revision:2,archiveCapacityState:'critical'}},{ok:false,httpStatus:413,code:'MARKET_ARCHIVE_CAPACITY',archiveCapacityState:'normal'},{ok:false,code:'WORKSPACE_BUSY',archiveCapacityState:'over-limit'}])assert.equal(receiptCapacityState(v),null);
});

test('extended whole-file reads and writes have no fixed archive quota and reject insufficient headroom or native overflow',()=>{
 const m=1024*1024,n=65*m;
 assert.equal(extendedArchiveHeadroom(64*m,'read',0,0),true);
 assert.equal(extendedArchiveHeadroom(n,'read',4*n+64*m,3*n+64*m),true);
 assert.equal(extendedArchiveHeadroom(n,'read',4*n+64*m-1,3*n+64*m),false);
 assert.equal(extendedArchiveHeadroom(n,'write',3*n+64*m,n+64*m),true);
 assert.equal(extendedArchiveHeadroom(n,'write',3*n+64*m,n+64*m-1),false);
 const beyond=150*m+1;
 assert.equal(extendedArchiveHeadroom(beyond,'read',4*beyond+64*m,3*beyond+64*m),true);
 assert.equal(extendedArchiveHeadroom(beyond,'read',4*beyond+64*m,3*beyond+64*m-1),false);
 assert.equal(extendedArchiveHeadroom(MAX+1,'read',Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER),false);
 assert.equal(extendedArchiveHeadroom(n,'read',undefined,Number.MAX_SAFE_INTEGER),false);
});
