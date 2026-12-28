'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createFixture}=require('./helpers/v6-studio-fixture');
const {createPrivateMailboxFixture,createMailboxHttpClient,privateGrant}=require('./helpers/v6-private-mailbox-fixture');

test('real isolated authorization HTTP expires at five minutes and consumes an earlier success once',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-auth-clock-')),clockFile=path.join(dir,'clock');
  const start=Date.parse('2026-11-30T10:00:00+08:00');fs.writeFileSync(clockFile,String(start));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const server=await createPrivateMailboxFixture({clockFile});t.after(()=>server.close());
  const initial=await server.request('/api/auth/code','POST',{role:'edit',confirm:true});
  assert.equal(initial.body.ok,true);assert.equal(initial.body.expMin,5);
  assert.equal(initial.headers['cache-control'],'no-store');
  fs.writeFileSync(clockFile,String(start+300000));
  const late=await server.request('/api/auth/redeem','POST',{code:initial.body.code,fp:'too-late'},'');
  assert.equal(late.body.ok,false);assert.match(late.body.error,/5 分钟/);
  assert.equal(late.headers['cache-control'],'no-store');
  const next=await server.request('/api/auth/code','POST',{role:'edit',confirm:true});
  const client=createMailboxHttpClient(server);
  const body={code:next.body.code,fp:'in-window',name:'boundary-receiver'};
  assert.equal((await client.request('/api/auth/redeem','POST',body)).body.code,'OTP_REQUIRED');
  body.otpToken=await privateGrant(server,client,{purpose:'new-device',authCode:body.code,fp:body.fp});
  fs.writeFileSync(clockFile,String(start+599999));
  const early=await client.request('/api/auth/redeem','POST',body);
  assert.equal(early.body.ok,true);assert.equal(early.body.role,'edit');
  assert.equal((await server.request('/api/lock/status','GET',null,early.body.token)).body.role,'edit');
  assert.equal((await server.request('/api/auth/redeem','POST',body,'')).body.ok,false);
  t.diagnostic('realHttp=true; realGateway=false; validity=299999ms allowed, 300000ms refused');
});

test('real isolated authorization HTTP refuses a grant after its issuing device is revoked',async t=>{
  const server=await createPrivateMailboxFixture();t.after(()=>server.close());
  const issued=await server.request('/api/auth/code','POST',{role:'edit',confirm:true});
  assert.equal(issued.body.ok,true);
  const list=(await server.request('/api/lock/devices')).body;
  const issuer=list.items.find(item=>item.fp==='studio-fixture-admin');assert.ok(issuer);
  const revoked=await server.request('/api/lock/revoke','POST',{id:issuer.id,confirm:true});
  assert.equal(revoked.body.ok,true);assert.equal(revoked.body.revoked,1);
  const result=await server.request('/api/auth/redeem','POST',{code:issued.body.code,fp:'late-receiver'},'');
  assert.equal(result.body.ok,false);assert.match(result.body.error,/失效/);
  t.diagnostic('realHttp=true; realGateway=false; original persisted device revoke invalidates grant');
});

test('unknown or missing grants are never silently upgraded to an editor device code',async t=>{
 const f=await createFixture({count:0});t.after(()=>f.close());
 for(const role of [undefined,null,'view','guest','View',['view'],false]){
  const r=await f.request('/api/auth/code','POST',{role,confirm:true});
  assert.equal(r.body.ok,false);
  assert.equal(r.body.code,undefined);
 }
 const result=await f.request('/api/lock/change','POST',{role:'View',password:f.password,newPassword:'isolated-other-password'});
 assert.equal(result.body.ok,false);
 assert.equal((await f.request('/api/lock/status')).body.role,'edit');
});
