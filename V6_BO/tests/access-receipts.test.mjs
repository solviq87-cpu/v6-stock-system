import assert from 'node:assert/strict';
import test from 'node:test';
import {createClient} from '../public/nova/client.js';
import {verifyAccessReceipt, verifyLoginReceipt} from '../public/nova/access-receipts.mjs';

const write = (path, body, receipt) => verifyAccessReceipt(path, 'POST', body, receipt);
const fixtureSession = 'isolated-session-fixture';

test('口令回执同时核对目的、角色、实际变更值和凭证边界', () => {
  const path = '/api/lock/change';
  const edit = {ok:true, role:'edit', token:fixtureSession, unchanged:false, purpose:'change-password'};
  assert.equal(write(path, {role:'edit'}, edit), edit);
  for (const patch of [{ok:false}, {role:'view'}, {unchanged:true}, {unchanged:undefined}, {purpose:'new-device'}, {token:undefined}]) {
    assert.throws(() => write(path, {role:'edit'}, {...edit, ...patch}), /回执无法核验/);
  }
  assert.throws(() => write(path, {role:'view'}, {...edit, role:'view'}), /回执无法核验/);
});

test('仅核验本人明确确认的授权码和设备撤销，撤销量保留数值零', () => {
  const path = '/api/auth/code';
  const body = {role:'edit', confirm:true};
  const receipt = {ok:true, code:'123456', role:'edit', expMin:5};
  assert.equal(write(path, body, receipt), receipt);
  for (const patch of [{role:'view'}, {code:'012345'}, {expMin:0}, {ok:false}]) {
    assert.throws(() => write(path, body, {...receipt, ...patch}), /回执无法核验/);
  }
  assert.throws(() => write(path, {role:'view', confirm:true}, {...receipt, role:'view'}), /回执无法核验/);
  assert.throws(() => write(path, {role:'edit'}, receipt), /回执无法核验/);
  assert.equal(write('/api/lock/revoke', {confirm:true}, {ok:true, revoked:0}).revoked, 0);
  assert.throws(() => write('/api/lock/revoke', {confirm:true}, {ok:true, revoked:null}), /回执无法核验/);
  assert.throws(() => write('/api/lock/revoke', {}, {ok:true, revoked:1}), /回执无法核验/);
});

test('拒绝旧待批准、只读和本机免密身份，登录必须带所有者授权', () => {
  const owner = {ok:true, role:'edit', token:fixtureSession};
  assert.deepEqual(verifyLoginReceipt(owner), {token:fixtureSession, role:'edit'});
  for (const candidate of [{ok:true,pending:true}, {...owner,pending:true}, {...owner,role:'view'}, {...owner,role:null}])
    assert.throws(() => verifyLoginReceipt(candidate), /未确认所有者|没有签发可用授权/);
  const status={hasPassword:true, local:false, role:'edit'};
  for (const patch of [{role:'view'}, {local:true}, {hasPassword:false}])
    assert.throws(() => verifyAccessReceipt('/api/lock/status','GET',{}, {...status,...patch}), /状态无法核验/);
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
