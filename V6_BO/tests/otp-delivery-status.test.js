'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const s = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const sender = s.slice(s.indexOf('function pushVerifyCode('), s.indexOf('// 所有者口令的变更通知', s.indexOf('function pushVerifyCode(')));
const forgot = s.slice(s.indexOf("if (p === '/api/lock/forgot'"), s.indexOf("if (p === '/api/lock/otp-delivery'"));
const status = s.slice(s.indexOf("if (p === '/api/lock/otp-delivery'"), s.indexOf("if (p === '/api/lock/verify-code'"));
test('OTP private delivery reports pending/accepted/failed/unknown without public fallback', () => {
 assert.match(sender, /onDelivery\('accepted'|onDelivery\(status/);
 assert.match(sender, /'failed'/);
 assert.match(sender, /'unknown'/);
 assert.doesNotMatch(sender, /feishuSend\(|pushAll\(/);
});
test('OTP delivery state follows only the current challenge and returns no OTP code', () => {
  const h = require('./helpers/private-otp').otpFixture();
  const r = h.issue();
  assert.equal(h.otp.status(h.scope,r.ticket).deliveryStatus,'pending');
  h.tick(60001); h.issue();
  h.outbox[0].callback('failed');
  assert.equal(h.otp.status(h.scope,r.ticket).deliveryStatus,'pending');
  h.outbox[1].callback('accepted');
  const result=h.otp.status(h.scope,r.ticket);
  assert.equal(result.deliveryStatus,'accepted'); assert.equal(result.expiresIn,240);
  assert.equal(Object.values(result).includes(h.outbox[1].code),false);
});
test('OTP delivery route included in authentication request handling', () => {
 assert.match(s, /p === '\/api\/lock\/otp-delivery' \|\|\s+p === '\/api\/lock\/verify-code'/);
});
