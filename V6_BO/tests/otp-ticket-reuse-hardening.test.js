'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { otpFixture } = require('./helpers/private-otp');

test('repeated requests reuse the ticket without resetting failed attempts', () => {
  const h = otpFixture(), first = h.issue();
  assert.equal(h.verify(first.ticket,'bad').ok,false);
  const next = h.issue();
  assert.equal(next.ticket,first.ticket); assert.equal(h.outbox.length,1);
  assert.equal(h.records.get(first.ticket).tries,1);
});
test('resending rotates the code and retains its original expiry and attempt count', () => {
  const h = otpFixture(), first = h.issue(), old = h.outbox[0].code;
  assert.equal(h.verify(first.ticket,'bad').ok,false); h.tick(60000);
  const next = h.issue(), code = h.outbox[1].code;
  assert.equal(next.ticket,first.ticket); assert.notEqual(code,old); assert.equal(next.expiresIn,240);
  assert.equal(h.verify(next.ticket,old).ok,false);
  assert.equal(h.verify(next.ticket,code).ok,true);
});
test('three failed attempts invalidate the ticket and its reuse slot', () => {
  const h = otpFixture(), { ticket } = h.issue();
  for (let i=0;i<3;i++) assert.equal(h.verify(ticket,'bad').ok,false);
  assert.equal(h.verify(ticket,h.outbox[0].code).ok,false);
  assert.notEqual(h.issue().ticket,ticket);
});
