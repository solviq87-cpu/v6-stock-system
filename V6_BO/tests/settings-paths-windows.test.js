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
