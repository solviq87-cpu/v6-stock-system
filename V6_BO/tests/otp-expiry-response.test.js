'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { otpFixture } = require('./helpers/private-otp');

test('reused OTP response reports remaining validity', () => {
  const h = otpFixture(), first = h.issue();
  assert.equal(first.expiresIn,300); h.tick(45000);
  assert.equal(h.issue().expiresIn,255);
  assert.equal(h.otp.status(h.scope,first.ticket).expiresIn,255);
});
test('resending and exchanging the challenge cannot extend its original five-minute deadline', () => {
  const h = otpFixture(), first = h.issue(); h.tick(299000);
  assert.equal(h.issue().expiresIn,1);
  const grant = h.verify(first.ticket,h.outbox.at(-1).code);
  assert.equal(grant.expiresIn,1);
  h.tick(1000);
  assert.equal(h.otp.grant(h.scope,grant.otpToken,true),false);
});
