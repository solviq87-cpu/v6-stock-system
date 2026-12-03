'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const recovery=require('../scripts/disaster-recovery');
function fixture(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-restore-identity-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));const source=path.join(root,'original.json'),backup=path.join(root,'backup'),target=path.join(root,'restored');fs.writeFileSync(source,'{"isolated":true}\n');recovery.backup([source],backup);return {root,source,backup,target};}
test('an applied restore returns the identity of the verified published directory; preview cannot claim it',t=>{
 const f=fixture(t),preview=recovery.restore(f.backup,f.target);assert.equal(preview.restored,false);assert.equal(Object.hasOwn(preview,'publicationIdentity'),false);assert.equal(fs.existsSync(f.target),false);
 const receipt=recovery.restore(f.backup,f.target,{apply:true}),stat=fs.lstatSync(f.target);
 assert.deepEqual(receipt.publicationIdentity,{dev:stat.dev,ino:stat.ino});assert.deepEqual(fs.readFileSync(path.join(f.target,'original.json')),fs.readFileSync(f.source));
});
test('a failed integrity verification cannot return a successful publication identity',t=>{
 const f=fixture(t);fs.appendFileSync(path.join(f.backup,'original.json'),'damaged');let receipt;
 assert.throws(()=>{receipt=recovery.restore(f.backup,f.target,{apply:true});},/integrity/);
 assert.equal(receipt,undefined);assert.equal(fs.existsSync(f.target),false);
});
test('a directory replaced during the last publication sync is rejected before any success receipt',t=>{
 const f=fixture(t),sync=fs.fsyncSync,parentStat=fs.statSync(f.root);let attacked=false,receipt;
 t.mock.method(fs,'fsyncSync',fd=>{
  const stat=fs.fstatSync(fd);
  if(!attacked&&stat.dev===parentStat.dev&&stat.ino===parentStat.ino&&fs.existsSync(f.target)){
   attacked=true;fs.renameSync(f.target,f.target+'.retained');fs.mkdirSync(f.target);fs.writeFileSync(path.join(f.target,'foreign.txt'),'unowned output survives');
  }
  return sync(fd);
 });
 try{assert.throws(()=>{receipt=recovery.restore(f.backup,f.target,{apply:true});},/publication changed/);}
 finally{t.mock.restoreAll();}
 assert.equal(attacked,true);assert.equal(receipt,undefined);assert.equal(fs.readFileSync(path.join(f.target,'foreign.txt'),'utf8'),'unowned output survives');
});
