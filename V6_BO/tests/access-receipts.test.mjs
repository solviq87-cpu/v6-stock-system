import assert from 'node:assert/strict';
import test from 'node:test';
import {createClient} from '../public/nova/client.js';
import {verifyAccessReceipt, verifyLoginReceipt} from '../public/nova/access-receipts.mjs';

const write = (path, body, receipt) => verifyAccessReceipt(path, 'POST', body, receipt);
const fixtureSession = 'isolated-session-fixture';

test('口令回执同时核对目的、角色、实际变更值和凭证边界', () => {
  const path = '/api/lock/change';
  const view = {ok:true, role:'view', unchanged:false, purpose:'change-password'};
  for (const unchanged of [false, true]) {
    const receipt = {...view, unchanged};
    assert.equal(write(path, {role:'view'}, receipt), receipt);
  }
  for (const patch of [{ok:false}, {role:'edit'}, {unchanged:undefined}, {purpose:'new-device'}, {token:fixtureSession}]) {
    assert.throws(() => write(path, {role:'view'}, {...view, ...patch}), /回执无法核验/);
  }
  const edit = {...view, role:'edit', token:fixtureSession};
  assert.equal(write(path, {role:'edit'}, edit), edit);
  assert.throws(() => write(path, {role:'edit'}, {...edit, token:undefined}), /回执无法核验/);
});

test('授权码核对目标角色和有效期，撤销量保留数值零', () => {
  const path = '/api/auth/code';
  const receipt = {ok:true, code:'012345', role:'view', expMin:5};
  assert.equal(write(path, {role:'view'}, receipt), receipt);
  assert.throws(() => write(path, {role:'edit'}, receipt), /回执无法核验/);
  assert.throws(() => write(path, {role:'view'}, {...receipt, expMin:0}), /回执无法核验/);
  assert.equal(write('/api/lock/revoke', {}, {ok:true, revoked:0}).revoked, 0);
  assert.throws(() => write('/api/lock/revoke', {}, {ok:true, revoked:null}), /回执无法核验/);
});

test('等待批准的回执不能附带会话，登录必须带明确角色', () => {
  const pending = {ok:true, pending:true, req:'isolated-request'};
  assert.deepEqual(verifyLoginReceipt(pending), {request:pending.req});
  assert.throws(() => verifyLoginReceipt({...pending, token:fixtureSession}), /回执无法核验/);
  assert.throws(() => verifyLoginReceipt({ok:true, token:fixtureSession}), /没有签发可用授权/);
});

test('身份清除后，仍在传输中的旧读取不能返回受保护数据', async t => {
  const previousLocation=globalThis.location;
  globalThis.location={origin:'http://localhost'};
  t.after(()=>{globalThis.location=previousLocation;});
  let settle;
  t.mock.method(globalThis,'fetch',()=>new Promise(resolve=>{settle=resolve;}));
  let identity=fixtureSession;
  const client=createClient({getToken:()=>identity});
  const response=client.api('/api/state');
  identity='';
  client.invalidate();
  settle(new Response(JSON.stringify({sessionRole:'edit'})));
  await assert.rejects(response,{name:'AbortError'});
});
