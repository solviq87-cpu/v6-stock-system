'use strict';

// Actual server wiring, original queues, shared scheduler, security lane and
// receipt parser. Only HTTPS I/O, persisted authority and clocks are fixtures.
// No external network call or device-receipt certification occurs here.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const Q=require('../feishuq'),Scheduler=require('../src/server/feishu-transport-scheduler');
const Security=require('../src/server/feishu-security-queue');
const source=fs.readFileSync(require.resolve('../server'),'utf8');
const BASE='https://open.feishu.cn/open-apis/bot/v2/hook/';
const START=Date.parse('2026-11-30T10:00:00+08:00');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function fn(name){const a=source.indexOf('function '+name+'('),b=source.indexOf('\n}\n',a)+2;
  assert.ok(a>=0&&b>a,'actual server function '+name);return source.slice(a,b);}
function section(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);
  assert.ok(a>=0&&b>a,'actual server section '+start);return source.slice(a,b);}

function fixture(){
  const f={time:0,sequence:0,timers:new Map(),calls:[],logs:[],epoch:1,revision:1,replica:false,
    mode:'accepted',schedulers:[],publicReceipts:[],otpReceipts:[]};
  f.later=(run,ms)=>{const id=++f.sequence;f.timers.set(id,{at:f.time+ms,run});return id;};
  const clear=id=>f.timers.delete(id);
  const queueClock={now:()=>START+f.time,sleep:(ms,run)=>f.later(run,ms),setTimer:f.later,clearTimer:clear};
  class Clock extends Date{constructor(...args){super(...(args.length?args:[START+f.time]));}static now(){return START+f.time;}}
  const https={request(options,respond){
    const handlers={};
    return {on(name,handler){handlers[name]=handler;return this;},setTimeout(){},destroy(){},
      end(body){
        const payload=JSON.parse(body.toString()),text=payload.content.text;
        const call={id:options.path.split('/').at(-1),text,payload,at:f.time};f.calls.push(call);
        const mode=typeof f.mode==='function'?f.mode(call):f.mode;
        const finish=(status=200,receipt={code:0,msg:'success'})=>{
          const responses={};respond({statusCode:status,on(name,handler){responses[name]=handler;return this;}});
          responses.data?.(JSON.stringify(receipt));responses.end?.();
        };
        call.finish=finish;call.error=message=>handlers.error?.(Error(message));
        if(mode==='throw-after-end')throw Error('fixture private transport detail');
        if(mode!=='hang')finish();
      }};
  }};
  const config={pushRole:'primary',feishuWebhook:BASE+'public-fixture',feishuSecret:'public-signing-fixture',
    feishuSecWebhook:BASE+'private-fixture',feishuSecSecret:'private-signing-fixture',feishuPublicRevision:1,feishuPrivateRevision:1};
  const context={S:{config},process:{env:{}},Date:Clock,Buffer,crypto,
    feishuSettings:require('../src/server/feishu-settings'),
    classifyFeishuReceipt:require('../src/core/feishu-receipt').classifyFeishuReceipt,
    userConfigStore:{verify:()=>f.revision},isReplica:()=>f.replica,
    stripHtmlTags:value=>value,phoneStore:()=>({masked:'fixture'}),pushLog:(...args)=>f.logs.push(args),
    prepareRecommendationDelivery:()=>({canRecommend:true}),
    console:{warn(){},error(){},log(){}},
    require(name){
      if(name==='https')return https;
      if(name==='./feishuq.js')return {createQueue:(send,options)=>Q.createQueue(send,{...options,...queueClock})};
      if(name==='./src/server/feishu-transport-scheduler')return {createFeishuTransportScheduler(options){
        const scheduler=Scheduler.createFeishuTransportScheduler({...options,now:()=>f.time,setTimer:f.later,clearTimer:clear});
        f.schedulers.push(scheduler);return scheduler;
      }};
      if(name==='./src/server/feishu-security-queue')return {createFeishuSecurityQueue:options=>Security.createFeishuSecurityQueue({
        ...options,now:()=>START+f.time,queueOptions:{...options.queueOptions,...queueClock}})};
      if(name==='./src/research/shortline-notice-scheduler')return {noticeAuthorityVersion:()=>f.epoch};
      throw Error('unexpected module/network request: '+name);
    }};
  const c=vm.createContext(context);
  for(const name of ['feishuChannel','feishuId','feishuSecId','feishuSecReady','feishuProbeSend',
    'feishuProbeAuthority','feishuProbe','feishuSendOnce','feishuSend','pushVerifyCode','sendResultUnknown'])
    vm.runInContext(fn(name),c);
  vm.runInContext(section("const FSQ = require('./feishuq.js');",'// opts.priority'),c);
  vm.runInContext('let _feishuSecurityQueue=null;\n'+fn('feishuSecurityQueue'),c);
  f.c=c;f.config=config;f.https=https;
  f.queues=vm.runInContext('({ordinary:_fsPrivateQueue,public:_fsQueue,shared:feishuTransportScheduler})',c);
  f.public=(text,options)=>c.feishuSend(text,(ok,msg)=>f.publicReceipts.push({ok,msg}),options);
  f.private=(text,options={})=>c.feishuSendPrivate(text,options);
  f.probe=(text='isolated direct probe',guard)=>c.feishuProbe('private-fixture','private-signing-fixture',text,undefined,guard);
  f.otp=(guard={expiresAt:START+300000,isCurrent:()=>true})=>
    c.pushVerifyCode('123456',5,status=>f.otpReceipts.push(status),'隔离验证',guard);
  f.advance=async target=>{
    assert.ok(target>=f.time,'deterministic clock must not move backwards');
    for(let n=0;;n++){
      assert.ok(n<1000,'bounded server timer progress');
      const next=[...f.timers].sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];
      if(!next||next[1].at>target)break;
      f.timers.delete(next[0]);f.time=next[1].at;next[1].run();await flush();
    }
    f.time=target;await flush();
  };
  return f;
}

