'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {operationalHealthFailures:read}=require('../src/core/operational-health-failures');
const now=Date.parse('2026-12-10T06:00:00Z');
test('recent actual failure is visible, zero results and old failures are not faults',()=>{
 const rows=read({now,labels:{pool:'精选池',zero:'零结果',old:'旧失败'},tasks:{pool:{ok:false,t:now,error:'PRIVATE_WEBHOOK'},zero:{ok:true,n:0,t:now},old:{ok:false,t:now-900001}}});
 assert.equal(rows.length,1);assert.match(rows[0],/精选池/);assert.doesNotMatch(rows[0],/PRIVATE_WEBHOOK/);
});
test('missing news coverage and rejected push are distinct from gateway acceptance',()=>{
 assert.equal(read({now,news:{status:'unknown',checkedAt:now},lastPush:{ret:false,t:now}}).length,2);
 assert.equal(read({now,lastPush:{ret:true,sent:true,t:now}}).length,0);
});
test('unknown labels, future clocks and invalid clocks cannot produce notices',()=>{
 assert.deepEqual(read({now,tasks:{unknown:{ok:false,t:now}}}),[]);
 assert.deepEqual(read({now,lastPush:{ret:false,t:now+1}}),[]);
 assert.deepEqual(read({now:NaN}),[]);
});
