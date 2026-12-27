'use strict';

// Exercise the actual self-test HTTP route, guarded private probe, receipt
// classifier, pushLog writer and history route. Only HTTPS I/O and account /
// persistence fixtures are substituted. No Feishu or phone receipt is created.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),http=require('node:http'),crypto=require('node:crypto');
const {createFeishuTransportScheduler}=require('../src/server/feishu-transport-scheduler');
const {sessionHeaderToken}=require('../src/server/session-header-token');
const {pushLogKey,mergePushLogs}=require('../_pushlog_durable');
const source=fs.readFileSync(require.resolve('../server'),'utf8');

function fn(name){
  const start=source.indexOf('function '+name+'(');
  assert.ok(start>=0,'actual server function '+name);
  const lineEnd=source.indexOf('\n',start),line=source.slice(start,lineEnd);
  const end=line.endsWith('}')?lineEnd:source.indexOf('\n}',start)+2;
  assert.ok(end>start,'complete server function '+name);
  return source.slice(start,end);
}
function section(start,end){
  const a=source.indexOf(start),b=source.indexOf(end,a);
  assert.ok(a>=0&&b>a,'actual server route '+start);
  return source.slice(a,b);
}

async function fixture(t,mode='accepted'){
  const state={calls:[],log:[],persisted:[],timers:new Set(),role:'edit',replica:false};
  const privateHook=new URL('/open-apis/bot/v2/hook/' + 'private-isolated-fixture', 'https://open.feishu.cn').href;
  const config={pushRole:'primary',feishuSecWebhook:privateHook,feishuSecSecret:'isolated-signing-fixture'};
  const https={request(options,respond){
    assert.equal(options.hostname,'open.feishu.cn');assert.match(options.path,/\/private-isolated-fixture$/);
    const events={};
    return {on(name,handler){events[name]=handler;return this;},destroy(){},end(body){
      state.calls.push(JSON.parse(body.toString()));
      queueMicrotask(()=>{
        if(mode==='timeout'){events.timeout();return;}
        if(mode==='disconnect'){events.error(Error('ECONNRESET isolated response'));return;}
        const replies={accepted:[200,{code:0,msg:'success'}],rejected:[403,{code:19021}],
          'http-408':[408,null],'http-503':[503,{code:0}],conflict:[200,{code:0,StatusCode:19021}],empty:[200,null]};
        const [statusCode,payload]=replies[mode],responseEvents={};
        respond({statusCode,on(name,handler){responseEvents[name]=handler;return this;}});
        responseEvents.data?.(JSON.stringify(payload));responseEvents.end();
      });
    }};
  }};
  const context={S:{config},process:{env:{}},Date,Buffer,crypto,PUSH_LOG:state.log,_pushLogTimer:null,
    privateOwnerRoute:()=>({channel:require('../src/server/feishu-settings').channelValues(config,{
      V6_FEISHU_PRIVATE_WEBHOOK:config.feishuSecWebhook,V6_FEISHU_PRIVATE_SECRET:config.feishuSecSecret},'private')}),
    feishuSettings:require('../src/server/feishu-settings'),
    classifyFeishuReceipt:require('../src/core/feishu-receipt').classifyFeishuReceipt,
    feishuTransportScheduler:createFeishuTransportScheduler({minGap:1200}),
    userConfigStore:{verify:()=>1},isReplica:()=>state.replica,
    authorizedReplica:()=>false,isLocalReq:()=>false,clientIp:()=> 'isolated-address',roleOf:token=>token==='isolated-editor-session'?state.role:'view',
    dataCapOf:()=>500,pushLogFlush:()=>{state.persisted=JSON.parse(JSON.stringify(state.log));},
    setTimeout(run,ms){const id=setTimeout(()=>{state.timers.delete(id);run();},ms);state.timers.add(id);return id;},
    clearTimeout(id){clearTimeout(id);state.timers.delete(id);},
    todayStr:()=>new Date().toISOString().slice(0,10),dayKeyOf:ts=>new Date(ts).toISOString().slice(0,10),
    pushGovStat:()=>({}),sseSendEdit(){},
    json(res,value){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(value));},
    require(name){
      if(name==='https')return https;
      if(name==='./src/server/private-probe-request')return require('../src/server/private-probe-request');
      if(name==='./src/research/shortline-notice-scheduler')return {noticeAuthorityVersion:()=>1};
      if(name==='./src/core/notification-delivery-view')return require('../src/core/notification-delivery-view');
      throw Error('unexpected module/network access in isolated HTTP fixture: '+name);
    }};
  const c=vm.createContext(context);
  for(const name of ['feishuChannel','feishuSecId','feishuSecReady','feishuSecMask','stripHtmlTags',
    'feishuProbeSend','feishuProbeAuthority','feishuProbe','feishuErrTip','pushTitle','pushLog','pushIsOutStatus',
    'isEditorReq','requireEditor'])vm.runInContext(fn(name),c);
  const routes=section("  if (p === '/api/test-push' && req.method === 'POST') {","  if (p === '/api/settings/feishu')")+
    section("  if (p === '/api/push-log' && req.method === 'GET') {",'  // 次日作战计划');
  const handle=vm.runInContext('(function(req,res,body,u){const p=u.pathname;'+routes+'})',c);
  const server=http.createServer(async(req,res)=>{
    try{
      let body='';for await(const chunk of req)body+=chunk;
      req.__tok=sessionHeaderToken(req);handle(req,res,body,new URL(req.url,'http://127.0.0.1'));
    }catch(error){res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({fixtureError:error.message}));}
  });
  t.after(async()=>{for(const id of state.timers)clearTimeout(id);await new Promise(resolve=>server.close(resolve));});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const request=(method,path,token='isolated-editor-session',input='{}')=>new Promise((resolve,reject)=>{
    const req=http.request({hostname:'127.0.0.1',port:server.address().port,path,method,agent:false,
      headers:{'X-QD-Token':token,'Content-Type':'application/json'}},res=>{
      let body='';res.on('data',chunk=>{body+=chunk;});res.on('end',()=>{
        try{assert.equal(res.statusCode,200,body);resolve(JSON.parse(body));}catch(error){reject(error);}
      });
    });req.on('error',reject);req.end(method==='POST'?input:undefined);
  });
  return {state,config,request,c,probe:()=>request('POST','/api/test-push',undefined,'{"confirm":true}'),history:()=>request('GET','/api/push-log')};
}

