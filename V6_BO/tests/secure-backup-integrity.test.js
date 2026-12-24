'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {backup, verify} = require('../scripts/disaster-recovery');
const {encrypt, decrypt, verifyEncrypted} = require('../scripts/secure-backup');
const password = 'synthetic-fixture-password-only';
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v6-secure-integrity-'));
  const input = path.join(dir, 'state.json'), saved = path.join(dir, 'backup');
  fs.writeFileSync(input, 'original', {mode:0o600});
  backup([input], saved);
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  return {dir, input, saved, encrypted:path.join(dir, 'backup.enc')};
}

test('encryption binds its actual bytes to the original verified manifest', t => {
  const x = fixture(t), readdir = fs.readdirSync;
  let substituted = false, result, failure;
  t.mock.method(fs, 'readdirSync', function(dir, ...args) {
    const names = readdir.call(fs, dir, ...args);
    if (dir === x.saved && !substituted) {
      // In the original implementation this is the last verification step,
      // immediately before encrypt() opens the source again without checking.
      fs.writeFileSync(path.join(x.saved, 'state.json'), 'replaced');
      substituted = true;
    }
    return names;
  });
  try { result = encrypt(x.saved, x.encrypted, password); }
  catch (error) { failure = error; }
  finally { t.mock.restoreAll(); }
  t.diagnostic(JSON.stringify({substituted, claimedSuccess:result?.encrypted === true,
    artifactPublished:fs.existsSync(x.encrypted)}));
  assert.equal(substituted, true);
  assert.ok(failure, 'changed source bytes must be rejected before publishing an encrypted backup');
  assert.equal(fs.existsSync(x.encrypted), false);
  assert.equal(fs.readFileSync(x.input, 'utf8'), 'original');
});

test('encryption rejects a symlinked output ancestor before writing', t => {
  const x = fixture(t), real = path.join(x.dir, 'real'), alias = path.join(x.dir, 'alias');
  fs.mkdirSync(real, {mode:0o700}); fs.symlinkSync(real, alias);
  assert.throws(() => encrypt(x.saved, path.join(alias, 'backup.enc'), password));
  assert.deepEqual(fs.readdirSync(real), []);
});

test('decryption rejects a symlinked output ancestor before creating directories', t => {
  const x = fixture(t); encrypt(x.saved, x.encrypted, password);
  const real = path.join(x.dir, 'real'), alias = path.join(x.dir, 'alias');
  fs.mkdirSync(real, {mode:0o700}); fs.symlinkSync(real, alias);
  assert.throws(() => decrypt(x.encrypted, path.join(alias, 'new-parent', 'restored'), password));
  assert.deepEqual(fs.readdirSync(real), []);
});

test('a destination appearing during decryption cannot be replaced, even when empty', t => {
  const x = fixture(t); encrypt(x.saved, x.encrypted, password);
  const dest = path.join(x.dir, 'restored'), mkdir = fs.mkdirSync;
  let inode = null, result, failure;
  t.mock.method(fs, 'mkdirSync', function(dir, ...args) {
    const made = mkdir.call(fs, dir, ...args);
    if (dir === x.dir && inode === null) {
      mkdir.call(fs, dest, {mode:0o700}); inode = fs.lstatSync(dest).ino;
    }
    return made;
  });
  try { result = decrypt(x.encrypted, dest, password); }
  catch (error) { failure = error; }
  finally { t.mock.restoreAll(); }
  t.diagnostic(JSON.stringify({raceInjected:inode !== null, claimedSuccess:result?.restored === true,
    destinationReplaced:fs.lstatSync(dest).ino !== inode}));
  assert.notEqual(inode, null);
  assert.ok(failure, 'an independently created restore destination must remain untouched');
  assert.equal(fs.lstatSync(dest).ino, inode);
  assert.deepEqual(fs.readdirSync(dest), []);
});

test('an encrypted output appearing after the absence check is never overwritten', t => {
  const x = fixture(t), mkdir = fs.mkdirSync;
  let injected = false, failure;
  t.mock.method(fs, 'mkdirSync', function(dir, ...args) {
    const made = mkdir.call(fs, dir, ...args);
    if (dir === x.dir && !injected) { fs.writeFileSync(x.encrypted, 'other-backup'); injected = true; }
    return made;
  });
  try { encrypt(x.saved, x.encrypted, password); } catch (error) { failure = error; }
  finally { t.mock.restoreAll(); }
  assert.equal(injected, true);
  assert.ok(failure);
  assert.equal(fs.readFileSync(x.encrypted, 'utf8'), 'other-backup');
});

