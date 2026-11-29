'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const { otpFixture, routeFixture } = require('./helpers/private-otp');

test('third input may be correct and consumes the OTP once', () => {
  const h=otpFixture(), { ticket }=h.issue();
  h.verify(ticket,'bad'); h.verify(ticket,'bad');
  const response=h.verify(ticket,h.outbox[0].code);
  assert.equal(response.ok,true); assert.equal(typeof response.resetToken,'string');
  assert.equal(h.verify(ticket,h.outbox[0].code).ok,false);
});
test('three incorrect inputs invalidate the ticket', () => {
  const h=otpFixture(), {ticket}=h.issue();
  for (let i=0;i<3;i++) assert.equal(h.verify(ticket,'bad').ok,false);
  assert.equal(h.records.has(ticket),false);
});
test('failed attempts advance only on incorrect input in the original request scope', () => {
  const h=otpFixture(), {ticket}=h.issue();
  assert.equal(h.verify(ticket,'bad',{...h.scope,account:'other'}).ok,false);
  assert.equal(h.records.get(ticket).tries,0);
  assert.equal(h.verify(ticket,'bad').ok,false); assert.equal(h.records.get(ticket).tries,1);
});
test('OTP and generated reset passwords use crypto.randomInt', () => {
  const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
  const module=fs.readFileSync(path.join(__dirname,'../src/server/private-otp.js'),'utf8');
  const start=source.indexOf("if (p === '/api/lock/reset-pwd'");
  const reset=source.slice(start,source.indexOf("if (p === '/api/",start+10));
  assert.match(reset,/AB\[crypto\.randomInt\(0, AB\.length\)\]/);
  assert.match(module,/crypto\.randomInt\(100000, 1000000\)/);
  assert.doesNotMatch(module+reset,/Math\.random\(\)/);
});
test('request budgets block repeated wrong identity and private sends across origins', () => {
  const h=routeFixture(), client=h.client();
  for (let i=0;i<5;i++) assert.equal(client.request('forgot',{phone:'wrong'}).ok,false);
  assert.match(client.request('forgot',{phone:h.state.phone}).error,/频繁/);
  for (let i=0;i<8;i++) assert.equal(h.client({ip:'origin'+i}).request('forgot',{phone:h.state.phone}).ok,true);
  assert.match(h.client({ip:'other'}).request('forgot',{phone:h.state.phone}).error,/频繁/);
});
