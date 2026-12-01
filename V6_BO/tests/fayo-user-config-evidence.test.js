'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {openUserConfigStore}=require('../src/server/user-config-store');
function fixture(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-config-evidence-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return {dir,file:path.join(dir,'config.json'),legacy:path.join(dir,'legacy.json')};}
test('dangling initialization marker never permits a stale settings import',t=>{
 const f=fixture(t);fs.writeFileSync(f.legacy,'{"favoriteWorkspaces":["home"]}');
 fs.symlinkSync(path.join(f.dir,'missing'),f.file+'.guard');
 assert.throws(()=>openUserConfigStore(f.file,f.legacy),/无法核验/);
 assert.equal(fs.existsSync(f.file),false);
});
test('invalid UTF-8 or explicit null revision cannot become an authoritative config',t=>{
 const f=fixture(t);fs.writeFileSync(f.file,Buffer.concat([Buffer.from('{"x":"'),Buffer.from([255]),Buffer.from('"}')]));
 assert.throws(()=>openUserConfigStore(f.file,f.file),/无法核验/);
 fs.writeFileSync(f.file,'{"userSettingsRevision":null}');
 assert.throws(()=>openUserConfigStore(f.file,f.file),/无法核验/);
});
test('durable JSON canonicalization and revision exhaustion preserve the exact settings authority',t=>{
 const f=fixture(t),store=openUserConfigStore(f.file,f.file);
 assert.equal(store.persist({favoriteWorkspaces:['home'],optional:undefined},0),1);
 assert.equal(store.verify(),1);assert.equal(store.readVerifiedField('optional').value,undefined);
 assert.deepEqual(openUserConfigStore(f.file,f.file).initial,{favoriteWorkspaces:['home'],userSettingsRevision:1});
 fs.writeFileSync(f.file,JSON.stringify({userSettingsRevision:Number.MAX_SAFE_INTEGER-1,unchanged:true}));
 const edge=openUserConfigStore(f.file,f.file),before=fs.readFileSync(f.file);
 assert.throws(()=>edge.persist({unchanged:false},Number.MAX_SAFE_INTEGER-1),e=>e.code==='CONFIG_REVISION_EXHAUSTED');
 assert.deepEqual(fs.readFileSync(f.file),before);
});

test('concurrent initialization marker created after the legacy read prevents stale import',t=>{
 const f=fixture(t);fs.writeFileSync(f.legacy,'{"favoriteWorkspaces":["home"]}');
 const ino=fs.statSync(f.legacy,{bigint:true}).ino,read=fs.readSync;let raced=false;
 t.mock.method(fs,'readSync',(fd,...args)=>{const n=read(fd,...args);if(n>0&&!raced&&fs.fstatSync(fd,{bigint:true}).ino===ino){raced=true;fs.writeFileSync(f.file+'.guard','',{mode:0o600});}return n;});
 assert.throws(()=>openUserConfigStore(f.file,f.legacy),/无法核验/);assert.equal(raced,true);assert.equal(fs.existsSync(f.file),false);
});

test('opening an existing legacy authority seals it before any settings write and refuses later default fallback',t=>{
 const f=fixture(t),old={feishuPrivateOverride:true,feishuSecWebhook:'synthetic-old-authority',favoriteWorkspaces:['research']};
 fs.writeFileSync(f.file,JSON.stringify(old),{mode:0o600});
 fs.writeFileSync(f.legacy,JSON.stringify({favoriteWorkspaces:['home']}),{mode:0o600});
 const original=fs.readFileSync(f.file),store=openUserConfigStore(f.file,f.legacy);
 assert.equal(store.verify(),0);assert.deepEqual(store.initial,old);
 assert.equal(fs.statSync(f.file+'.guard').mode&0o777,0o600);
 assert.deepEqual(fs.readFileSync(f.file),original,'migration must not rewrite valid settings');
 fs.unlinkSync(f.file);
 assert.throws(()=>openUserConfigStore(f.file,f.legacy),{code:'CONFIG_UNAVAILABLE'});
 assert.throws(()=>store.persist(old,0),{code:'CONFIG_UNAVAILABLE'});
 assert.equal(fs.existsSync(f.file),false);
});
test('loss or invalid replacement of an established config guard blocks writes and startup',t=>{
 const f=fixture(t),store=openUserConfigStore(f.file,f.file);
 store.persist({favoriteWorkspaces:['research']},0);const original=fs.readFileSync(f.file);
 fs.unlinkSync(f.file+'.guard');
 assert.throws(()=>store.persist({favoriteWorkspaces:['home']},1),{code:'CONFIG_UNAVAILABLE'});
 assert.equal(fs.existsSync(f.file+'.guard'),false,'lock must not recreate a lost guard during a live write');
 fs.symlinkSync(f.legacy,f.file+'.guard');
 assert.throws(()=>openUserConfigStore(f.file,f.file),{code:'CONFIG_UNAVAILABLE'});
 assert.deepEqual(fs.readFileSync(f.file),original);
});
test('a sealed read-only copy remains readable without changing the original settings',t=>{
 const f=fixture(t);fs.writeFileSync(f.file,'{"favoriteWorkspaces":["research"]}',{mode:0o600});
 const first=openUserConfigStore(f.file,f.file);assert.equal(first.verify(),0);
 fs.chmodSync(f.file,0o400);fs.chmodSync(f.file+'.guard',0o400);
 const again=openUserConfigStore(f.file,f.file);
 assert.equal(again.verify(),0);assert.equal(again.writable(),false);
 assert.deepEqual(again.initial.favoriteWorkspaces,['research']);
});

