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
 assert.deepEqual(read({now:Number.MAX_SAFE_INTEGER}),[]);
});

test('actual original pool execution failure reaches health collector without TASK_RULE or raw errors',async()=>{
 const trace=require('../src/core/runtime-trace').createRuntimeTrace({clock:()=>now});
 await assert.rejects(trace.async('task.pool',async()=>{throw Error('PRIVATE_TOKEN_AND_URL');}));
 const rows=read({now,trace:trace.read({recent:128})});
 assert.equal(rows.length,1);assert.match(rows[0],/精选池扫描/);assert.doesNotMatch(rows[0],/PRIVATE_TOKEN|URL/);
 await trace.async('task.pool',async()=>{});
 assert.deepEqual(read({now,trace:trace.read({recent:128})}),[]);
});
test('source unknown is visible while normal zero results, superseded and active stages are not faults',async()=>{
 const trace=require('../src/core/runtime-trace').createRuntimeTrace({clock:()=>now});
 await trace.async('market.history',async span=>span.mark('unknown','SOURCE_UNAVAILABLE'));
 assert.match(read({now,trace:trace.read({recent:128})})[0],/历史行情采集/);
 await trace.async('market.history',async span=>span.mark('skipped','NO_CANDIDATE'));
 assert.deepEqual(read({now,trace:trace.read({recent:128})}),[]);
 const active=trace.begin('task.pool');
 assert.deepEqual(read({now,trace:trace.read({recent:128})}),[]);active.end();
});
test('trace requires bounded original scope, allowed stage and valid nonfuture interval',()=>{
 const span={stage:'task.pool',status:'failed',startedAt:now-2,finishedAt:now};
 const trace={schemaVersion:1,scope:'this-process-observed-stages',spans:[span]};
 assert.equal(read({now,trace}).length,1);
 for(const changed of [{scope:'client-supplied'},{spans:Array(129).fill(span)},
  {spans:[{...span,stage:'unregistered PRIVATE'}]},{spans:[{...span,finishedAt:now+1}]},
  {spans:[{...span,startedAt:now+1}]},{spans:[{...span,finishedAt:now-900001,startedAt:now-900002}]}])
  assert.deepEqual(read({now,trace:{...trace,...changed}}),[]);
});
