'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {packArchiveBytes,restoreArchiveBytes,MIN_PART_BYTES,MAX_SOURCE_BYTES}=require('../src/research/shortline-archive-byte-pack');
const {MAX_ARCHIVE_BYTES,archiveStamp}=require('../src/research/shortline-archive-capacity');
const MiB=1024*1024;
function fixture(t,size){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-extended-pack-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const sourceFile=path.join(root,'research.json'),fd=fs.openSync(sourceFile,'wx',0o600),block=Buffer.alloc(MiB,0xe4),hash=crypto.createHash('sha256');
 try{for(let left=size;left>0;){const b=block.subarray(0,Math.min(left,block.length));let offset=0;while(offset<b.length){const n=fs.writeSync(fd,b,offset,b.length-offset);assert.ok(n>0);offset+=n;}hash.update(b);left-=b.length;}}finally{fs.closeSync(fd);}
 const expectedSha256=hash.digest('hex');
 return {root,sourceFile,expectedSha256,pack:{sourceFile,scratchRoot:root,packName:'pack',expectedSha256},restore:{scratchRoot:root,packName:'pack',restoreName:'restore',expectedSha256}};
}
function roundTrip(t,size,partBytes){
 const f=fixture(t,size),original=fs.statSync(f.sourceFile,{bigint:true});
 const packed=packArchiveBytes({...f.pack,partBytes});
 assert.equal(packed.sourceBytes,size);assert.equal(packed.partCount,Math.ceil(size/partBytes));assert.equal(packed.maxBufferBytes,partBytes);assert.equal(packed.productionWrite,false);
 const restored=restoreArchiveBytes(f.restore),output=path.join(f.root,'restore','restored-research.json');
 assert.equal(restored.roundTripExact,true);assert.equal(restored.productionWrite,false);assert.equal(restored.maxBufferBytes,partBytes);
 assert.deepEqual(archiveStamp(output),{sha256:f.expectedSha256,bytes:size});
 assert.deepEqual(archiveStamp(f.sourceFile),{sha256:f.expectedSha256,bytes:size});
 assert.equal(fs.statSync(f.sourceFile,{bigint:true}).mtimeNs,original.mtimeNs);
 assert.equal(fs.statSync(output).mode&0o077,0);
 return f;
}
test('offline byte transport follows the native writer representation boundary, not the former quota',()=>{
 assert.equal(MAX_SOURCE_BYTES,MAX_ARCHIVE_BYTES);assert.ok(MAX_SOURCE_BYTES>150*MiB);
});
test('archive just beyond legacy 64 MiB is preserved without a whole-file allocation',t=>{
 roundTrip(t,64*MiB+1,2*MiB);
});
test('archive beyond former writer ceiling round-trips with fixed small buffers and bounded manifest',t=>{
 const f=roundTrip(t,150*MiB+1,MIN_PART_BYTES);
 const manifest=path.join(f.root,'pack','manifest.json');assert.ok(fs.statSync(manifest).size<=512*1024);
 assert.equal(JSON.parse(fs.readFileSync(manifest,'utf8')).parts.length,2401);
});
test('native representation overflow and oversized part manifest fail before creating output',t=>{
 const f=fixture(t,1);fs.truncateSync(f.sourceFile,MAX_ARCHIVE_BYTES+1);
 assert.throws(()=>packArchiveBytes(f.pack),/^Error: SHORTLINE_BYTE_PACK_INVALID$/);
 assert.equal(fs.existsSync(path.join(f.root,'pack')),false);
 assert.equal(fs.statSync(f.sourceFile).size,MAX_ARCHIVE_BYTES+1);
 // A sparse source within the native byte boundary can still require too
 // many small chunks. The existing 512 KiB manifest budget remains binding.
 fs.truncateSync(f.sourceFile,MAX_ARCHIVE_BYTES);
 assert.throws(()=>packArchiveBytes({...f.pack,partBytes:MIN_PART_BYTES}),/^Error: SHORTLINE_BYTE_PACK_INVALID$/);
 assert.equal(fs.existsSync(path.join(f.root,'pack')),false);
 assert.equal(fs.statSync(f.sourceFile).size,MAX_ARCHIVE_BYTES);
});