function authorizationCodeEndpoint(f){
  const route=section("  if (p === '/api/auth/code' && req.method === 'POST') {",'  // 用授权码兑换设备令牌');
  f.editor=true;f.ordinaryCodeAttempts=0;
  Object.assign(f.c,{AUTH_CODES:new Map(),clientIp:()=> 'isolated-address',
    accessSecret:{hash:'isolated-account-hash',gen:1},privateOtp:require('../src/server/private-otp').createPrivateOtp(),
    requireEditor:()=>f.editor,isEditorReq:()=>f.editor,json:(_res,value)=>value,
    pushAll:(text,_force,options)=>{f.ordinaryCodeAttempts++;void f.private(text,options);return true;}});
  for(const name of ['_genCode','_sweepCodes','authCodeAccountBinding','currentAuthCode'])vm.runInContext(fn(name),f.c);
  const handle=vm.runInContext('(function(req,res,body){const p="/api/auth/code";'+route+'})',f.c);
  return role=>handle({method:'POST'},{setHeader(){}},JSON.stringify({token:'isolated-editor',role:role||'edit'}));
}

test('actual authorization code notification uses the security lane while ordinary I/O is hung',async()=>{
  const f=fixture(),issue=authorizationCodeEndpoint(f);
  f.mode=call=>call.text==='hung ordinary'?'hang':'accepted';
  void f.private('hung ordinary');await f.advance(0);
  const issued=issue();assert.equal(issued.ok,true);assert.equal(issued.expMin,5);
  assert.equal(f.c.AUTH_CODES.get(issued.code).exp,START+300000,'redemption uses the requested original five-minute deadline');
  await f.advance(1200);
  assert.equal(f.ordinaryCodeAttempts,0,'credentials must not enter pushAll ordinary quotas or response queue');
  assert.equal(f.calls.length,2);assert.equal(f.calls[1].id,'private-fixture');
  assert.ok(f.calls[1].text.includes(issued.code));assert.equal(f.calls[1].at,1200);
  assert.equal(f.queues.ordinary.running,true);assert.doesNotMatch(JSON.stringify(f.logs),new RegExp(issued.code));
});

for(const change of ['redeemed','replaced','expired','permission','role','expiry-extended'])
  test('actual authorization code notification refuses '+change+' while waiting for a transport slot',async()=>{
    const f=fixture(),issue=authorizationCodeEndpoint(f);await f.probe('occupy');
    const issued=issue(),grant=f.c.AUTH_CODES.get(issued.code);await f.advance(0);
    if(change==='redeemed')f.c.AUTH_CODES.delete(issued.code);
    if(change==='replaced')f.c.AUTH_CODES.set(issued.code,{...grant});
    if(change==='expired')grant.exp=START+1;
    if(change==='permission')f.editor=false;
    if(change==='role')grant.role='view';
    if(change==='expiry-extended')grant.exp+=600000;
    await f.advance(1200);
    assert.equal(f.calls.length,1,'stale authorization code must not start a private request');
    assert.equal(f.ordinaryCodeAttempts,0);
    assert.doesNotMatch(JSON.stringify(f.logs),new RegExp(issued.code));
  });

