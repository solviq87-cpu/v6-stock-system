'use strict';
// An offline consistent account + rejection-evidence bundle, not whole-site DR.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {withAccountLock}=require('./account-process-lock');
const {createPaperApplicationService}=require('./paper-application-service');
const {createRejectionAudit}=require('./rejection-audit');
const recovery=require('../../scripts/disaster-recovery');
const {entry,sameEntry,directoryHandle,privateParent,syncDirectory}=require('./private-output-directory');
const META='V6_AUTHORITY_AUDIT_BUNDLE.json';
const safe=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,126}$/.test(x)&&x!==META&&x!=='manifest.json';
function noLinks(target){let current=path.resolve(target);while(true){try{if(fs.lstatSync(current).isSymbolicLink())throw Error('备份/恢复路径不得包含符号链接');}catch(e){if(e.code!=='ENOENT')throw e;}const parent=path.dirname(current);if(parent===current)break;current=parent;}}
function captureFailure(code){const error=Error(code);error.code=code;throw error;}
function backupAccountWithAudit(accountFile,destination,{maxTotalBytes=256*1024*1024,expectedFiles}={}){
 if(!Number.isSafeInteger(maxTotalBytes)||maxTotalBytes<0||maxTotalBytes>256*1024*1024)captureFailure('INVALID_BACKUP_CAPTURE_OPTIONS');
 if(expectedFiles!==undefined&&(!Array.isArray(expectedFiles)||!expectedFiles.length||expectedFiles.some(row=>!row||!safe(row.name)||!Number.isSafeInteger(row.size)||row.size<0||typeof row.sha256!=='string'||!/^[a-f0-9]{64}$/.test(row.sha256))||new Set(expectedFiles.map(row=>row.name)).size!==expectedFiles.length))captureFailure('INVALID_BACKUP_CAPTURE_OPTIONS');
 accountFile=path.resolve(accountFile);destination=path.resolve(destination);noLinks(accountFile);noLinks(destination);const name=path.basename(accountFile),auditFile=accountFile+'.audit.json';if(!safe(name)||!safe(path.basename(auditFile)))throw Error('账户备份文件名无效');
 return withAccountLock(accountFile,()=>withAccountLock(auditFile,()=>{
  if(expectedFiles){
   if(!expectedFiles.some(row=>row.name===name)||fs.existsSync(auditFile)&&!expectedFiles.some(row=>row.name===path.basename(auditFile)))captureFailure('BACKUP_EXPECTED_FILES_MISMATCH');
   // The preflight inventory is checked under both original writer locks,
   // before the account/audit readers can consume a grown source file.
   for(const row of expectedFiles){
    const file=row.name===name?accountFile:row.name===path.basename(auditFile)?auditFile:path.join(auditFile+'.segments',row.name);
    noLinks(file);let stat;try{stat=fs.lstatSync(file);}catch{captureFailure('BACKUP_SOURCE_CHANGED');}
    if(!stat.isFile()||stat.size!==row.size)captureFailure('BACKUP_SOURCE_CHANGED');
   }
  }
  createPaperApplicationService({file:accountFile}).read();const state=createRejectionAudit(auditFile).storageFiles();for(const f of state.files)noLinks(f);
  const files=[accountFile,...state.files];const totalBytes=files.reduce((n,f)=>n+fs.statSync(f).size,0);if(totalBytes>maxTotalBytes)captureFailure('BACKUP_BYTE_BUDGET_EXCEEDED');
  if(expectedFiles&&JSON.stringify(files.map(f=>path.basename(f)).sort())!==JSON.stringify(expectedFiles.map(row=>row.name).sort()))captureFailure('BACKUP_EXPECTED_FILES_MISMATCH');
  const parentPath=path.dirname(destination),parent=privateParent(parentPath);let temp,owned,directory;
  try{
   parent.check();temp=fs.mkdtempSync(parent.path('.audit-bundle-'));owned=fs.lstatSync(temp);
   const logicalTemp=path.join(parentPath,path.basename(temp));directory=directoryHandle(temp,logicalTemp);
   if(directory.owned.dev!==owned.dev||directory.owned.ino!==owned.ino)throw Error('账户备份临时目录已变化');
   const meta={schemaVersion:1,kind:'v6-authority-audit',accountName:name,auditName:path.basename(auditFile),auditPresent:state.files.includes(auditFile),archiveNames:state.files.filter(f=>f!==auditFile).map(f=>path.basename(f)),total:state.total,head:state.head};
   const metadata=path.join(logicalTemp,META),bytes=Buffer.from(JSON.stringify(meta)+'\n');if(bytes.length>1024*1024)captureFailure('BACKUP_METADATA_OVER_BUDGET');
   directory.check();fs.writeFileSync(directory.path(META),bytes,{mode:0o600,flag:'wx'});directory.sync();directory.check();parent.check();
   const manifest=recovery.backup([...files,metadata],destination,{maxTotalBytes:maxTotalBytes+bytes.length,...(expectedFiles?{expectedFiles:[...expectedFiles,{name:META,size:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')}]}:{})});
   parent.check();directory.check();return {verified:true,files:manifest.files.length,auditEvents:state.total,auditHead:state.head};
  }finally{
   if(owned)try{parent.retained();if(sameEntry(temp,owned)){fs.rmSync(temp,{recursive:true,force:true});parent.sync();}}catch{}
   if(directory)directory.close();parent.close();
  }
 }));
}
function validateBundle(directory){const manifest=recovery.verify(directory),metadata=manifest.files.find(item=>item.name===META);
 if(!metadata)throw Error('账户审计备份缺少索引');
 // Bind the parsed metadata to the manifest that was just verified. A later
 // path read must not consume a growing or replaced, unverified index.
 const meta=JSON.parse(recovery.captureBytes(path.join(directory,META),metadata,metadata.size).toString('utf8'));
 if(meta.schemaVersion!==1||meta.kind!=='v6-authority-audit'||!safe(meta.accountName)||meta.auditName!==meta.accountName+'.audit.json'||typeof meta.auditPresent!=='boolean'||!Array.isArray(meta.archiveNames)||meta.archiveNames.length>4096||new Set(meta.archiveNames).size!==meta.archiveNames.length||meta.archiveNames.some(n=>!safe(n)||!/^\d+-\d+-[a-f0-9]{64}\.json$/.test(n))||!Number.isSafeInteger(meta.total)||meta.total<0||meta.head!==null&&!/^[a-f0-9]{64}$/.test(meta.head)||!meta.auditPresent&&meta.archiveNames.length)throw Error('账户审计备份索引无效');
 const expected=[META,meta.accountName,...(meta.auditPresent?[meta.auditName]:[]),...meta.archiveNames].sort();if(JSON.stringify(manifest.files.map(f=>f.name).sort())!==JSON.stringify(expected))throw Error('账户审计备份清单不完整或含额外文件');return meta;
}
function restoreAccountWithAudit(directory,destination,{apply=false}={}){
 directory=path.resolve(directory);destination=path.resolve(destination);noLinks(directory);noLinks(destination);const rel=path.relative(directory,destination);if(rel===''||!rel.startsWith('..'+path.sep)&&rel!=='..')throw Error('恢复目标不能位于备份内');
 const initialDestination=entry(destination);if(initialDestination&&(!initialDestination.isDirectory()||fs.readdirSync(destination).length))throw Error('恢复目标必须为空目录');
 const meta=validateBundle(directory),parentPath=path.dirname(destination),parent=privateParent(parentPath),stageName='.authority-audit-restore-'+crypto.randomBytes(8).toString('hex');
 const stage=parent.path(stageName),logicalStage=path.join(parentPath,stageName),target=parent.path(path.basename(destination));let owned,initialHandle,directoryHandleOfStage,published=false,completed=false;
 const check=()=>{parent.check();noLinks(logicalStage);if(!owned||!sameEntry(logicalStage,owned))throw Error('账户恢复暂存目录已变化');};
 const expectedNames=[meta.accountName,...(meta.auditPresent?[meta.auditName]:[]),...(meta.archiveNames.length?[meta.auditName+'.segments']:[])].sort();
 const checkNames=dir=>{if(JSON.stringify(fs.readdirSync(dir).sort())!==JSON.stringify(expectedNames))throw Error('账户恢复成员已变化');};
 const validateRestored=dir=>{
  const account=path.join(dir,meta.accountName),snapshot=createPaperApplicationService({file:account,readOnly:true}).read(),evidence=createRejectionAudit(account+'.audit.json').storageFiles();
  if(evidence.total!==meta.total||evidence.head!==meta.head)throw Error('恢复后的审计链与备份锚点不符');return {snapshot,evidence};
 };
 try{
  parent.check();fs.mkdirSync(stage,{mode:0o700});initialHandle=directoryHandle(stage,logicalStage);
  // The inner atomic restore legitimately replaces the initial empty inode.
  // Only its verified publication receipt may establish our new ownership;
  // a later lstat alone could instead adopt a foreign replacement directory.
  const restored=recovery.restore(directory,logicalStage,{apply:true}),actual=entry(stage),receipt=restored.publicationIdentity;
  if(!receipt||!actual||!actual.isDirectory()||receipt.dev!==actual.dev||receipt.ino!==actual.ino)throw Error('账户恢复暂存目录已变化或缺少发布身份');
  owned=actual;check();directoryHandleOfStage=directoryHandle(stage,logicalStage);
  if(directoryHandleOfStage.owned.dev!==owned.dev||directoryHandleOfStage.owned.ino!==owned.ino)throw Error('账户恢复暂存目录已变化');
  if(meta.archiveNames.length){
   check();const archiveDir=directoryHandleOfStage.path(meta.auditName+'.segments');fs.mkdirSync(archiveDir,{mode:0o700});
   for(const name of meta.archiveNames){check();fs.renameSync(directoryHandleOfStage.path(name),path.join(archiveDir,name));}syncDirectory(archiveDir);
  }
  check();fs.unlinkSync(directoryHandleOfStage.path(META));check();checkNames(logicalStage);const {snapshot,evidence}=validateRestored(logicalStage);check();directoryHandleOfStage.sync();
  if(apply){
   parent.check();noLinks(destination);
   if(initialDestination){if(!sameEntry(target,initialDestination)||fs.readdirSync(target).length)throw Error('恢复目标已变化，必须为原空目录');fs.rmdirSync(target);}else if(entry(target))throw Error('恢复目标已变化');
   check();fs.renameSync(stage,target);published=true;parent.check();if(!sameEntry(destination,owned))throw Error('账户恢复发布目录已变化');
   checkNames(destination);const final=validateRestored(destination);if(final.snapshot.fingerprint!==snapshot.fingerprint)throw Error('账户恢复发布内容已变化');
   syncDirectory(directoryHandleOfStage.fd===undefined?destination:directoryHandleOfStage.fd);parent.sync();parent.check();if(!sameEntry(destination,owned))throw Error('账户恢复发布目录已变化');checkNames(destination);completed=true;
  }
  return {verified:true,restored:apply,auditEvents:evidence.total,accountRevision:snapshot.revision};
 }finally{
  // Hold the removed initial inode until cleanup finishes. Otherwise its inode
  // number could be immediately reused by a foreign replacement and match a
  // stale lstat. Without a retained descriptor, leave an uncertain empty stage.
  const cleanupOwned=owned||(initialHandle?.fd!==undefined?initialHandle.owned:null);
  if(cleanupOwned&&(!published||!completed))try{parent.retained();const ownPath=published?target:stage;if(sameEntry(ownPath,cleanupOwned)){fs.rmSync(ownPath,{recursive:true,force:true});parent.sync();}}catch{}
  if(directoryHandleOfStage)directoryHandleOfStage.close();if(initialHandle)initialHandle.close();parent.close();
 }
}
module.exports={backupAccountWithAudit,restoreAccountWithAudit};
