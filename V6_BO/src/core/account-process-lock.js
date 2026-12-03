'use strict';
const fs=require('node:fs'),{spawnSync}=require('node:child_process');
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
function oldLockExists(file){
 try{fs.lstatSync(file+'.lock');return true;}
 catch(error){if(error.code==='ENOENT')return false;throw error;}
}
function withAccountLock(file,operation,options){
 if(oldLockExists(file))throw Error('账户正在处理其他请求或存在旧锁，需离线核验');
 const fd=acquireAccountGuard(file,undefined,options);
 try{
  if(oldLockExists(file))throw Error('账户正在处理其他请求或存在旧锁，需离线核验');
  return operation();
 }finally{fs.closeSync(fd);}
}
module.exports={withAccountLock,acquireAccountGuard};
