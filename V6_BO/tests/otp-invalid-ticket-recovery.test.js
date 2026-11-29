'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { otpFixture } = require('./helpers/private-otp');

test('reuse requires the same live challenge, browser and origin', () => {
  const h = otpFixture(), ticket = h.issue().ticket;
  assert.notEqual(h.issue({...h.scope,ip:'other'}).ticket,ticket);
  assert.notEqual(h.issue({...h.scope,client:'another-browser'}).ticket,ticket);
  h.tick(300000);
  assert.notEqual(h.issue().ticket,ticket);
});
test('a consumed ticket cannot suppress sending a fresh six-digit challenge', () => {
  const h = otpFixture(), old = h.issue();
  assert.match(h.outbox[0].code,/^\d{6}$/);
  assert.equal(h.verify(old.ticket,h.outbox[0].code).ok,true);
  const next = h.issue();
  assert.notEqual(next.ticket,old.ticket); assert.equal(h.outbox.length,2);
  assert.equal(h.verify(old.ticket,h.outbox[0].code).ok,false);
  assert.equal(h.verify(next.ticket,h.outbox[1].code).ok,true);
});