test('live store rejects an identical copied replacement volume; restoring original directory allows verified readback',t=>{
 const f=fixture(t),volume=path.join(f.dir,'volume'),old=path.join(f.dir,'original-volume');
 fs.mkdirSync(volume,{mode:0o700});const file=path.join(volume,'config.json');
 const store=openUserConfigStore(file,file);
 store.persist({favoriteWorkspaces:['research']},0);
 const before=fs.readFileSync(file);
 fs.renameSync(volume,old);fs.cpSync(old,volume,{recursive:true});
 assert.deepEqual(fs.readFileSync(file),before);
 assert.throws(()=>store.verify(),{code:'CONFIG_UNAVAILABLE'});
 assert.throws(()=>store.persist({favoriteWorkspaces:['home']},1),{code:'CONFIG_UNAVAILABLE'});
 assert.deepEqual(fs.readFileSync(file),before);
 assert.deepEqual(fs.readFileSync(path.join(old,'config.json')),before);
 fs.rmSync(volume,{recursive:true});fs.renameSync(old,volume);
 assert.equal(store.verify(),1);
});
test('a replaced ordinary guard with identical bytes is not the original live lock',t=>{
 const f=fixture(t),store=openUserConfigStore(f.file,f.file);
 store.persist({favoriteWorkspaces:['home']},0);const before=fs.readFileSync(f.file);
 fs.renameSync(f.file+'.guard',f.file+'.old-guard');
 fs.writeFileSync(f.file+'.guard','',{mode:0o600});
 assert.throws(()=>store.readVerifiedField('favoriteWorkspaces'),{code:'CONFIG_UNAVAILABLE'});
 assert.throws(()=>store.persist({favoriteWorkspaces:['research']},1),{code:'CONFIG_UNAVAILABLE'});
 assert.deepEqual(fs.readFileSync(f.file),before);
});
test('guard disappearing between live verification and flock is never recreated by the lock',t=>{
 const f=fixture(t),store=openUserConfigStore(f.file,f.file);
 store.persist({favoriteWorkspaces:['home']},0);const before=fs.readFileSync(f.file),open=fs.openSync;
 let raced=false;
 t.mock.method(fs,'openSync',(name,flags,...args)=>{
  if(!raced&&name===f.file+'.guard'&&typeof flags==='number'&&(flags&fs.constants.O_RDWR)){
   raced=true;fs.renameSync(f.file+'.guard',f.file+'.old-guard');
  }
  return open(name,flags,...args);
 });
 assert.throws(()=>store.persist({favoriteWorkspaces:['research']},1),{code:'CONFIG_UNAVAILABLE'});
 assert.equal(raced,true);assert.equal(fs.existsSync(f.file+'.guard'),false);
 assert.deepEqual(fs.readFileSync(f.file),before);
});
test('a competing initialization marker appearing while an empty store is live blocks its first write',t=>{
 const f=fixture(t),store=openUserConfigStore(f.file,f.file);
 fs.writeFileSync(f.file+'.guard','',{mode:0o600});
 assert.throws(()=>store.persist({favoriteWorkspaces:['home']},0),{code:'CONFIG_UNAVAILABLE'});
 assert.equal(fs.existsSync(f.file),false);
});
