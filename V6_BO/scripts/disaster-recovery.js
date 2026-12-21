#!/usr/bin/env node
'use strict';
/** Offline, fail-closed backup and restore verification for V6 state files. */
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {entry,sameEntry,noSymlinkAncestors,syncDirectory,directoryHandle,privateParent}=require('../src/core/private-output-directory');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function safeName(name){return typeof name==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(name)&&name!=='.'&&name!=='..'}
function regularFile(p,maxBytes=64*1024*1024){const s=fs.lstatSync(p);if(!s.isFile()||s.size>maxBytes)throw Error('not a regular state file or too large: '+p);return s}
function writeAtomic(dest,bytes){fs.mkdirSync(path.dirname(dest),{recursive:true});const tmp=dest+'.'+crypto.randomBytes(8).toString('hex')+'.tmp';let fd;try{fd=fs.openSync(tmp,'wx',0o600);fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;fs.renameSync(tmp,dest);syncDirectory(path.dirname(dest))}finally{if(fd!==undefined)try{fs.closeSync(fd)}catch{};try{fs.unlinkSync(tmp)}catch{}}}
function captureFailure(code){const error=Error(code);error.code=code;throw error}
function captureOptions(options){
 if(!options||typeof options!=='object'||Array.isArray(options)||Object.keys(options).some(k=>!['maxTotalBytes','expectedFiles'].includes(k)))captureFailure('INVALID_BACKUP_CAPTURE_OPTIONS');
 const maxTotalBytes=options.maxTotalBytes===undefined?Number.MAX_SAFE_INTEGER:options.maxTotalBytes;
 if(!Number.isSafeInteger(maxTotalBytes)||maxTotalBytes<0)captureFailure('INVALID_BACKUP_CAPTURE_OPTIONS');
 let expected=null;
 if(options.expectedFiles!==undefined){
  if(!Array.isArray(options.expectedFiles)||!options.expectedFiles.length)captureFailure('INVALID_BACKUP_CAPTURE_OPTIONS');
  expected=new Map();let total=0;
  for(const row of options.expectedFiles){
   if(!row||!safeName(row.name)||row.name==='manifest.json'||expected.has(row.name)||!Number.isSafeInteger(row.size)||row.size<0||row.size>64*1024*1024||typeof row.sha256!=='string'||!/^[a-f0-9]{64}$/.test(row.sha256))captureFailure('INVALID_BACKUP_CAPTURE_OPTIONS');
   expected.set(row.name,{size:row.size,sha256:row.sha256});total+=row.size;
   if(!Number.isSafeInteger(total)||total>maxTotalBytes)captureFailure('BACKUP_BYTE_BUDGET_EXCEEDED');
  }
 }
 return {maxTotalBytes,expected};
}
function sameFile(a,b){return a.isFile()&&b.isFile()&&['dev','ino','size','mtimeMs','ctimeMs','mode'].every(key=>a[key]===b[key])}
function captureSnapshot(file,expected,remaining,maxFileBytes=64*1024*1024){
 const initial=regularFile(file,maxFileBytes);noSymlinkAncestors(file);
 if(expected&&initial.size!==expected.size)captureFailure('BACKUP_SOURCE_CHANGED');
 if(initial.size>remaining)captureFailure('BACKUP_BYTE_BUDGET_EXCEEDED');
 const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0));
 try{
  const opened=fs.fstatSync(fd);
  if(!sameFile(initial,opened))captureFailure('BACKUP_SOURCE_CHANGED');
  // Read exactly the prechecked length. readFileSync could follow a growing
  // file past the disk/memory budget before a later manifest check rejects it.
  const bytes=Buffer.alloc(opened.size);let offset=0;
  while(offset<bytes.length){const count=fs.readSync(fd,bytes,offset,bytes.length-offset,offset);if(!count)captureFailure('BACKUP_SOURCE_CHANGED');offset+=count;}
  if(fs.readSync(fd,Buffer.alloc(1),0,1,opened.size)!==0)captureFailure('BACKUP_SOURCE_CHANGED');
  const after=fs.fstatSync(fd);let current;
  try{noSymlinkAncestors(file);current=fs.lstatSync(file);}catch{captureFailure('BACKUP_SOURCE_CHANGED');}
  if(!sameFile(opened,after)||!sameFile(opened,current))captureFailure('BACKUP_SOURCE_CHANGED');
  if(expected&&sha(bytes)!==expected.sha256)captureFailure('BACKUP_SOURCE_CHANGED');
  return {bytes,identity:opened};
 }finally{fs.closeSync(fd);}
}
function captureBytes(file,expected,remaining,maxFileBytes=64*1024*1024){return captureSnapshot(file,expected,remaining,maxFileBytes).bytes;}
function captureBundle(files,options={}){
 if(!Array.isArray(files)||!files.length)throw Error('state files required');
 const {maxTotalBytes,expected}=captureOptions(options);

 const seen=new Set(),records=[];const contents=[],sources=[];let total=0;
 for(const file of files){const name=path.basename(file);if(!safeName(name)||name==='manifest.json'||seen.has(name))throw Error('unsafe or duplicate state filename');seen.add(name);if(expected&&!expected.has(name))captureFailure('BACKUP_EXPECTED_FILES_MISMATCH');const source=path.resolve(file),{bytes,identity}=captureSnapshot(source,expected?.get(name),maxTotalBytes-total);total+=bytes.length;records.push({name,size:bytes.length,sha256:sha(bytes)});contents.push(bytes);sources.push({source,identity});}
 if(expected&&expected.size!==seen.size)captureFailure('BACKUP_EXPECTED_FILES_MISMATCH');
 // Each bounded read is individually stable; an earlier member can still
 // change while a later member is captured. Recheck the complete set before
 // publishing any output. This detects observable cross-file changes, not
 // an application transaction or a substitute for writer quiescence.
 for(const {source,identity} of sources){
  let current;try{noSymlinkAncestors(source);current=fs.lstatSync(source);}catch{captureFailure('BACKUP_SOURCE_CHANGED');}
  if(!sameFile(identity,current))captureFailure('BACKUP_SOURCE_CHANGED');
 }
 return {records,contents};
}
function backup(files,backupDir,options={}){
 const dir=path.resolve(backupDir);noSymlinkAncestors(dir);if(fs.existsSync(dir))throw Error('backup destination already exists');
 const {records,contents}=captureBundle(files,options);
 const parent=directoryHandle(path.dirname(dir)),target=parent.path(path.basename(dir));let owned=null,directory;
 const check=()=>{parent.check();noSymlinkAncestors(dir);if(!owned||!sameEntry(dir,owned))throw Error('backup destination changed');};
 try{
  parent.check();fs.mkdirSync(target,{recursive:false,mode:0o700});owned=fs.lstatSync(target);
  check();directory=directoryHandle(target,dir);
  if(directory.owned.ino!==owned.ino||directory.owned.dev!==owned.dev)throw Error('backup destination changed');
  for(let i=0;i<records.length;i++){check();writeAtomic(directory.path(records[i].name),contents[i]);}
  const manifest={schema:1,createdAt:new Date().toISOString(),files:records};
  check();writeAtomic(directory.path('manifest.json'),Buffer.from(JSON.stringify(manifest,null,2)+'\n'));
  check();directory.sync();if(JSON.stringify(verify(dir))!==JSON.stringify(manifest))throw Error('backup verification changed');
  check();parent.sync();return manifest;
 }catch(error){
  // A concurrent rename must never make cleanup delete a different directory.
  if(owned)try{parent.retained();if(sameEntry(target,owned)){fs.rmSync(target,{recursive:true,force:true});parent.sync();}}catch{}
  throw error;
 }finally{if(directory)directory.close();parent.close();}
}
function checkedBackupBytes(directory,item){
 try{return captureBytes(path.join(directory,item.name),item,item.size);}
 catch(error){throw Error('backup integrity mismatch: '+item.name,{cause:error});}
}
function validateBackupManifest(manifest){
 if(!manifest||manifest.schema!==1||!Array.isArray(manifest.files)||!manifest.files.length||typeof manifest.createdAt!=='string'||!Number.isFinite(Date.parse(manifest.createdAt))||new Date(manifest.createdAt).toISOString()!==manifest.createdAt)throw Error('invalid backup manifest');
 const seen=new Set();for(const item of manifest.files){if(!item||!safeName(item.name)||item.name==='manifest.json'||seen.has(item.name)||!Number.isSafeInteger(item.size)||item.size<0||item.size>64*1024*1024||typeof item.sha256!=='string'||!/^[a-f0-9]{64}$/.test(item.sha256))throw Error('unsafe or duplicate backup entry');seen.add(item.name);}
 return manifest;
}
function checkBackupContents(dir,manifest){
 const actual=fs.readdirSync(dir).sort(),expected=['manifest.json',...manifest.files.map(item=>item.name)].sort();
 if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error('unexpected backup contents');
}
// Metadata first lets encrypted consumers enforce their encoded-byte budget
// before allocating file contents. verify() retains the original full check.
function readBackupManifest(backupDir){
 const dir=path.resolve(backupDir),manifestFile=path.join(dir,'manifest.json');noSymlinkAncestors(dir);regularFile(manifestFile);
 const manifest=validateBackupManifest(JSON.parse(captureBytes(manifestFile,null,64*1024*1024).toString('utf8')));
 checkBackupContents(dir,manifest);
 return manifest;
}
function verify(backupDir){
 const dir=path.resolve(backupDir),manifest=readBackupManifest(dir);
 for(const item of manifest.files)checkedBackupBytes(dir,item);
 checkBackupContents(dir,manifest);
 return manifest;
}
// File digests certify bytes, not whether the dispatch writer can reopen
// them. Preserve legacy files without inventing a delivery history.
function checkNotificationState(data,now=Date.now()){
 const invalid=()=>{throw Error('通知防重索引或历史不一致，已保留原备份');};
 if(!data||typeof data!=='object'||Array.isArray(data))invalid();
 if(!Object.hasOwn(data,'assistantMessages')&&!Object.hasOwn(data,'assistantHistory'))return;
 const index=require('../src/server/assistant-dispatch-index').normalizeIndex(data.assistantMessages);
 if(!index||index.day>require('../src/core/a-share-calendar').aShareCalendarDate(now)||
    Object.values(index.entries).some(row=>row.at>now))invalid();
 if(Object.hasOwn(data,'assistantHistory')){
  const history=require('../src/server/assistant-delivery-history').normalizeAssistantDeliveryHistory(data.assistantHistory,{index});
  if(!history||history.coverage.throughAt>now)invalid();
 }
}
function restore(backupDir,destination,{apply=false}={}){
 const manifest=verify(backupDir),dest=path.resolve(destination);
 noSymlinkAncestors(dest);if(path.relative(path.resolve(backupDir),dest)===''||!path.relative(path.resolve(backupDir),dest).startsWith('..'+path.sep)&&path.relative(path.resolve(backupDir),dest)!=='..')throw Error('restore destination overlaps backup');
 const notifications=require('./notification-backup'),plan=notifications.layout(manifest);
 const ledger=manifest.files.find(item=>item.name==='pushgov.json');
 if(ledger)checkNotificationState(JSON.parse(checkedBackupBytes(path.resolve(backupDir),ledger).toString('utf8')));
 const initialDestination=entry(dest);
 if(initialDestination&&(!initialDestination.isDirectory()||fs.readdirSync(dest).length))throw Error('restore destination must be empty');
 if(!apply)return {verified:true,restored:false,files:manifest.files.map(x=>x.name)};
 const parent=privateParent(path.dirname(dest)),base=path.basename(dest),stageName='.'+base+'.restore-'+crypto.randomBytes(8).toString('hex');
 const stage=parent.path(stageName),logicalStage=path.join(path.dirname(dest),stageName),target=parent.path(base);
 let owned=null,directory,published=false;
 const check=()=>{parent.check();noSymlinkAncestors(logicalStage);if(!owned||!sameEntry(logicalStage,owned))throw Error('restore stage changed');};
 try{
  parent.check();fs.mkdirSync(stage,{recursive:false,mode:0o700});owned=fs.lstatSync(stage);
  check();directory=directoryHandle(stage,logicalStage);
  if(directory.owned.ino!==owned.ino||directory.owned.dev!==owned.dev)throw Error('restore stage changed');
  // Verify each bounded read against the exact earlier manifest. A source
  // replaced after verify() must not be copied as an unchecked payload.
  const items=new Map(manifest.files.map(item=>[item.name,item]));
  const top=plan?notifications.settings:[...items.keys()];
  const write=(dir,name)=>{check();dir.check();writeAtomic(dir.path(name),checkedBackupBytes(path.resolve(backupDir),items.get(name)));};
  for(const name of top)write(directory,name);
  if(plan)notifications.writeArchive(directory,logicalStage,plan,write);
  function verifyRestored(root,guard){
   const verifyFile=(base,name)=>{guard();checkedBackupBytes(base,items.get(name));};
   for(const name of top)verifyFile(root,name);
   if(plan)notifications.checkArchive(root,plan,verifyFile);
  }
  check();const stagedNames=fs.readdirSync(logicalStage).sort(),expected=(plan?[...top,'durable']:top).sort();
  if(JSON.stringify(stagedNames)!==JSON.stringify(expected))throw Error('staged restore contents mismatch');
  verifyRestored(logicalStage,check);
  check();
  // File reads can race with an additional member. A verified payload is the
  // complete manifest set, not merely the subset whose checksums were read.
  if(JSON.stringify(fs.readdirSync(logicalStage).sort())!==JSON.stringify(expected))throw Error('staged restore contents changed');
  directory.sync();parent.check();noSymlinkAncestors(dest);
  if(initialDestination){
   if(!sameEntry(target,initialDestination)||fs.readdirSync(target).length)throw Error('restore destination changed');
   fs.rmdirSync(target);
  }else if(entry(target))throw Error('restore destination changed');
  fs.renameSync(stage,target);published=true;
  parent.check();if(!sameEntry(dest,owned))throw Error('restore publication changed');
  verifyRestored(dest,()=>{parent.check();if(!sameEntry(dest,owned))throw Error('restore publication changed');});
  parent.check();if(!sameEntry(dest,owned))throw Error('restore publication changed');
  if(JSON.stringify(fs.readdirSync(dest).sort())!==JSON.stringify(expected))throw Error('restored contents changed');
  // Without directory descriptors the stage's old logical name no longer
  // exists after publication; sync the verified new destination instead.
  syncDirectory(directory.fd===undefined?dest:directory.fd);parent.sync();
  parent.check();if(!sameEntry(dest,owned))throw Error('restore publication changed');
 }catch(error){
  if(owned)try{parent.retained();const ownPath=published?target:stage;if(sameEntry(ownPath,owned)){fs.rmSync(ownPath,{recursive:true,force:true});parent.sync();}}catch{}
  throw error;
 }finally{if(directory)directory.close();parent.close();}
 return {verified:true,restored:true,files:manifest.files.map(x=>x.name),publicationIdentity:{dev:owned.dev,ino:owned.ino}};
}
if(require.main===module){try{const [action,...args]=process.argv.slice(2);let result;if(action==='backup'&&args.length>=2)result=backup(args.slice(1),args[0]);else if(action==='verify'&&args.length===1)result=verify(args[0]);else if(action==='restore'&&(args.length===2||args.length===3&&args[2]==='--apply'))result=restore(args[0],args[1],{apply:args[2]==='--apply'});else throw Error('usage: backup <new-dir> <state-file...> | verify <backup-dir> | restore <backup-dir> <empty-dir> [--apply]');console.log(JSON.stringify(result,null,2))}catch(e){console.error(e.message);process.exitCode=1}}
module.exports={checkNotificationState,backup,captureBundle,verify,restore,readBackupManifest,validateBackupManifest,checkBackupContents,captureBytes,noSymlinkAncestors,syncDirectory};