test('the encrypted wrapper budget is checked before reading oversized source contents', t => {
  const x = fixture(t), file = path.join(x.saved, 'state.json');
  const manifest = JSON.parse(fs.readFileSync(path.join(x.saved, 'manifest.json')));
  const size = 49 * 1024 * 1024;
  fs.truncateSync(file, size);
  manifest.files[0] = {name:'state.json', size, sha256:'0'.repeat(64)};
  fs.writeFileSync(path.join(x.saved, 'manifest.json'), JSON.stringify(manifest));
  const open = fs.openSync; let sourceOpened = false;
  t.mock.method(fs, 'openSync', function(target, ...args) {
    if (target === file) sourceOpened = true;
    return open.call(fs, target, ...args);
  });
  try { assert.throws(() => encrypt(x.saved, x.encrypted, password)); }
  finally { t.mock.restoreAll(); }
  assert.equal(sourceOpened, false, 'the 64 MiB payload budget must be checked before allocating or reading source data');
  assert.equal(fs.existsSync(x.encrypted), false);
});

test('normal encrypted format remains compatible and restored files retain private permissions', t => {
  const x = fixture(t), restored = path.join(x.dir, 'private-parent', 'restored');
  assert.equal(encrypt(x.saved, x.encrypted, password).encrypted, true);
  assert.equal(fs.statSync(x.encrypted).mode & 0o777, 0o600);
  assert.equal(decrypt(x.encrypted, restored, password).restored, true);
  assert.equal(fs.readFileSync(path.join(restored, 'state.json'), 'utf8'), 'original');
  assert.deepEqual(verify(restored), verify(x.saved));
  assert.equal(fs.statSync(restored).mode & 0o777, 0o700);
  assert.equal(fs.statSync(path.join(restored, 'state.json')).mode & 0o777, 0o600);
  assert.equal(fs.statSync(path.join(restored, 'manifest.json')).mode & 0o777, 0o600);
  assert.equal(fs.statSync(path.dirname(restored)).mode & 0o777, 0o700);
  assert.throws(() => encrypt(x.saved, x.encrypted, password));
  assert.throws(() => decrypt(x.encrypted, restored, password));
});

function authenticated(x, data, iv = crypto.randomBytes(12)) {
  const manifest = verify(x.saved);
  const raw = Buffer.from(JSON.stringify({manifest, files:[{name:'state.json', data}]}));
  const salt = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-gcm', crypto.scryptSync(password, salt, 32), iv);
  cipher.setAAD(Buffer.from('V6-BACKUP-1'));
  const ciphertext = Buffer.concat([cipher.update(raw), cipher.final()]);
  fs.writeFileSync(x.encrypted, JSON.stringify({schemaVersion:1, salt:salt.toString('base64'), iv:iv.toString('base64'),
    tag:cipher.getAuthTag().toString('base64'), ciphertext:ciphertext.toString('base64')}), {mode:0o600});
  return manifest;
}

test('old authenticated envelope and manifest remain valid inputs', t => {
  const x = fixture(t), manifest = authenticated(x, Buffer.from('original').toString('base64'));
  assert.deepEqual(verifyEncrypted(x.encrypted, password), {verified:true,files:1});
  const dest = path.join(x.dir, 'legacy-restored');
  assert.equal(decrypt(x.encrypted, dest, password).restored, true);
  assert.equal(sha(fs.readFileSync(path.join(dest, 'state.json'))), manifest.files[0].sha256);
});

test('verification retains its final directory-set check after all file reads', t => {
  const x = fixture(t), read = fs.readSync, open = fs.openSync, tracked = new Set();
  let injected = false;
  t.mock.method(fs, 'openSync', function(file, ...args) {
    const fd = open.call(fs, file, ...args);
    if (file === path.join(x.saved, 'state.json')) tracked.add(fd);
    return fd;
  });
  t.mock.method(fs, 'readSync', function(fd, ...args) {
    const count = read.call(fs, fd, ...args);
    if (tracked.has(fd) && !injected) { fs.writeFileSync(path.join(x.saved, 'unlisted.json'), 'late'); injected = true; }
    return count;
  });
  try { assert.throws(() => verify(x.saved), /unexpected backup contents/); }
  finally { t.mock.restoreAll(); }
  assert.equal(injected, true);
});