test('actual authorization code notification keeps uncertain transport unknown and does not replay',async()=>{
  const f=fixture(),issue=authorizationCodeEndpoint(f);f.mode='throw-after-end';
  const issued=issue();await f.advance(15000);
  assert.equal(f.ordinaryCodeAttempts,0);assert.equal(f.calls.length,1);
  assert.equal(f.c.AUTH_CODES.has(issued.code),true,'unknown delivery does not issue or consume a replacement grant');
  assert.ok(f.logs.some(row=>row[2]?.note==='网关状态未知'));
  assert.doesNotMatch(JSON.stringify(f.logs),new RegExp(issued.code));
});

test('actual private, OTP and direct probe use one scheduler with one 1200ms slot per request',async()=>{
  const f=fixture();f.mode=call=>call.text==='hung ordinary'?'hang':'accepted';
  f.private('hung ordinary');await f.advance(0);
  assert.equal(f.otp(),true);const direct=f.probe();f.public('independent public');
  await f.advance(0);
  assert.equal(f.schedulers.length,1);assert.equal(f.calls.length,2,'different public bot has its own capacity');
  await f.advance(1199);assert.equal(f.otpReceipts.length,0);
  await f.advance(1200);assert.deepEqual(f.otpReceipts,['accepted']);
  await f.advance(2400);assert.equal((await direct).ok,true);
  assert.deepEqual(f.calls.filter(call=>call.id==='private-fixture').map(call=>call.at),[0,1200,2400]);
  assert.equal(f.queues.ordinary.running,true,'ordinary response is still outstanding');
  assert.equal(f.queues.shared.stats().granted,4,'no lane reacquires a second platform slot');
  assert.equal(f.calls[1].id,'public-fixture');
  assert.doesNotMatch(JSON.stringify(f.queues.shared.stats()),/fixture|123456/);
});

test('actual queued public messages use the shared scheduler and wait exactly one interval',async()=>{
  const f=fixture();f.public('first public');f.public('second public');
  await f.advance(0);await f.advance(1199);assert.equal(f.calls.length,1);
  await f.advance(1200);assert.deepEqual(f.calls.map(call=>call.at),[0,1200]);
  assert.equal(f.queues.shared.stats().granted,2);assert.ok(f.publicReceipts.every(r=>r.ok));
});

test('actual private waiting job refuses changed channel or replica before the raw request',async()=>{
  for(const mutate of [f=>{f.config.feishuSecWebhook=BASE+'replacement';},
    f=>{f.config.feishuSecSecret='changed';},f=>{f.config.feishuPrivateRevision++;},f=>{f.replica=true;}]){
    const f=fixture();await f.probe('occupy');const waiting=f.private('must not send');await f.advance(0);
    mutate(f);await f.advance(1200);assert.equal((await waiting).ok,false);assert.equal(f.calls.length,1);
  }
});

test('actual public guard cannot redirect an old slot by changing channel inside beforeSend',async()=>{
  const f=fixture();
  f.public('must not redirect',{beforeSend:()=>{f.config.feishuWebhook=BASE+'replacement';return true;}});
  await f.advance(0);assert.equal(f.calls.length,0);assert.equal(f.publicReceipts.length,1);
  assert.equal(f.publicReceipts[0].ok,false);assert.match(f.publicReceipts[0].msg,/通道配置已变更/);
});

test('actual OTP lane rechecks expiry, challenge, role epoch and channel while waiting for shared capacity',async()=>{
  for(const kind of ['expires','challenge','epoch','channel','replica']){
    const f=fixture();await f.probe('occupy');let current=true;
    f.otp({expiresAt:START+(kind==='expires'?1200:300000),isCurrent:()=>current});await f.advance(0);
    if(kind==='challenge')current=false;
    if(kind==='epoch')f.epoch++;
    if(kind==='channel')f.config.feishuPrivateRevision++;
    if(kind==='replica')f.replica=true;
    await f.advance(1200);assert.deepEqual(f.otpReceipts,['blocked']);assert.equal(f.calls.length,1);
  }
});

test('actual direct probe rejects changed persisted revision, role epoch, replica and unavailable store while waiting',async()=>{
  for(const mutate of [f=>f.revision++,f=>f.epoch++,f=>{f.replica=true;},
    f=>{f.config.pushRole='replica';},f=>{f.c.userConfigStore.verify=()=>{throw Error('private store unavailable');};}]){
    const f=fixture();await f.probe('occupy');const waiting=f.probe('must not send');
    mutate(f);await f.advance(1200);const receipt=await waiting;
    assert.equal(receipt.ok,false);assert.equal(receipt.status,'rejected');assert.equal(f.calls.length,1);
  }
});

