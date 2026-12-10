'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createPrivateOtp}=require('../src/server/private-otp');
const {otpFixture}=require('./helpers/private-otp');
test('wall-clock reversal invalidates an OTP and cannot revive it after the clock recovers',()=>{
 const h=otpFixture(),first=h.issue(),code=h.outbox[0].code;
 h.tick(-60000);assert.equal(h.verify(first.ticket,code).ok,false);
 h.tick(60001);assert.equal(h.otp.status(h.scope,first.ticket).ok,false);
 const next=h.issue();assert.equal(next.ok,true);assert.notEqual(next.ticket,first.ticket);
});
test('observed reversal invalidates already exchanged one-time grants',()=>{
 const h=otpFixture(),first=h.issue(),grant=h.verify(first.ticket,h.outbox[0].code);
 assert.equal(grant.ok,true);h.tick(-1);assert.equal(h.otp.grant(h.scope,grant.otpToken,false),false);
 h.tick(2);assert.equal(h.otp.grant(h.scope,grant.otpToken,true),false);
});
test('queued codes and late receipts cannot revive a ticket on an intermediate clock reversal',()=>{
 const h=otpFixture();let guard,report;
 const first=h.otp.issue(h.scope,(_code,_minutes,callback,_label,context)=>{guard=context;report=callback;return true;});
 h.tick(30000);assert.equal(h.otp.status(h.scope,first.ticket).ok,true);
 h.tick(-10000);assert.equal(guard.isCurrent(),false);report('accepted');
 h.tick(10001);assert.equal(h.otp.status(h.scope,first.ticket).ok,false);
});
test('invalid clocks never create or dispatch a challenge',()=>{
 for(const clock of [()=>NaN,()=>Infinity,()=>-1,()=>8e15,()=>String(Date.now()),()=>{throw Error('synthetic clock');}]){
  let sends=0;const records=new Map(),otp=createPrivateOtp({records,now:clock});
  const scope={account:'fixture',purpose:'reset-password',client:'fixture',ip:'127.0.0.1',binding:''};
  assert.equal(otp.issue(scope,()=>{sends++;return true;}).ok,false);assert.equal(sends,0);assert.equal(records.size,0);
 }
});
test('clock failures revoke temporary authority without resetting rate-limit budgets',()=>{
 const h=otpFixture();assert.equal(h.otp.takeBudget('fixture','one',1),true);
 h.tick(-1);assert.equal(h.otp.takeBudget('fixture','one',1),false);
 h.tick(2);assert.equal(h.otp.takeBudget('fixture','one',1),false);
});
test('a reversal during synchronous dispatch cannot return an apparently valid ticket',()=>{
 const h=otpFixture();let guard;
 const issued=h.otp.issue(h.scope,(_code,_minutes,report,_label,context)=>{guard=context;h.tick(-1);report('accepted');return true;});
 assert.equal(issued.ok,false);assert.equal(guard.isCurrent(),false);
 h.tick(2);assert.equal(h.records.size,0);
});
test('a forward jump past the original deadline during dispatch does not return a usable ticket',()=>{
 const h=otpFixture();let guard;
 const issued=h.otp.issue(h.scope,(_code,_minutes,_report,_label,context)=>{guard=context;h.tick(300000);return true;});
 assert.equal(issued.ok,false);assert.equal(guard.isCurrent(),false);assert.equal(h.records.size,0);
});