test('the actual encryption consumer retains the final complete-directory check', t => {
  const x = fixture(t), read = fs.readSync, open = fs.openSync, tracked = new Set();
  let injected = false;
  t.mock.method(fs, 'openSync', function(file, ...args) {
    const fd = open.call(fs, file, ...args);
    if (file === path.join(x.saved, 'state.json')) tracked.add(fd);
    return fd;
  });
  t.mock.method(fs, 'readSync', function(fd, ...args) {
    const count = read.call(fs, fd, ...args);
    if (tracked.has(fd) && !injected) { fs.writeFileSync(path.join(x.saved, 'unlisted.json'), 'late'); injected = true; }
    return count;
  });
  try { assert.throws(() => encrypt(x.saved, x.encrypted, password), /unexpected backup contents/); }
  finally { t.mock.restoreAll(); }
  assert.equal(injected, true);
  assert.equal(fs.existsSync(x.encrypted), false);
});

test('existing files, empty directories and dangling symlinks are never replaced', t => {
  const x = fixture(t); encrypt(x.saved, x.encrypted, password);
  for (const kind of ['file', 'directory', 'symlink']) {
    const target = path.join(x.dir, 'existing-' + kind);
    if (kind === 'file') fs.writeFileSync(target, 'unchanged');
    else if (kind === 'directory') fs.mkdirSync(target, {mode:0o700});
    else fs.symlinkSync(path.join(x.dir, 'missing-link-target'), target);
    const before = fs.lstatSync(target);
    assert.throws(() => encrypt(x.saved, target, password));
    assert.throws(() => decrypt(x.encrypted, target, password));
    assert.equal(fs.lstatSync(target).ino, before.ino);
    if (kind === 'file') assert.equal(fs.readFileSync(target, 'utf8'), 'unchanged');
    if (kind === 'directory') assert.deepEqual(fs.readdirSync(target), []);
    if (kind === 'symlink') assert.equal(fs.readlinkSync(target), path.join(x.dir, 'missing-link-target'));
  }
});

test('decryption rejects input ancestors that are symlinks', t => {
  const x = fixture(t); encrypt(x.saved, x.encrypted, password);
  const alias = path.join(x.dir, 'alias'); fs.symlinkSync(x.dir, alias);
  const dest = path.join(x.dir, 'restored');
  assert.throws(() => decrypt(path.join(alias, 'backup.enc'), dest, password));
  assert.equal(fs.existsSync(dest), false);
});

test('failed encrypted writes remove only their own temporary output', t => {
  const x = fixture(t), open = fs.openSync, write = fs.writeFileSync, targets = new Set();
  t.mock.method(fs, 'openSync', function(file, ...args) {
    const fd = open.call(fs, file, ...args);
    if (typeof file === 'string' && path.basename(file).startsWith('.backup.enc.')) targets.add(fd);
    return fd;
  });
  t.mock.method(fs, 'writeFileSync', function(fd, data, ...args) {
    if (targets.has(fd)) { write.call(fs, fd, Buffer.from(data).subarray(0, 8), ...args); throw Object.assign(Error('synthetic write failure'), {code:'EIO'}); }
    return write.call(fs, fd, data, ...args);
  });
  try { assert.throws(() => encrypt(x.saved, x.encrypted, password), /synthetic write failure/); }
  finally { t.mock.restoreAll(); }
  assert.equal(fs.existsSync(x.encrypted), false);
  assert.deepEqual(fs.readdirSync(x.dir).sort(), ['backup', 'state.json']);
  assert.equal(fs.readFileSync(x.input, 'utf8'), 'original');
});

test('failed post-publication directory sync does not leave a claimed-success encrypted backup', t => {
  const x = fixture(t), sync = fs.fsyncSync; let injected = false;
  t.mock.method(fs, 'fsyncSync', function(fd) {
    if (!injected && fs.existsSync(x.encrypted) && fs.fstatSync(fd).isDirectory()) {
      injected = true; throw Object.assign(Error('synthetic directory failure'), {code:'EIO'});
    }
    return sync.call(fs, fd);
  });
  try { assert.throws(() => encrypt(x.saved, x.encrypted, password), /synthetic directory failure/); }
  finally { t.mock.restoreAll(); }
  assert.equal(injected, true);
  assert.deepEqual(fs.readdirSync(x.dir).sort(), ['backup', 'state.json']);
});

