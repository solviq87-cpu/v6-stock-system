import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const {createTransportMonitor,followStateStream}=await import('data:text/javascript;base64,'+readFileSync(new URL('../public/nova/client.js',import.meta.url)).toString('base64'));
const require=createRequire(import.meta.url);
const {scan}=require('../scripts/fayo-api-inventory.cjs');
test('transport receipt is bounded, classified and contains no raw request path or payload',()=>{
 let t=0;const m=createTransportMonitor({clock:()=>t,wall:()=>10});
 for(let i=0;i<80;i++){const finish=m.begin('/api/research/private/path?secret=never-record','GET');t++;finish('ok',200);}
 const d=m.snapshot();assert.equal(d.windowSize,64);assert.equal(d.pending,0);assert.equal(d.groups.research.success,64);assert.equal(d.p95Ms,1);
 assert.equal(d.recent.length,8);assert.doesNotMatch(JSON.stringify(d),/private\/path|never-record/);
});
test('reset discards late observations, and returned receipts cannot mutate the monitor',()=>{
 const m=createTransportMonitor();const old=m.begin('/api/state','GET');m.reset();old('ok',200);
 assert.equal(m.snapshot().windowSize,0);const done=m.begin('/api/config','POST');done('business',200);done('ok',200);
 const d=m.snapshot();assert.equal(d.groups.configuration.failed,1);d.recent[0].outcome='ok';assert.equal(m.snapshot().recent[0].outcome,'business');
});
test('cancellation is not success or failure; missing latency remains unknown',()=>{
 let t=10;const m=createTransportMonitor({clock:()=>t});const a=m.begin('/api/kline','GET');t=5;a('cancelled',null);
 const d=m.snapshot();assert.equal(d.groups.history.cancelled,1);assert.equal(d.groups.history.failed,0);assert.equal(d.p95Ms,null);assert.equal(d.recent[0].ms,null);
});
test('real stream observer reports response failure, recovery, bytes and closure without payload',async()=>{
 const c=new AbortController(),m=createTransportMonitor();let opens=0;
 await followStateStream({signal:c.signal,open:async()=>++opens===1?new Response('',{status:403}):new Response(': ping\n\n',{headers:{'content-type':'text/event-stream'}}),
  invalidate:()=>{},observe:m.observe,wait:async()=>{if(opens===2)c.abort();}});
 const d=m.snapshot();assert.equal(d.stream.state,'stopped');assert.equal(d.stream.active,0);assert.equal(d.stream.attempts,2);assert.ok(d.stream.bytes>0);assert.ok(d.stream.lastReceivedAt>0);
});
test('inventory distinguishes handler and caller candidates without exporting query values',()=>{
 const r=scan('fixture.js',"if(p==='/api/state'){};api('/api/state?token=fixture',{method:'GET'});api('/api/config',{method:'POST'});api(dynamicPath);");
 assert.ok(r.rows.some(x=>x.kind==='handler-condition-candidate'&&x.path==='/api/state'));
 assert.ok(r.rows.some(x=>x.kind==='caller-literal'&&x.path==='/api/config'&&x.method==='POST'));
 assert.equal(r.dynamic.length,1);assert.doesNotMatch(JSON.stringify(r),/token=fixture/);
});
