'use strict';
// Batch-40 #7: a delivery-unknown outcome may already have reached the
// receiver, so it must never be auto-retried or re-dispatched. All
// transports here are fixtures; nothing is really sent.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {createQueue}=require('../feishuq');
const {createFeishuSecurityQueue}=require('../src/server/feishu-security-queue');
const {createFeishuTransportScheduler}=require('../src/server/feishu-transport-scheduler');

function fakeClockQueue(sendOnce,options={}){
  let time=1000,seq=0;const timers=new Map();
  const later=(delay,run)=>{const id=++seq;timers.set(id,{at:time+delay,run});return id;};
  const queue=createQueue(sendOnce,{minGap:0,guardMs:25000,p0PreemptMs:3000,retry:2,
    now:()=>time,sleep:later,setTimer:(run,delay)=>later(delay,run),
    clearTimer:id=>timers.delete(id),log:{warn(){},error(){}},...options});
  const advanceTo=target=>{for(;;){const due=[...timers].filter(([,t])=>t.at<=target)
    .sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;timers.delete(due[0]);time=due[1].at;due[1].run();}time=target;};
  return {queue,advanceTo};
}

test('watchdog timeout settles unknown once and never retries, late receipt is ignored',()=>{
  const calls=[],receipts=[];let lateDone;
  const {queue,advanceTo}=fakeClockQueue((text,done)=>{calls.push(text);lateDone=done;});
  queue.send('ordinary',(ok,info)=>receipts.push([ok,info]),{priority:'P2'});
  advanceTo(1000);assert.deepEqual(calls,['ordinary']);
  advanceTo(1000+25000); // watchdog fires: unknown, queue released
  assert.equal(receipts.length,1);assert.equal(receipts[0][0],false);
  assert.match(receipts[0][1],/送达结果未知.*超时/);
  lateDone(true,'ok'); // the hung transport finally answers
  advanceTo(1000+120000);
  assert.deepEqual(calls,['ordinary']);assert.equal(receipts.length,1);
  assert.equal(queue.stats().retried,0);assert.equal(queue.stats().guarded,1);
});

test('P0 preemption settles the hung ordinary job unknown without retry or re-dispatch',()=>{
  const calls=[],receipts=[];
  const {queue,advanceTo}=fakeClockQueue((text,done)=>{calls.push(text);
    if(text==='risk')done(true,'ok');/* ordinary receipt never arrives */});
  queue.send('ordinary',(ok,info)=>receipts.push(['ordinary',ok,info]),{priority:'P2'});
  advanceTo(1000);advanceTo(10000); // preempt timer fired with no P0 waiting: no-op
  assert.deepEqual(calls,['ordinary']);assert.deepEqual(receipts,[]);
  queue.send('risk',(ok,info)=>receipts.push(['risk',ok,info]),{priority:'P0'});
  advanceTo(10000);advanceTo(10000+120000);
  assert.deepEqual(calls,['ordinary','risk']);
  assert.equal(receipts[0][1],false);assert.match(receipts[0][2],/送达结果未知.*抢占/);
  assert.deepEqual(receipts[1],['risk',true,'ok']);
  assert.equal(queue.stats().retried,0);
});

test('unknown transport wording carrying a copied 429 is not retried; definite rate limit still is',()=>{
  for(const info of ['送达结果未知：HTTP 429 too many requests','结果未知：timeout 429',
    'HTTP 502 too many requests','断连 11232']){
    const calls=[],receipts=[];
    const {queue,advanceTo}=fakeClockQueue((text,done)=>{calls.push(text);done(false,info);});
    queue.send('ordinary',(ok,msg)=>receipts.push([ok,msg]),{priority:'P2'});
    advanceTo(1000);advanceTo(1000+120000);
    assert.deepEqual(calls,['ordinary'],info);assert.equal(receipts.length,1,info);
    assert.equal(queue.stats().retried,0,info);
  }
  // Contrast: a definite rate-limit rejection was provably not delivered,
  // so the bounded retry must survive the unknown guard.
  const calls=[],receipts=[];let attempts=0;
  const {queue,advanceTo}=fakeClockQueue((text,done)=>{calls.push(text);
    if(++attempts===1)return done(false,'429 too many requests');done(true,'ok');});
  queue.send('ordinary',(ok,msg)=>receipts.push([ok,msg]),{priority:'P2'});
  advanceTo(1000);advanceTo(1000+120000);
  assert.deepEqual(calls,['ordinary','ordinary']);
  assert.deepEqual(receipts,[[true,'ok']]);assert.equal(queue.stats().retried,1);
});