async function roundTrip(t,mode){
  const f=await fixture(t,mode),receipt=await f.probe(),before=JSON.stringify(f.state.log),history=await f.history();
  t.diagnostic(JSON.stringify({fixtureOnly:true,mode,requests:f.state.calls.length,
    receipt:{ok:receipt.ok,gatewayStatus:receipt.gatewayStatus,time:receipt.time,channel:receipt.channel,tip:receipt.tip},
    row:history.log[0]}));
  assert.equal(f.state.calls.length,1,'one private HTTPS fixture attempt, no retry');
  assert.equal(history.log.length,1);assert.equal(JSON.stringify(f.state.log),before,'history projection is read-only');
  const row=history.log[0];assert.equal(row.receiverConfirmed,false);
  assert.equal(pushLogKey(row),pushLogKey(f.state.log[0]));
  assert.equal(mergePushLogs([row],f.state.log,500).length,1,'the original durable identity is unchanged');
  return {f,receipt,row};
}

test('actual private self-test HTTP acceptance remains gateway-only in original history',async t=>{
  const {f,receipt,row}=await roundTrip(t,'accepted');
  assert.equal(receipt.ok,true);assert.equal(receipt.gatewayStatus,'accepted');
  assert.equal(row.detail,'accepted');assert.equal(row.deliveryStatus,'gateway-accepted');
  assert.equal(row.gatewayAccepted,true);assert.match(row.deliveryLabel,/网关受理.*接收端未确认/);
  assert.doesNotMatch(row.deliveryLabel,/已送达|送达成功|手机已收到/);
  assert.equal(f.c.pushIsOutStatus(row.status),true,'new gateway acceptance remains original outbound evidence');
  assert.equal(f.state.persisted.length,1,'original pushLog immediately preserves accepted gateway evidence');
  assert.equal(pushLogKey(f.state.persisted[0]),pushLogKey(row));
});

for(const mode of ['timeout','disconnect','http-408','http-503','conflict','empty'])
  test('actual private self-test '+mode+' preserves unknown history and original no-replay evidence',async t=>{
    const {f,receipt,row}=await roundTrip(t,mode);
    assert.equal(receipt.ok,false);assert.equal(receipt.gatewayStatus,'unknown');
    assert.equal(row.detail,'unknown');assert.equal(row.deliveryStatus,'unconfirmed');assert.equal(row.gatewayAccepted,null);
    assert.match(row.status,/送达结果未知/);assert.doesNotMatch(row.status,/失败|未发送|拒绝/);
    assert.equal(f.c.pushIsOutStatus(row.status),true,'original unknown reservation predicate still recognizes the row');
    assert.equal(f.state.persisted.length,1,'original pushLog immediately preserves uncertain send evidence');
    assert.equal(pushLogKey(f.state.persisted[0]),pushLogKey(row));
    assert.match(receipt.tip,/不.*重推|不.*重发/);assert.doesNotMatch(receipt.tip,/再点|重试|换.*地址/);
  });

