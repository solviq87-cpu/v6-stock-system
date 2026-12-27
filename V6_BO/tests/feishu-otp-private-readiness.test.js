'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { routeFixture } = require('./helpers/private-otp');

test('forgot-password requires the private Feishu primary; admission returns no code', () => {
  for (const config of [{primary:false},{privateId:''}]) {
    const h=routeFixture(config);
    const r=h.client().request('forgot',{phone:h.state.phone});
    assert.equal(r.ok,false); assert.equal(r.code,'OTP_CHANNEL_UNAVAILABLE'); assert.equal(h.outbox.length,0);
  }
});
test('the response distinguishes dispatch from confirmed delivery', () => {
  const h=routeFixture(), client=h.client();
  const r=client.request('forgot',{phone:h.state.phone});
  assert.equal(r.deliveryChannel,'private-feishu'); assert.equal(r.deliveryStatus,'pending');
  assert.equal(Object.values(r).includes(h.outbox[0].code),false);
});
test('replica and localhost requests never receive an OTP echo', () => {
  const h=routeFixture({primary:false});
  const r=h.client({ip:'127.0.0.1'}).request('forgot',{phone:h.state.phone});
  assert.equal(r.ok,false); assert.equal(r.devCode,undefined); assert.equal(h.outbox.length,0);
});
test('new-device OTP requires a bound identity and binds the challenge to the requested device', () => {
  const h=routeFixture(), client=h.client(), body={purpose:'new-device',fp:'fixture-device'};
  assert.equal(client.request('forgot',body).ok,false);
  const {ticket}=client.request('forgot',{...body,password:h.state.password});
  assert.ok(ticket);
  const proof={ticket,code:h.outbox[0].code,...body};
  assert.equal(client.request('verify-code',{...proof,fp:'another-device'}).ok,false);
  const result=client.request('verify-code',proof);
  assert.equal(result.ok,true); assert.equal(result.resetToken,undefined);
  assert.equal(client.consume(result,'reset-password'),false);
  assert.equal(client.consume(result,'new-device','fixture-device'),true);
});
test('sensitive-setting OTP without a recovery phone requires an authorized editor session', () => {
  const h=routeFixture({phone:''}), anon=h.client(), editor=h.client({token:'editor'});
  assert.equal(anon.request('forgot',{purpose:'bind-phone'}).ok,false);
  const r=editor.request('forgot',{purpose:'bind-phone'});
  assert.equal(r.ok,true);
  assert.equal(anon.request('forgot',{}).ok,false);
});
test('a valid unredeemed device code permits challenge dispatch without prematurely consuming the code', () => {
  const authCodes = new Map([['123456',{exp:Date.now()+60000}],['654321',{exp:Date.now()-1}]]);
  const h=routeFixture({authCodes}), client=h.client(), body={purpose:'new-device',fp:'fixture-device'};
  assert.equal(h.issueAuthCode('view').ok,false);
  assert.equal(h.outbox.length,0);
  const issued=h.issueAuthCode('edit');
  assert.equal(issued.ok,true);assert.equal(issued.expMin,5);assert.equal(h.outbox.length,1);
  assert.equal(client.request('forgot',{...body,authCode:'654321'}).ok,false);
  assert.equal(client.request('forgot',{...body,authCode:'123456'}).ok,false,'expiry alone is not an original bound authorization');
  assert.equal(client.request('forgot',{...body,authCode:issued.code}).ok,true);
  assert.equal(authCodes.has(issued.code),true);
  assert.equal(h.outbox.length,2,'one original authorization notice and exactly one private OTP challenge');
});
