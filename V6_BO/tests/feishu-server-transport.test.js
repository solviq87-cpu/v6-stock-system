'use strict';

// Actual server wiring, original queues, shared scheduler, security lane and
// receipt parser. Only HTTPS I/O, persisted authority and clocks are fixtures.
// No external network call or device-receipt certification occurs here.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const http=require('node:http'),os=require('node:os'),path=require('node:path');
const {sessionHeaderToken}=require('../src/server/session-header-token');
const {pushLogKey,mergePushLogs}=require('../_pushlog_durable');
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
  f.archiveRows=[];f.archiveCapture=rows=>{f.archiveRows.push(...structuredClone(rows));return true;};
  const logRows=()=>Object.defineProperty([],'archiveOriginal',{value:rows=>f.archiveCapture(rows)});
  f.later=(run,ms)=>{const id=++f.sequence;f.timers.set(id,{at:f.time+ms,run});return id;};
  const clear=id=>f.timers.delete(id);
  const queueClock={now:()=>START+f.time,sleep:(ms,run)=>f.later(run,ms),setTimer:f.later,clearTimer:clear};
  class Clock extends Date{constructor(...args){super(...(args.length?args:[START+f.time]));}static now(){return START+f.time;}}
  const https={request(options,respond){
    const handlers={};let call;
    return {on(name,handler){handlers[name]=handler;return this;},setTimeout(){},destroy(){if(call)call.destroyed=(call.destroyed||0)+1;},
      end(body){
        const payload=JSON.parse(body.toString()),text=payload.content.text;
        call={id:options.path.split('/').at(-1),text,payload,at:f.time};f.calls.push(call);
        const mode=typeof f.mode==='function'?f.mode(call):f.mode;
        const open=(status=200)=>{
          const responses={};respond({statusCode:status,on(name,handler){responses[name]=handler;return this;},
            destroy(){call.responseDestroyed=(call.responseDestroyed||0)+1;}});
          call.chunk=value=>responses.data?.(value);call.responseEnd=()=>responses.end?.();
          call.responseError=()=>responses.error?.(Error('isolated late response'));
          return responses;
        };
        const finish=(status=200,receipt={code:0,msg:'success'})=>{const responses=open(status);
          responses.data?.(JSON.stringify(receipt));responses.end?.();};
        call.open=open;
        call.finish=finish;call.error=message=>handlers.error?.(Error(message));
        if(mode==='throw-after-end')throw Error('fixture private transport detail');
        if(mode!=='hang')finish();
      }};
  }};
  const config={pushRole:'primary',feishuWebhook:BASE+'public-fixture',feishuSecret:'public-signing-fixture',
    feishuSecWebhook:BASE+'private-fixture',feishuSecSecret:'private-signing-fixture',feishuPublicRevision:1,feishuPrivateRevision:1};
  const context={S:{config},PUSH_LOG:logRows(),process:{env:{}},Date:Clock,Buffer,crypto,setTimeout:f.later,clearTimeout:clear,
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
      if(name==='node:perf_hooks')return {performance:{now:()=>f.time}};
      if(name==='./src/server/feishu-delivery-audit')return require('../src/server/feishu-delivery-audit');
      if(name==='./src/server/feishu-archive-admission')return require('../src/server/feishu-archive-admission');
      if(name==='./src/server/settings-paths')return require('../src/server/settings-paths');
      if(name==='./src/core/notification-delivery-view')return require('../src/core/notification-delivery-view');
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

async function persistedFixture(t){
  const f=fixture(),dir=fs.mkdtempSync(path.join(os.tmpdir(),'feishu-generation-receipt-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'pushlog.json'),releases=[],sse=[];
  Object.assign(f.c,{fs,PUSH_LOG_FILE:file,PUSH_LOG:Object.defineProperty([],'archiveOriginal',{value:rows=>f.archiveCapture(rows)}),_pushLogTimer:null,MSG_STAT:{blocked:0},_pushLast:{},
    dataCapOf:()=>500,mirrorDurable(){},readJsonSafe:file=>JSON.parse(fs.readFileSync(file,'utf8')),
    prepareRecommendationDelivery:text=>({ok:true,text,kind:'other-purpose'}),
    redactSecrets:value=>value,extractStockCodes:()=>['600000'],inManualPush:()=>false,
    msgGate:()=>({ok:true,release:()=>{releases.push('message');return true;}}),
    inQuietHours:()=>false,sseSendEdit:()=>sse.push('edit'),sseSend:()=>sse.push('public'),
    privReady:()=>f.c.feishuSecReady(),feishuSecMask:()=> '[isolated route]',
    govReleaseAll:rows=>{releases.push(...rows);},modDayRelease:kind=>releases.push(kind),
    feishuReady:()=>true,mailReady:()=>false,
    isLocalReq:()=>false,clientIp:()=> 'isolated-address',roleOf:token=>token==='fixture-editor'?'edit':'view',
    todayStr:()=>new Date(START+f.time+28800000).toISOString().slice(0,10),
    dayKeyOf:at=>new Date(at+28800000).toISOString().slice(0,10),pushGovStat:()=>({}),
    json(res,value){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(value));}});
  for(const name of ['atomicWrite','pushLogFlush','pushTitle','pushLog','pushIsOutStatus','pushAll','requireEditor'])
    vm.runInContext(fn(name),f.c);
  // The original one-line authorization predicate, with only the role reader
  // isolated. This does not claim a production login or approved phone.
  const auth=source.indexOf('function isEditorReq(');
  vm.runInContext(source.slice(auth,source.indexOf('\n',auth)),f.c);
  const route=section("  if (p === '/api/push-log' && req.method === 'GET') {",'  // 次日作战计划');
  const handle=vm.runInContext('(function(req,res,u){const p=u.pathname;'+route+'})',f.c);
  const server=http.createServer((req,res)=>{
    try{req.__tok=sessionHeaderToken(req);handle(req,res,new URL(req.url,'http://127.0.0.1'));}
    catch(error){res.writeHead(500);res.end(JSON.stringify({fixtureError:error.message}));}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const read=(token='fixture-editor')=>new Promise((resolve,reject)=>{
    const req=http.get({hostname:'127.0.0.1',port:server.address().port,path:'/api/push-log',agent:false,
      headers:{'X-QD-Token':token}},res=>{let body='';res.on('data',chunk=>{body+=chunk;});res.on('end',()=>{
        try{assert.equal(res.statusCode,200,body);resolve(JSON.parse(body));}catch(error){reject(error);}
      });});req.on('error',reject);
  });
  return Object.assign(f,{file,releases,sse,read,send:(text,opts)=>f.c.pushAll(text,false,opts),
    disk:()=>JSON.parse(fs.readFileSync(file,'utf8')),
    reload(){f.c.PUSH_LOG.length=0;vm.runInContext(section('try {\n  const _loaded = readJsonSafe(PUSH_LOG_FILE', '// ④ 本地耐久化：'),f.c);}});
}

test('stage4 K02 original private producer, pushlog writer, persisted reload and protected HTTP retain one frozen unknown binding without extra rows',async t=>{
  const f=await persistedFixture(t);f.mode='hang';
  const refs=[{code:'600000',type:'isolated-original-event',ts:START,signalId:'a'.repeat(64)}];
  let receipts=0;
  assert.equal(f.send('isolated private original event 600000',{private:true,signalRefs:refs,
    onReceipt(receipt){receipts++;receipt.deliveryAudit={secret:'must-not-leave'};throw Error('isolated consumer callback failure');}}),true);
  await f.advance(0);assert.equal(f.calls.length,1);assert.deepEqual(f.sse,['edit']);
  f.config.feishuPrivateRevision=9;f.config.feishuSecWebhook=BASE+'replacement-private';f.revision=12;f.epoch=4;
  f.calls[0].error('ETIMEDOUT isolated receipt');await flush();
  assert.equal(receipts,1);assert.equal(f.calls.length,1);assert.deepEqual(f.releases,[]);
  const saved=f.disk();assert.equal(saved.length,1,'auditing must not add attempt rows or alter the existing retention budget');
  const row=saved[0];assert.match(row.status,/送达结果未知/);assert.deepEqual(row.extra.signalRefs,refs);
  assert.equal(row.deliveryAudit.recipientClass,'private');assert.equal(row.deliveryAudit.channelRevision,1);
  assert.equal(row.deliveryAudit.authorityRevision,1);assert.equal(row.deliveryAudit.authorityEpoch,1);
  assert.equal(row.deliveryAudit.attemptCount,1);assert.ok(row.deliveryAudit.events.length<=8);
  assert.ok(row.deliveryAudit.events.every(event=>event.at===START&&event.channelRevision===1));
  const before=fs.readFileSync(f.file),key=pushLogKey(row);f.reload();
  const read=await f.read();assert.equal(read.ok,true);assert.equal(read.log.length,1);
  assert.equal(read.log[0].deliveryStatus,'unconfirmed');assert.equal(read.log[0].receiverConfirmed,false);
  assert.deepEqual(read.log[0].deliveryAudit,row.deliveryAudit);assert.equal(pushLogKey(read.log[0]),key);
  assert.equal(mergePushLogs(read.log,saved,500).length,1);
  const viewer=await f.read('fixture-viewer');assert.equal(viewer.ok,false);assert.equal(viewer.readOnly,true);assert.equal(viewer.log,undefined);
  assert.equal(f.calls.length,1,'loading persisted metadata or reading it cannot issue another send');
  assert.deepEqual(fs.readFileSync(f.file),before,'reload and HTTP are read-only');
  assert.doesNotMatch(JSON.stringify(row.deliveryAudit),/private-fixture|replacement-private|signing-fixture|webhook|secret|token|must-not-leave/i);
});

test('stage4 K02 public original outcome persists its own binding while old records stay unbound after configuration replacement',async t=>{
  const f=await persistedFixture(t);f.mode='hang';
  const legacy={ts:START-1,status:'⚠️ 送达结果未知(私密)',title:'legacy unknown',channel:'飞书·私密'};
  f.c.PUSH_LOG.push(legacy);
  assert.equal(f.send('isolated public original event',{public:true}),true);
  await f.advance(0);assert.equal(f.calls.length,1);assert.equal(f.calls[0].id,'public-fixture');
  f.config.feishuPublicRevision=8;f.config.feishuWebhook=BASE+'replacement-public';f.revision=10;f.epoch=9;
  f.calls[0].finish();await flush();
  const saved=f.disk();assert.equal(saved.length,2);assert.equal(saved[0].channel,'飞书');
  assert.equal(saved[0].deliveryAudit.recipientClass,'public');assert.equal(saved[0].deliveryAudit.channelRevision,1);
  assert.equal(saved[0].deliveryAudit.authorityRevision,1);assert.equal(saved[0].deliveryAudit.authorityEpoch,1);
  assert.equal(saved[1].deliveryAudit,undefined);f.reload();
  const result=await f.read();assert.equal(result.log[0].deliveryStatus,'gateway-accepted');
  assert.equal(result.log[0].receiverConfirmed,false);assert.equal(result.log[1].deliveryAudit,undefined);
  assert.equal(result.log[1].deliveryStatus,'unconfirmed');assert.equal(f.calls.length,1);
});

test('stage4 K02 private original in-flight receipt retains the attempted frozen route generation after current configuration changes',async()=>{
  const f=fixture();f.mode='hang';
  const pending=f.private('isolated private binding receipt');
  await f.advance(0);assert.equal(f.calls.length,1);assert.equal(f.calls[0].id,'private-fixture');
  f.config.feishuPrivateRevision=9;f.config.feishuSecWebhook=BASE+'replacement-private';f.revision=10;f.epoch=8;
  f.calls[0].finish();await flush();const result=await pending;
  assert.equal(result.ok,true);assert.equal(result.msg,'ok');
  assert.ok(result.deliveryAudit,'the actual sender must return its original job binding, not current settings');
  assert.equal(result.deliveryAudit.recipientClass,'private');assert.equal(result.deliveryAudit.channelRevision,1);
  assert.equal(result.deliveryAudit.authorityRevision,1);assert.equal(result.deliveryAudit.authorityEpoch,1);
  assert.equal(result.deliveryAudit.events.filter(event=>event.phase==='attempt').length,1);
  assert.equal(result.deliveryAudit.events.filter(event=>event.phase==='receipt').at(-1).gatewayStatus,'accepted');
  const events=result.deliveryAudit.events;
  assert.ok(events.length>=2);assert.ok(events.every(event=>event.channelRevision===1&&event.authorityRevision===1&&event.authorityEpoch===1));
  assert.doesNotMatch(JSON.stringify({events,audit:result.deliveryAudit}),/private-fixture|replacement-private|signing-fixture|webhook|secret|token/i);
});

test('stage4 K02 public original receipt carries its frozen route binding independently of private settings and returns no recipient identity',async()=>{
  const f=fixture();f.mode='hang';let result;
  f.c.feishuSend('isolated public binding receipt',(ok,msg,deliveryAudit)=>{result={ok,msg,deliveryAudit};});
  await f.advance(0);assert.equal(f.calls.length,1);assert.equal(f.calls[0].id,'public-fixture');
  f.config.feishuPublicRevision=7;f.config.feishuPrivateRevision=99;f.config.feishuWebhook=BASE+'replacement-public';f.revision=3;f.epoch=6;
  f.calls[0].error('ETIMEDOUT isolated');await flush();
  assert.equal(result.ok,false);assert.match(result.msg,/ETIMEDOUT/);
  assert.ok(result.deliveryAudit,'a transport-unknown result must retain the actual original attempt binding');
  assert.equal(result.deliveryAudit.recipientClass,'public');assert.equal(result.deliveryAudit.channelRevision,1);
  assert.equal(result.deliveryAudit.authorityRevision,1);assert.equal(result.deliveryAudit.authorityEpoch,1);
  assert.equal(result.deliveryAudit.events.filter(event=>event.phase==='receipt').at(-1).gatewayStatus,'unknown');
  const events=result.deliveryAudit.events;
  assert.ok(events.length>=2);assert.ok(events.every(event=>event.recipientClass==='public'&&event.channelRevision===1));
  assert.doesNotMatch(JSON.stringify({events,audit:result.deliveryAudit}),/public-fixture|replacement-public|signing-fixture|webhook|secret|token/i);
});

test('stage4 K02 original retry records only actual attempts and changed configuration cannot invent a second attempt',async()=>{
  for(const changed of [false,true]){
    const f=fixture();f.mode='hang';const pending=f.private('isolated original retry binding');
    await f.advance(0);assert.equal(f.calls.length,1);
    f.calls[0].finish(429,{code:19024,msg:'too many request'});await flush();
    if(changed){f.config.feishuPrivateRevision=2;f.config.feishuSecWebhook=BASE+'replacement-private';}
    else f.mode='accepted';
    await f.advance(1500);const result=await pending;
    assert.equal(result.ok,!changed);assert.equal(f.calls.length,changed?1:2);
    assert.equal(result.deliveryAudit.attemptCount,changed?1:2);
    assert.equal(result.deliveryAudit.events.filter(event=>event.phase==='attempt').length,changed?1:2);
    assert.ok(result.deliveryAudit.events.every(event=>event.channelRevision===1));
    assert.equal(result.deliveryAudit.events.find(event=>event.phase==='receipt').gatewayStatus,'rejected');
    assert.equal(result.deliveryAudit.events.at(-1).phase,'settled');
    assert.equal(result.deliveryAudit.events.at(-1).gatewayStatus,null);
    assert.equal(result.deliveryAudit.events.at(-1).queueOutcome,changed?'rejected':'accepted');
    if(!changed)assert.deepEqual(result.deliveryAudit.events.filter(event=>event.phase==='attempt').map(event=>event.at),[START,START+1500]);
  }
});

test('ordinary private and public queue admission refuses I/O when its original archive cannot accept the job',async()=>{
  for(const channel of ['private','public']){
    const f=fixture();f.archiveCapture=()=>false;
    const pending=channel==='private'?f.private('isolated archive refusal'):f.public('isolated archive refusal');
    await f.advance(0);assert.equal(f.calls.length,0);
    const receipt=channel==='private'?await pending:f.publicReceipts[0];
    assert.equal(receipt.ok,false);assert.match(receipt.msg,/未发送/);
  }
});

test('archive refusal applies bounded queue backpressure instead of retaining an ever-growing live backlog',async()=>{
  const f=fixture();f.archiveCapture=()=>{throw Error('isolated storage unavailable');};
  const pending=Array.from({length:50},()=>f.private('isolated bounded refusal'));
  assert.equal(f.queues.ordinary.size,0);await f.advance(0);
  assert.equal(f.calls.length,0);assert.equal((await Promise.all(pending)).every(r=>r.ok===false),true);
});

test('dispatch reservation precedes the network and an unsaved actual receipt becomes unknown without retry',async()=>{
  const f=fixture();let reserved=false;
  f.archiveCapture=rows=>{for(const row of rows){
    const phase=row.extra?.deliveryReservation?.phase;
    if(phase==='receipt')throw Error('isolated receipt persistence failed');
    f.archiveRows.push(structuredClone(row));
  }return true;};
  f.mode=()=>{reserved=f.archiveRows.some(row=>row.extra?.deliveryReservation?.phase==='reserved');return 'accepted';};
  const pending=f.private('isolated receipt refusal');await f.advance(0);const result=await pending;
  assert.equal(reserved,true);assert.equal(result.ok,false);assert.match(result.msg,/送达结果未知/);
  await f.advance(10000);assert.equal(f.calls.length,1);assert.equal(f.queues.ordinary.stats().retried,0);
});

test('stage4 K02 bounded audit retains only actual safe metadata, immutable zero revisions and explicit unknown values',()=>{
  const {createFeishuDeliveryAudit,MAX_EVENTS,MAX_ATTEMPTS}=require('../src/server/feishu-delivery-audit');
  let at=START;const authority={revision:0,epoch:0,secret:'must-not-leave',webhook:'must-not-leave'};
  const audit=createFeishuDeliveryAudit({recipientClass:'private',channelRevision:0,authority,capturedAt:at,clock:()=>at});
  authority.revision=99;authority.epoch=99;
  for(let n=0;n<MAX_ATTEMPTS;n++){const attempt=audit.attempt();at++;audit.receipt(attempt,'unknown');}
  assert.equal(audit.attempt(),null);const snapshot=audit.settle('unknown');
  assert.equal(snapshot.attemptCount,3);assert.equal(snapshot.truncated,true);assert.ok(snapshot.events.length<=MAX_EVENTS);
  assert.equal(snapshot.channelRevision,0);assert.equal(snapshot.authorityRevision,0);assert.equal(snapshot.authorityEpoch,0);
  assert.throws(()=>{snapshot.events[0].channelRevision=99;},TypeError);
  assert.doesNotMatch(JSON.stringify(snapshot),/must-not-leave|secret|webhook/);
  const missing=createFeishuDeliveryAudit({recipientClass:'public',channelRevision:'must-not-leave',authority:{revision:-1},capturedAt:0,
    clock:()=>{throw Error('isolated clock unavailable');}}).settle('unknown');
  assert.equal(missing.channelRevision,null);assert.equal(missing.authorityRevision,null);assert.equal(missing.authorityEpoch,null);
  assert.equal(missing.capturedAt,null);assert.equal(missing.events[0].at,null);assert.equal(missing.events[0].attemptNo,null);
  assert.equal(missing.events[0].gatewayStatus,null);assert.equal(missing.events[0].queueOutcome,'unknown');
});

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

for(const channel of ['public','private'])for(const failure of ['no-socket','drip','oversize'])
  test('actual '+channel+' request bounds '+failure+' before watchdog, retains unknown and releases later work',async()=>{
    const f=fixture();f.mode='hang';let result,count=0;
    if(channel==='public')f.c.feishuSend('bounded original', (ok,msg)=>{result={ok,msg};count++;});
    else f.private('bounded original').then(r=>{result=r;count++;});
    await f.advance(0);const first=f.calls[0],limit=channel==='public'?15000:8000;
    if(failure!=='no-socket')first.open();
    if(failure==='oversize'){first.chunk(Buffer.alloc(65536,32));first.chunk(Buffer.from('x'));await flush();}
    else {
      for(let at=1000;at<limit;at+=1000){await f.advance(at);if(failure==='drip')first.chunk(Buffer.from(' '));}
      await f.advance(limit);
    }
    assert.equal(count,1,'raw attempt must settle within its physical deadline');
    assert.equal(result.ok,false);assert.match(result.msg,/结果未知/);
    assert.equal(first.destroyed,1,'the old physical request must be terminated');
    if(failure!=='no-socket')assert.equal(first.responseDestroyed,1);
    if(first.responseEnd){first.chunk(Buffer.from('{"code":0}'));first.responseEnd();first.responseError();}
    first.finish();first.error('late isolated request error');await flush();assert.equal(count,1);
    f.mode='accepted';
    if(channel==='public')f.public('subsequent distinct event');else void f.private('subsequent distinct event');
    await f.advance(30000);
    assert.equal(f.calls.length,2,'unknown original is not retried or allowed to retain physical I/O');
    assert.equal(f.calls[1].destroyed||0,0,'successful later request is untouched');
    assert.equal(f.queues[channel==='public'?'public':'ordinary'].running,false);
    assert.equal(f.timers.size,0,'settled transport and watchdog timers are cleared');
  });

for(const channel of ['public','private'])
  test('actual '+channel+' accepts an exact 64KiB UTF-8 receipt and clears its deadline',async()=>{
    const f=fixture();f.mode='hang';let result;
    if(channel==='public')f.c.feishuSend('exact byte boundary',(ok,msg)=>{result={ok,msg};});
    else f.private('exact byte boundary').then(r=>{result=r;});
    await f.advance(0);const call=f.calls[0];call.open();
    const prefix='{"code":0,"detail":"真',suffix='"}';
    const body=Buffer.from(prefix+'x'.repeat(65536-Buffer.byteLength(prefix+suffix))+suffix);
    assert.equal(body.length,65536);call.chunk(body);call.responseEnd();await flush();
    assert.equal(result.ok,true);assert.equal(result.msg,'ok');
    await f.advance(30000);assert.equal(f.calls.length,1);assert.equal(call.destroyed||0,0);
    assert.equal(f.timers.size,0);
  });

for(const channel of ['public','private'])
  test('actual '+channel+' preserves unknown receipt split within a UTF-8 character',async()=>{
    const f=fixture();f.mode='hang';let result;
    if(channel==='public')f.c.feishuSend('split unknown receipt',(ok,msg)=>{result={ok,msg};});
    else f.private('split unknown receipt').then(r=>{result=r;});
    await f.advance(0);const call=f.calls[0];call.open();
    const body=Buffer.from(JSON.stringify({code:0,msg:'送达结果未知'}));
    assert.equal(body.length,37);call.chunk(body.subarray(0,27));call.chunk(body.subarray(27));
    call.responseEnd();await flush();
    assert.equal(result.ok,false,'a contradictory unknown receipt must never become accepted');
    assert.match(result.msg,/结果未知/);
    await f.advance(30000);assert.equal(f.calls.length,1);assert.equal(f.timers.size,0);
  });

test('the existing public email lane refuses actual I/O when archive admission is unavailable',async t=>{
 const f=await persistedFixture(t);let mailCalls=0;f.c.mailReady=()=>true;f.config.qqMail={user:'isolated',authCode:'isolated',to:'isolated'};
 f.c.sendQQMail=()=>{mailCalls++;return Promise.resolve();};f.archiveCapture=()=>false;
 f.send('isolated public email archival refusal',{public:true});await f.advance(0);
 assert.equal(mailCalls,0);assert.equal(f.calls.length,0);
});
test('the existing email transport reserves before I/O and a lost receipt remains unknown without releasing original holds',async t=>{
 const f=await persistedFixture(t);let reserved=false;f.c.mailReady=()=>true;f.config.qqMail={user:'isolated',authCode:'isolated',to:'isolated'};
 f.c.sendQQMail=()=>{reserved=f.archiveRows.some(row=>row.extra?.deliveryReservation?.recipientClass==='email'&&row.extra.deliveryReservation.phase==='reserved');return Promise.resolve();};
 f.archiveCapture=rows=>{
  if(rows.some(row=>row.extra?.deliveryReservation?.recipientClass==='email'&&row.extra.deliveryReservation.phase==='receipt'))return false;
  f.archiveRows.push(...structuredClone(rows));return true;
 };
 f.send('isolated public email actual receipt loss',{public:true});await f.advance(0);
 assert.equal(reserved,true);assert.ok(f.c.PUSH_LOG.some(row=>row.channel==='邮箱'&&/送达结果未知/.test(row.status)));
 assert.equal(f.releases.length,0);
});

test('email checks original authority, primary identity and frozen profile after reservation persistence',async t=>{
 for(const changed of ['profile','authority','replica']){
  const f=await persistedFixture(t);let mailCalls=0;f.c.mailReady=()=>true;f.config.qqMail={user:'isolated',authCode:'isolated',to:'approved-isolated-target'};
  f.c.sendQQMail=()=>{mailCalls++;return Promise.resolve();};
  f.archiveCapture=rows=>{
   f.archiveRows.push(...structuredClone(rows));
   if(rows.some(row=>row.extra?.deliveryReservation?.recipientClass==='email'&&row.extra.deliveryReservation.phase==='reserved')){
    if(changed==='profile')f.config.qqMail.to='unapproved-isolated-target';
    if(changed==='authority')f.epoch++;
    if(changed==='replica')f.replica=true;
   }
   return true;
  };
  f.send('isolated email current permission recheck',{public:true});await f.advance(0);assert.equal(mailCalls,0,changed);
  assert.ok(f.c.PUSH_LOG.some(row=>row.channel==='邮箱'&&/未发送/.test(row.status)));
  assert.equal(JSON.stringify(f.archiveRows).includes('unapproved-isolated-target'),false);
 }
});
