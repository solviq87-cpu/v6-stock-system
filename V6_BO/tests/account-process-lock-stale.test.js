'use strict';
// Batch 40 #1: legacy `.lock` residue self-healing. Recovery requires the
// guard flock plus an ordinary file with stable identity and either a dead
// recorded pid or an empty marker older than 24h; it quarantines by rename
// and appends an audit line, never deletes. Everything else fails closed
// with the original error.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {withAccountLock,acquireAccountGuard,isLockRecoveryArtifact}=require('../src/core/account-process-lock');
const ORIGINAL=/账户正在处理其他请求或存在旧锁，需离线核验/;
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-old-lock-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return {dir,file:path.join(dir,'book'),lock:path.join(dir,'book.lock')};
}
function age(file,hours){const when=new Date(Date.now()-hours*60*60*1000);fs.utimesSync(file,when,when);}
function deadPid(){
 // Deterministic dead pid: above the kernel pid_max a pid can never be
 // assigned, so it cannot be recycled into a live process between fixture
 // setup and the lock inspection (the spawn-and-exit pid could, under CI
 // concurrency). Verify ESRCH here so a platform where this construction
 // does not hold fails loudly instead of flaking.
 try{
  const pidMax=Number(fs.readFileSync('/proc/sys/kernel/pid_max','utf8').trim());
  if(Number.isSafeInteger(pidMax)&&pidMax>0&&pidMax+100000<2**31){
   const pid=pidMax+100000;
   assert.throws(()=>process.kill(pid,0),error=>error.code==='ESRCH');
   return pid;
  }
 }catch(error){if(error instanceof assert.AssertionError)throw error;}
 // Fallback (no /proc): spawn-and-exit, but only accept a pid already
 // proven ESRCH, retrying if it was instantly recycled.
 for(let attempt=0;attempt<20;attempt++){
  const child=spawnSync(process.execPath,['-e','process.stdout.write(String(process.pid))'],{encoding:'utf8',timeout:3000});
  assert.equal(child.status,0);const pid=Number(child.stdout);
  assert.ok(Number.isSafeInteger(pid)&&pid>0&&pid!==process.pid);
  try{process.kill(pid,0);}catch(error){if(error.code==='ESRCH')return pid;throw error;}
 }
 assert.fail('could not construct a verified dead pid');
}
function artifacts(dir){return fs.readdirSync(dir).filter(name=>isLockRecoveryArtifact('book',name)).sort();}
test('empty legacy lock older than 24h is quarantined with audit and the operation runs',t=>{
 const x=fixture(t);fs.writeFileSync(x.lock,'');age(x.lock,48);
 const ino=fs.statSync(x.lock,{bigint:true}).ino;
 assert.equal(withAccountLock(x.file,()=>'ran'),'ran');
 assert.equal(fs.existsSync(x.lock),false);
 const names=artifacts(x.dir);assert.equal(names.length,2);
 const quarantine=names.find(name=>name.includes('.stale-'));
 assert.ok(quarantine.endsWith('-'+ino));
 assert.equal(fs.statSync(path.join(x.dir,quarantine)).size,0);
 const audit=fs.readFileSync(path.join(x.dir,'book.lock.recovery.log'),'utf8').trim().split('\n');
 assert.equal(audit.length,1);
 const record=JSON.parse(audit[0]);
 assert.equal(record.reason,'empty-stale');assert.equal(record.pid,null);
 assert.equal(record.quarantine,quarantine);assert.equal(record.ino,String(ino));
 // A later write is an ordinary guarded write; no second recovery is recorded.
 assert.equal(withAccountLock(x.file,()=>'again'),'again');
 assert.equal(fs.readFileSync(path.join(x.dir,'book.lock.recovery.log'),'utf8').trim().split('\n').length,1);
});
test('legacy lock with a dead recorded pid is quarantined with audit',t=>{
 const x=fixture(t),pid=deadPid();
 fs.writeFileSync(x.lock,JSON.stringify({pid,createdAt:new Date().toISOString(),protocol:'kernel-guard-v1'}));
 assert.equal(withAccountLock(x.file,()=>'ran'),'ran');
 assert.equal(fs.existsSync(x.lock),false);
 const record=JSON.parse(fs.readFileSync(path.join(x.dir,'book.lock.recovery.log'),'utf8').trim());
 assert.equal(record.reason,'pid-dead');assert.equal(record.pid,pid);
 const quarantine=artifacts(x.dir).find(name=>name.includes('.stale-'));
 assert.equal(JSON.parse(fs.readFileSync(path.join(x.dir,quarantine),'utf8')).pid,pid);
});
test('live pid, fresh empty, unparseable and symlink legacy locks are never recovered',t=>{
 const x=fixture(t);
 fs.writeFileSync(x.lock,JSON.stringify({pid:process.pid}));
 assert.throws(()=>withAccountLock(x.file,()=>'ran'),ORIGINAL);
 assert.equal(JSON.parse(fs.readFileSync(x.lock,'utf8')).pid,process.pid);
 // The unrecoverable fast path keeps the original precedence: no guard created.
 assert.equal(fs.existsSync(x.file+'.guard'),false);
 fs.writeFileSync(x.lock,'');
 assert.throws(()=>withAccountLock(x.file,()=>'ran'),ORIGINAL);
 fs.writeFileSync(x.lock,'broken');age(x.lock,72);
 assert.throws(()=>withAccountLock(x.file,()=>'ran'),ORIGINAL);
 assert.equal(fs.readFileSync(x.lock,'utf8'),'broken');
 fs.unlinkSync(x.lock);
 const target=path.join(x.dir,'unrelated');fs.writeFileSync(target,'');age(target,72);
 fs.symlinkSync(target,x.lock);
 assert.throws(()=>withAccountLock(x.file,()=>'ran'),ORIGINAL);
 assert.equal(fs.lstatSync(x.lock).isSymbolicLink(),true);
 assert.deepEqual(artifacts(x.dir),[]);
});
test('identity change during inspection is not recovered and the replacement stays',t=>{
 const x=fixture(t),original=fs.readSync;
 const replacement=JSON.stringify({pid:process.pid});
 fs.writeFileSync(x.lock,JSON.stringify({pid:deadPid()}));
 const ino=fs.statSync(x.lock,{bigint:true}).ino;let changed=false;
 fs.readSync=function(fd,...args){
  const n=original.call(this,fd,...args);
  if(n>0&&!changed&&fs.fstatSync(fd,{bigint:true}).ino===ino){
   changed=true;fs.unlinkSync(x.lock);fs.writeFileSync(x.lock,replacement);
  }
  return n;
 };
 try{assert.throws(()=>withAccountLock(x.file,()=>'ran'),ORIGINAL);}
 finally{fs.readSync=original;}
 assert.equal(changed,true);
 assert.equal(fs.readFileSync(x.lock,'utf8'),replacement);
 assert.deepEqual(artifacts(x.dir),[]);
});
test('no legacy lock keeps the ordinary guarded path; busy guard keeps ACCOUNT_BUSY',t=>{
 const x=fixture(t);
 assert.equal(withAccountLock(x.file,()=>17),17);
 assert.equal(fs.existsSync(x.file+'.guard'),true);
 assert.deepEqual(artifacts(x.dir),[]);
 const fd=acquireAccountGuard(x.file);
 try{
  assert.throws(()=>withAccountLock(x.file,()=>'ran'),error=>error.lockCode==='ACCOUNT_BUSY');
  // Even a recoverable stale marker waits for the guard; it is not touched
  // while another writer holds it.
  fs.writeFileSync(x.lock,'');age(x.lock,48);
  assert.throws(()=>withAccountLock(x.file,()=>'ran'),error=>error.lockCode==='ACCOUNT_BUSY');
  assert.equal(fs.existsSync(x.lock),true);
 }finally{fs.closeSync(fd);}
 assert.equal(withAccountLock(x.file,()=>'ran'),'ran');
 assert.equal(fs.existsSync(x.lock),false);
});
test('oldLockRecovery:false keeps the exact pre-recovery behavior',t=>{
 const x=fixture(t);fs.writeFileSync(x.lock,'');age(x.lock,48);
 assert.throws(()=>withAccountLock(x.file,()=>'ran',{oldLockRecovery:false}),ORIGINAL);
 assert.equal(fs.existsSync(x.lock),true);
 assert.deepEqual(artifacts(x.dir),[]);
});
test('recovery artifact names are recognized only for their own lock base',()=>{
 assert.equal(isLockRecoveryArtifact('records','records.lock.recovery.log'),true);
 assert.equal(isLockRecoveryArtifact('records','records.lock.stale-20261215T035700.123Z-1093'),true);
 assert.equal(isLockRecoveryArtifact('records','workspace.lock.recovery.log'),false);
 assert.equal(isLockRecoveryArtifact('records','records.lock.stale-yesterday'),false);
 assert.equal(isLockRecoveryArtifact('records','records.lock'),false);
 assert.equal(isLockRecoveryArtifact('records','000001.json'),false);
});
test('strict-directory workspace store keeps working after a stale-lock recovery',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-old-lock-ws-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const root=path.join(dir,'private');fs.mkdirSync(root,{mode:0o700});
 const lock=path.join(root,'workspace.lock');fs.writeFileSync(lock,'');age(lock,48);
 const S=require('../src/core/research-workspace-store'),now=Date.now()-1000;
 const event=S.appendEvent(root,'diagnostic',{asOf:now},{requestId:'stale_lock_0001',now});
 assert.equal(event.sequence,1);
 assert.equal(S.readEvents(root).length,1);
 assert.equal(fs.existsSync(lock),false);
 assert.ok(fs.readdirSync(root).some(name=>isLockRecoveryArtifact('workspace',name)));
});

test('a FIFO recovery audit cannot hang the guarded writer or run its operation',t=>{
 const x=fixture(t);fs.writeFileSync(x.lock,'');age(x.lock,48);
 const log=x.file+'.lock.recovery.log';
 const fifo=spawnSync('mkfifo',[log],{encoding:'utf8'});assert.equal(fifo.status,0);
 const operationMarker=path.join(x.dir,'operation-ran');
 const child=spawnSync(process.execPath,['-e',`
 const {withAccountLock}=require(process.argv[1]);
 try {withAccountLock(process.argv[2],()=>require('node:fs').writeFileSync(process.argv[3],'ran'));process.exitCode=3;}
 catch(e){if(!/账户正在处理其他请求或存在旧锁/.test(e.message))process.exitCode=4;}
 `,require.resolve('../src/core/account-process-lock'),x.file,operationMarker],{encoding:'utf8',timeout:2000});
 assert.equal(child.error,undefined,'FIFO must fail promptly, not time out');
 assert.equal(child.status,0);assert.equal(fs.existsSync(operationMarker),false);
 assert.equal(fs.lstatSync(log).isFIFO(),true);
 assert.equal(artifacts(x.dir).filter(n=>n.includes('.stale-')).length,1);
});
