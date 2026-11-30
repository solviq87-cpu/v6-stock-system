'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const store = require('../src/core/research-workspace-store');
const workspace = require('../src/core/research-workspace');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-workspace-durability-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const root = path.join(dir, 'private');
  const first = store.appendEvent(root, 'diagnostic', {stage:'previous', missing:null}, {requestId:'durability_previous'});
  const previous = fs.readFileSync(path.join(root, '000001.json'));
  return {dir, root, first, previous};
}
function append(root) {
  return store.appendEvent(root, 'diagnostic', {stage:'next', zero:0}, {requestId:'durability_next_record'});
}
function previousUnchanged(x) {
  assert.deepEqual(fs.readFileSync(path.join(x.root, '000001.json')), x.previous);
}

test('research save rejects a truncated stage before publishing or advancing the original history', t => {
  const x = fixture(t), write = fs.writeFileSync;
  t.mock.method(fs, 'writeFileSync', (fd, bytes, ...args) => {
    const result = write(fd, bytes, ...args);
    if (typeof fd === 'number' && String(bytes).includes('durability_next_record')) fs.ftruncateSync(fd, 17);
    return result;
  });
  assert.throws(() => append(x.root), /研究.*(读回|保存|完整性)/);
  previousUnchanged(x);
  assert.equal(store.readEvents(x.root).length, 1);
  assert.equal(fs.existsSync(path.join(x.root, '000002.json')), false);
});

test('a directory sync failure cannot turn into a successful duplicate acknowledgement until sync recovers', t => {
  const x = fixture(t), sync = fs.fsyncSync;
  let blocked = true, failedSyncs = 0;
  t.mock.method(fs, 'fsyncSync', fd => {
    if (blocked && fs.fstatSync(fd).isDirectory()) {
      failedSyncs++;
      throw Object.assign(Error('isolated directory sync fault'), {code:'EIO'});
    }
    return sync(fd);
  });
  assert.throws(() => append(x.root), /sync fault/);
  assert.throws(() => append(x.root), /sync fault/);
  assert.equal(failedSyncs, 2);
  previousUnchanged(x);
  blocked = false;
  const receipt = append(x.root);
  assert.equal(receipt.reused, true);
  assert.equal(receipt.sequence, 2);
  assert.equal(store.readEvents(x.root).length, 2);
});

test('published event readback failure reports failure and the same request resumes without another event', t => {
  const x = fixture(t), read = fs.readFileSync;
  const opened = new Map(), open = fs.openSync, close = fs.closeSync;
  let failOnce = true;
  t.mock.method(fs, 'openSync', (file, ...args) => {
    const fd = open(file, ...args); opened.set(fd, String(file)); return fd;
  });
  t.mock.method(fs, 'closeSync', fd => {opened.delete(fd); return close(fd);});
  t.mock.method(fs, 'readFileSync', (file, ...args) => {
    const name = typeof file === 'number' ? opened.get(file) : String(file);
    if (failOnce && name === path.join(x.root, '000002.json')) {
      failOnce = false;
      throw Object.assign(Error('isolated published readback fault'), {code:'EIO'});
    }
    return read(file, ...args);
  });
  assert.throws(() => append(x.root), /readback fault/);
  assert.equal(failOnce, false);
  previousUnchanged(x);
  const receipt = append(x.root);
  assert.equal(receipt.reused, true);
  assert.equal(store.readEvents(x.root).length, 2);
});

test('cleanup failure does not misreport an already verified immutable research save', t => {
  const x = fixture(t), unlink = fs.unlinkSync;
  const warnings = [];
  t.mock.method(console, 'warn', value => warnings.push(value));
  t.mock.method(fs, 'unlinkSync', file => {
    if (path.basename(String(file)).startsWith('.stage-')) throw Object.assign(Error('isolated cleanup fault'), {code:'EACCES'});
    return unlink(file);
  });
  const saved = append(x.root);
  assert.equal(saved.sequence, 2);
  assert.equal(saved.reused, false);
  assert.equal(store.readEvents(x.root).length, 2);
  assert.equal(append(x.root).reused, true);
  assert.equal(warnings.length, 1);
  assert.ok(warnings.every(line => !line.includes(x.dir)));
  previousUnchanged(x);
});

test('an interrupted save remains subject to live authorization before its duplicate can be confirmed', t => {
  const x = fixture(t), sync = fs.fsyncSync;
  let failOnce = true;
  t.mock.method(fs, 'fsyncSync', fd => {
    if (failOnce && fs.fstatSync(fd).isDirectory()) {
      failOnce = false; throw Object.assign(Error('isolated sync fault'), {code:'EIO'});
    }
    return sync(fd);
  });
  assert.throws(() => append(x.root), /sync fault/);
  assert.throws(() => store.appendEvent(x.root, 'diagnostic', {stage:'next', zero:0}, {
    requestId:'durability_next_record', beforeCommit:() => false
  }), error => error.code === 'WORKSPACE_AUTHORIZATION');
  assert.equal(store.readEvents(x.root).length, 2);
  previousUnchanged(x);
});

test('original preferences consumer receives no success on failed save, retains prior value, and can retry', t => {
  const x = fixture(t);
  const first = workspace.saveSettings(x.root, {
    action:'preferences', value:{objective:'原约束', horizonDays:20}, expectedRevision:0, requestId:'durability_preferences_1'
  });
  const write = fs.writeFileSync;
  let blocked = true;
  t.mock.method(fs, 'writeFileSync', (fd, bytes, ...args) => {
    if (blocked && typeof fd === 'number' && String(bytes).includes('durability_preferences_2')) {
      throw Object.assign(Error('isolated full disk'), {code:'ENOSPC'});
    }
    return write(fd, bytes, ...args);
  });
  const input = {action:'preferences', value:{objective:'新约束', horizonDays:5}, expectedRevision:1, requestId:'durability_preferences_2'};
  assert.throws(() => workspace.saveSettings(x.root, input), error => error.code === 'ENOSPC');
  assert.equal(workspace.workspaceView(x.root).preferences.value.objective, '原约束');
  blocked = false;
  assert.equal(workspace.saveSettings(x.root, input).revision, first.revision + 1);
  assert.equal(workspace.workspaceView(x.root).preferences.value.objective, '新约束');
  assert.equal(workspace.saveSettings(x.root, input).reused, true);
  assert.equal(workspace.workspaceView(x.root).preferences.history.length, 2);
});
