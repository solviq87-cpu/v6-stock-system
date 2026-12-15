'use strict';
const fs=require('node:fs'),crypto=require('node:crypto'),v8=require('node:v8');
const {constants:bufferLimits}=require('node:buffer');
const MiB=1024*1024,LEGACY_ARCHIVE_BYTES=64*MiB;
// No administratively fixed archive quota. A native JSON string is still
// finite: each UTF-16 code unit needs at most three UTF-8 bytes. Derive only
// the maximum representable byte count from the current Node/V8 runtime.
// Actual string length and whole-file operation headroom remain independent.
const MAX_ARCHIVE_BYTES=Math.min(bufferLimits.MAX_LENGTH,3*bufferLimits.MAX_STRING_LENGTH);
const WARN_REMAINING_BYTES=8*1024*1024,CRITICAL_REMAINING_BYTES=1024*1024;
const STAMP_BUFFER_BYTES=1024*1024;
const states=new Set(['normal','warning','critical','full','over-limit']);
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
function capacityState(bytes){
 if(!Number.isSafeInteger(bytes)||bytes<0)return null;
 if(bytes>MAX_ARCHIVE_BYTES)return 'over-limit';
 if(bytes===MAX_ARCHIVE_BYTES)return 'full';
 if(MAX_ARCHIVE_BYTES-bytes<=CRITICAL_REMAINING_BYTES)return 'critical';
 if(MAX_ARCHIVE_BYTES-bytes<=WARN_REMAINING_BYTES)return 'warning';
 return 'normal';
}
// Only this fixed enum may cross from a private archive into public diagnostics.
function safeCapacityState(value){return states.has(value)?value:null;}
function capacityError(){return Object.assign(Error('研究档案超出当前 Node.js 单文件 JSON 表示能力，保留已有记录'),{httpStatus:413,archiveCapacityState:'over-limit'});}
// No business size quota: do not force a larger whole-file parse or atomic
// replacement when the native process reports insufficient memory.
// This is a conservative headroom gate, not a guarantee against arbitrary JSON.
function extendedArchiveHeadroom(bytes,stage,availableBytes,heapBytes){
 if(!Number.isSafeInteger(bytes)||bytes<0||!['read','write'].includes(stage))return false;
 if(bytes<=LEGACY_ARCHIVE_BYTES)return true;
 if(bytes>MAX_ARCHIVE_BYTES)return false;
 const systemNeed=(stage==='read'?4:3)*bytes+64*MiB;
 const heapNeed=(stage==='read'?3:1)*bytes+64*MiB;
 return Number.isSafeInteger(availableBytes)&&availableBytes>=systemNeed&&Number.isSafeInteger(heapBytes)&&heapBytes>=heapNeed;
}
// Only measured numeric resource fields leave the private archive boundary.
function safeMemoryPressure(value){
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const {bytes,stage,availableBytes,heapBytes}=value;
 if(!Number.isSafeInteger(bytes)||bytes<=LEGACY_ARCHIVE_BYTES||bytes>MAX_ARCHIVE_BYTES||
   !['read','write'].includes(stage)||!Number.isSafeInteger(availableBytes)||availableBytes<0||
   !Number.isSafeInteger(heapBytes)||heapBytes<0||extendedArchiveHeadroom(bytes,stage,availableBytes,heapBytes))return null;
 return {bytes,stage,availableBytes,heapBytes,systemRequiredBytes:(stage==='read'?4:3)*bytes+64*MiB,
   heapRequiredBytes:(stage==='read'?3:1)*bytes+64*MiB};
}
function receiptMemoryPressure(receipt){
 return receipt?.ok===false&&receipt.code==='MARKET_ARCHIVE_MEMORY_PRESSURE'&&receipt.httpStatus===503?
   safeMemoryPressure(receipt.archiveMemoryPressure):null;
}
function assertExtendedArchiveHeadroom(bytes,stage){
 if(bytes<=LEGACY_ARCHIVE_BYTES)return;
 const available=typeof process.availableMemory==='function'?process.availableMemory():0;
 const heap=v8.getHeapStatistics();
 if(!extendedArchiveHeadroom(bytes,stage,available,heap.heap_size_limit-heap.used_heap_size))
  throw Object.assign(Error('研究档案扩容暂缓：运行内存余量不足，保留已有记录'),{httpStatus:503,code:'SHORTLINE_ARCHIVE_MEMORY_PRESSURE',
    archiveMemoryPressure:safeMemoryPressure({bytes,stage,availableBytes:available,heapBytes:heap.heap_size_limit-heap.used_heap_size})});
}
// Preserve the byte-exact v1 envelope and digest contract. Serialize state once,
// count UTF-8 bytes before building the final envelope; never truncate records.
function encodeArchive(state){
 let body;
 try{body=JSON.stringify(state);}catch(error){
  if(error?.code==='ERR_STRING_TOO_LONG'||error instanceof RangeError&&error.message==='Invalid string length')throw capacityError();
  throw error;
 }
 if(typeof body!=='string')throw Error('研究档案序列化无效');
 const overhead='{"digest":"'+'0'.repeat(64)+'","state":}';
 if(body.length>bufferLimits.MAX_STRING_LENGTH-overhead.length)throw capacityError();
 const bytes=Buffer.byteLength(body)+Buffer.byteLength(overhead);
 const status=capacityState(bytes);
 if(status==='over-limit')throw capacityError();
 assertExtendedArchiveHeadroom(bytes,'write');
 const digest=sha(body),raw='{"digest":"'+digest+'","state":'+body+'}';
 return {raw,bytes,archiveCapacityState:status};
}
// Read the same original byte identity used by the weekly source's native read
// receipt, with a bounded buffer. Check both open descriptor and named entry
// before/after, so replacements or in-place writes cannot become a valid stamp.
const options={bigint:true};
const stamp=s=>[s.dev,s.ino,s.mode,s.nlink,s.size,s.mtimeNs,s.ctimeNs].join(':');
function archiveStamp(file){
 const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0));
 try{
  const before=fs.fstatSync(fd,options);
  if(!before.isFile()||(before.mode&0o077n)!==0n||before.size<=0n||before.size>BigInt(MAX_ARCHIVE_BYTES)||stamp(fs.lstatSync(file,options))!==stamp(before))throw Error('archive unavailable');
  const bytes=Number(before.size),buffer=Buffer.allocUnsafe(Math.min(STAMP_BUFFER_BYTES,bytes)),digest=crypto.createHash('sha256');
  for(let offset=0;offset<bytes;){const n=fs.readSync(fd,buffer,0,Math.min(buffer.length,bytes-offset),null);if(n<=0)throw Error('archive changed');digest.update(buffer.subarray(0,n));offset+=n;}
  const after=fs.fstatSync(fd,options),current=fs.lstatSync(file,options);
  if(stamp(before)!==stamp(after)||stamp(after)!==stamp(current))throw Error('archive changed');
  return {sha256:digest.digest('hex'),bytes};
 }finally{fs.closeSync(fd);}
}
// Capacity is informational, never a successful durable-write receipt. An
// unrelated failure must not turn a guessed limit into a confirmed diagnosis.
function receiptCapacityState(receipt){
 if(receipt?.ok===true&&Number.isSafeInteger(receipt.result?.revision)&&receipt.result.revision>0&&
  !Object.hasOwn(receipt,'code')&&!Object.hasOwn(receipt,'error')){
  const status=safeCapacityState(receipt.result.archiveCapacityState);return status==='over-limit'?null:status;
 }
 if(receipt?.ok===false&&receipt.code==='MARKET_ARCHIVE_CAPACITY'&&receipt.httpStatus===413&&receipt.archiveCapacityState==='over-limit')return 'over-limit';
 return null;
}
module.exports={safeMemoryPressure,receiptMemoryPressure,MAX_ARCHIVE_BYTES,WARN_REMAINING_BYTES,CRITICAL_REMAINING_BYTES,STAMP_BUFFER_BYTES,capacityState,safeCapacityState,encodeArchive,archiveStamp,receiptCapacityState,extendedArchiveHeadroom,assertExtendedArchiveHeadroom};
