'use strict';

// Isolated security queue tests. The transport is a labelled fixture; these do
// not establish a real gateway connection or actual receipt on any device.
const test=require('node:test'),assert=require('node:assert/strict');
const {createFeishuSecurityQueue}=require('../src/server/feishu-security-queue');
const {createPrivateOtp}=require('../src/server/private-otp');
const {createQueue}=require('../feishuq');
const START=Date.parse('2026-11-30T10:00:00+08:00');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
  const f={time:START,channel:{id:'isolated-private',secret:'isolated-key',revision:1},
    authority:{primary:true,epoch:1},tasks:[],calls:[],states:[],current:true,
    transport:()=>Promise.resolve({ok:true,status:'accepted',msg:'success'}),guards:[],clockReads:[]};
  f.queue=createFeishuSecurityQueue({now:()=>f.clockReads.length?f.clockReads.shift():f.time,channel:()=>f.channel,authority:()=>f.authority,
    send:(...args)=>{f.calls.push(args);return f.transport(...args);},queueOptions:{
      minGap:1200,sleep:(ms,fn)=>f.tasks.push({ms,fn}),
      setTimer:fn=>{f.guards.push(fn);return f.guards.length;},clearTimer:()=>{}}});
  f.enqueue=(expiresAt=START+300000)=>f.queue.send({text:'隔离验证码 123456',expiresAt,isCurrent:()=>f.current},s=>f.states.push(s));
  f.dispatch=async()=>{assert.ok(f.tasks.length);const timer=f.tasks.shift();f.time+=timer.ms;timer.fn();await settle();};
  return f;
}

test('security traffic has a bounded independent lane while the ordinary queue is blocked',async()=>{
  const f=fixture(),ordinaryTasks=[];
  const ordinary=createQueue(()=>{}, {sleep:(_ms,fn)=>ordinaryTasks.push(fn),setTimer:()=>1,clearTimer:()=>{}});
  for(let i=0;i<150;i++)ordinary.send('ordinary '+i,()=>{});
  assert.equal(ordinary.size,149);assert.equal(ordinary.running,true);
  assert.equal(f.enqueue(),true);assert.equal(f.calls.length,0);
  await f.dispatch();assert.deepEqual(f.states,['accepted']);
  assert.equal(f.calls[0][0],'isolated-private');assert.match(f.calls[0][2],/123456/);
  assert.equal(ordinary.size,149);
  assert.doesNotMatch(JSON.stringify(f.queue.stats()),/123456|isolated-key|isolated-private/);
});

test('expiry, backwards clock, role epoch, channel replacement and request revocation block before any transport',async()=>{
  const changes=[f=>f.time=START+300000,f=>f.time=START-1,f=>f.authority.primary=false,
    f=>f.authority.epoch++,f=>f.channel.revision++,f=>f.channel.id='different',
    f=>f.channel.secret='changed',f=>f.current=false];
  for(const change of changes){
    const f=fixture();f.enqueue();change(f);await f.dispatch();
    assert.equal(f.calls.length,0);assert.deepEqual(f.states,['blocked']);
  }
});

test('unknown transport results never become accepted and are not automatically retried',async()=>{
  for(const transport of [()=>Promise.reject(Error('network timeout')),
    ()=>({ok:false,status:'unknown',msg:'timeout 429'}),()=>({ok:true}),()=>true,
    ()=>({ok:true,status:'accepted',msg:'送达结果未知 timeout'}),
    ()=>({ok:false,status:'rejected',msg:'timeout 429'})]){
    const f=fixture();f.transport=transport;f.enqueue();await f.dispatch();
    assert.deepEqual(f.states,['unknown']);assert.equal(f.calls.length,1);assert.equal(f.tasks.length,0);
    assert.equal(f.queue.stats().retried,0);
  }
});

test('a clock rollback after an already observed admission time revokes the queued request',async()=>{
  const f=fixture();f.clockReads=[START,START+1000,START+1000];f.enqueue();
  f.time=START+500;await f.dispatch();
  assert.equal(f.calls.length,0);assert.deepEqual(f.states,['blocked']);
});