test('actual private self-test definite gateway rejection is distinct from unknown history',async t=>{
  const {f,receipt,row}=await roundTrip(t,'rejected');
  assert.equal(f.state.persisted.length,1,'save the refusal before the HTTP response, without a timer');
  assert.equal(pushLogKey(f.state.persisted[0]),pushLogKey(row));
  assert.equal(f.state.persisted[0].error,'HTTP 403');
  assert.equal(f.c.pushIsOutStatus(row.status),false,'rejection is not evidence of acceptance');
  assert.equal(receipt.ok,false);assert.equal(receipt.gatewayStatus,'rejected');
  assert.equal(row.detail,'rejected');assert.equal(row.deliveryStatus,'not-sent');assert.equal(row.gatewayAccepted,false);
  assert.match(row.deliveryLabel,/拒绝|未发送/);assert.equal(row.receiverConfirmed,false);
});

test('original private self-test still refuses viewers, missing private channels and replicas before HTTPS',async t=>{
  for(const mode of ['viewer','unconfigured','replica']){
    const f=await fixture(t);
    if(mode==='viewer')f.state.role='view';
    if(mode==='unconfigured')f.config.feishuSecWebhook='';
    if(mode==='replica')f.state.replica=true;
    const receipt=await f.probe();assert.equal(receipt.ok,false);assert.equal(f.state.calls.length,0);
    if(mode==='viewer')assert.equal(receipt.readOnly,true);
    if(mode==='unconfigured')assert.match(receipt.error,/私密通道或本人绑定未核验/);
    if(mode==='replica'){
      assert.equal(receipt.gatewayStatus,'rejected');
      const history=await f.history();assert.equal(history.log[0].deliveryStatus,'not-sent');
    }
  }
});

test('private probe denies malformed inputs and conflicting targets before any transport or log write',async t=>{
  const f=await fixture(t);
  for(const raw of ['','{}','{"token":"isolated-editor-session"}','{"confirm":false,"confirm":true}',
    '{"confirm":false,"con\\u0066irm":true}','{','[]','null','false','{"confirm":false}','{"confirm":"true"}',
    '{"token":"other","confirm":true}','{"webhook":"not-a-target","confirm":true}','{"channel":"public","confirm":true}']){
    const r=await f.request('POST','/api/test-push',undefined,raw);
    assert.equal(r.code,'INVALID_PROBE',raw);
  }
  for(const suffix of ['?token=isolated-editor-session','?token=another','?token=isolated-editor-session&token=isolated-editor-session','?purpose=x']){
    assert.equal((await f.request('POST','/api/test-push'+suffix,undefined,'{"confirm":true}')).code,'INVALID_PROBE');
  }
  for(const token of ['','non-editor','expired-token']){
    const r=await f.request('POST','/api/test-push',token,'{"confirm":true}');
    assert.equal(r.readOnly,true);
  }
  assert.equal(f.state.log.length,0);
  assert.equal(f.state.calls.length,0);
  assert.equal(f.state.persisted.length,0);
  assert.equal((await f.request('POST','/api/test-push',undefined,'{"confirm":true}')).gatewayStatus,'accepted');
  assert.equal(f.state.calls.length,1);
});

test('one outstanding private probe, no reply leakage after authority change, next explicit request recovers',async t=>{
  const f=await fixture(t);
  const probe=f.c.feishuProbe;
  let entered,finish;
  const ready=new Promise(resolve=>{entered=resolve;});
  f.c.feishuProbe=()=>new Promise(resolve=>{finish=resolve;entered();});
  const first=f.probe();await ready;
  const second=await f.probe();
  assert.equal(second.code,'PROBE_IN_PROGRESS');
  assert.equal(second.mask,undefined);
  f.state.role='view';
  finish({ok:false,status:'unknown',msg:'fixture: lost receipt'});
  const late=await first;
  assert.equal(late.readOnly,true);
  assert.equal(late.mask,undefined);
  assert.equal(f.state.calls.length,0);
  assert.equal(f.state.persisted.length,1);
  f.state.role='edit';
  f.c.feishuProbe=probe;
  assert.equal((await f.probe()).gatewayStatus,'accepted');
  assert.equal(f.state.calls.length,1);
  assert.equal((await f.history()).log.length,2);
});

