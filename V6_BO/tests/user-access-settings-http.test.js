'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const {createPrivateMailboxFixture,createMailboxHttpClient,privateGrant,authorizeDevice}=require('./helpers/v6-private-mailbox-fixture');
const { loadAccessSettings } = require('../src/server/access-settings');

test('editor passwords, recovery identifiers and device credentials survive an isolated server replacement', async t => {
  const volume = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-access-volume-'));
  let server;
  t.after(async () => { if (server) await server.close(); fs.rmSync(volume, {recursive:true, force:true}); });
  const oldPhone = '15500000003';
  const newPhone = '15500000009';
  const replacement = crypto.randomBytes(18).toString('hex');
  const viewPassword = crypto.randomBytes(18).toString('hex');
  server = await createPrivateMailboxFixture({count:0, privateSettingsDir:volume, defaultPhone:oldPhone});
  const grant=purpose=>privateGrant(server,createMailboxHttpClient(server),{purpose},server.token);
  const password = server.password;
  const post = async (url, body, token) => (await server.request('/api/lock/' + url, 'POST', body, token)).body;
  const phone = async token => (await server.request('/api/lock/phone', 'GET', null, token)).body;
  const authority = path.join(volume, 'access.json');
  assert.equal(fs.statSync(authority).mode & 0o077, 0);
  assert.equal((await phone()).masked, '155******03');
  assert.equal((await phone(server.viewerToken)).masked, undefined);
  assert.equal((await post('bind-phone', {action:'bind',phone:newPhone,password}, server.viewerToken)).ok, false);
  assert.equal((await post('bind-phone', {action:'bind',phone:newPhone,password})).code,'OTP_REQUIRED');
  assert.equal((await post('bind-phone', {action:'bind',phone:newPhone,password,otpToken:await grant('bind-phone')})).ok,true);
  assert.equal((await phone()).ownershipVerified, false);
  assert.equal((await phone()).masked, '155******09');
  assert.equal((await post('change',{role:'view',password,newPassword:viewPassword})).ok,false);
  const otpToken=await grant('change-password');

  // Preserve the actual authority inode while a directory at its path forces all writes to fail.
  const beforeFailure = fs.readFileSync(authority);
  const held = path.join(volume, 'held');
  fs.renameSync(authority, held);
  fs.mkdirSync(authority);
  try {
    assert.equal((await post('bind-phone', {action:'unbind',password})).ok, false);
    assert.equal((await phone()).masked, '155******09');
    assert.equal((await post('change', {role:'edit',password,newPassword:replacement,otpToken})).ok, false);
    assert.equal((await post('unlock', {role:'edit',password,fp:'other-fixture-device'}, '')).ok, false);
    assert.equal((await server.request('/api/lock/status')).body.role, 'edit');
  } finally {
    fs.rmdirSync(authority);
    fs.renameSync(held, authority);
  }
  assert.equal(beforeFailure.equals(fs.readFileSync(authority)), true);

  assert.equal((await post('change', {role:'edit',password,newPassword:replacement,otpToken})).ok, true);
  assert.equal((await server.request('/api/lock/status')).body.role, null);
  assert.equal((await post('unlock', {role:'edit',password}, '')).ok, false);
  const device = (await authorizeDevice(server,'studio-fixture-admin',replacement)).deviceToken;
  assert.ok(typeof device === 'string' && device.length > 0);
  await server.close();
  server = null;
  server = await createPrivateMailboxFixture({count:0, privateSettingsDir:volume, loginPassword:replacement,loginToken:device, defaultPhone:oldPhone});
  assert.equal((await server.request('/api/lock/status', 'GET', null, device)).body.role, 'edit');
  assert.equal((await phone()).masked, '155******09');
  const viewerLogin = await post('unlock', {role:'view',password:viewPassword,fp:'fixture-view-device'}, '');
  assert.equal(viewerLogin.ok,false);
  assert.equal(viewerLogin.pending,undefined);
  assert.equal((await post('bind-phone',{action:'unbind',password:replacement,otpToken:await grant('bind-phone')})).ok,true);
  const persisted = fs.readFileSync(authority,'utf8');
  assert.ok(![oldPhone,newPhone,password,replacement,viewPassword,device].some(secret => persisted.includes(secret)));
  await server.close();
  server = null;
  server = await createPrivateMailboxFixture({count:0, privateSettingsDir:volume,loginPassword:replacement,defaultPhone:oldPhone});
  assert.equal((await phone()).bound,false);
  assert.equal((await server.request('/api/lock/status','GET',null,server.viewerToken)).body.role,null);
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
