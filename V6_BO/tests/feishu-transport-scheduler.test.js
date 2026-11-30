'use strict';

// Deterministic isolated transports only. No request reaches Feishu, and an
// accepted fixture response is not evidence of a recipient/device receipt.
const test=require('node:test'),assert=require('node:assert/strict');
const {createFeishuTransportScheduler}=require('../src/server/feishu-transport-scheduler');
const {createQueue}=require('../feishuq');
const {createFeishuSecurityQueue}=require('../src/server/feishu-security-queue');
const START=Date.parse('2026-11-30T10:00:00+08:00');
const flush=()=>new Promise(resolve=>setImmediate(resolve));

function fixture(options={}){
  const f={time:0,seq:0,timers:new Map(),calls:[],receipts:[]};
  f.later=(run,delay)=>{const id=++f.seq;f.timers.set(id,{at:f.time+delay,run});return id;};
  f.clear=id=>f.timers.delete(id);
  f.scheduler=createFeishuTransportScheduler({now:()=>f.time,setTimer:f.later,clearTimer:f.clear,...options});
  f.queueOptions={minGap:0,now:()=>START+f.time,sleep:(delay,run)=>f.later(run,delay),
    setTimer:f.later,clearTimer:f.clear,guardMs:10000};
  f.advance=async target=>{
    assert.ok(target>=f.time);
    for(let n=0;;n++){
      assert.ok(n<1000,'fixture timers must make bounded progress');
      const next=[...f.timers].sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];
      if(!next||next[1].at>target)break;
      f.timers.delete(next[0]);f.time=next[1].at;next[1].run();await flush();
    }
    f.time=target;await flush();
  };
  f.lane=(key,transport=(_text,done)=>done(true,'ok'),extra={})=>createQueue((text,done)=>{
    f.calls.push({key,text,at:f.time});transport(text,done);
  },{...f.queueOptions,...extra,scheduleAttempt:(_text,attempt)=>f.scheduler.schedule({key,...attempt})});
  f.security=(key='private-fixture',extra={})=>{
    const state={channel:{id:key,secret:'private-fixture-secret',revision:1},authority:{primary:true,epoch:1},
      current:true,receipts:[],transport:()=>({ok:true,status:'accepted',msg:'ok'})};
    state.queue=createFeishuSecurityQueue({channel:()=>state.channel,authority:()=>state.authority,
      now:()=>START+f.time,transportScheduler:f.scheduler,
      send:(id,_secret,text)=>{f.calls.push({key:id,text,at:f.time});return state.transport();},
      queueOptions:{...f.queueOptions,...extra}});
    state.enqueue=(text='isolated OTP',expiresAt=START+300000,callback=s=>state.receipts.push(s))=>
      state.queue.send({text,expiresAt,isCurrent:()=>state.current},callback);
    return state;
  };
  f.request=(key,text,priority='P2',reject=(reason,outcome)=>f.receipts.push({text,reason,outcome}))=>
    f.scheduler.schedule({key,priority,run:()=>f.calls.push({key,text,at:f.time}),reject});
  return f;
}

test('same-bot ordinary and OTP lanes share the 1200ms start interval without waiting for an ordinary receipt',async()=>{
  const f=fixture(),normal=f.lane('private-fixture',()=>{}, {minGap:1200}),security=f.security('private-fixture',{minGap:1200});
  normal.send('hung ordinary',()=>{});await f.advance(0);
  security.enqueue();await f.advance(1199);
  assert.deepEqual(f.calls.map(x=>[x.text,x.at]),[['hung ordinary',0]]);
  assert.equal(normal.running,true);
  await f.advance(1200);
  assert.deepEqual(f.calls.map(x=>[x.text,x.at]),[['hung ordinary',0],['isolated OTP',1200]]);
  assert.deepEqual(security.receipts,['accepted']);assert.equal(normal.running,true);
});

test('different bots have independent start capacity and shared stats disclose neither keys nor OTP text',async()=>{
  const f=fixture(),normal=f.lane('public-fixture'),security=f.security('private-fixture');
  normal.send('ordinary text',()=>{});security.enqueue('private fixture OTP');await f.advance(0);
  assert.deepEqual(f.calls.map(x=>x.at),[0,0]);assert.deepEqual(security.receipts,['accepted']);
  assert.doesNotMatch(JSON.stringify(f.scheduler.stats()),/public-fixture|private-fixture|OTP|secret/);
});