test('cold HTTP restart after a refused private probe preserves the immediate projection and original receipt',async t=>{
  const {createFixture}=require('./helpers/v6-studio-fixture');
  const os=require('node:os'),path=require('node:path');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-cold-refusal-'));
  t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
  const attempts=path.join(dir,'attempt-count'),exit=path.join(dir,'process-exited');
  // The real provider implementation is executed in a child. Replace HTTPS
  // with one rejecting in-memory object and terminate on the HTTP finish
  // event, before a throttled write or graceful shutdown could save the row.
  const transport=`
    const checksFs=require('node:fs'),Events=require('node:events');
    require('node:https').request=(opts,respond)=>{
      if(opts.hostname!=='open.feishu.cn'||opts.method!=='POST'||
         opts.path!==new URL(process.env.V6_FEISHU_PRIVATE_WEBHOOK).pathname)
        throw Error('unverified fixture destination');
      const req=new Events();
      req.destroy=()=>{};
      req.end=()=>queueMicrotask(()=>{
        checksFs.appendFileSync(${JSON.stringify(attempts)},'1',{mode:0o600});
        const reply=new Events();reply.statusCode=403;respond(reply);
        reply.emit('data',JSON.stringify({code:19021,msg:'untrusted provider text'}));
        reply.emit('end');
      });
      return req;
    };
  `;
  const terminate=`
    const response=require('node:http').ServerResponse.prototype,finish=response.end;
    response.end=function(...args){
      if(this.req?.url==='/api/test-push')this.once('finish',()=>{
        checksFs.writeFileSync(${JSON.stringify(exit)},'exited',{mode:0o600});process.exit(0);
      });
      return finish.apply(this,args);
    };
  `;
  const options={count:0,privateSettingsDir:dir,privateRoute:true};
  const first=await createFixture({...options,extraGuard:transport+terminate});
  t.after(()=>first.close());
  const probe=await first.request('/api/test-push','POST',{confirm:true});
  assert.equal(probe.status,200);assert.equal(probe.body.gatewayStatus,'rejected');
  for(let n=0;n<100&&!fs.existsSync(exit);n++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(fs.existsSync(exit),true,'fixture exited from the response finish handler');
  const file=path.join(first.tmp,'pushlog.json');
  const saved=fs.readFileSync(file,'utf8'),row=JSON.parse(saved).find(r=>r.detail==='rejected');
  assert.equal(row.error,'HTTP 403');assert.equal(row.channel,'飞书·私密');
  assert.equal(row.receiverConfirmed,false);assert.doesNotMatch(saved,/untrusted provider text|open\.feishu\.cn/);
  // Read back the same volume and exact original ledger in a fresh process.
  const restore=`
    for(const item of ['pushlog.json','durable'])checksFs.cpSync(
      require('node:path').join(${JSON.stringify(first.tmp)},item),require('node:path').join(__dirname,item),{recursive:true});
  `;
  const second=await createFixture({...options,loginPassword:first.password,extraGuard:transport+restore});
  t.after(()=>second.close());
  const history=(await second.request('/api/push-log')).body;
  assert.equal(history.ok,true);
  const matches=history.log.filter(value=>pushLogKey(value)===pushLogKey(row));
  assert.equal(matches.length,1);assert.equal(matches[0].deliveryStatus,'not-sent');
  assert.equal(matches[0].gatewayAccepted,false);assert.equal(matches[0].receiverConfirmed,false);
  assert.equal(matches[0].error,'HTTP 403');assert.equal(history.sentToday,0);
  assert.equal((await second.request('/api/push-log?only=accepted')).body.log.length,0);
  assert.equal(fs.readFileSync(attempts,'utf8'),'1');
});

test('private probe guidance classifies known failures without echoing a response or suggesting a resend',()=>{
  const tip=vm.runInNewContext('('+fn('feishuErrTip')+')');
  const marker=crypto.randomBytes(12).toString('hex');
  for(const [failure,expected] of [['HTTP 429',/限频/],['code=11232',/限频/],['code=9499',/请求参数/],
    ['code=19021',/签名/],['bot not exist',/机器人/],['ETIMEDOUT',/超时/],['送达结果未知',/核对原回执/],['',/安全部署环境/]]){
    const explanation=tip(failure+' '+marker);
    assert.match(explanation,expected);
    assert.doesNotMatch(explanation,/重试|再点|换.*地址|群发|公共通道/);
    assert.equal(explanation.includes(marker),false);
  }
});