test('synchronous transport throw settles unknown and is not retried',()=>{
  const calls=[],receipts=[];
  const {queue,advanceTo}=fakeClockQueue(text=>{calls.push(text);throw Error('request exploded after end');});
  queue.send('ordinary',(ok,info)=>receipts.push([ok,info]),{priority:'P2'});
  advanceTo(1000);advanceTo(1000+120000);
  assert.deepEqual(calls,['ordinary']);assert.equal(receipts.length,1);
  assert.equal(receipts[0][0],false);assert.match(receipts[0][1],/送达结果未知/);
  assert.equal(queue.stats().retried,0);
});

test('upper-layer unknown classifier covers every producer wording and keeps definite rejects releasable',()=>{
  const source=fs.readFileSync(require.resolve('../server'),'utf8');
  const start=source.indexOf('function sendResultUnknown(');assert.ok(start>=0);
  const context={};vm.createContext(context);
  vm.runInContext(source.slice(start,source.indexOf('\n}\n',start)+2),context);
  const unknown=context.sendResultUnknown;
  // The transport scheduler's own unknown wording, captured from the real
  // scheduler rather than copied, must hold the dedup reservation.
  const scheduler=createFeishuTransportScheduler({minGap:1});
  let rejected=null;
  scheduler.schedule({key:'fixture-bot',priority:'P2',
    run(){throw Error('fixture outbound failure');},
    reject:(message,outcome)=>{rejected={message,outcome};}});
  assert.equal(rejected.outcome,'unknown');
  assert.equal(unknown(rejected.message),true,rejected.message);
  for(const info of ['送达结果未知：普通消息回执挂起被重大风险通知抢占',
    '送达结果未知：发送超时（25000ms 未回调）','结果未知：私密安全请求异常',
    'HTTP 502','HTTP 408','断连','回执互相矛盾','socket error','私密通道回执未确认',
    'ETIMEDOUT','网络异常: connect fail'])
    assert.equal(unknown(info),true,info);
  // Definite not-delivered outcomes must still release quota/dedup so the
  // next round may re-dispatch: rate limit, business rejection, and every
  // pre-dispatch block that explicitly says 未发送.
  for(const info of ['code=9499 too many request','HTTP 429','HTTP 400',
    'code=19001 bad request','机器人地址无效（缺少 /open-apis/bot/v2/hook/ 部分）',
    '未配置飞书机器人地址','发送队列已满，该条未发送','入队记录未确认，该条未发送',
    '通知档案不可用，该条未发送','SMTP 550: mailbox unavailable',''])
    assert.equal(unknown(info),false,info);
});

test('security lane cannot be given a retry through queueOptions',async()=>{
  for(const [receipt,expected] of [
    [{ok:false,status:'rejected',msg:'too many requests'},'failed'],
    [{ok:false,status:'unknown',msg:'timeout 429'},'unknown']]){
    let calls=0;const states=[],tasks=[];
    const queue=createFeishuSecurityQueue({
      channel:()=>({id:'isolated-private',secret:'isolated-key',revision:0}),
      authority:()=>({primary:true,epoch:0}),
      send:()=>{calls++;return receipt;},
      queueOptions:{retry:2,minGap:0,sleep:(ms,fn)=>tasks.push(fn),
        setTimer:()=>1,clearTimer:()=>{}}});
    assert.equal(queue.send({text:'隔离验证码',expiresAt:Date.now()+60000,
      isCurrent:()=>true},state=>states.push(state)),true);
    for(let n=0;n<10&&tasks.length;n++){tasks.shift()();
      await new Promise(resolve=>setImmediate(resolve));}
    assert.equal(calls,1,JSON.stringify(receipt));
    assert.deepEqual(states,[expected]);
    assert.equal(queue.stats().retried,0);
  }
});
