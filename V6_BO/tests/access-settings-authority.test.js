'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {loadAccessSettings} = require('../src/server/access-settings');
const {writePrivateSettings} = require('../src/server/settings-paths');

function fixture(t) {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-access-authority-'));
  t.after(() => fs.rmSync(app, {recursive:true, force:true}));
  const volume = path.join(app, 'volume');
  fs.mkdirSync(volume, {mode:0o700});
  const file = path.join(volume, 'access.json'), legacy = path.join(app, 'access.json');
  const stale = {salt:'fixture-salt', hash:'fixture-old-hash', gen:1, devices:{old:{role:'edit'}}, revoked:{}};
  const latest = {salt:'fixture-salt', hash:'fixture-new-hash', gen:2, devices:{}, revoked:{old:1}};
  return {app, volume, file, legacy, stale, latest};
}

test('a missing established private authority never reimports revoked devices from the code directory', t => {
  const x = fixture(t);
  fs.writeFileSync(x.legacy, JSON.stringify(x.stale));
  assert.deepEqual(loadAccessSettings(x.file, x.app), x.stale);
  writePrivateSettings(x.file, JSON.stringify(x.latest));
  assert.deepEqual(loadAccessSettings(x.file, x.app), x.latest);
  fs.unlinkSync(x.file);
  assert.throws(() => loadAccessSettings(x.file, x.app), /认证.*(缺失|核验|恢复)/);
  assert.equal(fs.existsSync(x.file), false);
  assert.deepEqual(JSON.parse(fs.readFileSync(x.legacy, 'utf8')), x.stale);
});

test('first initialization with no password or prior settings remains empty until the original writer saves', t => {
  const x = fixture(t);
  assert.equal(loadAccessSettings(x.file, x.app), null);
  assert.equal(loadAccessSettings(x.file, x.app), null);
  assert.equal(fs.existsSync(x.file + '.guard'), false);
  writePrivateSettings(x.file, JSON.stringify(x.latest));
  assert.deepEqual(loadAccessSettings(x.file, x.app), x.latest);
  fs.unlinkSync(x.file);
  assert.throws(() => loadAccessSettings(x.file, x.app), /认证.*(缺失|核验|恢复)/);
});

test('an already marked authority remains readable by a replica with no write access', t => {
  const x = fixture(t), open = fs.openSync;
  writePrivateSettings(x.file, JSON.stringify(x.latest));
  t.mock.method(fs, 'openSync', (file, flags, ...args) => {
    if (String(file).startsWith(x.volume) && typeof flags === 'number' &&
        (flags & (fs.constants.O_RDWR | fs.constants.O_WRONLY | fs.constants.O_CREAT))) {
      throw Object.assign(Error('isolated read-only volume'), {code:'EROFS'});
    }
    return open(file, flags, ...args);
  });
  assert.deepEqual(loadAccessSettings(x.file, x.app), x.latest);
});

test('an existing local authority gains a durable marker on upgrade and cannot silently initialize after loss', t => {
  const x = fixture(t);
  fs.writeFileSync(x.legacy, JSON.stringify(x.latest), {mode:0o600});
  assert.deepEqual(loadAccessSettings(x.legacy, x.app), x.latest);
  assert.equal(fs.statSync(x.legacy + '.guard').isFile(), true);
  assert.equal(fs.statSync(x.legacy + '.guard').mode & 0o077, 0);
  fs.unlinkSync(x.legacy);
  assert.throws(() => loadAccessSettings(x.legacy, x.app), /认证.*(缺失|核验|恢复)/);
});

test('a dangling marker cannot be treated as a new empty installation or revive a legacy account', t => {
  const x = fixture(t);
  fs.writeFileSync(x.legacy, JSON.stringify(x.stale));
  fs.symlinkSync(path.join(x.volume, 'missing'), x.file + '.guard');
  assert.throws(() => loadAccessSettings(x.file, x.app), /认证.*(缺失|核验|恢复)/);
  assert.equal(fs.existsSync(x.file), false);
});

test('authentication reads refuse symlinks without copying or changing the target authority', t => {
  const x = fixture(t);
  fs.writeFileSync(x.legacy, JSON.stringify(x.stale));
  fs.symlinkSync(x.legacy, x.file);
  assert.throws(() => loadAccessSettings(x.file, x.app), /无法读取私有认证配置/);
  assert.deepEqual(JSON.parse(fs.readFileSync(x.legacy, 'utf8')), x.stale);
});

