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
