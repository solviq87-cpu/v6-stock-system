'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { createFixture } = require('./helpers/v6-studio-fixture');
const { loadAccessSettings } = require('../src/server/access-settings');

test('editor passwords, recovery identifiers and device credentials survive an isolated server replacement', async t => {
  const volume = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-access-volume-'));
  let server;
  t.after(async () => { if (server) await server.close(); fs.rmSync(volume, {recursive:true, force:true}); });
  const oldPhone = '15500000003';
  const newPhone = '15500000009';
  const replacement = crypto.randomBytes(18).toString('hex');
  const viewPassword = crypto.randomBytes(18).toString('hex');
  server = await createFixture({count:0, privateSettingsDir:volume, defaultPhone:oldPhone});
  const password = server.password;
  const post = async (url, body, token) => (await server.request('/api/lock/' + url, 'POST', body, token)).body;
  const phone = async token => (await server.request('/api/lock/phone', 'GET', null, token)).body;
  const authority = path.join(volume, 'access.json');
  assert.equal(fs.statSync(authority).mode & 0o077, 0);
  assert.equal((await phone()).masked, '155******03');
  assert.equal((await phone(server.viewerToken)).masked, null);
  assert.equal((await post('bind-phone', {action:'bind',phone:newPhone,password}, server.viewerToken)).ok, false);
  assert.equal((await post('bind-phone', {action:'bind',phone:newPhone,password})).ok, true);
  assert.equal((await phone()).ownershipVerified, false);
  assert.equal((await phone()).masked, '155******09');
  assert.equal((await post('change', {role:'view',password,newPassword:viewPassword})).ok, true);

  // Preserve the actual authority inode while a directory at its path forces all writes to fail.
  const beforeFailure = fs.readFileSync(authority);
  const held = path.join(volume, 'held');
  fs.renameSync(authority, held);
  fs.mkdirSync(authority);
  try {
    assert.equal((await post('bind-phone', {action:'unbind',password})).ok, false);
    assert.equal((await phone()).masked, '155******09');
    assert.equal((await post('change', {role:'edit',password,newPassword:replacement})).ok, false);
    assert.equal((await post('unlock', {role:'edit',password,fp:'other-fixture-device'}, '')).ok, false);
    assert.equal((await server.request('/api/lock/status')).body.role, 'edit');
  } finally {
    fs.rmdirSync(authority);
    fs.renameSync(held, authority);
  }
  assert.equal(beforeFailure.equals(fs.readFileSync(authority)), true);

  assert.equal((await post('change', {role:'edit',password,newPassword:replacement})).ok, true);
  assert.equal((await server.request('/api/lock/status')).body.role, null);
  assert.equal((await post('unlock', {role:'edit',password}, '')).ok, false);
  const device = (await post('unlock', {role:'edit',password:replacement,fp:'fixture-preserved'}, '')).deviceToken;
  assert.ok(typeof device === 'string' && device.length > 0);
  await server.close();
  server = null;
  server = await createFixture({count:0, privateSettingsDir:volume, loginPassword:replacement, defaultPhone:oldPhone});
  assert.equal((await server.request('/api/lock/status', 'GET', null, device)).body.role, 'edit');
  assert.equal((await phone()).masked, '155******09');
  const viewerLogin = await post('unlock', {role:'view',password:viewPassword,fp:'fixture-view-device'}, '');
  assert.equal(viewerLogin.pending, true);
  const approval = await post('pending-approve', {req:viewerLogin.req,allow:true});
  assert.equal(approval.ok, true);
  const issuedView = (await server.request('/api/lock/pending-status?req='+encodeURIComponent(viewerLogin.req),'GET',null,'')).body;
  assert.ok(typeof issuedView.token === 'string' && issuedView.token.length > 0);
  assert.equal((await server.request('/api/lock/status','GET',null,issuedView.token)).body.role,'view');
  assert.equal((await post('bind-phone',{action:'unbind',password:replacement})).ok,true);
  const persisted = fs.readFileSync(authority,'utf8');
  assert.ok(![oldPhone,newPhone,password,replacement,viewPassword,device].some(secret => persisted.includes(secret)));
  await server.close();
  server = null;
  server = await createFixture({count:0, privateSettingsDir:volume,loginPassword:replacement,defaultPhone:oldPhone});
  assert.equal((await phone()).bound,false);
  assert.equal((await server.request('/api/lock/status','GET',null,issuedView.token)).body.role,'view');
});

test('partial legacy recovery state migrates once and an unreadable authority prevents initialization', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-legacy-access-'));
  t.after(() => fs.rmSync(root, {recursive:true,force:true}));
  const volume = path.join(root,'volume');
  fs.mkdirSync(volume);
  const file = path.join(volume,'access.json'), legacy = path.join(root,'access.json');
  const phoneOnly = {phone:{salt:'fixture',hash:'old-hash'},devices:{}};
  fs.writeFileSync(legacy,JSON.stringify(phoneOnly));
  assert.deepEqual(loadAccessSettings(file,root),phoneOnly);
  fs.writeFileSync(legacy,'{}');
  assert.deepEqual(loadAccessSettings(file,root),phoneOnly);
  fs.writeFileSync(file,'{');
  assert.throws(() => loadAccessSettings(file,root), /私有认证配置无效/);
  assert.equal(fs.readFileSync(file,'utf8'),'{');
});
