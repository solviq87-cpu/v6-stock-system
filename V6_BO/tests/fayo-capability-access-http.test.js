'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createFixture}=require('./helpers/v6-studio-fixture');
test('117/setup original first initialization requires private capability, persists and permits original login',async t=>{
 const f=await createFixture({count:1,bootstrap:true});t.after(()=>f.close());
 assert.equal((await f.request('/api/lock/status')).body.hasPassword,false);
 for(const setupToken of [undefined,'wrong-fixture-capability']){
  const denied=await f.request('/api/lock/setup','POST',{role:'edit',password:f.password,...(setupToken?{setupToken}:{})});
  assert.equal(denied.status,403);assert.equal(denied.body.code,'SETUP_AUTHORIZATION_REQUIRED');
  assert.equal((await f.request('/api/lock/status')).body.hasPassword,false);
 }
 const set=await f.request('/api/lock/setup','POST',{role:'edit',password:f.password,setupToken:f.setupToken,fp:'fixture-bootstrap-editor'});assert.equal(set.body.ok,true,JSON.stringify(set.body));
 const saved=JSON.parse(fs.readFileSync(path.join(f.tmp,'access.json'),'utf8'));assert.ok(saved.hash);assert.ok(saved.salt);
 assert.equal((await f.request('/api/lock/status')).body.hasPassword,true);
 const login=await f.request('/api/lock/unlock','POST',{role:'edit',password:f.password,fp:'fixture-bootstrap-editor',name:'synthetic editor'},set.body.deviceToken);
 assert.equal(login.body.ok,true);assert.equal(login.body.role,'edit');assert.ok(login.body.deviceToken);
 const state=await f.request('/api/state','GET',null,login.body.token);assert.equal(state.status,200);assert.equal(state.body.sessionRole,'edit');
});
test('117/devicePrune original authorized no-op persists registry; viewer cannot prune',async t=>{
 const f=await createFixture({count:1});t.after(()=>f.close());
 const before=JSON.parse(fs.readFileSync(path.join(f.tmp,'access.json'),'utf8'));
 const denied=await f.request('/api/lock/devices','POST',{action:'prune',days:30,confirm:true},f.viewerToken);assert.notEqual(denied.body.ok,true);
 const result=await f.request('/api/lock/devices','POST',{action:'prune',days:30,confirm:true});assert.equal(result.body.ok,true);assert.equal(result.body.removed,0);
 const after=JSON.parse(fs.readFileSync(path.join(f.tmp,'access.json'),'utf8'));assert.deepEqual(Object.keys(after.devices).sort(),Object.keys(before.devices).sort());
 assert.equal((await f.request('/api/lock/devices')).body.ok,true);
});
test('117/devicePrune removes only stale fixture authorization and durably records revocation',async t=>{
 const digest=crypto.createHash('sha256').update('isolated-stale-device').digest('hex');
 const f=await createFixture({count:1,seedDevices:{[digest]:{role:'edit',fp:'fixture-stale-unique',name:'synthetic stale editor',ts:Date.now()-60*86400000}}});t.after(()=>f.close());
 const file=path.join(f.tmp,'access.json');assert.ok(JSON.parse(fs.readFileSync(file)).devices[digest]);
 const result=await f.request('/api/lock/devices','POST',{action:'prune',days:30,confirm:true});assert.equal(result.body.ok,true);assert.equal(result.body.removed,1);
 const saved=JSON.parse(fs.readFileSync(file));assert.equal(saved.devices[digest],undefined);assert.ok(saved.revoked[digest]);
 assert.ok(Object.keys(saved.devices).length>=1,'current editor stays authorized');
 const again=await f.request('/api/lock/devices','POST',{action:'prune',days:30,confirm:true});assert.equal(again.body.removed,0);
});
test('117/devices real startup preserves a normal fingerprint whose user name contains probe text',async t=>{
 const token=crypto.randomBytes(32).toString('hex'),digest=crypto.createHash('sha256').update(token).digest('hex');
 const f=await createFixture({count:1,seedDevices:{[digest]:{role:'edit',fp:'isolated-real-phone',name:'my-hp-route-probe-phone',ts:Date.now()}}});t.after(()=>f.close());
 const saved=JSON.parse(fs.readFileSync(path.join(f.tmp,'access.json'),'utf8'));
 assert.equal(saved.devices[digest].fp,'isolated-real-phone');assert.equal(saved.devices[digest].name,'my-hp-route-probe-phone');
 const state=await f.request('/api/state','GET',null,token);assert.equal(state.body.sessionRole,'edit');
 const devices=await f.request('/api/lock/devices');assert.ok(devices.body.items.some(d=>d.name==='my-hp-route-probe-phone'));
});