test('partial restored data or manifest writes do not leave a valid backup or alter the encrypted source', t => {
  const x = fixture(t); encrypt(x.saved, x.encrypted, password);
  const originalHash = sha(fs.readFileSync(x.encrypted)), open = fs.openSync, write = fs.writeFileSync;
  for (const failingName of ['state.json', 'manifest.json']) {
    const dest = path.join(x.dir, 'failed-' + failingName), targets = new Set(); let injected = false;
    t.mock.method(fs, 'openSync', function(file, flags, ...args) {
      const fd = open.call(fs, file, flags, ...args);
      if (typeof file === 'string' && path.basename(file) === failingName && typeof flags === 'number' && (flags & fs.constants.O_CREAT)) targets.add(fd);
      return fd;
    });
    t.mock.method(fs, 'writeFileSync', function(fd, data, ...args) {
      if (targets.has(fd)) { injected = true; write.call(fs, fd, Buffer.from(data).subarray(0, 3), ...args); throw Object.assign(Error('synthetic restore write failure'), {code:'EIO'}); }
      return write.call(fs, fd, data, ...args);
    });
    try { assert.throws(() => decrypt(x.encrypted, dest, password), /synthetic restore write failure/); }
    finally { t.mock.restoreAll(); }
    assert.equal(injected, true);
    assert.equal(fs.existsSync(dest), false);
    assert.equal(sha(fs.readFileSync(x.encrypted)), originalHash);
  }
});

test('unsupported directory syncing retains the original compatibility policy while files stay durable', t => {
  const x = fixture(t), sync = fs.fsyncSync; let unsupported = 0, fileSyncs = 0;
  t.mock.method(fs, 'fsyncSync', function(fd) {
    if (fs.fstatSync(fd).isDirectory()) { unsupported++; throw Object.assign(Error('directory sync unavailable'), {code:'EINVAL'}); }
    fileSyncs++; return sync.call(fs, fd);
  });
  try {
    assert.equal(encrypt(x.saved, x.encrypted, password).encrypted, true);
    assert.equal(decrypt(x.encrypted, path.join(x.dir, 'restored'), password).restored, true);
  } finally { t.mock.restoreAll(); }
  assert.ok(unsupported > 0);
  assert.ok(fileSyncs >= 3);
});

test('Linux directory handles prevent encrypted writes into a parent swapped at the final open', {skip:process.platform !== 'linux'}, t => {
  const x = fixture(t), parent = path.join(x.dir, 'output'), moved = path.join(x.dir, 'original-output'),
    other = path.join(x.dir, 'other-output');
  fs.mkdirSync(parent, {mode:0o700}); fs.mkdirSync(other, {mode:0o700});
  const output = path.join(parent, 'backup.enc'), open = fs.openSync; let injected = false;
  t.mock.method(fs, 'openSync', function(file, flags, ...args) {
    if (!injected && typeof file === 'string' && path.basename(file).startsWith('.backup.enc.') && typeof flags === 'number' && (flags & fs.constants.O_CREAT)) {
      fs.renameSync(parent, moved); fs.symlinkSync(other, parent); injected = true;
    }
    return open.call(fs, file, flags, ...args);
  });
  try { assert.throws(() => encrypt(x.saved, output, password)); }
  finally { t.mock.restoreAll(); }
  assert.equal(injected, true);
  assert.deepEqual(fs.readdirSync(other), [], 'no output may be redirected into the substituted parent');
  assert.deepEqual(fs.readdirSync(moved), [], 'the retained parent handle must clean its own temporary file');
});

