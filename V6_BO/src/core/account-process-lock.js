'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
/** Stable Linux kernel guard shared by the original account and transaction writers.
 * The parent retains the open file description after flock exits. Never unlink the guard. */
function acquireAccountGuard(file,message='账户正在处理其他请求',{expectedGuardIdentity,waitForReaders=false}={}){
 // Existing settings authorities opt in to opening the exact guard, without
 // O_CREAT. Other original account/transaction callers retain their behavior.
 const flags=(expectedGuardIdentity===undefined?fs.constants.O_CREAT:0)|fs.constants.O_RDWR|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0);
 const fd=fs.openSync(file+'.guard',flags,0o600);
 try{
  if(!fs.fstatSync(fd).isFile())throw Error('账户锁路径无效');
  const verifyGuard=()=>{
   if(expectedGuardIdentity===undefined)return;
   const opened=fs.fstatSync(fd,{bigint:true}),current=fs.lstatSync(file+'.guard',{bigint:true});
   const identity=s=>s.dev+':'+s.ino;
   if(!opened.isFile()||!current.isFile()||identity(opened)!==expectedGuardIdentity||identity(current)!==expectedGuardIdentity)
    throw Error('原设置锁身份发生变化');
  };
  verifyGuard();
  // Research journals may briefly share this guard with concurrent observation readers.
  const lockArgs=waitForReaders===true?['-w','0.15','3']:['-n','3'];
  const result=spawnSync('flock',lockArgs,{stdio:['ignore','ignore','ignore',fd],timeout:5000});
  if(result.error)throw Error('账户锁需要可用的系统util-linux flock工具');
  // 锁分类放在独立属性，保留各调用方已有的业务错误码和提示契约。
  if(result.status===1)throw Object.assign(Error(message),{lockCode:'ACCOUNT_BUSY'});
  if(result.status!==0)throw Object.assign(Error('账户锁无法确认，请核验系统锁工具'),{lockCode:'ACCOUNT_LOCK_FAILED'});
  verifyGuard();
  return fd;
 }catch(error){fs.closeSync(fd);throw error;}
}
/** Legacy `.lock` residue self-healing (batch 40).
 * Before the kernel guard, writers left a `<file>.lock` marker; a crash left it
 * behind and every later write failed closed forever. Recovery is allowed only
 * when ALL of these hold: the caller already holds the `.guard` flock (no live
 * new-protocol writer), the marker is an ordinary file (never a symlink), its
 * identity is unchanged across two inspections, and either its recorded pid no
 * longer exists on this host or it is empty and older than 24h (an empty marker
 * carries no owner evidence, so age is the only safe signal; 24h is far beyond
 * any single write). A recoverable marker is never deleted: it is atomically
 * renamed to `<file>.lock.stale-<UTC>-<ino>` and one audit line is appended to
 * `<file>.lock.recovery.log`, so a mistaken recovery stays inspectable and
 * manually reversible. Anything else keeps the original fail-closed error. */
