'use strict';
// Offline backup/recovery rehearsal. This is a byte transport, not a new live
// research database. No production-path discovery, replacement or deletion.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
// Byte transport follows the native representation boundary, not a fixed
// archive quota. The per-part and manifest allocations remain bounded; the
// separate semantic rehearsal keeps its own original memory limit.
const {MAX_ARCHIVE_BYTES:MAX_SOURCE_BYTES}=require('./shortline-archive-capacity');
const MIN_PART_BYTES=64*1024,MAX_PART_BYTES=4*1024*1024;
const MAX_MANIFEST_BYTES=512*1024,FORMAT='fayo-shortline-byte-pack-v1';
const invalid=()=>{throw Error('SHORTLINE_BYTE_PACK_INVALID');};
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const hashOk=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const hash=()=>crypto.createHash('sha256');
const digest=b=>hash().update(b).digest('hex');
const statOpts={bigint:true};
const stamp=s=>[s.dev,s.ino,s.mode,s.nlink,s.size,s.mtimeNs,s.ctimeNs].join(':');
const privateMode=s=>(s.mode&0o077n)===0n;
const absolute=p=>typeof p==='string'&&path.isAbsolute(p)&&path.resolve(p)===p;
function privateDir(p){
 if(!absolute(p)||fs.realpathSync(p)!==p)invalid();
 const s=fs.lstatSync(p,statOpts);if(!s.isDirectory()||!privateMode(s))invalid();return s;
}
function child(root,name){
 privateDir(root);
 if(typeof name!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(name))invalid();
 return path.join(root,name);
}
function syncDir(dir){const fd=fs.openSync(dir,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW);try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
function newDir(root,name){const p=child(root,name);fs.mkdirSync(p,{mode:0o700});privateDir(p);syncDir(root);return p;}
function openRead(file,max){
 if(!absolute(file)||fs.realpathSync(file)!==file)invalid();
 const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
 try{
  const s=fs.fstatSync(fd,statOpts);
  if(!s.isFile()||!privateMode(s)||s.nlink!==1n||s.size<1n||s.size>BigInt(max)||stamp(fs.lstatSync(file,statOpts))!==stamp(s))invalid();
  return {fd,file,stat:s,size:Number(s.size)};
 }catch(e){fs.closeSync(fd);throw e;}
}
function stable(r){if(stamp(fs.fstatSync(r.fd,statOpts))!==stamp(r.stat)||stamp(fs.lstatSync(r.file,statOpts))!==stamp(r.stat))invalid();}
function readExact(fd,buffer,length){let offset=0;while(offset<length){const n=fs.readSync(fd,buffer,offset,length-offset,null);if(n<=0)invalid();offset+=n;}return buffer.subarray(0,length);}
function writeAll(fd,bytes){let offset=0;while(offset<bytes.length){const n=fs.writeSync(fd,bytes,offset,bytes.length-offset,null);if(n<=0)invalid();offset+=n;}}
function exclusiveFile(file,bytes){const fd=fs.openSync(file,'wx',0o600);try{writeAll(fd,bytes);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
// Publish only into the newly created directory; link cannot replace an
// existing destination even if another same-user process races the rehearsal.
function publish(pending,final,dir){fs.linkSync(pending,final);fs.unlinkSync(pending);syncDir(dir);}
const partName=i=>'part-'+String(i).padStart(6,'0')+'.bin';
const manifestName='manifest.json';
// The manifest format stays byte-exact. Reject a too-small chunk choice before
// creating any output or allocating its parts; use larger existing chunks.
function manifestFits(sourceBytes,partBytes){
 const placeholder='0'.repeat(64);
 let bytes=Buffer.byteLength(JSON.stringify({format:FORMAT,sourceSha256:placeholder,sourceBytes,partBytes,parts:[]}));
 for(let offset=0,index=0;offset<sourceBytes;index++){
  const length=Math.min(partBytes,sourceBytes-offset);
  bytes+=Buffer.byteLength(JSON.stringify({index,bytes:length,sha256:placeholder}))+(index===0?0:1);
  if(bytes>MAX_MANIFEST_BYTES)return false;
  offset+=length;
 }
 return true;
}
function guarded(fn){try{return fn();}catch{invalid();}}
function packArchiveBytes({sourceFile,scratchRoot,packName,expectedSha256,partBytes=2*1024*1024}={}){return guarded(()=>{
 if(!hashOk(expectedSha256)||!integer(partBytes,MIN_PART_BYTES,MAX_PART_BYTES))invalid();
 const r=openRead(sourceFile,MAX_SOURCE_BYTES);let dir;
 try{
  if(!manifestFits(r.size,partBytes))invalid();
  dir=newDir(scratchRoot,packName);
  const buffer=Buffer.allocUnsafe(partBytes),whole=hash(),parts=[];
  for(let offset=0,index=0;offset<r.size;index++){
   const bytes=readExact(r.fd,buffer,Math.min(partBytes,r.size-offset));
   whole.update(bytes);exclusiveFile(path.join(dir,partName(index)),bytes);
   parts.push({index,bytes:bytes.length,sha256:digest(bytes)});offset+=bytes.length;
  }
  stable(r);if(whole.digest('hex')!==expectedSha256)invalid();
  const manifest={format:FORMAT,sourceSha256:expectedSha256,sourceBytes:r.size,partBytes,parts};
  const raw=Buffer.from(JSON.stringify(manifest));if(raw.length>MAX_MANIFEST_BYTES)invalid();
  exclusiveFile(path.join(dir,'manifest.pending'),raw);stable(r);
  publish(path.join(dir,'manifest.pending'),path.join(dir,manifestName),dir);
  return {format:FORMAT,sourceSha256:expectedSha256,sourceBytes:r.size,partCount:parts.length,maxBufferBytes:partBytes,productionWrite:false};
 }finally{fs.closeSync(r.fd);}
});}
function readManifest(dir,expected){
 const r=openRead(path.join(dir,manifestName),MAX_MANIFEST_BYTES);let m;
 try{const raw=readExact(r.fd,Buffer.allocUnsafe(r.size),r.size);stable(r);m=JSON.parse(raw.toString('utf8'));if(!Buffer.from(JSON.stringify(m)).equals(raw))invalid();}finally{fs.closeSync(r.fd);}
 if(!m||Object.keys(m).join(',')!=='format,sourceSha256,sourceBytes,partBytes,parts'||m.format!==FORMAT||m.sourceSha256!==expected||
  !integer(m.sourceBytes,1,MAX_SOURCE_BYTES)||!integer(m.partBytes,MIN_PART_BYTES,MAX_PART_BYTES)||!Array.isArray(m.parts)||m.parts.length!==Math.ceil(m.sourceBytes/m.partBytes))invalid();
 let total=0;
 for(let i=0;i<m.parts.length;i++){
  const p=m.parts[i];if(!p||Object.keys(p).join(',')!=='index,bytes,sha256'||p.index!==i||p.bytes!==Math.min(m.partBytes,m.sourceBytes-total)||!hashOk(p.sha256))invalid();total+=p.bytes;
 }
 if(total!==m.sourceBytes)invalid();
 const names=fs.readdirSync(dir).sort(),expectedNames=[manifestName,...m.parts.map(p=>partName(p.index))].sort();
 if(names.length!==expectedNames.length||names.some((n,i)=>n!==expectedNames[i]))invalid();return m;
}
function fileHash(file,size,buffer){const r=openRead(file,size),h=hash();try{if(r.size!==size)invalid();for(let left=size;left>0;){const b=readExact(r.fd,buffer,Math.min(buffer.length,left));h.update(b);left-=b.length;}stable(r);return h.digest('hex');}finally{fs.closeSync(r.fd);}}
function restoreArchiveBytes({scratchRoot,packName,restoreName,expectedSha256}={}){return guarded(()=>{
 if(!hashOk(expectedSha256)||packName===restoreName)invalid();
 const pack=child(scratchRoot,packName),before=privateDir(pack),m=readManifest(pack,expectedSha256);
 const dir=newDir(scratchRoot,restoreName),pending=path.join(dir,'restored.pending'),final=path.join(dir,'restored-research.json');
 const fd=fs.openSync(pending,'wx',0o600),buffer=Buffer.allocUnsafe(m.partBytes),whole=hash();
 try{
  for(const p of m.parts){
   const r=openRead(path.join(pack,partName(p.index)),p.bytes);
   try{if(r.size!==p.bytes)invalid();const b=readExact(r.fd,buffer,p.bytes);stable(r);if(digest(b)!==p.sha256)invalid();whole.update(b);writeAll(fd,b);}finally{fs.closeSync(r.fd);}
  }
  if(whole.digest('hex')!==expectedSha256||stamp(privateDir(pack))!==stamp(before))invalid();
  fs.fsyncSync(fd);
 }finally{fs.closeSync(fd);}
 if(fileHash(pending,m.sourceBytes,buffer)!==expectedSha256)invalid();
 publish(pending,final,dir);
 return {format:FORMAT,sourceSha256:expectedSha256,sourceBytes:m.sourceBytes,partCount:m.parts.length,maxBufferBytes:m.partBytes,roundTripExact:true,productionWrite:false};
});}
module.exports={packArchiveBytes,restoreArchiveBytes,MAX_SOURCE_BYTES,MIN_PART_BYTES,MAX_PART_BYTES};
