'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { otpFixture, routeFixture } = require('./helpers/private-otp');

test('OTP reuse is restricted to account, purpose, device, origin and session', () => {
  const h = otpFixture(), { ticket } = h.issue(), code = h.outbox[0].code;
  for (const change of [{ip:'other'},{account:'other'},{purpose:'change-password'},{client:'other'},{binding:'other'}]) {
    assert.equal(h.verify(ticket,code,{...h.scope,...change}).ok,false);
  }
  assert.equal(h.verify(ticket,code).ok,true);
});
test('original request cookie is required to poll and exchange the reset ticket', () => {
  const h = routeFixture(), a = h.client(), b = h.client(), c = h.client({ip:'other'});
  const { ticket } = a.request('forgot',{phone:h.state.phone});
  const body = {ticket,code:h.outbox[0].code};
  for (const client of [b,c]) {
    assert.equal(client.request('otp-delivery',body).ok,false);
    assert.equal(client.request('verify-code',body).ok,false);
  }
  assert.equal(a.request('verify-code',body).ok,true);
});
test('one-time grant remains bound to original account, purpose, client and request scope', () => {
  const h = otpFixture(), {ticket} = h.issue(), {resetToken} = h.verify(ticket,h.outbox[0].code);
  for (const change of [{ip:'other'},{purpose:'new-device'},{account:'other'},{client:'other'},{binding:'other'}]) {
    assert.equal(h.otp.grant({...h.scope,...change},resetToken,true),false);
  }
  assert.equal(h.otp.grant(h.scope,resetToken,false),true);
  assert.equal(h.otp.grant(h.scope,resetToken,true),true);
  assert.equal(h.otp.grant(h.scope,resetToken,true),false);
});
test('editing grants require a live session; changing channel generation retires grants', () => {
  const h = routeFixture(), editor=h.client({token:'editor'}), purpose='change-password';
  const {ticket}=editor.request('forgot',{purpose});
  const {otpToken}=editor.request('verify-code',{purpose,ticket,code:h.outbox[0].code});
  h.state.role='view'; assert.equal(editor.consume({otpToken},purpose),false);
  h.state.role='edit'; h.state.revision++; assert.equal(editor.consume({otpToken},purpose),false);
});
