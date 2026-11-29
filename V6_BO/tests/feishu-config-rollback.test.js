'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const {openUserConfigStore, configError} = require('../src/server/user-config-store');
const {userSettingsFile} = require('../src/server/settings-paths');
const server = fs.readFileSync(path.join(__dirname,'../server.js'), 'utf8');
const method = server.match(/function commitUserConfig\(patch,[\s\S]*?^}/m)[0];
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-settings-test-'));
  t.after(() => fs.rmSync(root, {recursive:true,force:true}));
  const file = path.join(root,'config.json');
  const original = {feishuWebhook:'original-public', feishuSecWebhook:'original-private', qqMail:{user:'original'}, extra:1};
  fs.writeFileSync(file,JSON.stringify(original),{mode:0o600});
  const store = openUserConfigStore(file,file);
  const S = {config:store.initial};
  const commit = vm.runInNewContext('('+method+')', {S, userConfigStore:store, isReplica:()=>false, configError});
  return {root,file,store,S,commit,original};
}
const patch = {feishuWebhook:'replacement-public', feishuSecWebhook:'replacement-private', qqMail:{user:'changed'}, pushMaxPerDay:12};

test('a failed config write restores both bot addresses, mail and other fields in memory and on disk', t => {
  const {commit, S, original, file} = fixture(t);
  const rename = fs.renameSync;
  const mock = t.mock.method(fs,'renameSync', (src,dest) => {
    if (dest === file) throw new Error('isolated failed rename');
    return rename(src,dest);
  });
  assert.throws(()=>commit(patch,{expectedRevision:0}),{code:'CONFIG_UNAVAILABLE'});
  mock.mock.restore();
  assert.deepEqual(S.config,original);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)),original);
  assert.equal(S.config.pushMaxPerDay,undefined);
});

test('failed final readback restores the last committed authority file and its in-memory state', t => {
  const {commit, S, original, file, root} = fixture(t);
  // Verification after rename reads the final target path, while CAS opens an fd.
  const read = fs.readFileSync;
  const mock = t.mock.method(fs,'readFileSync', (src,...args) => {
    if (src === file) return 'injected incomplete readback';
    return read(src,...args);
  });
  assert.throws(()=>commit(patch,{expectedRevision:0}),{code:'CONFIG_UNAVAILABLE'});
  mock.mock.restore();
  assert.deepEqual(S.config,original);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)),original);
  assert.ok(!fs.readdirSync(root).some(s => s.endsWith('.bak') || s.endsWith('.tmp')));
});

test('written config preserves both channels and unrelated fields across restart and rejects stale device version', t => {
  const {commit, file, store, S} = fixture(t);
  assert.equal(commit(patch,{expectedRevision:0}).revision,1);
  assert.equal(store.verify(),1);
  assert.throws(()=>commit({pushMaxPerDay:5},{expectedRevision:0}),{code:'CONFIG_CONFLICT'});
  const restarted=openUserConfigStore(file,file);
  assert.equal(restarted.verify(),1);
  assert.deepEqual(restarted.initial, structuredClone(S.config));
  assert.equal(restarted.initial.extra,1);
  assert.equal(restarted.initial.pushMaxPerDay,12);
  assert.equal(restarted.initial.qqMail.user,'changed');
  assert.equal(restarted.initial.feishuWebhook,'replacement-public');
  assert.equal(restarted.initial.feishuSecWebhook,'replacement-private');
  assert.equal(fs.statSync(file).mode & 0o777,0o600);
});

test('explicit private volume migrates legacy values once and fails closed on broken or deleted authority', t => {
  const {root,file,original} = fixture(t);
  const volume = path.join(root,'private');
  fs.mkdirSync(volume,{mode:0o700});
  const dest = userSettingsFile(root,'config.json',{V6_USER_SETTINGS_DIR:volume});
  const store = openUserConfigStore(dest,file);
  assert.deepEqual(store.initial,original);
  store.persist({...store.initial,extra:42},0);
  assert.equal(openUserConfigStore(dest,file).initial.extra,42);
  fs.writeFileSync(dest,'{broken');
  assert.throws(()=>openUserConfigStore(dest,file), {code:'CONFIG_UNAVAILABLE'});
  assert.throws(()=>store.persist(original,1), {code:'CONFIG_UNAVAILABLE'});
  assert.equal(fs.readFileSync(dest,'utf8'),'{broken');
  fs.unlinkSync(dest);
  assert.throws(()=>openUserConfigStore(dest,file), {code:'CONFIG_UNAVAILABLE'});
});

test('new store detects an out-of-process edit before overwriting it and rejects an unavailable volume', t => {
  const {root,store,original,file} = fixture(t);
  fs.writeFileSync(file,JSON.stringify({...original,extra:2}));
  assert.throws(()=>store.persist(original,0), {code:'CONFIG_UNAVAILABLE'});
  assert.equal(JSON.parse(fs.readFileSync(file)).extra,2);
  assert.equal(userSettingsFile(root,'config.json',{}),file);
  assert.throws(()=>userSettingsFile(root,'config.json',{V6_USER_SETTINGS_DIR:path.join(root,'unmounted')}));
});

test('favorite workspaces keep ordering, reject unknown or duplicate keys and preserve other settings', t => {
  const {favoriteWorkspaces}=require('../src/server/user-config-store');
  const {file,S,commit,original,store}=fixture(t);
  assert.deepEqual(favoriteWorkspaces(S.config.favoriteWorkspaces??[]),[]);
  const chosen=['ops','market','research'];
  commit({favoriteWorkspaces:favoriteWorkspaces(chosen)}, {expectedRevision:0});
  assert.deepEqual(openUserConfigStore(file,file).initial, {...original,favoriteWorkspaces:chosen,userSettingsRevision:1});
  for (const wrong of [['home','home'],['other'],[{}],null,'market']) {
    assert.throws(()=>favoriteWorkspaces(wrong), {code:'CONFIG_INVALID'});
  }
  fs.chmodSync(file,0o400);
  assert.equal(store.writable(),false);
  assert.throws(()=>commit({favoriteWorkspaces:[]},{expectedRevision:1}),{code:'CONFIG_READ_ONLY'});
  assert.equal(store.verify(),1);
});
