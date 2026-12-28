'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawn,spawnSync}=require('node:child_process');
const {once}=require('node:events');
const {openAccessStore}=require('../src/server/access-settings');
const {acquireAccountGuard}=require('../src/core/account-process-lock');
const {treeManifest}=require('../deploy/windows-host/safe-updater');
const settings=require.resolve('../src/server/access-settings');
function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'first-owner-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'access.json');
  const text=JSON.stringify({salt:'fixture',hash:'owner',devices:{}});
  return {dir,file,text,guard:file+'.guard'};
}

test('first owner remains backup eligible after SIGKILL immediately following publication',t=>{
  const {dir,file,text,guard}=fixture(t);
  const killed=spawnSync(process.execPath,['-e',`
    const fs=require('node:fs');
    const [settings,file,dir,text]=process.argv.slice(1);
    const store=require(settings).openAccessStore(file,dir);
    const rename=fs.renameSync;
    fs.renameSync=(a,b)=>{
      rename(a,b);
      if (b===file) process.kill(process.pid,'SIGKILL');
    };
    store.writePrivateSettings(file,text);
  `,settings,file,dir,text],{timeout:10000});
  assert.equal(killed.signal,'SIGKILL');
  assert.equal(fs.readFileSync(file,'utf8'),text);
  const reopened=openAccessStore(file,dir);
  assert.deepEqual(reopened.initial,JSON.parse(text));
  reopened.writePrivateSettings(file,text);
  assert.equal(fs.statSync(guard).nlink,1);
  assert.deepEqual(treeManifest(dir).map(x=>x.path),['access.json','access.json.guard']);
  const alias=path.join(dir,'unrelated.guard');
  fs.linkSync(guard,alias);
  assert.throws(()=>treeManifest(dir),{code:'unsafe-backup-entry'});
  assert.equal(fs.statSync(alias).ino,fs.statSync(guard).ino);
});

test('two writers open an empty store together and only one publishes', {timeout:15000}, async t=>{
  const {dir,file,guard}=fixture(t);
  const children=['A','B'].map(name=>spawn(process.execPath,['-e',`
    const [settings,file,dir,name]=process.argv.slice(1);
    const store=require(settings).openAccessStore(file,dir);
    if(store.initial)process.exit(3);
    process.stdout.write('ready');
    process.stdin.once('data',()=>{
      try{store.writePrivateSettings(file,JSON.stringify({salt:'fixture',hash:name,devices:{}}));}
      catch(e){process.exitCode=2;}
    });
  `,settings,file,dir,name],{stdio:['pipe','pipe','pipe']}));
  t.after(()=>{for(const child of children)if(child.exitCode===null&&!child.signalCode)child.kill();});
  const results=children.map(child=>once(child,'exit'));
  await Promise.all(children.map(child=>once(child.stdout,'data')));
  for(const child of children)child.stdin.end('begin');
  const codes=(await Promise.all(results)).map(([code])=>code);
  assert.deepEqual([...codes].sort(),[0,2]);
  assert.equal(openAccessStore(file,dir).initial.hash,['A','B'][codes.indexOf(0)]);
  assert.equal(fs.statSync(guard).nlink,1);
  assert.deepEqual(fs.readdirSync(dir).sort(),['access.json','access.json.guard']);
});

test('failed first publish keeps its guard and the same writer can retry under the lock',t=>{
  const {dir,file,text,guard}=fixture(t);
  const writer=openAccessStore(file,dir);
  const rename=fs.renameSync;
  let fail=true;
  t.mock.method(fs,'renameSync',(from,to)=>{
    if(to===file){
      assert.throws(()=>acquireAccountGuard(file),{lockCode:'ACCOUNT_BUSY'});
      if(fail){fail=false;throw Error('fixture I/O failure');}
    }
    return rename(from,to);
  });
  assert.throws(()=>writer.writePrivateSettings(file,text),/fixture I\/O failure/);
  const inode=fs.statSync(guard).ino;
  assert.deepEqual(fs.readdirSync(dir),['access.json.guard']);
  assert.throws(()=>openAccessStore(file,dir),/认证配置缺失/);
  writer.writePrivateSettings(file,text);
  assert.equal(fs.statSync(guard).ino,inode);
  assert.equal(fs.statSync(guard).nlink,1);
  assert.deepEqual(openAccessStore(file,dir).initial,JSON.parse(text));
});

test('a replacement at the temporary pathname is never removed',t=>{
  const {dir,file,text,guard}=fixture(t);
  const link=fs.linkSync;
  let replacement;
  t.mock.method(fs,'linkSync',(a,b)=>{
    link(a,b);
    if(b===guard){
      replacement=a;
      fs.unlinkSync(a);
      fs.writeFileSync(a,'foreign',{flag:'wx',mode:0o600});
    }
  });
  openAccessStore(file,dir).writePrivateSettings(file,text);
  assert.equal(fs.readFileSync(replacement,'utf8'),'foreign');
  assert.notEqual(fs.statSync(replacement).ino,fs.statSync(guard).ino);
  assert.deepEqual(openAccessStore(file,dir).initial,JSON.parse(text));
});

test('existing setup-looking guard links and historical backups remain untouched',t=>{
  const {dir,file,text,guard}=fixture(t);
  openAccessStore(file,dir).writePrivateSettings(file,text);
  const prior=file+'.init-'+require('node:crypto').randomUUID()+'.guard';
  fs.linkSync(guard,prior);
  const archive=path.join(dir,'.access.json.historical.bak');
  fs.writeFileSync(archive,'historical',{mode:0o600});
  const before=fs.statSync(guard).ino;
  const restored=openAccessStore(file,dir);
  assert.deepEqual(restored.initial,JSON.parse(text));
  restored.writePrivateSettings(file,text);
  assert.equal(fs.statSync(guard).ino,before);
  assert.equal(fs.statSync(prior).ino,before);
  assert.equal(fs.statSync(prior).nlink,2);
  assert.equal(fs.readFileSync(archive,'utf8'),'historical');
  assert.throws(()=>treeManifest(dir),{code:'unsafe-backup-entry'});
});

test('transient cleanup failure retries only the current alias after first publication',t=>{
  const {dir,file,text,guard}=fixture(t);
  const unlink=fs.unlinkSync;
  let attempts=0;
  t.mock.method(fs,'unlinkSync',p=>{
    if(p.startsWith(file+'.init-') && p.endsWith('.guard') && ++attempts===1) throw Error('busy');
    return unlink(p);
  });
  openAccessStore(file,dir).writePrivateSettings(file,text);
  assert.equal(attempts,2);
  assert.equal(fs.statSync(guard).nlink,1);
  assert.deepEqual(openAccessStore(file,dir).initial,JSON.parse(text));
});