test('actual direct probe rechecks its request guard after waiting and accepts only synchronous true',async()=>{
  for(const result of ['revoked','promise','rejected-promise','object','throw']){
    const f=fixture();await f.probe('occupy');let allowed=true;
    const guard=()=>result==='promise'?Promise.resolve(true):result==='rejected-promise'?Promise.reject(Error('fixture rejection')):
      result==='object'?{ok:true}:result==='throw'?(()=>{throw Error('fixture guard failure');})():allowed;
    const waiting=f.probe('must not send',guard);allowed=false;await f.advance(1200);
    assert.equal((await waiting).status,'rejected');assert.equal(f.calls.length,1);
  }
});

test('actual direct probe repeats authority review after the request guard mutates the role epoch',async()=>{
  const f=fixture();const result=await f.probe('must not send',()=>{f.epoch++;return true;});
  assert.equal(result.status,'rejected');assert.equal(f.calls.length,0);
});

test('actual direct guarded probe still sends an authorized unchanged request through the raw signature path',async()=>{
  const f=fixture();const result=await f.probe('authorized',()=>true);
  assert.equal(result.status,'accepted');assert.equal(f.calls.length,1);
  const payload=f.calls[0].payload;
  const expected=crypto.createHmac('sha256',payload.timestamp+'\nprivate-signing-fixture').update('').digest('base64');
  assert.equal(payload.sign,expected);assert.equal(f.queues.shared.stats().granted,1);
});

test('actual raw private request that throws after starting preserves the unknown outcome',async()=>{
  const f=fixture();f.mode='throw-after-end';const result=f.private('possibly started');await f.advance(0);
  const receipt=await result;assert.equal(receipt.ok,false);assert.match(receipt.msg,/送达结果未知/);
  assert.equal(f.c.sendResultUnknown(receipt.msg),true);assert.doesNotMatch(receipt.msg,/private transport detail/);
  assert.equal(f.calls.length,1);assert.equal(f.queues.ordinary.stats().retried,0);
});

test('actual pending public message must not send after its primary authority is revoked',async()=>{
  const f=fixture();f.public('first');await f.advance(0);f.public('revoked');f.replica=true;
  await f.advance(1200);assert.equal(f.calls.length,1);assert.equal(f.publicReceipts.at(-1).ok,false);
});

for(const lane of ['public','private'])test('actual '+lane+' queue rejects an old authority generation after return to primary',async()=>{
    const f=fixture();let pending;
    if(lane==='public'){f.public('first');await f.advance(0);f.public('old generation');}
    else{await f.probe('first');pending=f.private('old generation');await f.advance(0);}
    f.replica=true;f.epoch++;f.replica=false;
    await f.advance(1200);assert.equal(f.calls.length,1,lane+' must reject old generation');
    if(pending)assert.equal((await pending).ok,false);else assert.equal(f.publicReceipts.at(-1).ok,false);
});


test('actual queued OTP refuses an unavailable configuration store after enqueue',async()=>{
  const f=fixture();await f.probe('occupy');f.otp();await f.advance(0);
  f.c.userConfigStore.verify=()=>{throw Error('isolated unavailable configuration');};
  await f.advance(1200);
  assert.equal(f.calls.length,1,'an unverifiable configuration must not authorize another request');
  assert.deepEqual(f.otpReceipts,['blocked']);
});

test('actual queued OTP refuses a changed persisted configuration revision after enqueue',async()=>{
  const f=fixture();await f.probe('occupy');f.otp();await f.advance(0);
  f.revision++;
  await f.advance(1200);
  assert.equal(f.calls.length,1,'the captured configuration revision must still be authoritative');
  assert.deepEqual(f.otpReceipts,['blocked']);
});

for(const mutation of ['expiry','epoch','replica','channel'])
  test('actual queued OTP refuses '+mutation+' changed during its challenge guard',async()=>{
    const f=fixture();await f.probe('occupy');let checks=0;
    f.otp({expiresAt:START+1500,isCurrent:()=>{
      if(++checks===2){
        if(mutation==='expiry')f.time=1500;
        if(mutation==='epoch')f.epoch++;
        if(mutation==='replica')f.replica=true;
        if(mutation==='channel')f.config.feishuPrivateRevision++;
      }
      return true;
    }});
    await f.advance(1500);
    assert.equal(checks,2);
    assert.equal(f.calls.length,1,'challenge evaluation must not authorize a stale lease');
    assert.deepEqual(f.otpReceipts,['blocked']);
  });