test('a failed migration keeps the initialization marker and cannot retry by restoring an older account', t => {
  const x = fixture(t), rename = fs.renameSync;
  fs.writeFileSync(x.legacy, JSON.stringify(x.stale));
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (to === x.file) throw Object.assign(Error('isolated access write fault'), {code:'EIO'});
    return rename(from, to);
  });
  assert.throws(() => loadAccessSettings(x.file, x.app), /write fault/);
  t.mock.restoreAll();
  fs.writeFileSync(x.legacy, JSON.stringify(x.latest));
  assert.throws(() => loadAccessSettings(x.file, x.app), /认证.*(缺失|核验|恢复)/);
  assert.equal(fs.existsSync(x.file), false);
});

test('a marker sync fault prevents access publication while ordinary snapshot saves keep their original behavior', t => {
  const x = fixture(t), sync = fs.fsyncSync;
  let faulted = false;
  t.mock.method(fs, 'fsyncSync', fd => {
    if (fs.fstatSync(fd).isFile() && fs.fstatSync(fd).size === 0) {
      faulted = true;
      throw Object.assign(Error('isolated access marker sync fault'), {code:'EIO'});
    }
    return sync(fd);
  });
  assert.throws(() => writePrivateSettings(x.file, JSON.stringify(x.latest)), /marker sync fault/);
  assert.equal(faulted, true);
  assert.equal(fs.existsSync(x.file), false);
  const snapshot = path.join(x.volume, 'stocks_snapshot.json');
  writePrivateSettings(snapshot, JSON.stringify({dataDate:'2026-11-27', rows:[]}));
  assert.equal(fs.existsSync(snapshot + '.guard'), false);
  assert.equal(JSON.parse(fs.readFileSync(snapshot)).dataDate, '2026-11-27');
});

test('private access authority refuses invalid UTF-8 and a changed descriptor receipt',t=>{
 const x=fixture(t);const raw=Buffer.from(JSON.stringify(x.latest));
 const damaged=Buffer.concat([Buffer.from('{"salt":"'),Buffer.from([255]),Buffer.from('","hash":"fixture","devices":{}}')]);
 fs.writeFileSync(x.file,damaged);
 assert.throws(()=>loadAccessSettings(x.file,x.app),/无法读取私有认证配置/);
 fs.writeFileSync(x.file,raw);const ino=fs.statSync(x.file,{bigint:true}).ino,read=fs.readSync;let swapped=false;
 t.mock.method(fs,'readSync',(fd,...args)=>{
  const count=read(fd,...args);
  if(count>0&&!swapped&&fs.fstatSync(fd,{bigint:true}).ino===ino){
   swapped=true;fs.writeFileSync(x.file+'.new',raw);fs.renameSync(x.file+'.new',x.file);
  }return count;
 });
 assert.throws(()=>loadAccessSettings(x.file,x.app),/无法读取私有认证配置/);
 assert.equal(swapped,true);t.mock.restoreAll();
 assert.deepEqual(loadAccessSettings(x.file,x.app),x.latest);
});
test('authority size gate refuses an oversized write before initialization or replacing an existing file',t=>{
 const x=fixture(t),{MAX_AUTHORITY_SETTINGS_BYTES}=require('../src/server/settings-paths');
 const excessive=' '.repeat(MAX_AUTHORITY_SETTINGS_BYTES+1);
 assert.throws(()=>writePrivateSettings(x.file,excessive),/超限/);
 assert.equal(fs.existsSync(x.file+'.guard'),false);
 writePrivateSettings(x.file,JSON.stringify(x.latest));const before=fs.readFileSync(x.file);
 assert.throws(()=>writePrivateSettings(x.file,excessive),/超限/);
 assert.deepEqual(fs.readFileSync(x.file),before);
});

test('retired records cannot supersede the owner on load and legacy evidence stays byte-identical', t=>{
  const x=fixture(t),owner={fp:'same-device',role:'edit',ts:1};
  const original={...x.latest,view:{devices:{retired:{role:'view'}}},devices:{
    owner,unknown:{fp:'same-device',ts:100},retired:{fp:'same-device',role:'view',ts:200}
  }};
  const bytes=JSON.stringify(original);
  fs.writeFileSync(x.file,bytes,{mode:0o600});
  assert.deepEqual(loadAccessSettings(x.file,x.app),{...x.latest,devices:{owner}});
  assert.equal(fs.readFileSync(x.file,'utf8'),bytes);
  for(const malformed of [{role:'view'},{devices:[]},{revoked:'broken'}]){
    fs.writeFileSync(x.file,JSON.stringify({...x.latest,...malformed}));
    assert.throws(()=>loadAccessSettings(x.file,x.app),/私有认证配置无效/);
  }
});

