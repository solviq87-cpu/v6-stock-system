#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {verify,readBackupManifest,validateBackupManifest,checkBackupContents,captureBytes,noSymlinkAncestors,syncDirectory}=require('./disaster-recovery');
const PAYLOAD_LIMIT=64*1024*1024,ENVELOPE_LIMIT=100*1024*1024;
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const key=(password,salt)=>{if(typeof password!=='string'||password.length<16)throw Error('备份口令至少16字符');return crypto.scryptSync(password,salt,32);};
function entry(file){try{return fs.lstatSync(file);}catch(error){if(error.code==='ENOENT')return null;throw error;}}
function sameEntry(file,owned){const current=entry(file);return !!current&&current.dev===owned.dev&&current.ino===owned.ino&&current.isDirectory()===owned.isDirectory()&&current.isFile()===owned.isFile();}
function unused(file){noSymlinkAncestors(file);if(entry(file))throw Error('禁止覆盖已有备份或恢复目标');}
function directoryHandle(dir,logical=dir){
 let fd;
 try{fd=fs.openSync(dir,fs.constants.O_RDONLY|(fs.constants.O_DIRECTORY||0)|(fs.constants.O_NOFOLLOW||0));}
 catch(error){if(!['EINVAL','ENOTSUP','EISDIR','EPERM'].includes(error.code))throw error;}
 let owned;
 try{owned=fd===undefined?fs.lstatSync(dir):fs.fstatSync(fd);}
 catch(error){if(fd!==undefined)fs.closeSync(fd);throw error;}
 let bound=dir;
 // Linux/WSL can create and clean through a retained kernel directory handle,
 // so a renamed parent cannot redirect a later write. Other platforms keep
 // their original strict path checks; no equivalent hostile-parent claim.
 if(fd!==undefined&&process.platform==='linux'){
  const kernel='/proc/self/fd/'+fd;
  try{const actual=fs.statSync(kernel);if(actual.isDirectory()&&actual.dev===owned.dev&&actual.ino===owned.ino)bound=kernel;}catch{}
 }
 const check=()=>{noSymlinkAncestors(logical);if(!owned.isDirectory()||!sameEntry(logical,owned))throw Error('备份目录已变化');};
 const retained=()=>{
  if(bound===dir)return check();
  const current=fs.statSync(bound);if(!current.isDirectory()||current.dev!==owned.dev||current.ino!==owned.ino)throw Error('备份目录句柄已变化');
 };
 try{check();return {fd,owned,check,retained,path:name=>path.join(bound,name),
  sync:()=>syncDirectory(fd===undefined?logical:fd),close:()=>{if(fd!==undefined)fs.closeSync(fd);}};}
 catch(error){if(fd!==undefined)fs.closeSync(fd);throw error;}
}
function privateParent(dir){
 noSymlinkAncestors(dir);
 const created=fs.mkdirSync(dir,{recursive:true,mode:0o700});noSymlinkAncestors(dir);
 if(created){let cursor=dir;const stop=path.dirname(created);while(true){syncDirectory(cursor);if(cursor===stop)break;cursor=path.dirname(cursor);}}
 return directoryHandle(dir);
}
function writeExclusive(file,bytes){
 const fd=fs.openSync(file,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|(fs.constants.O_NOFOLLOW||0),0o600);
 try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);return fs.fstatSync(fd);}finally{fs.closeSync(fd);}
}
function publishEncrypted(output,bytes){
 const dest=path.resolve(output);unused(dest);
 const parent=privateParent(path.dirname(dest)),tempName='.'+path.basename(dest)+'.'+crypto.randomBytes(8).toString('hex')+'.tmp',
  temp=parent.path(tempName),target=parent.path(path.basename(dest));
 let owned=null,published=false;
 try{
  parent.check();
  // Capture ownership before writing so an I/O failure can still clean only
  // our own temporary inode. link() publishes without replacing any target.
  const fd=fs.openSync(temp,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|(fs.constants.O_NOFOLLOW||0),0o600);
  try{owned=fs.fstatSync(fd);fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  parent.check();captureBytes(path.join(path.dirname(dest),tempName),{size:bytes.length,sha256:sha(bytes)},ENVELOPE_LIMIT,ENVELOPE_LIMIT);
  parent.check();fs.linkSync(temp,target);published=true;
  parent.check();if(!sameEntry(target,owned))throw Error('加密备份发布目标已变化');
  parent.sync();
 }catch(error){
  if(published)try{parent.retained();if(sameEntry(target,owned)){fs.unlinkSync(target);parent.sync();}}catch{}
  throw error;
 }finally{
  if(owned)try{parent.retained();if(sameEntry(temp,owned))fs.unlinkSync(temp);}catch{}
  parent.close();
 }
}
function encrypt(backupDir,output,password){
 const manifest=readBackupManifest(backupDir);
 // Base64 and JSON overhead are known from the manifest. Check before the
 // bounded reads, not after a large source has already been allocated.
 const encodedSize=Buffer.byteLength(JSON.stringify({manifest,files:manifest.files.map(x=>({name:x.name,data:''}))}))+manifest.files.reduce((n,x)=>n+4*Math.ceil(x.size/3),0);
 if(!Number.isSafeInteger(encodedSize)||encodedSize>PAYLOAD_LIMIT)throw Error('备份超过64MiB限制');
 const files=manifest.files.map(x=>({name:x.name,data:captureBytes(path.join(path.resolve(backupDir),x.name),x,x.size).toString('base64')}));
 checkBackupContents(path.resolve(backupDir),manifest);
 const raw=Buffer.from(JSON.stringify({manifest,files}));if(raw.length>64*1024*1024)throw Error('备份超过64MiB限制');
 unused(path.resolve(output));
 const salt=crypto.randomBytes(16),iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key(password,salt),iv);cipher.setAAD(Buffer.from('V6-BACKUP-1'));
 const data=Buffer.concat([cipher.update(raw),cipher.final()]);publishEncrypted(output,Buffer.from(JSON.stringify({schemaVersion:1,salt:salt.toString('base64'),iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ciphertext:data.toString('base64')})));return {encrypted:true,files:files.length};
}
function decrypt(input,destination,password){
 const dest=path.resolve(destination);unused(dest);
 const e=JSON.parse(captureBytes(path.resolve(input),null,ENVELOPE_LIMIT,ENVELOPE_LIMIT));
 if(!e||e.schemaVersion!==1||!['salt','iv','tag','ciphertext'].every(k=>typeof e[k]==='string'))throw Error('备份版本无效');
 if(e.salt.length>24||e.iv.length>16||e.tag.length>24||e.ciphertext.length>4*Math.ceil(PAYLOAD_LIMIT/3))throw Error('备份超过64MiB限制');
 const salt=Buffer.from(e.salt,'base64'),iv=Buffer.from(e.iv,'base64'),tag=Buffer.from(e.tag,'base64');if(salt.length!==16||iv.length!==12||tag.length!==16)throw Error('备份加密参数无效');
 const cipher=crypto.createDecipheriv('aes-256-gcm',key(password,salt),iv);cipher.setAAD(Buffer.from('V6-BACKUP-1'));cipher.setAuthTag(tag);
 const ciphertext=Buffer.from(e.ciphertext,'base64');if(ciphertext.length>PAYLOAD_LIMIT)throw Error('备份超过64MiB限制');
 const raw=Buffer.concat([cipher.update(ciphertext),cipher.final()]);if(raw.length>PAYLOAD_LIMIT)throw Error('备份超过64MiB限制');
 const value=JSON.parse(raw),manifest=validateBackupManifest(value?.manifest);
 if(!Array.isArray(value.files)||value.files.length!==manifest.files.length)throw Error('备份内容无效');
 const expected=new Map(manifest.files.map(x=>[x.name,x])),seen=new Set();
 const files=value.files.map(f=>{
  const item=f&&expected.get(f.name);
  if(!item||seen.has(f.name)||typeof f.data!=='string'||f.data.length!==4*Math.ceil(item.size/3))throw Error('备份文件名或长度无效');
  seen.add(f.name);const bytes=Buffer.from(f.data,'base64');
  if(bytes.length!==item.size||sha(bytes)!==item.sha256)throw Error('备份内容校验失败');
  return {item,bytes};
 });
 const parent=privateParent(path.dirname(dest)),target=parent.path(path.basename(dest));let owned=null,directory;
 const check=()=>{parent.check();noSymlinkAncestors(dest);if(!owned||!sameEntry(dest,owned))throw Error('恢复目标目录已变化');};
 try{
  parent.check();fs.mkdirSync(target,{mode:0o700});owned=fs.lstatSync(target);
  check();directory=directoryHandle(target,dest);
  if(directory.owned.ino!==owned.ino||directory.owned.dev!==owned.dev)throw Error('恢复目标目录已变化');
  // mkdir is exclusive; never rename over another directory. The manifest
  // is the final commit marker, so incomplete output is never a valid backup.
  for(const {item,bytes} of files){check();writeExclusive(directory.path(item.name),bytes);}
  for(const {item} of files){check();captureBytes(path.join(dest,item.name),item,item.size);}
  check();directory.sync();
  writeExclusive(directory.path('manifest.json'),Buffer.from(JSON.stringify(manifest)));
  check();if(JSON.stringify(verify(dest))!==JSON.stringify(manifest))throw Error('恢复清单校验失败');
  check();directory.sync();parent.sync();
  return {restored:true,files:files.length};
 }catch(error){
  if(owned)try{parent.retained();if(sameEntry(target,owned)){fs.rmSync(target,{recursive:true,force:true});parent.sync();}}catch{}
  throw error;
 }finally{if(directory)directory.close();parent.close();}
}
if(require.main===module){try{const [action,source,dest]=process.argv.slice(2);if(!source||!dest||!['encrypt','decrypt'].includes(action))throw Error('用法: secure-backup.js encrypt|decrypt <源> <目标>；口令通过V6_BACKUP_PASSWORD');console.log(JSON.stringify((action==='encrypt'?encrypt:decrypt)(source,dest,process.env.V6_BACKUP_PASSWORD)));}catch{console.error('备份操作失败：请检查口令、完整性、路径和权限');process.exitCode=1;}}
module.exports={encrypt,decrypt};
