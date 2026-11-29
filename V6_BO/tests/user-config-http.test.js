'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createFixture} = require('./helpers/v6-studio-fixture');

test('two authenticated clients share persisted settings across app replacement and stale writes cannot undo them', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'fayo-config-http-'));
  let app;
  t.after(async () => { try { if (app) await app.close(); } finally { fs.rmSync(dir,{recursive:true,force:true}); } });
  fs.writeFileSync(path.join(dir,'config.json'), JSON.stringify({
    qqMail:{authCode:'mail-credential-only-in-isolated-volume'},custom:{enabled:false},pushRole:'primary'
  }), {mode:0o600});
  app = await createFixture({count:1,privateSettingsDir:dir});
  const base=(await app.request('/api/config')).body;
  assert.equal(base.writable,true);
  assert.deepEqual(base.favoriteWorkspaces,[]);
  assert.equal(JSON.stringify(base).includes('mail-credential-only-in-isolated-volume'),false);
  const second=await app.request('/api/lock/unlock','POST',{password:app.password,role:'edit',fp:'other-settings-editor',name:'second settings client'},'');
  assert.ok(second.body.token);
  const update=await app.request('/api/config','POST',{expectedRevision:base.revision,favoriteWorkspaces:['portfolio','stock','ops']});
  assert.equal(update.status,200);
  assert.equal(update.body.revision,base.revision+1);
  assert.deepEqual(update.body.favoriteWorkspaces,['portfolio','stock','ops']);
  assert.deepEqual((await app.request('/api/config','GET',null,second.body.token)).body.favoriteWorkspaces,update.body.favoriteWorkspaces);
  for (const patch of [{expectedRevision:base.revision,favoriteWorkspaces:[]},{favoriteWorkspaces:[]}]) {
    const stale=await app.request('/api/config','POST',patch,second.body.token);
    assert.equal(stale.status,409);
    assert.equal(stale.body.code,'CONFIG_CONFLICT');
  }
  const invalid=await app.request('/api/config','POST',{expectedRevision:update.body.revision,pushMaxPerDay:0,favoriteWorkspaces:['bogus']});
  assert.equal(invalid.body.ok,false);
  assert.equal((await app.request('/api/config','GET',null,app.viewerToken)).body.ok,false);
  const denied=await app.request('/api/config','POST',{expectedRevision:update.body.revision,pushMaxPerDay:0},app.viewerToken);
  assert.equal(denied.body.ok,false);
  const prefs=await app.request('/api/config','POST',{expectedRevision:update.body.revision,pushMaxPerDay:0},second.body.token);
  assert.equal(prefs.body.ok,true);
  assert.equal(prefs.body.cfgRange.pushMaxPerDay.cur,0);
  assert.deepEqual(prefs.body.favoriteWorkspaces,update.body.favoriteWorkspaces);
  const exported=await app.request('/api/sync/export');
  assert.equal(exported.body.ok,true);
  assert.equal(Object.hasOwn(exported.body.files,'config.json'),false);
  assert.equal(exported.raw.includes('mail-credential-only-in-isolated-volume'),false);
  await app.close();app=null;
  app=await createFixture({count:1,privateSettingsDir:dir});
  const after=(await app.request('/api/config')).body;
  assert.deepEqual(after.favoriteWorkspaces,update.body.favoriteWorkspaces);
  assert.equal(after.cfgRange.pushMaxPerDay.cur,0);
  assert.equal(after.revision,prefs.body.revision);
  const onDisk=JSON.parse(fs.readFileSync(path.join(dir,'config.json')));
  assert.deepEqual(onDisk.custom,{enabled:false});
  assert.equal(onDisk.qqMail.authCode,'mail-credential-only-in-isolated-volume');
});

test('real replica config can be read but refuses writes to the settings authority', async t => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-replica-settings-'));
  let app;
  t.after(async () => { try { if (app) await app.close(); } finally { fs.rmSync(dir,{recursive:true,force:true}); } });
  const file=path.join(dir,'config.json'), before=JSON.stringify({pushRole:'replica',pushMaxPerDay:17});
  fs.writeFileSync(file,before,{mode:0o600});
  app=await createFixture({count:1,privateSettingsDir:dir});
  const snapshot=(await app.request('/api/config')).body;
  assert.equal(snapshot.writable,false);
  const result=await app.request('/api/config','POST',{pushMaxPerDay:0,expectedRevision:snapshot.revision});
  assert.equal(result.status,403);
  assert.equal(result.body.code,'CONFIG_READ_ONLY');
  assert.equal(fs.readFileSync(file,'utf8'),before);
});