test('Linux directory handles keep plaintext out of a foreign target after a late parent swap', {skip:process.platform !== 'linux'}, t => {
  const x = fixture(t); encrypt(x.saved, x.encrypted, password);
  const parent = path.join(x.dir, 'output'), moved = path.join(x.dir, 'original-output'), other = path.join(x.dir, 'other-output');
  fs.mkdirSync(parent, {mode:0o700}); fs.mkdirSync(other, {mode:0o700});
  fs.mkdirSync(path.join(other, 'restored'), {mode:0o700});
  fs.writeFileSync(path.join(other, 'restored', 'sentinel'), 'untouched');
  const dest = path.join(parent, 'restored'), open = fs.openSync; let injected = false;
  t.mock.method(fs, 'openSync', function(file, flags, ...args) {
    if (!injected && typeof file === 'string' && path.basename(file) === 'state.json' && typeof flags === 'number' && (flags & fs.constants.O_CREAT)) {
      fs.renameSync(parent, moved); fs.symlinkSync(other, parent); injected = true;
    }
    return open.call(fs, file, flags, ...args);
  });
  try { assert.throws(() => decrypt(x.encrypted, dest, password)); }
  finally { t.mock.restoreAll(); }
  assert.equal(injected, true);
  assert.deepEqual(fs.readdirSync(path.join(other, 'restored')), ['sentinel']);
  assert.equal(fs.readFileSync(path.join(other, 'restored', 'sentinel'), 'utf8'), 'untouched');
  assert.deepEqual(fs.readdirSync(moved), [], 'failed output is removed through its retained parent, not the replaced path');
});

test('the portable branch retains normal backups when directory descriptors are unsupported', t => {
  const x = fixture(t), open = fs.openSync, descriptor = Object.getOwnPropertyDescriptor(process, 'platform');
  let kernelPathsUsed = 0;
  Object.defineProperty(process, 'platform', {...descriptor, value:'win32'});
  t.mock.method(fs, 'openSync', function(file, flags, ...args) {
    if (typeof file === 'string' && file.startsWith('/proc/self/fd/')) kernelPathsUsed++;
    if (typeof file === 'string' && fs.existsSync(file) && fs.lstatSync(file).isDirectory())
      throw Object.assign(Error('synthetic unsupported directory descriptor'), {code:'EPERM'});
    return open.call(fs, file, flags, ...args);
  });
  try {
    assert.equal(encrypt(x.saved, x.encrypted, password).encrypted, true);
    const dest = path.join(x.dir, 'portable-restored');
    assert.equal(decrypt(x.encrypted, dest, password).restored, true);
    assert.equal(fs.readFileSync(path.join(dest, 'state.json'), 'utf8'), 'original');
    assert.equal(kernelPathsUsed, 0);
  } finally { t.mock.restoreAll(); Object.defineProperty(process, 'platform', descriptor); }
});

test('a replaced encrypted input is rejected by the bounded descriptor read', t => {
  const x = fixture(t); encrypt(x.saved, x.encrypted, password);
  const open = fs.openSync; let injected = false;
  t.mock.method(fs, 'openSync', function(file, ...args) {
    if (file === x.encrypted && !injected) {
      fs.renameSync(x.encrypted, x.encrypted + '.saved'); fs.writeFileSync(x.encrypted, 'replacement'); injected = true;
    }
    return open.call(fs, file, ...args);
  });
  const dest = path.join(x.dir, 'restored');
  try { assert.throws(() => decrypt(x.encrypted, dest, password), /BACKUP_SOURCE_CHANGED/); }
  finally { t.mock.restoreAll(); }
  assert.equal(injected, true);
  assert.equal(fs.existsSync(dest), false);
  assert.equal(fs.readFileSync(x.encrypted, 'utf8'), 'replacement');
});

test('noncanonical encodings are rejected before any restore, even with equal bytes', t => {
  const x = fixture(t), dest = path.join(x.dir, 'blocked');
  authenticated(x,Buffer.from('original').toString('base64'),Buffer.alloc(12,255));
  const envelope = JSON.parse(fs.readFileSync(x.encrypted));
  for (const field of ['salt','iv','tag','ciphertext']) {
    const original = envelope[field];
    const modified = field === 'iv' ? original.replaceAll('/','_')
      : field === 'ciphertext' ? ' '+original : original.slice(0,-1);
    assert.deepEqual(Buffer.from(modified,'base64'), Buffer.from(original,'base64'));
    fs.writeFileSync(x.encrypted, JSON.stringify({...envelope, [field]:modified}));
    assert.throws(() => verifyEncrypted(x.encrypted, password), /编码/);
    assert.throws(() => decrypt(x.encrypted, dest, password), /编码/);
    assert.equal(fs.existsSync(dest), false);
  }
  // A v1 payload with non-zero pad bits can still have the correct SHA-256.
  const sameBytes = 'b3JpZ2luYWx=';
  assert.equal(Buffer.from(sameBytes,'base64').toString(), 'original');
  authenticated(x, sameBytes);
  assert.throws(() => verifyEncrypted(x.encrypted, password), /编码/);
  assert.throws(() => decrypt(x.encrypted, dest, password), /编码/);
  assert.equal(fs.existsSync(dest), false);
});

