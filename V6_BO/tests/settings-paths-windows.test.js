'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {writePrivateSettings}=require('../src/server/settings-paths');

test('Windows unsupported directory sync keeps mandatory file verification and real rollback faults',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-windows-settings-')),file=path.join(root,'stats.json');
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.writeFileSync(file,'{"version":1}');
 const descriptor=Object.getOwnPropertyDescriptor(process,'platform');
 Object.defineProperty(process,'platform',{...descriptor,value:'win32'});
 t.after(()=>Object.defineProperty(process,'platform',descriptor));
 const sync=fs.fsyncSync;let directorySyncs=0,fileSyncs=0;
 t.mock.method(fs,'fsyncSync',fd=>{
  if(fs.fstatSync(fd).isDirectory()){
   directorySyncs++;throw Object.assign(Error('unsupported Windows directory sync'),{code:'EPERM'});
  }
  fileSyncs++;return sync(fd);
 });
 writePrivateSettings(file,'{"version":2}');
 assert.equal(fs.readFileSync(file,'utf8'),'{"version":2}');
 assert.equal(directorySyncs,1);assert.equal(fileSyncs,1);
 t.mock.restoreAll();
 let failOnce=true;const verifiedSync=fs.fsyncSync;
 t.mock.method(fs,'fsyncSync',fd=>{
  if(fs.fstatSync(fd).isDirectory()){
   if(failOnce){failOnce=false;throw Object.assign(Error('isolated directory failure'),{code:'EIO'});}
   return; // permit the simulated rollback acknowledgement only
  }
  return verifiedSync(fd);
 });
 assert.throws(()=>writePrivateSettings(file,'{"version":3}'),/isolated directory failure/);
 assert.equal(failOnce,false);assert.equal(fs.readFileSync(file,'utf8'),'{"version":2}');
});

test('rollback does not alias the authority, verifies the full original and cleans a failed copy',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-independent-backup-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'config.json'), bytes=Buffer.alloc(300000,49);
 fs.writeFileSync(file,bytes,{mode:0o600});
 const backup=()=>path.join(dir,fs.readdirSync(dir).find(x=>x.endsWith('.bak')));
 let checked=false;
 writePrivateSettings(file,'{}',{beforeRename(){
  const last=backup();
  assert.equal(fs.statSync(file).nlink,1);
  assert.equal(fs.statSync(last).nlink,1);
  assert.notEqual(fs.statSync(last).ino,fs.statSync(file).ino);
  assert.equal(fs.statSync(last).mode&0o077,0);
  assert.deepEqual(fs.readFileSync(last),bytes);checked=true;
 }});
 assert.ok(checked);
 const io=Object.create(fs);
 io.fdatasyncSync=fd=>{fs.ftruncateSync(fd,1);fs.fdatasyncSync(fd);};
 assert.throws(()=>writePrivateSettings(file,'{"new":1}',{io}));
 assert.deepEqual(fs.readdirSync(dir),['config.json']);
 assert.equal(fs.readFileSync(file,'utf8'),'{}');
});