test('waiting P0 takes the next safe slot ahead of ordinary backlog, with FIFO within a priority',async()=>{
  const f=fixture();f.request('bot','first');
  f.request('bot','ordinary','P3');f.request('bot','risk','P1');
  f.request('bot','OTP first','P0');f.request('bot','OTP second','P0');
  await f.advance(1199);assert.equal(f.calls.length,1);
  await f.advance(4800);
  assert.deepEqual(f.calls.map(x=>[x.text,x.at]),[
    ['first',0],['OTP first',1200],['OTP second',2400],['risk',3600],['ordinary',4800]
  ]);
});

test('security expiry is rechecked after the shared wait, including the exact expiry boundary',async()=>{
  for(const expires of [1199,1200]){
    const f=fixture();f.request('private-fixture','already started');
    const security=f.security();security.enqueue('expired fixture',START+expires);
    await f.advance(1200);
    assert.equal(f.calls.length,1);assert.deepEqual(security.receipts,['blocked']);
    assert.equal(security.queue.stats().guarded,0);
  }
});

test('role, authority epoch, channel revision, destination, signing key and request changes revoke a waiting OTP',async()=>{
  for(const change of [s=>s.authority.primary=false,s=>s.authority.epoch++,s=>s.channel.revision++,
    s=>s.channel.id='replacement',s=>s.channel.secret='replacement',s=>s.current=false]){
    const f=fixture();f.request('private-fixture','already started');const security=f.security();
    security.enqueue();await f.advance(0);change(security);await f.advance(1200);
    assert.equal(f.calls.length,1);assert.deepEqual(security.receipts,['blocked']);
  }
});

test('ordinary authorization and evidence checks run at the platform slot, after the queued wait',async()=>{
  const f=fixture();let allowed=true,checks=0;
  f.request('bot','already started');
  const normal=f.lane('bot');normal.send('queued recommendation',(ok,info)=>f.receipts.push({ok,info}),
    {beforeSend:()=>{checks++;return {ok:allowed,why:'original evidence revoked'};}});
  await f.advance(0);assert.equal(checks,0);allowed=false;await f.advance(1200);
  assert.equal(checks,1);assert.equal(f.calls.length,1);assert.equal(f.receipts[0].ok,false);
  assert.match(f.receipts[0].info,/revoked/);
});

test('receipt watchdog begins only after the shared slot and cannot cause a ghost send while waiting',async()=>{
  const f=fixture();f.request('bot','already started');
  const normal=f.lane('bot',()=>{}, {guardMs:10});
  normal.send('waiting',(ok,info)=>f.receipts.push({ok,info}));
  await f.advance(1199);assert.equal(f.calls.length,1);assert.equal(f.receipts.length,0);
  assert.equal(normal.stats().guarded,0);
  await f.advance(1200);assert.equal(f.calls.length,2);assert.equal(f.receipts.length,0);
  await f.advance(1210);assert.equal(normal.stats().guarded,1);
  assert.equal(f.receipts.length,1);assert.match(f.receipts[0].info,/结果未知/);
  await f.advance(10000);assert.equal(f.calls.length,2);assert.equal(f.receipts.length,1);
});

test('dispatch hooks reject once and ignore a delayed or duplicated permit after cancellation',async()=>{
  const f=fixture();let permit,transport=0;
  const normal=createQueue((_text,done)=>{transport++;done(true,'ok');},
    {...f.queueOptions,scheduleAttempt:(_text,attempt)=>{permit=attempt;}});
  normal.send('cancelled',(ok,info)=>f.receipts.push({ok,info}));await f.advance(0);
  permit.reject('known dispatch failure');permit.run();permit.run();permit.reject('again');
  assert.equal(transport,0);assert.equal(f.receipts.length,1);assert.equal(normal.running,false);
  normal.send('single permit',(ok,info)=>f.receipts.push({ok,info}));await f.advance(0);
  permit.run();permit.run();permit.reject('too late');
  assert.equal(transport,1);assert.equal(f.receipts.length,2);assert.equal(f.receipts[1].ok,true);
});

test('a throwing scheduling hook cannot cause a late send and a throw after permit cannot resettle the receipt',async()=>{
  for(const afterPermit of [false,true]){
    const f=fixture();let permit;
    const normal=createQueue((text,done)=>{f.calls.push(text);done(true,'ok');},
      {...f.queueOptions,scheduleAttempt:(_text,attempt)=>{permit=attempt;if(afterPermit)attempt.run();throw Error('fixture schedule error');}});
    normal.send('scheduled',(ok,info)=>f.receipts.push({ok,info}));await f.advance(0);
    permit.run();assert.equal(f.calls.length,Number(afterPermit));assert.equal(f.receipts.length,1);
    assert.equal(f.receipts[0].ok,afterPermit);assert.equal(normal.running,false);
  }
});

