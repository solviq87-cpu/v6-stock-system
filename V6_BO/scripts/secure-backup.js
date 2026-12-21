#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {checkNotificationState,verify,readBackupManifest,validateBackupManifest,checkBackupContents,captureBytes}=require('./disaster-recovery');
const {entry,sameEntry,noSymlinkAncestors,directoryHandle,privateParent}=require('../src/core/private-output-directory');
const PAYLOAD_LIMIT=64*1024*1024,ENVELOPE_LIMIT=100*1024*1024;
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const key=(password,salt)=>{if(typeof password!=='string'||password.length<16)throw Error('备份口令至少16字符');return crypto.scryptSync(password,salt,32);};
function unused(file){noSymlinkAncestors(file);if(entry(file))throw Error('禁止覆盖已有备份或恢复目标');}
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
 return seal(manifest,files,output,password);
}
function seal(manifest,files,output,password){
 const raw=Buffer.from(JSON.stringify({manifest,files}));if(raw.length>64*1024*1024)throw Error('备份超过64MiB限制');
 unused(path.resolve(output));
 const salt=crypto.randomBytes(16),iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key(password,salt),iv);cipher.setAAD(Buffer.from('V6-BACKUP-1'));
 const data=Buffer.concat([cipher.update(raw),cipher.final()]);publishEncrypted(output,Buffer.from(JSON.stringify({schemaVersion:1,salt:salt.toString('base64'),iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ciphertext:data.toString('base64')})));return {encrypted:true,files:files.length};
}
// Buffers accept skipped bytes and non-zero padding bits. Require the exact
// Base64 encoding written by v1, even when the decoded bytes authenticate.
function decodeBase64(text){
 const bytes=Buffer.from(text,'base64');
 if(bytes.toString('base64')!==text)throw Error('备份编码无效');
 return bytes;
}
function readEncrypted(input,password){
 const e=JSON.parse(captureBytes(path.resolve(input),null,ENVELOPE_LIMIT,ENVELOPE_LIMIT));
 if(!e||e.schemaVersion!==1||!['salt','iv','tag','ciphertext'].every(k=>typeof e[k]==='string'))throw Error('备份版本无效');
 if(e.salt.length>24||e.iv.length>16||e.tag.length>24||e.ciphertext.length>4*Math.ceil(PAYLOAD_LIMIT/3))throw Error('备份超过64MiB限制');
 const salt=decodeBase64(e.salt),iv=decodeBase64(e.iv),tag=decodeBase64(e.tag);if(salt.length!==16||iv.length!==12||tag.length!==16)throw Error('备份加密参数无效');
 const cipher=crypto.createDecipheriv('aes-256-gcm',key(password,salt),iv);cipher.setAAD(Buffer.from('V6-BACKUP-1'));cipher.setAuthTag(tag);
 const ciphertext=decodeBase64(e.ciphertext);if(ciphertext.length>PAYLOAD_LIMIT)throw Error('备份超过64MiB限制');
 const raw=Buffer.concat([cipher.update(ciphertext),cipher.final()]);if(raw.length>PAYLOAD_LIMIT)throw Error('备份超过64MiB限制');
 const value=JSON.parse(raw),manifest=validateBackupManifest(value?.manifest);
 if(!Array.isArray(value.files)||value.files.length!==manifest.files.length)throw Error('备份内容无效');
 const expected=new Map(manifest.files.map(x=>[x.name,x])),seen=new Set();
 const files=value.files.map(f=>{
  const item=f&&expected.get(f.name);
  if(!item||seen.has(f.name)||typeof f.data!=='string'||f.data.length!==4*Math.ceil(item.size/3))throw Error('备份文件名或长度无效');
  seen.add(f.name);const bytes=decodeBase64(f.data);
  if(bytes.length!==item.size||sha(bytes)!==item.sha256)throw Error('备份内容校验失败');
  return {item,bytes};
 });
 return {manifest,files};
}
function verifyEncrypted(input,password){
 const {files}=readEncrypted(input,password);
 return {verified:true,files:files.length};
}
function decrypt(input,destination,password){
 const dest=path.resolve(destination);unused(dest);
 const {manifest,files}=readEncrypted(input,password);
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
// A separately launched local timer keeps the backup password outside
// the HTTP server. No live account files or external transport are used.
const notifications=require('./notification-backup');
const settingsFiles=notifications.settings;
const managed=/^fayo-settings-(\d{13})-([a-f0-9]{32})\.v6backup$/;
function rotateSettings(source,destination,password,keep){
 if(!Number.isSafeInteger(keep)||keep<2||keep>30||typeof password!=='string'||password.length<16)
  throw Error('备份参数无效');
 const input=path.resolve(source),root=path.resolve(destination);
 if(root===input||root.startsWith(input+path.sep)||input.startsWith(root+path.sep)||root===path.parse(root).root)
  throw Error('备份与运行目录必须隔离');
 const sourceId=sha(Buffer.from('fayo-settings-v1/'+input));
 const parent=privateParent(root);
 try{
  if((parent.owned.mode&0o077)!==0||process.getuid&&parent.owned.uid!==process.getuid())throw Error('备份目录须仅限当前用户');
  const guard=path.join(root,'.fayo-settings');
  return require('../src/core/account-process-lock').withAccountLock(guard,()=>{
   parent.check();
   const existing=fs.readdirSync(root).filter(n=>managed.test(n)).sort();
   if(existing.length>60)throw Error('备份数量异常，须人工核对');
   let prior;
   const validate=name=>{
    parent.check();
    const file=path.join(root,name),before=fs.lstatSync(file);
    if(!before.isFile()||before.nlink!==1||(before.mode&0o077)!==0)throw Error('备份身份异常');
    const {manifest}=readEncrypted(file,password);
    const after=fs.lstatSync(file);
    if(!sameEntry(file,before)||before.ctimeMs!==after.ctimeMs||
       manifest.scheduledArtifact!==name||manifest.settingsSource!==sourceId||
       Date.parse(manifest.createdAt)!==Number(managed.exec(name)[1]))throw Error('备份范围不符');
    const plan=notifications.layout(manifest);
    if(plan)prior=plan.meta;
    return before;
   };
   const timestamp=Date.now();
   if(existing.length&&Number(managed.exec(existing.at(-1))[1])>=timestamp)throw Error('系统时钟待核验');
   // No plaintext staging. Validate retained copies before any pruning.
   const verified=existing.map(validate);
   const {records,contents,notificationArchive}=notifications.capture(input,prior,files=>
     require('./disaster-recovery').captureBundle(files,{maxTotalBytes:47*1024*1024}));
   for(const [i,bytes] of contents.slice(0,settingsFiles.length).entries()){
    const data=JSON.parse(bytes.toString('utf8'));
    if(settingsFiles[i]==='pushgov.json')checkNotificationState(data);
    if(!data||typeof data!=='object'||Array.isArray(data)!==(settingsFiles[i]==='pushlog.json'))throw Error('源档案格式无效');
   }
   const name='fayo-settings-'+timestamp+'-'+crypto.randomBytes(16).toString('hex')+'.v6backup';
   const manifest={schema:1,createdAt:new Date(timestamp).toISOString(),scheduledArtifact:name,settingsSource:sourceId,files:records};
   if(notificationArchive)manifest.notificationArchive=notificationArchive;
   parent.check();
   seal(manifest,records.map((r,i)=>({name:r.name,data:contents[i].toString('base64')})),path.join(root,name),password);
   const published=validate(name);
   const remove=Math.max(0,existing.length+1-keep);
   parent.check();
   for(const [i,prior] of existing.entries()){
    const stat=fs.lstatSync(parent.path(prior));
    if(!sameEntry(parent.path(prior),verified[i])||stat.ctimeMs!==verified[i].ctimeMs)throw Error('原备份已变更');
   }
   for(const prior of existing.slice(0,remove)){
    parent.check();
    if(!sameEntry(parent.path(name),published))throw Error('新备份已变更');
    fs.unlinkSync(parent.path(prior));
    parent.sync();
   }
   return {encrypted:true,verified:true,files:records.length,retained:existing.length+1-remove,removed:remove,createdAt:manifest.createdAt};
  },{oldLockRecovery:false});
 }finally{parent.close();}
}
function scheduleSettings(source,destination,password,seconds,keep){
 if(!Number.isSafeInteger(seconds)||seconds<1||seconds>86400||!Number.isSafeInteger(keep)||keep<2||keep>30||
    typeof password!=='string'||password.length<16)throw Error('定期备份参数无效');
 function tick(){
  try{console.log(JSON.stringify(rotateSettings(source,destination,password,keep)));}
  catch{console.error(JSON.stringify({verified:false,error:'未完成备份轮换，请核对原文件、权限、口令及容量'}));}
  setTimeout(tick,seconds*1000);
 }
 tick();
}
if(require.main===module){
 try{
  const [action,source,dest,...extra]=process.argv.slice(2),password=process.env.V6_BACKUP_PASSWORD;
  let result;
  if(action==='schedule'&&source&&dest&&extra.length===2){
   delete process.env.V6_BACKUP_PASSWORD;
   return scheduleSettings(source,dest,password,Number(extra[0]),Number(extra[1]));
  }
  if(action==='verify'&&source&&dest===undefined)result=verifyEncrypted(source,password);
  else if(source&&dest&&!extra.length&&['encrypt','decrypt'].includes(action))result=(action==='encrypt'?encrypt:decrypt)(source,dest,password);
  else throw Error('用法错误');
  console.log(JSON.stringify(result));
 }catch{console.error('备份操作失败：请检查口令、完整性、路径和权限');process.exitCode=1;}
}
module.exports={encrypt,decrypt,verifyEncrypted,rotateSettings};