test('only one fresh owner can publish, and an obsolete writer cannot restore a revoked device', t=>{
  const x=fixture(t), {openAccessStore}=require('../src/server/access-settings');
  const first=openAccessStore(x.file,x.app);
  const other=openAccessStore(x.file,x.app);
  first.writePrivateSettings(x.file,JSON.stringify(x.stale));
  assert.throws(()=>other.writePrivateSettings(x.file,JSON.stringify(x.latest)));
  const stale=openAccessStore(x.file,x.app);
  first.writePrivateSettings(x.file,JSON.stringify(x.latest));
  assert.throws(()=>stale.writePrivateSettings(x.file,JSON.stringify(x.stale)));
  assert.deepEqual(loadAccessSettings(x.file,x.app),x.latest);
});

test('owner writes reject a busy guard, allow a clean retry and reject a replaced guard', t=>{
  const x=fixture(t), {openAccessStore}=require('../src/server/access-settings');
  const {acquireAccountGuard}=require('../src/core/account-process-lock');
  writePrivateSettings(x.file,JSON.stringify(x.stale));
  const current=openAccessStore(x.file,x.app);
  const publish=()=>current.writePrivateSettings(x.file,JSON.stringify(x.latest));
  const held=acquireAccountGuard(x.file);
  try {
    assert.throws(publish,{lockCode:'ACCOUNT_BUSY'});
    assert.deepEqual(loadAccessSettings(x.file,x.app),x.stale);
  }finally{fs.closeSync(held);}
  publish();
  fs.renameSync(x.file+'.guard',x.file+'.guard.saved');
  fs.writeFileSync(x.file+'.guard','',{mode:0o600});
  assert.throws(()=>current.writePrivateSettings(x.file,JSON.stringify(x.stale)));
  assert.deepEqual(loadAccessSettings(x.file,x.app),x.latest);
});

test('owner writer detects a volume update during staging and never publishes its stale copy', t=>{
  const x=fixture(t), {openAccessStore}=require('../src/server/access-settings');
  writePrivateSettings(x.file,JSON.stringify(x.stale));
  const current=openAccessStore(x.file,x.app);
  const link=fs.linkSync;
  let changed=false;
  // Exercise the identical concurrent publish at either backup boundary.
  const sync=fs.fdatasyncSync;
  t.mock.method(fs,'fdatasyncSync',fd=>{sync(fd);replace(x.file);});
  t.mock.method(fs,'linkSync',function(from,to){link(from,to);replace(from);});
  function replace(from){
    if (from!==x.file || changed) return;
    changed=true;
    fs.writeFileSync(x.file+'.incoming',JSON.stringify(x.latest),{mode:0o600});
    fs.renameSync(x.file+'.incoming',x.file);
  }
  assert.throws(()=>current.writePrivateSettings(x.file,JSON.stringify(x.stale)));
  assert.equal(changed,true);
  assert.deepEqual(fs.readdirSync(x.volume).sort(),['access.json','access.json.guard']);
  assert.deepEqual(loadAccessSettings(x.file,x.app),x.latest);
});

test('a missing lock utility or existing legacy lock cannot mark a clean owner volume initialized', t=>{
  const x=fixture(t), {openAccessStore}=require('../src/server/access-settings');
  const current=openAccessStore(x.file,x.app);
  const first=()=>current.writePrivateSettings(x.file,JSON.stringify(x.latest));
  const prior=process.env.PATH;
  try {
    process.env.PATH=x.volume;
    assert.throws(first,/flock/);
  } finally {
    if (prior===undefined) delete process.env.PATH;
    else process.env.PATH=prior;
  }
  assert.deepEqual(fs.readdirSync(x.volume),[]);
  assert.equal(loadAccessSettings(x.file,x.app),null);
  fs.writeFileSync(x.file+'.lock','busy',{mode:0o600});
  assert.throws(first,/旧锁/);
  assert.deepEqual(fs.readdirSync(x.volume),['access.json.lock']);
  assert.equal(fs.readFileSync(x.file+'.lock','utf8'),'busy');
  fs.unlinkSync(x.file+'.lock');
  first();
  assert.deepEqual(fs.readdirSync(x.volume).sort(),['access.json','access.json.guard']);
  assert.deepEqual(loadAccessSettings(x.file,x.app),x.latest);
});
