'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { otpFixture, routeFixture } = require('./helpers/private-otp');

test('resends by the same browser reuse its ticket; separate browsers on one IP stay isolated', () => {
  const h = routeFixture(), first = h.client(), second = h.client();
  const body = { phone:h.state.phone };
  const ticket = first.request('forgot',body).ticket;
  assert.ok(ticket);
  assert.equal(first.request('forgot',body).ticket,ticket);
  assert.notEqual(second.request('forgot',body).ticket,ticket);
});
test('verification consumes only the matching origin slot', () => {
  const h = otpFixture(), other = {...h.scope,ip:'fixture-other'};
  const a = h.issue(), b = h.issue(other);
  assert.equal(h.verify(a.ticket,h.outbox[0].code).ok,true);
  assert.equal(h.otp.status(h.scope,a.ticket).ok,false);
  assert.equal(h.otp.status(other,b.ticket).ok,true);
  assert.equal(h.issue(other).ticket,b.ticket);
});
test('issue records contain neither raw code nor raw origin or session', () => {
  const h = otpFixture(); h.issue();
  const store = [...h.records];
  for (const [key,record] of store) {
    assert.ok(!key.includes(h.scope.ip) && !key.includes(h.scope.client));
    assert.ok(!Object.values(record).includes(h.scope.ip) && !Object.values(record).includes(h.scope.client));
    assert.ok(!Object.values(record).includes(h.outbox[0].code));
  }
});
