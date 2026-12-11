'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const recovery=require('../scripts/disaster-recovery');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
const {backupAccountWithAudit,restoreAccountWithAudit}=require('../src/core/authority-audit-backup');
const META='V6_AUTHORITY_AUDIT_BUNDLE.json';
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-authority-meta-read-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,'account.json'),backup=path.join(root,'backup');
 createPaperApplicationService({file}).initialize(100000);
 backupAccountWithAudit(file,backup);
 return {root,file,backup,metadata:path.join(backup,META),target:path.join(root,'restored')};
}
test('authority metadata growth after verification is rejected before rereading or starting restoration',t=>{
 const f=fixture(t),verify=recovery.verify,restore=recovery.restore,read=fs.readSync,readFile=fs.readFileSync;
 const initial=fs.statSync(f.metadata),identity=initial.dev+':'+initial.ino;
 let armed=false,metadataBytesRead=0,restoreCalls=0;
 t.mock.method(recovery,'verify',directory=>{
  const manifest=verify(directory);
  if(!armed){fs.appendFileSync(f.metadata,' '.repeat(1048577-initial.size));armed=true;}
  return manifest;
 });
 t.mock.method(fs,'readSync',function(fd,...args){
  const n=read.call(this,fd,...args),stat=fs.fstatSync(fd);
  if(armed&&stat.dev+':'+stat.ino===identity)metadataBytesRead+=n;
  return n;
 });
 t.mock.method(fs,'readFileSync',function(file,...args){
  const bytes=readFile.call(this,file,...args);
  if(armed&&file===f.metadata)metadataBytesRead+=Buffer.byteLength(bytes);
  return bytes;
 });
 t.mock.method(recovery,'restore',function(...args){restoreCalls++;return restore.apply(this,args);});
 assert.throws(()=>restoreAccountWithAudit(f.backup,f.target));
 t.diagnostic(JSON.stringify({initialBytes:initial.size,changedBytes:fs.statSync(f.metadata).size,metadataBytesRead,restoreCalls}));
 assert.equal(armed,true);assert.equal(metadataBytesRead,0);assert.equal(restoreCalls,0);
 assert.equal(fs.existsSync(f.target),false);
});
test('authority metadata pathname replacement during its reread cannot enter restoration',t=>{
 const f=fixture(t),verify=recovery.verify,restore=recovery.restore,read=fs.readSync,readFile=fs.readFileSync;
 const initial=fs.statSync(f.metadata),identity=initial.dev+':'+initial.ino,raw=fs.readFileSync(f.metadata);
 let armed=false,replaced=false,restoreCalls=0;
 const replace=()=>{replaced=true;fs.renameSync(f.metadata,f.metadata+'.retained');fs.writeFileSync(f.metadata,raw,{mode:0o600});};
 t.mock.method(recovery,'verify',directory=>{const manifest=verify(directory);armed=true;return manifest;});
 t.mock.method(fs,'readSync',function(fd,...args){
  const n=read.call(this,fd,...args),stat=fs.fstatSync(fd);
  if(armed&&!replaced&&n>0&&stat.dev+':'+stat.ino===identity){
   replace();
  }
  return n;
 });
 t.mock.method(fs,'readFileSync',function(file,...args){
  const bytes=readFile.call(this,file,...args);
  if(armed&&!replaced&&file===f.metadata)replace();
  return bytes;
 });
 t.mock.method(recovery,'restore',function(...args){restoreCalls++;return restore.apply(this,args);});
 assert.throws(()=>restoreAccountWithAudit(f.backup,f.target));
 t.diagnostic(JSON.stringify({replaced,restoreCalls}));
 assert.equal(replaced,true);assert.equal(restoreCalls,0);assert.equal(fs.existsSync(f.target),false);
 assert.deepEqual(fs.readFileSync(f.metadata),raw);
});
test('unchanged authority metadata preserves the original archive format and manifest byte budget',t=>{
 const f=fixture(t),expanded=path.join(f.root,'expanded-backup');
 const originalAccount=createPaperApplicationService({file:f.file,readOnly:true}).read();
 // The original archive manifest permits metadata beyond the producer's
 // usual small output. Retain that reader compatibility; do not add a new cap.
 const raw=fs.readFileSync(f.metadata),padded=Buffer.concat([raw,Buffer.alloc(1048577-raw.length,0x20)]);
 fs.writeFileSync(f.metadata,padded);fs.writeFileSync(path.join(f.root,META),padded);
 recovery.backup([f.file,path.join(f.root,META)],expanded);
 const before=fs.readFileSync(path.join(expanded,META));
 assert.equal(restoreAccountWithAudit(expanded,f.target).restored,false);
 assert.equal(fs.existsSync(f.target),false);
 assert.equal(restoreAccountWithAudit(expanded,f.target,{apply:true}).restored,true);
 assert.deepEqual(createPaperApplicationService({file:path.join(f.target,'account.json'),readOnly:true}).read(),originalAccount);
 assert.deepEqual(fs.readFileSync(path.join(expanded,META)),before);
});