const EMPTY_LOCK_STALE_MS=24*60*60*1000;
const OLD_LOCK_MAX_BYTES=4096;
const oldLockError=()=>Error('账户正在处理其他请求或存在旧锁，需离线核验');
const lockIdentity=s=>[s.dev,s.ino,s.mode,s.nlink,s.size,s.mtimeNs,s.ctimeNs].join(':');
function isLockRecoveryArtifact(baseName,name){
 // Single source of truth for the artifact names strict-directory stores must
 // tolerate after a recovery (see cloud-records/research-workspace/equity).
 if(typeof baseName!=='string'||typeof name!=='string')return false;
 if(name===baseName+'.lock.recovery.log')return true;
 const prefix=baseName+'.lock.stale-';
 return name.startsWith(prefix)&&/^\d{8}T\d{6}\.\d{3}Z-\d+$/.test(name.slice(prefix.length));
}
function readOldLockBytes(lockPath,stat){
 const fd=fs.openSync(lockPath,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0));
 try{
  if(lockIdentity(fs.fstatSync(fd,{bigint:true}))!==lockIdentity(stat))return null;
  const size=Number(stat.size),buffer=Buffer.alloc(size+1);let n=0,read;
  while(n<buffer.length&&(read=fs.readSync(fd,buffer,n,buffer.length-n,n))>0)n+=read;
  if(n!==size||lockIdentity(fs.fstatSync(fd,{bigint:true}))!==lockIdentity(stat))return null;
  return buffer.subarray(0,n);
 }finally{fs.closeSync(fd);}
}
function inspectOldLock(file){
 const lockPath=file+'.lock';
 let stat;
 try{stat=fs.lstatSync(lockPath,{bigint:true});}
 catch(error){if(error.code==='ENOENT')return null;throw error;}
 const info={lockPath,stat,identity:lockIdentity(stat),recoverable:false,reason:'unverified',pid:null};
 if(stat.isSymbolicLink()||!stat.isFile()){info.reason='not-regular-file';return info;}
 if(stat.size===0n){
  // Identity double-check also covers the empty case before any rename.
  let again;try{again=fs.lstatSync(lockPath,{bigint:true});}catch{return info;}
  if(lockIdentity(again)!==info.identity){info.reason='identity-changed';return info;}
  if(Date.now()-Number(stat.mtimeMs)>EMPTY_LOCK_STALE_MS){info.recoverable=true;info.reason='empty-stale';}
  else info.reason='empty-fresh';
  return info;
 }
 if(stat.size>BigInt(OLD_LOCK_MAX_BYTES)){info.reason='oversize';return info;}
 let raw;
 try{raw=readOldLockBytes(lockPath,stat);}catch{info.reason='unreadable';return info;}
 if(!raw){info.reason='identity-changed';return info;}
 let again;try{again=fs.lstatSync(lockPath,{bigint:true});}catch{info.reason='identity-changed';return info;}
 if(lockIdentity(again)!==info.identity){info.reason='identity-changed';return info;}
 let owner;
 try{owner=JSON.parse(raw.toString('utf8'));}catch{info.reason='unparseable';return info;}
 if(!owner||Array.isArray(owner)||!Number.isSafeInteger(owner.pid)||owner.pid<=0){info.reason='unparseable';return info;}
 info.pid=owner.pid;
 // A pid is only meaningful on the host that wrote it; a foreign-host marker
 // (or our own live pid) is never recovered automatically.
 if(owner.host!==undefined&&owner.host!==os.hostname()){info.reason='foreign-host';return info;}
 if(owner.pid===process.pid){info.reason='pid-live';return info;}
 try{process.kill(owner.pid,0);info.reason='pid-live';}
 catch(error){
  if(error.code==='ESRCH'){info.recoverable=true;info.reason='pid-dead';}
  else info.reason=error.code==='EPERM'?'pid-live':'pid-unverified';
 }
 return info;
}
function recoverOldLock(file,info){
 // Caller holds the guard. Re-verify identity immediately before the rename so
 // a marker swapped in after inspection is never quarantined in its place.
 let current;
 try{current=fs.lstatSync(info.lockPath,{bigint:true});}catch{throw oldLockError();}
 if(current.isSymbolicLink()||!current.isFile()||lockIdentity(current)!==info.identity)throw oldLockError();
 const recoveredAt=new Date(),stamp=recoveredAt.toISOString().replace(/[-:]/g,'');
 const quarantine=file+'.lock.stale-'+stamp+'-'+info.stat.ino;
 try{fs.lstatSync(quarantine);throw oldLockError();}
 catch(error){if(error.code!=='ENOENT')throw error;}
 fs.renameSync(info.lockPath,quarantine);
 const moved=fs.lstatSync(quarantine,{bigint:true});
 if(moved.dev!==info.stat.dev||moved.ino!==info.stat.ino)throw oldLockError();
 const record=JSON.stringify({recoveredAt:recoveredAt.toISOString(),lock:path.basename(info.lockPath),
  quarantine:path.basename(quarantine),dev:String(info.stat.dev),ino:String(info.stat.ino),
  size:Number(info.stat.size),mtime:new Date(Number(info.stat.mtimeMs)).toISOString(),
  reason:info.reason,pid:info.pid})+'\n';
 // If the audit append cannot be proven (e.g. a planted symlink), fail closed
 // for this call; the quarantine rename already left inspectable evidence.
 let fd;
 try{
  fd=fs.openSync(file+'.lock.recovery.log',
   fs.constants.O_CREAT|fs.constants.O_APPEND|fs.constants.O_WRONLY|
    (fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0),0o600);
  if(!fs.fstatSync(fd).isFile())throw oldLockError();
  fs.writeSync(fd,record);fs.fsyncSync(fd);
 }catch{throw oldLockError();}
 finally{if(fd!==undefined)fs.closeSync(fd);}
 // Best-effort directory durability for the rename + audit pair; the guard
 // still serializes writers if the filesystem cannot fsync a directory.
 try{const dir=fs.openSync(path.dirname(path.resolve(file)),'r');try{fs.fsyncSync(dir);}finally{fs.closeSync(dir);}}catch{}
}
function withAccountLock(file,operation,options){
 const recovery=!(options&&options.oldLockRecovery===false);
 if(!recovery){
  // High-sensitivity callers may keep the exact pre-batch-40 behavior.
  if(inspectOldLock(file))throw oldLockError();
  const fd=acquireAccountGuard(file,undefined,options);
  try{
   if(inspectOldLock(file))throw oldLockError();
   return operation();
  }finally{fs.closeSync(fd);}
 }
 // Fast path: a clearly unrecoverable marker fails with the original error
 // before the guard is touched. A possibly recoverable one is judged again
 // authoritatively inside the guard, so this pre-check cannot authorize a
 // recovery by itself and a busy guard still reports ACCOUNT_BUSY.
 const pre=inspectOldLock(file);
 if(pre&&!pre.recoverable)throw oldLockError();
 const fd=acquireAccountGuard(file,undefined,options);
 try{
  const info=inspectOldLock(file);
  if(info){
   if(!info.recoverable)throw oldLockError();
   recoverOldLock(file,info);
  }
  return operation();
 }finally{fs.closeSync(fd);}
}
module.exports={withAccountLock,acquireAccountGuard,isLockRecoveryArtifact};
