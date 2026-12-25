'use strict';
// Shared read-only evidence input. Callers retain separate size and privacy policies.
// This detects changed path/descriptor identities; it is not a filesystem sandbox.
const fs=require('node:fs'),path=require('node:path');
const STAT={bigint:true};
const directoryId=s=>[s.dev,s.ino,s.mode].join(':');
const fileId=s=>[s.dev,s.ino,s.mode,s.nlink,s.size,s.mtimeNs,s.ctimeNs].join(':');
function readBoundedEvidenceBytes(filename,{maxBytes,minBytes=1,rejectPublic=false,localOnly=false,requireMode600=false,limitName,allocationBudgetBytes=64*1024*1024}={}){
 // A Windows drive letter is a local absolute path, not a URI scheme. Keep
 // rejecting network/file/data URLs without rejecting C:/ or C:\\ evidence.
 const windowsDrive=typeof filename==='string'&&/^[a-z]:[\\/]/i.test(filename);
 if(typeof filename!=='string'||!filename||filename.includes('\0')||
    (localOnly&&!windowsDrive&&/^[a-z][a-z0-9+.-]*:/i.test(filename)))throw Error('输入须为本地私有JSON文件');
 // Existing callers keep their 64MiB ceiling. Only an explicit caller budget
 // may admit larger legacy evidence, capped at 256MiB per payload. Reading
 // reserves one additional byte to detect growth; no input is truncated.
 if(!Number.isSafeInteger(allocationBudgetBytes)||allocationBudgetBytes<1||allocationBudgetBytes>256*1024*1024||
  !Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>allocationBudgetBytes||!Number.isSafeInteger(minBytes)||minBytes<0||minBytes>maxBytes)throw Error('证据读取限额无效');
 const absolute=path.resolve(filename),root=path.parse(absolute).root,parts=absolute.slice(root.length).split(path.sep).filter(Boolean);
 if(rejectPublic&&parts.some(p=>['public','www','htdocs'].includes(p.toLowerCase())))throw Error('禁止读取公开目录中的行情证据');
 const ancestry=[];let current=root;
 for(const part of parts.slice(0,-1)){
  current=path.join(current,part);const st=fs.lstatSync(current,STAT);
  if(st.isSymbolicLink())throw Error('拒绝符号链接证据文件和路径');
  if(!st.isDirectory())throw Error('证据目录无效');ancestry.push([current,directoryId(st)]);
 }
 const sizeError=()=>Error(limitName?'输入须为不超过'+limitName+'的普通JSON文件':'证据文件不是有界普通JSON文件');
 const expected=fs.lstatSync(absolute,STAT);
 if(expected.isSymbolicLink())throw Error('拒绝符号链接证据文件和路径');
 if(requireMode600&&((expected.mode&0o777n)!==0o600n))throw Error('证据文件权限必须为0600');
 if(!expected.isFile()||expected.size<BigInt(minBytes)||expected.size>BigInt(maxBytes))throw sizeError();
 function checkPath(){
  for(const [dir,id] of ancestry){const st=fs.lstatSync(dir,STAT);if(!st.isDirectory()||st.isSymbolicLink()||directoryId(st)!==id)throw Error('证据目录身份在读取期间变化');}
  const st=fs.lstatSync(absolute,STAT);if(!st.isFile()||st.isSymbolicLink()||fileId(st)!==fileId(expected))throw Error('证据文件身份在读取期间变化');
 }
 const fd=fs.openSync(absolute,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0));
 try{
  const before=fs.fstatSync(fd,STAT);if(!before.isFile()||fileId(before)!==fileId(expected))throw Error('证据文件打开期间变化');checkPath();
  const size=Number(before.size),buffer=Buffer.alloc(size+1);let n=0,read;
  while(n<buffer.length&&(read=fs.readSync(fd,buffer,n,buffer.length-n,n))>0)n+=read;
  if(n!==size||fileId(fs.fstatSync(fd,STAT))!==fileId(before))throw Error('读取期间证据文件被修改');checkPath();
  return {raw:buffer.subarray(0,n),stat:before};
 }finally{fs.closeSync(fd);}
}
function readBoundedJsonEvidence(filename,options={}){
 const {raw,stat}=readBoundedEvidenceBytes(filename,options);
 const text=raw.toString('utf8');
 if(!Buffer.from(text,'utf8').equals(raw))throw Error('输入不是有效UTF-8');
 let data;
 try{data=JSON.parse(text);}catch{throw Error(options.invalidJsonMessage||'证据输入不是合法JSON');}
 return {raw,stat,data};
}
function readBoundedJson(filename,options){return readBoundedJsonEvidence(filename,options).data;}
module.exports={readBoundedJson,readBoundedJsonEvidence,readBoundedEvidenceBytes};
