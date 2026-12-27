'use strict';

// Exercise the original handlers with an isolated clock and persistence boundary.
// No HTTP transport, external gateway or private production state is used here.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const source=fs.readFileSync(require.resolve('../server'),'utf8');
const START=Date.parse('2026-11-30T10:00:00+08:00');
function section(from,to){const a=source.indexOf(from),b=source.indexOf(to,a+from.length);
  assert.ok(a>=0&&b>a,'actual server section '+from);return source.slice(a,b);}
function fixture(){
  const f={at:START,monotonic:0,editor:true,epoch:1,replica:false,revision:1,outbox:[],failures:0,devices:0,
    failSave:false,afterConfirm:null,privateId:'isolated-private',privateRevision:1};
  class Clock extends Date{constructor(...args){super(...(args.length?args:[f.at]));}static now(){return f.at;}}
  const context={crypto:{...crypto},Date:Clock,Buffer,Map,Set,Number,Object,String,JSON,
    accessSecret:{hash:'isolated-account-hash',gen:1,salt:'isolated-salt',},
    privateOtp:{hash:(...v)=>crypto.createHmac('sha256','isolated-test-key').update(JSON.stringify(v)).digest('hex')},
    userConfigStore:{verify:()=>f.revision},S:{config:{pushRole:'primary'}},
    phoneStore:()=>({hash:'isolated-phone-hash'}),
    feishuChannel:()=>({id:f.privateId,secret:'isolated-private-secret',revision:f.privateRevision}),
    clientIp:req=>req.ip||'isolated-requester',isReplica:()=>f.replica,
    isTrustedFeishuEditor:()=>f.editor,feishuSecReady:()=>!!f.privateId,SYSTEM_FP:new Set(),
    requireEditor:()=>f.editor,isEditorReq:()=>{f.beforeIssuerCheck?.();return f.editor;},
    authThrottle:()=>f.failures>=5?600:0,authFail:()=>f.failures++,authOk:()=>{f.failures=0;},
    confirmDevice:()=>{f.afterConfirm?.();return true;},
    issueDevice:()=>{if(f.failSave)throw Error('isolated storage unavailable');f.devices++;return 'isolated-device-token';},
    issueToken:()=> 'isolated-session-token',json:(_res,value)=>value,
    pushVerifyCode:(code,minutes,_callback,purpose,guard)=>{f.outbox.push({code,minutes,purpose,guard});return true;},
    console:{error(){}},require(name){
      if(name==='./src/research/shortline-notice-scheduler')return {noticeAuthorityVersion:()=>f.epoch};
      if(name==='node:perf_hooks')return {performance:{now:()=>f.monotonic}};
      throw Error('unexpected module/network request: '+name);
    }};
  f.context=vm.createContext(context);
  vm.runInContext(section('const AUTH_CODES = new Map();','// 设备台账按 IP 归类')+'\nthis.codes=AUTH_CODES;',f.context);
  const routes=section("  if (p === '/api/auth/code' && req.method === 'POST') {","  if(p==='/api/research/evolution'){");
  vm.runInContext(section('function ownerAuthInput(', 'function confirmDevice('), f.context);
  const handle=vm.runInContext('(function(p,req,res,body){const authInput=ownerAuthInput(p,body);if(!authInput)return {ok:false};'+routes+'})',f.context);
  f.call=(path,body)=>handle(path,{method:'POST',__tok:'isolated-editor',ip:'isolated-requester'},
    {setHeader(){}},JSON.stringify(body));
  f.issue=(role='edit')=>f.call('/api/auth/code',{role,token:'isolated-editor',confirm:true});
  f.redeem=code=>f.call('/api/auth/redeem',{code,fp:'isolated-device',name:'isolated-device'});
  return f;
}