test('read-only encrypted verification never emits paths or plaintext, including CLI failures', t => {
  const x = fixture(t);
  encrypt(x.saved, x.encrypted, password);
  const listing = fs.readdirSync(x.dir);
  const run = (secret,...args) => require('node:child_process').spawnSync(process.execPath,
    [require.resolve('../scripts/secure-backup'),'verify',x.encrypted,...args],
    {encoding:'utf8',env:{V6_BACKUP_PASSWORD:secret}});
  const result = run(password);
  assert.equal(result.status,0);
  assert.deepEqual(JSON.parse(result.stdout),{verified:true,files:1});
  assert.equal(result.stderr,'');
  for(const failed of [run(password+'!'),run(password,path.join(x.dir,'unexpected'))]){
    assert.equal(failed.status,1);
    assert.equal(failed.stdout,'');
    assert.equal(failed.stderr.trim(),'备份操作失败：请检查口令、完整性、路径和权限');
  }
  assert.deepEqual(fs.readdirSync(x.dir),listing);
});

test('scheduled settings rotation retains verified copies on incomplete source, foreign archive or clock reversal',t=>{
 const {rotateSettings}=require('../scripts/secure-backup');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'v6-rotation-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const source=path.join(root,'runtime'),target=path.join(root,'store');
 fs.mkdirSync(source,{mode:0o700});
 for(const name of ['access','config','pushgov','pushlog'])fs.writeFileSync(path.join(source,name+'.json'),name==='pushlog'?'[]':'{}');
 const rotate=()=>rotateSettings(source,target,password,2);
 assert.equal(rotate().retained,1);
 assert.equal(rotate().retained,2);
 const list=()=>fs.readdirSync(target).filter(x=>x.endsWith('.v6backup')).sort();
 const snapshot=()=>list().map(x=>[x,sha(fs.readFileSync(path.join(target,x)))]);
 const full=snapshot();
 fs.writeFileSync(path.join(source,'config.json'),'broken');
 assert.throws(rotate);
 assert.deepEqual(snapshot(),full);
 fs.writeFileSync(path.join(source,'config.json'),'{}');
 const future=path.join(target,'fayo-settings-9999999999999-'+'a'.repeat(32)+'.v6backup');
 fs.copyFileSync(path.join(target,full[0][0]),future);
 assert.throws(rotate,/时钟/);
 fs.unlinkSync(future);
 const foreign=path.join(target,'fayo-settings-1000000000000-'+'a'.repeat(32)+'.v6backup');
 fs.copyFileSync(path.join(target,full[0][0]),foreign);
 assert.throws(rotate,/范围/);
 fs.unlinkSync(foreign);
 assert.deepEqual(snapshot(),full);
 assert.equal(rotate().removed,1);
 assert.equal(list().length,2);
 assert.equal(snapshot()[0][1],full[1][1]);
});

