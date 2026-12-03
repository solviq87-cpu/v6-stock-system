'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const recovery=require('../scripts/disaster-recovery');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
const {createRejectionAudit}=require('../src/core/rejection-audit');
const {backupAccountWithAudit,restoreAccountWithAudit}=require('../src/core/authority-audit-backup');
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-authority-output-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,'account.json'),app=createPaperApplicationService({file});app.initialize(100000);
 const audit=createRejectionAudit(file+'.audit.json');audit.append({at:Date.now(),symbol:'600000',side:'buy',reasonCodes:['ISOLATED_REJECTION'],note:'not a real account'});audit.rotate();
 return {root,file,backup:path.join(root,'backup')};
}
test('AUD-P1-002 authority restore cannot delete a foreign directory replacing its completed inner stage',t=>{
 const f=fixture(t);backupAccountWithAudit(f.file,f.backup);
 const original=recovery.restore;let foreign;
 recovery.restore=function(directory,stage,options){
  const result=original.call(this,directory,stage,options);
  const kept=stage+'.retained';fs.renameSync(stage,kept);fs.mkdirSync(stage);foreign=path.join(stage,'foreign.txt');fs.writeFileSync(foreign,'must survive stage replacement');
  return result;
 };
 t.after(()=>{recovery.restore=original;});
 assert.throws(()=>restoreAccountWithAudit(f.backup,path.join(f.root,'restored'),{apply:true}));
 assert.equal(fs.readFileSync(foreign,'utf8'),'must survive stage replacement');
 assert.equal(fs.existsSync(path.join(f.root,'restored')),false);
});
test('AUD-P1-002 authority backup cannot delete a foreign metadata directory after lower-layer failure',t=>{
 const f=fixture(t),original=recovery.backup;let foreign;
 recovery.backup=function(files){
  const metadata=files.find(file=>path.basename(file)==='V6_AUTHORITY_AUDIT_BUNDLE.json'),temp=path.dirname(metadata);
  fs.renameSync(temp,temp+'.retained');fs.mkdirSync(temp);foreign=path.join(temp,'foreign.txt');fs.writeFileSync(foreign,'must survive failed backup');
  throw Error('isolated lower-layer backup failure');
 };
 t.after(()=>{recovery.backup=original;});
 assert.throws(()=>backupAccountWithAudit(f.file,f.backup),/isolated lower-layer backup failure/);
 assert.equal(fs.readFileSync(foreign,'utf8'),'must survive failed backup');assert.equal(fs.existsSync(f.backup),false);
});
test('AUD-P1-002 late authority publication cannot follow a replaced parent into a foreign directory',{skip:process.platform!=='linux'},t=>{
 const f=fixture(t);backupAccountWithAudit(f.file,f.backup);
 const parent=path.join(f.root,'output'),other=path.join(f.root,'foreign');fs.mkdirSync(parent);fs.mkdirSync(other);
 const target=path.join(parent,'restored'),original=fs.renameSync;let attacked=false,foreign;
 fs.renameSync=function(from,to){
  if(!attacked&&path.basename(String(to))==='restored'&&path.basename(String(from)).startsWith('.authority-audit-restore-')){
   attacked=true;original(parent,parent+'.retained');fs.symlinkSync(other,parent);
   const fakeStage=path.join(other,path.basename(String(from)));fs.mkdirSync(fakeStage);foreign=path.join(fakeStage,'foreign.txt');fs.writeFileSync(foreign,'must not move into a published authority');
  }
  return original.apply(this,arguments);
 };
 t.after(()=>{fs.renameSync=original;});
 assert.throws(()=>restoreAccountWithAudit(f.backup,target,{apply:true}),/变化|symlink|符号链接/);
 assert.equal(attacked,true);assert.equal(fs.readFileSync(foreign,'utf8'),'must not move into a published authority');
 assert.equal(fs.existsSync(path.join(other,'restored')),false,'foreign payload cannot be published as a verified account');
});
test('authority restoration fails closed when an inner restore has no verified publication identity',t=>{
 const f=fixture(t);backupAccountWithAudit(f.file,f.backup);const original=recovery.restore;
 recovery.restore=function(){const result=original.apply(this,arguments);delete result.publicationIdentity;return result;};
 t.after(()=>{recovery.restore=original;});
 const target=path.join(f.root,'restored');assert.throws(()=>restoreAccountWithAudit(f.backup,target,{apply:true}),/发布身份/);assert.equal(fs.existsSync(target),false);
});
test('ordinary authority backup/preview/restore remains compatible when directory descriptors are unavailable',t=>{
 const f=fixture(t),open=fs.openSync,before=createPaperApplicationService({file:f.file,readOnly:true}).read();
 t.mock.method(fs,'openSync',(file,...args)=>{
  if(typeof file==='string'){let directory=false;try{directory=fs.statSync(file).isDirectory();}catch(error){if(error.code!=='ENOENT')throw error;}if(directory)throw Object.assign(Error('portable directory descriptor unavailable'),{code:'EISDIR'});}
  return open(file,...args);
 });
 try{
  backupAccountWithAudit(f.file,f.backup);const target=path.join(f.root,'restored');
  assert.equal(restoreAccountWithAudit(f.backup,target).restored,false);assert.equal(fs.existsSync(target),false);
  assert.equal(restoreAccountWithAudit(f.backup,target,{apply:true}).restored,true);
  assert.deepEqual(createPaperApplicationService({file:path.join(target,'account.json'),readOnly:true}).read(),before);
 }finally{t.mock.restoreAll();}
});