test('a late transport acceptance cannot change a watchdog unknown result into delivery success',async()=>{
  const f=fixture();let finish;f.transport=()=>new Promise(resolve=>{finish=resolve;});
  f.enqueue();await f.dispatch();assert.equal(f.calls.length,1);
  f.guards[0]();assert.deepEqual(f.states,['unknown']);
  finish({ok:true,status:'accepted',msg:'ok'});await settle();
  assert.deepEqual(f.states,['unknown']);assert.equal(f.tasks.length,0);
});

test('a full security lane rejects excess work without exposing or dropping existing pending codes',async()=>{
  const f=fixture();for(let i=0;i<22;i++)f.enqueue();
  assert.equal(f.queue.stats().queued,20);assert.deepEqual(f.states,['failed']);
  assert.equal(f.calls.length,0);assert.equal(f.queue.stats().dropped,1);
  await f.dispatch();assert.equal(f.states.at(-1),'accepted');
});

test('the original OTP issuer supplies exact expiry and revokes queued codes on rotation and successful redemption',async()=>{
  const f=fixture(),records=new Map(),otp=createPrivateOtp({records,now:()=>f.time});
  const scope={account:'isolated-account',purpose:'reset-password',client:'isolated-device',ip:'local',binding:''};
  const sent=[];
  const sender=(code,minutes,callback,label,guard)=>{
    sent.push({code,minutes,guard});
    return f.queue.send({text:code,expiresAt:guard.expiresAt,isCurrent:guard.isCurrent},callback);
  };
  const first=otp.issue(scope,sender);assert.equal(first.ok,true);assert.equal(first.deliveryStatus,'pending');
  assert.equal(sent[0].guard.expiresAt,START+300000);
  f.time+=60001;
  const second=otp.issue(scope,sender);assert.equal(second.ticket,first.ticket);
  assert.equal(sent[1].guard.expiresAt,sent[0].guard.expiresAt);
  assert.equal(sent[0].guard.isCurrent(),false);assert.equal(sent[1].guard.isCurrent(),true);
  await f.dispatch();assert.equal(f.calls.length,0);
  await f.dispatch();assert.equal(f.calls.length,1);assert.equal(f.calls[0][2],sent[1].code);
  assert.equal(otp.status(scope,second.ticket).deliveryStatus,'accepted');
  assert.equal(otp.verify(scope,second.ticket,sent[1].code).ok,true);
  assert.equal(sent[1].guard.isCurrent(),false);
});

test('original OTP lockout and security-state invalidation revoke a still queued challenge',async()=>{
  for(const invalidate of ['tries','clear']){
    const f=fixture(),otp=createPrivateOtp({now:()=>f.time});
    const scope={account:'isolated',purpose:'new-device',client:'device',ip:'local',binding:'device'};
    let guard,code;
    const issued=otp.issue(scope,(value,_minutes,callback,_label,current)=>{
      guard=current;code=value;return f.queue.send({text:value,expiresAt:current.expiresAt,isCurrent:current.isCurrent},callback);
    });
    if(invalidate==='clear')otp.clear();else for(let i=0;i<3;i++)otp.verify(scope,issued.ticket,code==='123456'?'654321':'123456');
    assert.equal(guard.isCurrent(),false);await f.dispatch();assert.equal(f.calls.length,0);
  }
});

test('security admission requires a live challenge contract and does not round expiry from the displayed minute count',()=>{
  const f=fixture();
  assert.equal(f.queue.send({text:'123456',expiresAt:START+300001,isCurrent:()=>true},s=>f.states.push(s)),false);
  assert.equal(f.queue.send({text:'123456',expiresAt:START+300000},s=>f.states.push(s)),false);
  assert.deepEqual(f.states,['blocked','blocked']);assert.equal(f.calls.length,0);assert.equal(f.tasks.length,0);
});


test('asynchronous challenge guards are rejected without an unhandled rejection or a later send',async()=>{
  for(const isCurrent of [()=>Promise.resolve(true),()=>Promise.reject(Error('isolated async guard failure'))]){
    const f=fixture();
    assert.equal(f.queue.send({text:'isolated code',expiresAt:START+300000,isCurrent},status=>f.states.push(status)),false);
    await settle();
    assert.deepEqual(f.states,['blocked']);assert.equal(f.calls.length,0);assert.equal(f.tasks.length,0);
  }
});