test('scheduled rotation and empty restore preserve the original assistant index/history binding',t=>{
 const {rotateSettings}=require('../scripts/secure-backup');
 const {restore}=require('../scripts/disaster-recovery');
 const {beginAssistantDeliveryHistory}=require('../src/server/assistant-delivery-history');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-delivery-rotation-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const source=path.join(root,'source'),dest=path.join(root,'snapshots'),target=path.join(root,'restore');
 fs.mkdirSync(source);fs.mkdirSync(target);
 for(const name of ['access','config','pushlog'])fs.writeFileSync(path.join(source,name+'.json'),name==='pushlog'?'[]':'{}');
 const file=path.join(source,'pushgov.json'),save=data=>fs.writeFileSync(file,JSON.stringify(data));
 const index={version:1,day:'2025-03-03',entries:{}};
 const original={day:'20250303',total:0,codes:[],modDay:{day:'20250303',n:{}},fastin:[],
   assistantMessages:index,assistantHistory:beginAssistantDeliveryHistory({index,at:Date.parse(index.day+'T12:00:00+08:00')}).history};
 const rotate=()=>rotateSettings(source,dest,password,2);
 save(original);
 rotate();rotate();
 const snapshot=()=>fs.readdirSync(dest).filter(x=>x.endsWith('.v6backup')).sort().map(n=>sha(fs.readFileSync(path.join(dest,n))));
 const prior=snapshot();
 assert.equal(prior.length,2);
 for(const [n,value] of [
   {...original,assistantMessages:{...index,day:'2025-03-04'}},
   {...original,assistantMessages:undefined},
   {...original,assistantHistory:{...original.assistantHistory,digest:'0'.repeat(64)}},
   {...original,assistantMessages:{...index,entries:{invalid:{}}}}
 ].entries()){
   save(value);
   assert.throws(rotate,/通知防重/);
   assert.deepEqual(snapshot(),prior);
   // A byte-perfect manual archive is still useful for diagnosis. Never
   // restore it to a runtime that would reject its notification ledger.
   const dir=path.join(root,'manual-'+n);
   backup([file],dir);
   for(const apply of [false,true])assert.throws(()=>restore(dir,target,{apply}),/通知防重/);
   assert.deepEqual(fs.readdirSync(target),[]);
 }
 save(original);
 const dir=path.join(root,'ok');
 backup([file],dir);
 assert.equal(restore(dir,target,{apply:true}).restored,true);
 assert.deepEqual(fs.readFileSync(path.join(target,'pushgov.json')),fs.readFileSync(file));
});

test('scheduled restore retains archived daily holds even after the visible log has rolled off',t=>{
 const {rotateSettings}=require('../scripts/secure-backup');
 const {restore}=require('../scripts/disaster-recovery');
 const {createPushLogArchive}=require('../src/server/pushlog-original-archive');
 const {archivedDailyReportHold}=require('../src/server/feishu-archive-admission');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-originals-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const source=path.join(root,'source'),dest=path.join(root,'snapshots'),target=path.join(root,'empty');
 const file=base=>path.join(base,'durable','pushlog-original-audit.json');
 fs.mkdirSync(source);
 for(const name of ['access','config','pushgov','pushlog'])fs.writeFileSync(path.join(source,name+'.json'),name==='pushlog'?'[]':'{}');
 const rotate=()=>rotateSettings(source,dest,password,2);
 assert.equal(rotate().files,4);
 const legacy=path.join(root,'legacy');
 decrypt(path.join(dest,fs.readdirSync(dest).find(n=>n.endsWith('.v6backup'))),legacy,password);
 assert.equal(restore(legacy,path.join(root,'old'),{apply:true}).files.length,4);
 const store=createPushLogArchive(file(source)),ts=Date.parse('2025-03-03T11:00:00+08:00');
 store.capture([{ts,title:'isolated',status:'accepted'}]);
 assert.ok(store.rotate().rotated);
 store.capture([{ts:ts+10,title:'local',status:'not-sent'}]);
 const original=store.storageFiles();
 assert.equal(rotate().files,6);
 const list=()=>fs.readdirSync(dest).filter(x=>x.endsWith('.v6backup')).sort();
 const copies=list();
 const verified=path.join(root,'verified');
 decrypt(path.join(dest,copies.at(-1)),verified,password);
 restore(verified,target,{apply:true});
 const restored=createPushLogArchive(file(target));
 assert.equal(restored.storageFiles().head,original.head);
 assert.equal(archivedDailyReportHold(restored,{matches:x=>x==='isolated',day:'20250303',
   dayOf:at=>at===ts?'20250303':'',isOutRecord:r=>r.status==='accepted'}),true);
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(target,'pushlog.json'))),[]);
 fs.renameSync(path.join(source,'durable'),path.join(source,'moved'));
 assert.throws(rotate,/通知原件/);
 assert.deepEqual(list(),copies);
 const replacement=createPushLogArchive(file(source));
 for(let i=1;i<=3;i++)replacement.capture([{ts:ts+i,title:'different',status:'local'}]);
 assert.throws(rotate,/分叉/);
 assert.deepEqual(list(),copies);
 fs.renameSync(path.join(source,'durable'),path.join(source,'different'));
 fs.renameSync(path.join(source,'moved'),path.join(source,'durable'));
 store.capture([{ts:ts+11,title:'continued',status:'local'}]);
 assert.equal(rotate().removed,1);
 const continued=list();
 fs.appendFileSync(original.files[1],'!');
 assert.throws(rotate);
 assert.deepEqual(list(),continued);
});
