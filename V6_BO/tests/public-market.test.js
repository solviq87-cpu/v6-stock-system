'use strict';
const test=require('node:test'),assert=require('node:assert/strict');const {parse,createPublicMarket:create,timestamp}=require('../src/core/public-market');
const now=timestamp('20261106100000');
function raw(id){if(id==='eastmoney')return JSON.stringify({rc:0,data:{f57:'600519',f43:10,f60:9,f47:123,f86:now/1000}});const a=Array(33).fill('0');if(id==='tencent'){a[2]='600519';a[3]='10';a[4]='9';a[6]='123';a[30]='20261106100000';return 'v_sh600519="'+a.join('~')+'";';}a[2]='9';a[3]='10';a[8]='12300';a[30]='2026-11-06';a[31]='10:00:00';return 'var hq_str_sh600519="'+a.join(',')+'";';}
test('three public quote formats normalize price, Shanghai timestamp and share volume',()=>{for(const id of ['tencent','eastmoney','sina']){const q=parse(id,raw(id),'600519');assert.equal(q.volume,12300);assert.equal(q.timestamp,now);assert.equal(q.price,10);}});
test('parsers reject code mismatch, malformed dates, blank prices and missing provider timestamp',()=>{assert.throws(()=>parse('tencent',raw('tencent'),'000001'));assert.throws(()=>timestamp('20260230100000'));const x=JSON.parse(raw('eastmoney'));delete x.data.f86;assert.throws(()=>parse('eastmoney',JSON.stringify(x),'600519'));assert.throws(()=>parse('sina','var hq_str_sh600519="";','600519'));});
test('public requests start in parallel, preserve HTTP403, and do not bypass denial',async()=>{const calls=[];const c=create({code:'600519',clock:()=>now,fetchImpl:url=>new Promise(resolve=>calls.push({url,resolve}))});const p=c.sync();assert.equal(calls.length,3);calls.forEach(({url,resolve})=>{const id=url.includes('gtimg')?'tencent':url.includes('eastmoney')?'eastmoney':'sina';resolve(id==='sina'?new Response('',{status:403}):new Response(raw(id)));});const r=await p;assert.equal(r.sources[2].error,'HTTP 403');assert.equal(r.analysis[0].status,'insufficient');assert.equal(r.verifiedLive,false);});
test('closed-market stale public snapshots retain raw time but never become realtime consensus',async()=>{const r=await create({code:'600519',clock:()=>now+3600000,fetchImpl:async url=>new Response(raw(url.includes('gtimg')?'tencent':url.includes('eastmoney')?'eastmoney':'sina'))}).sync();assert.ok(r.sources.every(s=>s.status==='stale-or-invalid'));assert.equal(r.sources[0].lastQuote.timestamp,now);assert.equal(r.analysis.length,0);});
test('public normalizer never evaluates quote javascript and restricts stock routing',()=>{assert.throws(()=>parse('sina','global.hacked=true','600519'));assert.throws(()=>create({code:'../../secret'}));assert.throws(()=>create({code:'000001&x=bad'}));});

test('Tencent close amount checks the reported CNY step for 920 without widening other boards',()=>{
 const {sameTencentCloseAmount:matches}=require('../src/core/public-market');
 assert.equal(matches('920045',612541200,612541220),true);
 assert.equal(matches('920438',225649300,225649250),true);
 assert.equal(matches('920438',225649300,225649249.99),false);
 assert.equal(matches('920438',225649300,225649350),false);
 assert.equal(matches('920045',612540000,612541220),false);
 for(const code of ['600045','000045','300045','688045']){
  assert.equal(matches(code,612541200,612541220),false);
  assert.equal(matches(code,612540000,612541220),true);
 }
 for(const value of [null,NaN,'612541220',Infinity])assert.equal(matches('920045',612541200,value),false);
 assert.equal(matches('920045',0,0),false);
});