test('unknown ordinary results are never retried and late successful callbacks do not duplicate a settlement',async()=>{
  const f=fixture();let callback;
  const normal=f.lane('private-fixture',(_text,done)=>{callback=done;},{guardMs:20,retry:2});
  normal.send('uncertain ordinary',(ok,info)=>{f.receipts.push({ok,info});throw Error('fixture consumer failure');});
  await f.advance(0);const security=f.security();security.enqueue();await f.advance(20);
  assert.equal(f.receipts.length,1);assert.match(f.receipts[0].info,/结果未知/);
  callback(false,'timeout 429');callback(true,'ok');
  await f.advance(1200);assert.deepEqual(security.receipts,['accepted']);
  assert.equal(f.calls.length,2);assert.equal(f.receipts.length,1);
  assert.equal(normal.stats().retried,0);assert.equal(normal.stats().callbackErrors,1);
});

test('a delayed security acceptance cannot overwrite a watchdog unknown after shared admission',async()=>{
  const f=fixture();f.request('private-fixture','already started');let response;
  const security=f.security('private-fixture',{guardMs:10});
  security.transport=()=>new Promise(resolve=>{response=resolve;});security.enqueue();
  await f.advance(1210);assert.deepEqual(security.receipts,['unknown']);
  response({ok:true,status:'accepted',msg:'ok'});await flush();
  assert.deepEqual(security.receipts,['unknown']);assert.equal(security.queue.stats().retried,0);
});

test('definite rate-limit retry reacquires shared capacity and rechecks evidence before another request',async()=>{
  const f=fixture();let allowed=true;
  const normal=f.lane('bot',(_text,done)=>done(false,'HTTP 429'),{retry:2});
  normal.send('rate-limited',(ok,info)=>f.receipts.push({ok,info}),{beforeSend:()=>allowed});
  await f.advance(0);f.request('bot','independent P0','P0');await f.advance(1200);
  assert.deepEqual(f.calls.map(x=>x.at),[0,1200]);allowed=false;
  await f.advance(2400);assert.equal(f.calls.length,2);assert.equal(f.receipts.length,1);
  assert.equal(normal.stats().retried,1);assert.match(f.receipts[0].info,/审核/);
});

test('full shared queue preserves existing P0 and admits security ahead of the lowest ordinary job',async()=>{
  const f=fixture({maxQueuedPerKey:2});f.request('bot','active');
  f.request('bot','ordinary old','P3',()=>{throw Error('fixture failed callback');});
  f.request('bot','P0 existing','P0');assert.equal(f.request('bot','P0 next','P0'),true);
  assert.equal(f.request('bot','ordinary rejected','P2'),false);
  assert.equal(f.scheduler.stats().queued,2);assert.equal(f.scheduler.stats().callbackErrors,1);
  await f.advance(2400);
  assert.deepEqual(f.calls.map(x=>x.text),['active','P0 existing','P0 next']);
  assert.equal(f.receipts.length,1);assert.match(f.receipts[0].reason,/队列已满/);
});

test('reentrant overflow callback cannot grow the queue beyond its bound or repeat a rejection',async()=>{
  const f=fixture({maxQueuedPerKey:1});f.request('bot','active');let rejected=0;
  f.request('bot','ordinary','P3',()=>{rejected++;f.request('bot','reentrant ordinary','P3');});
  f.request('bot','OTP','P0');
  assert.equal(f.scheduler.stats().queued,1);assert.equal(rejected,1);assert.equal(f.receipts.length,1);
  await f.advance(1200);assert.deepEqual(f.calls.map(x=>x.text),['active','OTP']);
});

test('idle bot history is retained until the interval and then released instead of growing without bound',async()=>{
  const f=fixture({maxKeys:2});f.request('bot A','first A');f.request('bot B','first B');
  assert.equal(f.request('bot C','rejected'),false);await f.advance(1199);assert.equal(f.scheduler.stats().keys,2);
  f.request('bot A','second A');await f.advance(1200);
  assert.equal(f.scheduler.stats().keys,1);assert.equal(f.request('bot C','new C'),true);
  await f.advance(2400);assert.equal(f.scheduler.stats().keys,0);
  assert.deepEqual(f.calls.map(x=>[x.text,x.at]),[['first A',0],['first B',0],['second A',1200],['new C',1200]]);
});

