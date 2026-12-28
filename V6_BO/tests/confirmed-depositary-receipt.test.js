'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const {securityOf, lotAvailability} = require('../src/core/confirmed-position-projection');
const calendar = require('../config/research-calendar-2026.json');
const next = Date.parse('2026-12-18T10:30:00+08:00');
const available = security => lotAvailability({
  quantity: 200, buyDate: '2026-12-17', calendar, security
}, next).quantity;

test('MD02 depositary receipt does not inherit an ordinary A-share settlement assumption', () => {
  for (const prior of [undefined, {type:'a-share',exchange:'SSE',settlement:'T+1'}]) {
    const rule = securityOf('689009', prior);
    assert.equal(rule.type,'depositary-receipt');
    assert.equal(rule.exchange,'SSE');
    assert.equal(rule.verifiedExternal,false);
    assert.equal(available(rule),null);
  }
});

test('MD02 ordinary STAR shares retain their own rule and unrelated funds stay unknown', () => {
  assert.equal(available(securityOf('688001')),200);
  assert.equal(available(securityOf('510000')),null);
});
