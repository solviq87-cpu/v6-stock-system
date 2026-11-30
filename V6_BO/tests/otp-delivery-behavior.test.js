'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const start = source.indexOf('function pushVerifyCode(');
const end = source.indexOf('// 开发者口令的变更通知', start);
const fnSource = source.slice(start, end);
const {createFeishuSecurityQueue}=require('../src/server/feishu-security-queue');
const {createFeishuTransportScheduler}=require('../src/server/feishu-transport-scheduler');
function harness({ replica = false, ready = true, probe = () => Promise.resolve({ok:true,status:'accepted'}) } = {}) {
  const calls = [], logs = [];
  const context = { isReplica: () => replica, feishuSecReady: () => ready,
    phoneStore: () => ({masked:'***1234'}), feishuChannel:()=>({id:'private',secret:'',revision:0}), feishuSecId: () => 'private',
    feishuProbeSend: (...args) => {calls.push(args); return probe(...args);},
    pushLog: (...args) => logs.push(args), process: {env:{}}, S: {config:{}},
    console: {error: () => {}} };
  const queue=createFeishuSecurityQueue({channel:()=>({id:'private',secret:'',revision:0}),
    authority:()=>({primary:!replica,epoch:0}),send:context.feishuProbeSend,
    transportScheduler:createFeishuTransportScheduler({setTimer:(run,ms)=>{const timer=setTimeout(run,ms);timer.unref();return timer;}}),
    queueOptions:{minGap:0,sleep:(_ms,fn)=>fn()}});
  context.feishuSecurityQueue=()=>queue;
  vm.runInNewContext(fnSource + '\nthis.pushVerifyCode = pushVerifyCode;', context);
  return {send:(code,minutes,callback)=>context.pushVerifyCode(code,minutes,callback,'找回密码',
    {expiresAt:Date.now()+minutes*60000,isCurrent:()=>true}), calls, logs};
}
const settle = () => new Promise(resolve => setImmediate(resolve));
test('private bot accepts OTP without public delivery, and only reports accepted', async () => {
  const h = harness(); const states = [];
  assert.equal(h.send('123456', 5, state => states.push(state)), true);
  await settle();
  assert.deepEqual(states, ['accepted']);
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0][0], 'private');
  assert.match(h.calls[0][2], /123456/);
});
test('rejected private delivery reports failed without public fallback', async () => {
  const h = harness({probe: () => Promise.resolve({ok:false,status:'rejected'})}); const states = [];
  assert.equal(h.send('123456', 5, state => states.push(state)), true);
  await settle(); assert.deepEqual(states, ['failed']); assert.equal(h.calls.length, 1);
});
test('network error is unknown, never silently requeued to public bot', async () => {
  const h = harness({probe: () => Promise.reject(new Error('timeout'))}); const states = [];
  assert.equal(h.send('123456', 5, state => states.push(state)), true);
  await settle(); assert.deepEqual(states, ['unknown']); assert.equal(h.calls.length, 1);
});
test('unavailable and replica paths do not send a private or public request', () => {
  for (const opts of [{ready:false}, {replica:true}]) {
    const h = harness(opts), states = [];
    assert.equal(h.send('123456', 5, state => states.push(state)), false);
    assert.equal(h.calls.length, 0);
    assert.equal(states.length, 1);
    assert.equal(states[0], opts.replica ? 'blocked' : 'unavailable');
  }
});
test('forgot flow marks pending before dispatch and preserves synchronous rejection', () => {
  const h = require('./helpers/private-otp').otpFixture();
  let pending;
  const result = h.otp.issue(h.scope, (_code,_minutes,callback) => {
    pending = [...h.records.values()].some(record => record.deliveryStatus === 'pending');
    callback('unavailable');
    return false;
  });
  assert.equal(pending,true);
  assert.equal(result.ok,false);
  assert.equal(result.code,'OTP_DELIVERY_FAILED');
});

test('an ambiguous gateway receipt remains unknown', async () => {
  const h = harness({ probe: () => Promise.resolve({ok:false,status:'unknown'}) }), states = [];
  h.send('123456',5,state => states.push(state)); await settle();
  assert.deepEqual(states,['unknown']); assert.equal(h.calls.length,1);
});