test('authorization code has one original five-minute deadline in response and private notification',()=>{
  const f=fixture(),issued=f.issue();
  assert.equal(issued.ok,true);assert.equal(issued.expMin,5);assert.match(issued.code,/^\d{6}$/);
  assert.equal(f.context.codes.get(issued.code).exp,START+300000);
  assert.equal(f.outbox.length,1);assert.equal(f.outbox[0].minutes,5);
  assert.equal(f.outbox[0].guard.expiresAt,START+300000);
});
test('authorization code is expired at the exact five-minute boundary',()=>{
  const f=fixture(),issued=f.issue();f.at+=300000;
  assert.equal(f.redeem(issued.code).ok,false);assert.equal(f.devices,0);
  assert.equal(f.context.codes.has(issued.code),false);
});
test('valid code is redeemable just before expiry, then cannot be replayed',()=>{
  const f=fixture(),issued=f.issue('edit');f.at+=299999;
  const accepted=f.redeem(issued.code);assert.equal(accepted.ok,true);assert.equal(accepted.role,'edit');
  assert.equal(f.redeem(issued.code).ok,false);assert.equal(f.devices,1);
});
for(const mutation of ['password','account-generation','issuer-revoked','primary-generation','replica','role','purpose','deadline','channel'])
  test('authorization redemption rejects changed '+mutation,()=>{
    const f=fixture(),issued=f.issue('edit'),grant=f.context.codes.get(issued.code);
    if(mutation==='password')f.context.accessSecret.hash='changed-account-password';
    if(mutation==='account-generation')f.context.accessSecret.gen++;
    if(mutation==='issuer-revoked')f.editor=false;
    if(mutation==='primary-generation')f.epoch++;
    if(mutation==='replica')f.replica=true;
    if(mutation==='role')grant.role='view';
    if(mutation==='purpose')grant.purpose='reset-password';
    if(mutation==='deadline')grant.exp+=300000;
    if(mutation==='channel')f.privateRevision++;
    assert.equal(f.redeem(issued.code).ok,false);assert.equal(f.devices,0);
  });
test('malformed longer or decorated values do not get normalized into a valid six-digit code',()=>{
  for(const format of [code=>code+'7',code=>'xx'+code,code=>Number(code)]){
    const f=fixture(),issued=f.issue();
    assert.equal(f.redeem(format(issued.code)).ok,false);assert.equal(f.devices,0);
    assert.equal(f.redeem(issued.code).ok,true,'original canonical code remains valid');
  }
});
test('authorization code issuance fails closed on random collisions without timestamp fallback',()=>{
  const f=fixture();f.context.crypto.randomInt=()=>123456;
  const first=f.issue(),second=f.issue();assert.equal(first.ok,true);
  assert.equal(second.ok,false);assert.equal(second.code,undefined);assert.equal(f.context.codes.size,1);
  assert.equal(f.outbox.length,1);assert.equal(f.redeem(first.code).ok,true);
});
test('authorization code issuance fails closed if secure randomness is unavailable',()=>{
  const f=fixture();f.context.crypto.randomInt=()=>{throw Error('isolated entropy unavailable');};
  assert.equal(f.issue().ok,false);assert.equal(f.context.codes.size,0);assert.equal(f.outbox.length,0);
});
test('final redemption check does not outlive expiry during device confirmation',()=>{
  const f=fixture(),issued=f.issue();f.at+=299999;f.afterConfirm=()=>{f.at++;};
  assert.equal(f.redeem(issued.code).ok,false);assert.equal(f.devices,0);
});
test('clock rollback cannot extend a captured authorization request',()=>{
  const f=fixture(),issued=f.issue();f.at--;
  assert.equal(f.redeem(issued.code).ok,false);assert.equal(f.devices,0);
});
test('persist failure preserves unexpired authorization for retry and never duplicates a successful grant',()=>{
  const f=fixture(),issued=f.issue();f.failSave=true;
  assert.equal(f.redeem(issued.code).ok,false);assert.equal(f.context.codes.has(issued.code),true);
  f.failSave=false;assert.equal(f.redeem(issued.code).ok,true);
  assert.equal(f.redeem(issued.code).ok,false);assert.equal(f.devices,1);
});
test('wrong authorization attempts remain rate limited and never issue a device',()=>{
  const f=fixture();for(let i=0;i<5;i++)assert.equal(f.redeem('000000').ok,false);
  assert.match(f.redeem('000000').error,/锁定/);assert.equal(f.devices,0);
});

test('the owner gate rejects repeated identity, confirmation and device fields before issuing a grant',()=>{
  const f=fixture(), parse=f.context.ownerAuthInput;
  for(const raw of ['{"role":"view","role":"edit","confirm":true}',
    '{"role":"edit","confirm":false,"con\\u0066irm":true}',
    '{"role":"edit","confirm":false,"confirm":true}',
    '{"role":"edit","fp":"former","fp":"owner"}',
    '{"role":"edit","confirm":true,"target":{"role":"edit"}}']){
    for(const path of ['/api/auth/code','/api/lock/revoke','/api/lock/trust'])assert.equal(parse(path,raw),null);
  }
  const name='Owner "role": phone';
  assert.equal(parse('/api/lock/trust',JSON.stringify({role:'edit',name})).name,name);
  assert.equal(f.outbox.length,0);
  assert.equal(f.issue().ok,true);
});
