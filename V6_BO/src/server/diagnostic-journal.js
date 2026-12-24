'use strict';
const fs=require('node:fs'),path=require('node:path');
const {sanitizeClientError}=require('./client-error-diagnostics');
const limit=1024*1024,days=30,ttl=days*86400000;
function journal(directory){
 const current=path.join(directory,'client_errors.jsonl'),archive=current+'.1';
 const counters={saved:0,failed:0,rotated:0,expired:0,lastFailure:null,lastSaved:null};
 let fault=null;
 function segment(file,now){
  const st=fs.lstatSync(file,{throwIfNoEntry:false});
  if(!st)return null;
  if(!st.isFile()||st.nlink!==1)throw Error('unsafe segment');
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
  try{
   const opened=fs.fstatSync(fd);
   if(st.ino!==opened.ino||st.dev!==opened.dev||opened.nlink!==1)throw Error('segment changed');
   if(process.platform!=='win32'&&(opened.mode&0o077))fs.fchmodSync(fd,0o600);
   const prefix=Buffer.alloc(64);
   const n=fs.readSync(fd,prefix,0,prefix.length,0);
   const first=Number(/^\{"ts":(\d+),/.exec(prefix.toString('utf8',0,n))?.[1]);
   if(n&&(!Number.isSafeInteger(first)||first<=0||first>now))throw Error('invalid segment time');
   // Only new, owned segments opt into timed expiry. Older logs remain
   // under their original capacity rotation until naturally replaced.
   const owned=prefix.toString('utf8',0,n).startsWith('{"ts":'+first+',"journal":1,');
   return {size:opened.size,age:owned?now-first:0};
  }finally{fs.closeSync(fd);}
 }
 function maintain(now,bytes){
  let prev=segment(archive,now),live=segment(current,now);
  if(prev?.age>=ttl){fs.unlinkSync(archive);prev=null;counters.expired++;}
  if(live?.age>=ttl){fs.unlinkSync(current);live=null;counters.expired++;}
  if(prev?.size>limit+32768)throw Error('oversize archive');
  if(live&&((bytes>0&&live.size+bytes>limit)||live.age>=ttl/2)){
   if(live.size>limit+32768)throw Error('oversize segment');
   fs.renameSync(current,archive);counters.rotated++;
  }
 }
 function fail(phase,at){
  fault=phase;counters.failed++;counters.lastFailure=at;
  return false;
 }
 function sweep(now=Date.now()){
  try{maintain(now,0);if(fault==='retention')fault=null;return true;}
  catch{return fail('retention',now);}
 }
 function append(input,now=Date.now()){
  const record=sanitizeClientError(input);
  if(!record.msg&&!record.stack)return {ok:true,saved:false};
  const line=JSON.stringify({ts:now,journal:1,t:new Date(now).toISOString(),...record})+'\n';
  const bytes=Buffer.byteLength(line);
  try{
   maintain(now,bytes);
   const flags=fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_APPEND|fs.constants.O_NOFOLLOW;
   const fd=fs.openSync(current,flags,0o600);
   try{
    const st=fs.fstatSync(fd);
    if(!st.isFile()||st.nlink!==1||st.size+bytes>limit)throw Error('invalid segment');
    try{fs.writeFileSync(fd,line);}
    catch(error){fs.ftruncateSync(fd,st.size);throw error;}
   }finally{fs.closeSync(fd);}
  }catch{return {ok:fail('append',now),saved:false};}
  counters.saved++;counters.lastSaved=now;fault=null;
  return {ok:true,saved:true,record};
 }
 function status(){
  return {scope:'client-diagnostics',segmentBytes:limit,segments:2,maxDays:days,...counters,fault};
 }
 return {sweep,append,status};
}
module.exports={journal};