test('invalid or backward clocks fail closed, cancel pending slots and ignore stale timer callbacks',async()=>{
  for(const invalid of [-1,NaN,Infinity]){
    const f=fixture();f.request('bot','active');f.request('bot','pending');
    const stale=[...f.timers.values()][0].run;f.time=invalid;
    assert.equal(f.request('other','rejected'),false);stale();
    assert.equal(f.calls.length,1);assert.equal(f.receipts.length,2);
    assert.equal(f.scheduler.stats().faulted,true);assert.equal(f.scheduler.stats().keys,0);
  }
  const f=fixture();await f.advance(10);f.request('bot','active');f.request('bot','pending');
  f.time=9;assert.equal(f.request('bot','rollback'),false);assert.equal(f.calls.length,1);
});

test('timer installation failure rejects pending work and cannot release an unsafe later slot',()=>{
  let calls=0;const receipts=[];
  const scheduler=createFeishuTransportScheduler({now:()=>0,setTimer:()=>{throw Error('timer fixture failure');}});
  scheduler.schedule({key:'bot',run:()=>calls++,reject:(reason,outcome)=>receipts.push({reason,outcome})});
  assert.equal(scheduler.schedule({key:'bot',run:()=>calls++,reject:(reason,outcome)=>receipts.push({reason,outcome})}),false);
  assert.equal(calls,1);assert.equal(receipts.length,1);assert.equal(receipts[0].outcome,'blocked');
  assert.equal(scheduler.stats().faulted,true);
});

test('unexpected throwing dispatch is unknown, consumes its interval and never auto-retries',async()=>{
  const f=fixture();
  f.scheduler.schedule({key:'bot',run:()=>{f.calls.push({text:'possibly started',at:f.time});throw Error('429');},
    reject:(reason,outcome)=>f.receipts.push({reason,outcome})});
  f.request('bot','next');await f.advance(1200);
  assert.equal(f.receipts.length,1);assert.equal(f.receipts[0].outcome,'unknown');
  assert.match(f.receipts[0].reason,/结果未知/);assert.deepEqual(f.calls.map(x=>x.at),[0,1200]);
});

test('synchronous evidence or transport work cannot shorten the next actual request-start interval',async()=>{
  const f=fixture();
  f.scheduler.schedule({key:'bot',run:()=>{f.time=900;f.calls.push({text:'first actual start',at:f.time});},reject:()=>{}});
  f.request('bot','next actual start');await f.advance(2099);assert.equal(f.calls.length,1);
  await f.advance(2100);assert.deepEqual(f.calls.map(x=>x.at),[900,2100]);
});

test('a transport that starts then throws a plain error reports unknown to upstream callbacks without leaking error text',async()=>{
  for(const shared of [false,true]){
    const f=fixture();let late;
    const options={...f.queueOptions,retry:2};
    if(shared)options.scheduleAttempt=(_text,attempt)=>f.scheduler.schedule({key:'bot',...attempt});
    const normal=createQueue((text,done)=>{f.calls.push(text);late=done;throw Error('plain failure private-secret-sentinel');},options);
    normal.send('possibly sent',(ok,info)=>f.receipts.push({ok,info}));await f.advance(0);
    assert.equal(f.calls.length,1);assert.equal(f.receipts.length,1);
    assert.equal(f.receipts[0].ok,false);assert.match(f.receipts[0].info,/送达结果未知/);
    assert.doesNotMatch(f.receipts[0].info,/sentinel/);assert.equal(normal.stats().retried,0);
    late(true,'ok');await f.advance(10000);assert.equal(f.receipts.length,1);assert.equal(f.calls.length,1);
  }
});

test('invalid scheduler requests and unsafe limits reject without evaluating arbitrary priority objects',()=>{
  for(const options of [{minGap:0},{minGap:-1},{minGap:NaN},{maxQueuedPerKey:0},{maxKeys:0},{now:0}])
    assert.throws(()=>createFeishuTransportScheduler(options),TypeError);
  const f=fixture();let coerced=false;
  f.request('bot','first');f.request('bot','untrusted priority',{toString(){coerced=true;return 'P0';}});
  assert.equal(coerced,false);
  for(const key of ['',null,{},'x'.repeat(513)])assert.equal(f.request(key,'invalid'),false);
  assert.equal(f.receipts.length,4);assert.ok(f.receipts.every(x=>x.outcome==='blocked'));
});
