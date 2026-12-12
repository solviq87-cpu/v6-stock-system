'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createHistoryClock,createSessionReplay,START_AT}=require('../docs/validation/digital-twin-20261211/session-clock-control.cjs');
const at=time=>Date.parse('2026-11-13T'+time+'+08:00');

test('DTL history clock requires explicit valid start and bounded speed/elapsed',async()=>{
 for(const startAt of [undefined,NaN,Infinity,-1,'2026-11-13',1.5])assert.throws(()=>createHistoryClock({startAt}),/EXPLICIT_HISTORY_CLOCK/);
 const c=createHistoryClock({startAt:START_AT});
 for(const rate of [0,-1,1.5,65,NaN,Infinity,'4'])assert.throws(()=>c.setSpeed(rate),/SPEED_RANGE/);
 for(const delta of [-1,1.5,86400001,NaN,Infinity])await assert.rejects(c.advanceBy(delta),/DRIVER_ELAPSED/);
 assert.equal(c.status().virtualAt,START_AT);assert.equal(new c.Date().getTime(),START_AT);assert.equal(c.Date.now(),START_AT);
 assert.equal(new c.Date('2001-01-01T00:00:00Z').getTime(),978307200000);
});
test('DTL clock pause discards elapsed without firing or rescheduling same-time callbacks',async()=>{
 const c=createHistoryClock({startAt:START_AT}),events=[];
 c.setTimeout(()=>events.push(['first',c.Date.now()]),1000);c.setTimeout(()=>events.push(['second',c.Date.now()]),1000);
 c.pause();const r=await c.advanceBy(60000);assert.equal(r.discardedDriverMs,60000);assert.equal(r.advancedMs,0);
 assert.equal(c.status().virtualAt,START_AT);assert.equal(c.status().pendingTimers,2);assert.deepEqual(events,[]);
 c.resume();await c.advanceBy(999);assert.deepEqual(events,[]);await c.advanceBy(1);
 assert.deepEqual(events,[['first',START_AT+1000],['second',START_AT+1000]]);assert.equal(c.status().pendingTimers,0);
});
test('DTL actual boot and automatic session consumer stop while historical cursor pauses',async()=>{
 const r=createSessionReplay({startAt:START_AT}),before=r.boot();assert.equal(before.collectionEnabled,false);assert.equal(before.boots,1);
 r.clock.pause();await r.clock.advanceBy(1000);assert.deepEqual(r.snapshot().events,before.events);assert.deepEqual(r.snapshot().callbacks,[]);
 assert.equal(r.snapshot().session.kind,'pre-open');assert.equal(r.snapshot().vmDateNow,START_AT);assert.equal(r.snapshot().vmDefaultDate,START_AT);
 r.clock.resume();await r.clock.advanceBy(1000);const open=r.snapshot();assert.equal(open.session.kind,'auction');assert.equal(open.collectionEnabled,true);
 assert.deepEqual(open.callbacks.map(x=>x.kind),['refresh','scan','classification','battle-schedule']);assert.ok(open.callbacks.every(x=>x.virtualAt===at('09:15:00')));
 assert.equal(r.boot().boots,1);assert.deepEqual(r.snapshot().callbacks,open.callbacks);assert.equal(open.transportAttempts,0);
});
test('DTL paused lunch boundary continues the same original timer once without re-boot',async()=>{
 const r=createSessionReplay({startAt:at('11:29:59')});r.boot();const before=r.snapshot();r.clock.pause();await r.clock.advanceBy(7200000);
 assert.equal(r.snapshot().session.kind,'morning');assert.deepEqual(r.snapshot().events,before.events);
 r.clock.resume();await r.clock.advanceBy(1000);assert.equal(r.snapshot().session.kind,'lunch');assert.equal(r.snapshot().collectionEnabled,false);
 r.clock.setSpeed(64);await r.clock.advanceBy(84375);const after=r.snapshot();assert.equal(after.session.kind,'afternoon');assert.equal(after.boots,1);
 assert.deepEqual(after.events.map(e=>e.collectionEnabled),[true,false,true]);assert.equal(after.callbacks.filter(e=>e.kind==='scan').length,2);
});
test('DTL multiplier changes cursor advance and preserves every original phase at equal endpoint',async()=>{
 const a=createSessionReplay({startAt:START_AT}),b=createSessionReplay({startAt:START_AT});a.boot();b.boot();b.clock.setSpeed(4);
 await a.clock.advanceBy(1000);await b.clock.advanceBy(1000);assert.equal(a.snapshot().clock.virtualAt,START_AT+1000);assert.equal(b.snapshot().clock.virtualAt,START_AT+4000);
 await a.clock.advanceBy(at('15:00:00')-a.snapshot().clock.virtualAt);
 await b.clock.advanceBy((at('15:00:00')-b.snapshot().clock.virtualAt)/4);
 const x=a.snapshot(),y=b.snapshot();assert.deepEqual(x.events,y.events);assert.deepEqual(x.callbacks,y.callbacks);
 assert.deepEqual(x.events.map(e=>e.marketSession.kind),['auction','auction-break','morning','lunch','afternoon','after-close']);
 assert.equal(x.collectionEnabled,false);assert.equal(y.clock.speed,4);assert.equal(x.transportAttempts+y.transportAttempts,0);
});
test('DTL speed changes preserve cursor and cleared timers never resurrect',async()=>{
 const c=createHistoryClock({startAt:START_AT}),events=[];const id=c.setTimeout(()=>events.push('cleared'),100);c.clearTimeout(id);
 c.setTimeout(()=>events.push(c.Date.now()),500);c.setSpeed(4);assert.equal(c.status().virtualAt,START_AT);await c.advanceBy(100);c.setSpeed(1);await c.advanceBy(100);
 assert.deepEqual(events,[START_AT+500]);c.close();await assert.rejects(c.advanceBy(1),/CLOSED/);assert.throws(()=>c.resume(),/CLOSED/);
});
test('DTL frame loop rejects overlap and bounds runaway callbacks with failed cursor preserved',async()=>{
 const c=createHistoryClock({startAt:START_AT,maxCallbacks:3});let calls=0;
 function again(){calls++;c.setTimeout(again,0);}c.setTimeout(again,0);
 const pending=c.advanceBy(1000);await assert.rejects(c.advanceBy(1000),/BUSY/);assert.throws(()=>c.pause(),/BUSY/);
 await assert.rejects(pending,/CALLBACK_LIMIT/);assert.equal(calls,3);assert.equal(c.status().virtualAt,START_AT);assert.equal(c.status().failed,true);
 await assert.rejects(c.advanceBy(1000),/CALLBACK_LIMIT/);
 const f=createHistoryClock({startAt:START_AT,maxFrames:1});await f.advanceBy(0);await assert.rejects(f.advanceBy(0),/FRAME_LIMIT/);
});
test('DTL synchronous and async timer failures are surfaced without unhandled rejection',async()=>{
 for(const callback of [()=>{throw Error('synthetic-sync-failure');},async()=>{throw Error('synthetic-async-failure');}]){
  const c=createHistoryClock({startAt:START_AT});c.setTimeout(callback,10);await assert.rejects(c.advanceBy(20),/synthetic-.*-failure/);
  assert.equal(c.status().paused,true);assert.equal(c.status().virtualAt,START_AT+10);assert.equal(c.status().failed,true);
 }
});
test('DTL falsy thrown values remain terminal faults without losing their original value',async()=>{
 async function rejectedExactly(fn,value){let rejected=false;try{await fn();}catch(error){rejected=true;assert.ok(Object.is(error,value));}assert.equal(rejected,true);}
 function threwExactly(fn,value){let threw=false;try{fn();}catch(error){threw=true;assert.ok(Object.is(error,value));}assert.equal(threw,true);}
 for(const asynchronous of [false,true])for(const value of [0,null,undefined,false,'',NaN]){
  const c=createHistoryClock({startAt:START_AT});let laterCalls=0;
  c.setTimeout(asynchronous?async()=>{throw value;}:()=>{throw value;},10);
  c.setTimeout(()=>laterCalls++,15);
  await rejectedExactly(()=>c.advanceBy(20),value);
  assert.equal(c.status().failed,true);assert.equal(c.status().paused,true);assert.equal(c.status().virtualAt,START_AT+10);
  threwExactly(()=>c.resume(),value);threwExactly(()=>c.setSpeed(4),value);threwExactly(()=>c.setTimeout(()=>{},0),value);
  await rejectedExactly(()=>c.advanceBy(20),value);assert.equal(laterCalls,0);assert.equal(c.status().virtualAt,START_AT+10);
 }
});
