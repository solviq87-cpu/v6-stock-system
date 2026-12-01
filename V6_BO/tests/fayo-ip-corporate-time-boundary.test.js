'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {clientIp,normalizeIp}=require('../src/server/trusted-proxy-ip');
const {corporateAction}=require('../src/core/corporate-actions');
const {validateSettlement,applySettlement}=require('../src/core/corporate-settlements');
const req=(peer,xff)=>({socket:{remoteAddress:peer},headers:{'x-forwarded-for':xff}});
const now=Date.parse('2026-11-05T10:00:00+08:00');
const event=overrides=>({eventId:'dividend',actionId:'action1',sourceRecordId:'record1',symbol:'600000',kind:'cash-dividend',source:'imported',provider:'test-fixture',effectiveDate:'2026-11-05',publishedAt:'2026-11-04T16:00:00+08:00',expectedQuantity:100,expectedCostBasis:1000,cashDelta:10,shareDelta:0,basisDelta:0,...overrides});
const bar=publishedAt=>({date:'2026-11-05',corporateAction:{type:'cash-and-shares',source:'test-fixture',netCashPerShare:.1,shareMultiplier:1,referenceClose:10,publishedAt,cashDate:'2026-11-05',sharesAvailableDate:'2026-11-05'}});
test('equivalent IPv6 literals collapse to the same authentication key',()=>{
 for(const s of ['2001:0DB8:0:0:0:0:0:8','2001:db8::8','2001:db8:0::8'])assert.equal(normalizeIp(s),'2001:db8::8');
});
test('all IPv4-mapped IPv6 spellings share the same IPv4 throttle identity',()=>{
 for(const s of ['::ffff:198.51.100.20','::FFFF:C633:6414','0:0:0:0:0:ffff:198.51.100.20'])assert.equal(normalizeIp(s),'198.51.100.20');
});
test('trusted proxy and client chain normalize equivalent addresses without honoring spoofed left hops',()=>{
 const trusted='2001:0db8:0:0:0:0:0:1,192.0.2.10';
 assert.equal(clientIp(req('2001:db8::1','10.1.1.1, ::FFFF:C633:6414, 0:0:0:0:0:ffff:192.0.2.10'),trusted),'198.51.100.20');
 assert.equal(clientIp(req('2001:db8::2','198.51.100.99'),trusted),'2001:db8::2');
});
test('legacy bar and settlement reject normalized 24-hour or impossible source dates',()=>{
 for(const t of ['2026-11-03T24:00:00+08:00','2026-09-31T16:00:00+08:00','2026-02-30T12:00:00Z']){
  assert.throws(()=>corporateAction(bar(t)),/权益证据/);
  assert.throws(()=>validateSettlement(event({publishedAt:t}),{now}),/日期|已知证据/);
 }
});
test('settlements require exact string security identity and valid decision clock',()=>{
 for(const symbol of [600000,[600000]])assert.throws(()=>validateSettlement(event({symbol}),{now}),/有效来源|日期/);
 for(const clock of [NaN,Infinity,null,-1])assert.throws(()=>validateSettlement(event(),{now:clock}),/日期|时钟/);
});
test('valid offset timestamps and exact opening boundary preserve existing rights behavior',()=>{
 for(const t of ['2026-11-04T16:00:00+08:00','2026-11-04 16:00:00+08:00','2026-11-05T09:30:00+08:00','2026-11-05T01:30Z']){
  assert.equal(corporateAction(bar(t)).publishedAt,t);
  assert.equal(validateSettlement(event({publishedAt:t}),{now}).publishedAt,t);
 }
 const account={cash:100,positions:{'600000':{quantity:100,lots:[{quantity:100,cost:1000,price:10,buyDate:'2026-11-04'}]}}};
 const result=applySettlement(account,event(),{now});assert.equal(result.account.cash,110);assert.equal(account.cash,100);
});
