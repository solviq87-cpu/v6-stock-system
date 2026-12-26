'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createFixture}=require('./helpers/v6-studio-fixture');
const {createPrivateMailboxFixture,createMailboxHttpClient,privateGrant}=require('./helpers/v6-private-mailbox-fixture');
test('new native client keeps Bearer identity across status, holdings, native source and password operations',async()=>{
 const server=await createPrivateMailboxFixture();
 try{
  assert.equal((await server.request('/api/lock/status')).body.role,'edit','remote Bearer is the same identity as the existing session');
  const holdings=await server.request('/api/holdings');assert.equal(holdings.body.ok,true);assert.ok(Array.isArray(holdings.body.items));
  const file='public/nova/client.js',source=await server.request('/api/source?file='+encodeURIComponent(file));
  assert.equal(source.body.ok,true);assert.match(source.body.content,/export function createClient/);
  const saved=await server.request('/api/source','POST',{file,content:source.body.content+'\n// isolated ESM source save\n'});
  assert.equal(saved.body.ok,true,'the new native module can be saved through the existing protected source workflow');
  const target=path.join(server.tmp,file),before=fs.readFileSync(target,'utf8');
  const invalid=await server.request('/api/source','POST',{file,content:'export const = invalid;'});
  assert.equal(invalid.body.ok,false);assert.match(invalid.body.error,/语法/);assert.equal(fs.readFileSync(target,'utf8'),before,'invalid ESM never replaces the running source');
  const exported=await server.request('/api/source-all');assert.equal(exported.body.ok,true);assert.match(exported.body.source,/source: public\/nova\/app\.js/);assert.match(exported.body.source,/source: public\/nova\/market-evidence\.js/);
  assert.equal((await server.request('/api/lock/change','POST',{role:'view',newPassword:'fayo-isolated-view-password'})).body.ok,false,'sensitive change rechecks identity');
  const setView=await server.request('/api/lock/change','POST',{role:'view',password:server.password,newPassword:'fayo-isolated-view-password'});assert.equal(setView.body.ok,false,'owner cannot re-enable viewer access');
  const login=(await server.request('/api/lock/unlock','POST',{role:'view',password:'fayo-isolated-view-password',fp:'fayo-source-viewer',name:'source-viewer'},'')).body;
  assert.equal(login.ok,false);assert.equal(login.pending,undefined);assert.equal(login.token,undefined);
  const token=server.viewerToken;
  assert.equal((await server.request('/api/lock/status','GET',null,token)).body.role,null);
  for(const endpoint of ['/api/source?file=public%2Fnova%2Fapp.js','/api/source-all','/api/holdings']){const denied=await server.request(endpoint,'GET',null,token);assert.notEqual(denied.body.ok,true,endpoint+' remains private');assert.equal(denied.body.content,undefined);assert.equal(denied.body.items,undefined);}
  const deniedSave=await server.request('/api/source','POST',{file,content:'// viewer cannot write'},token);
  assert.notEqual(deniedSave.body.ok,true);
  assert.ok(fs.readFileSync(target,'utf8')===before);
  const trust=(await server.request('/api/lock/trust','POST',{role:'view',password:'fayo-isolated-view-password',fp:'isolated-second-viewer',name:'secondary'},'')).body;
  assert.equal(trust.ok,false);assert.equal(trust.pending,undefined);
  assert.equal(trust.deviceToken,undefined);
  assert.equal(trust.token,undefined);
  const body={role:'edit',password:server.password,newPassword:'fayo-isolated-new-owner-password'};
  const challenge=await server.request('/api/lock/change','POST',body);
  assert.equal(challenge.body.code,'OTP_REQUIRED');
  const otpToken=await privateGrant(server,createMailboxHttpClient(server),{purpose:'change-password'},server.token);
  const changed=await server.request('/api/lock/change','POST',{...body,otpToken});
  assert.equal(changed.body.ok,true,'owner password change requires the private challenge');
  assert.ok(changed.body.token,'server issues a replacement session');
  assert.equal((await server.request('/api/lock/status')).body.role,null,'old session is invalid after password change');
 }finally{await server.close();}
});

test('isolated source snapshots reject a stale editor and a syntax failure preserves the prior rollback',async()=>{
 const f=await createFixture({count:0});
 try{
  const file='public/nova/client.js',target=path.join(f.tmp,file);
  const read=async()=>(await f.request('/api/source?file='+encodeURIComponent(file))).body;
  const original=await read(),save=async(content,expectedRevision)=>(await f.request('/api/source','POST',{file,content,expectedRevision})).body;
  const next=original.content+'\n// isolated test copy\n';
  const first=await save(next,original.revision);
  assert.equal(first.ok,true);
  assert.equal((await save('export const = invalid;',first.revision)).ok,false);
  assert.ok(fs.readFileSync(target+'.bak','utf8')===original.content,'previous backup overwritten on invalid draft');
  assert.match(original.revision,/^[a-f0-9]{64}$/);
  assert.equal(first.revision,(await read()).revision);
  assert.equal((await save(next,first.revision)).unchanged,true);
  assert.equal((await save(original.content,original.revision)).ok,false);
  assert.ok(fs.readFileSync(target,'utf8')===next);
  assert.ok(fs.readFileSync(target+'.bak','utf8')===original.content);
  fs.renameSync(target,target+'.moved');
  const partial=(await f.request('/api/source-all')).body;
  assert.equal(partial.complete,false);
  assert.ok(partial.missing.includes(file));
  assert.equal(partial.expectedCount,partial.count+partial.missing.length);
  assert.equal(partial.size,partial.source.length);
 }finally{await f.close()}
});
