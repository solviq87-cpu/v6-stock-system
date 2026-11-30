'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createFixture}=require('./helpers/v6-studio-fixture');
const {createPrivateMailboxFixture,createMailboxHttpClient}=require('./helpers/v6-private-mailbox-fixture');
const {readPrincipalIdentity,verifyPrivateChannelOwnerBinding}=require('../src/server/assistant-principal-identity');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));

test('native password changes establish one durable principal, keep old rollback semantics and preserve it after restart',async t=>{
  const volume=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-principal-access-http-'));
  let server; t.after(async()=>{if(server)await server.close();fs.rmSync(volume,{recursive:true,force:true});});
  server=await createFixture({count:0,privateSettingsDir:volume});
  const file=path.join(volume,'access.json');
  assert.equal(readPrincipalIdentity(read(file)),null,'ordinary boot and login do not enroll an existing account');
  await server.request('/api/lock/status');await server.request('/api/settings/feishu');await server.request('/api/config');
  assert.equal(readPrincipalIdentity(read(file)),null,'read-only settings requests do not invent a historical owner');
  const nextPassword='principal-http-new-password',secondPassword='principal-http-second-password';
  const change=async(password,newPassword,token)=>server.request('/api/lock/change','POST',{role:'edit',password,newPassword},token);
  assert.equal((await change('wrong-password',nextPassword)).body.ok,false);
  assert.equal(readPrincipalIdentity(read(file)),null);
  const held=path.join(volume,'held-access'),before=fs.readFileSync(file);
  fs.renameSync(file,held);fs.mkdirSync(file);
  try{assert.equal((await change(server.password,nextPassword)).body.ok,false);}finally{fs.rmdirSync(file);fs.renameSync(held,file);}
  assert.deepEqual(fs.readFileSync(file),before,'failed original access writer leaves credentials and unknown ownership intact');
  const changed=await change(server.password,nextPassword);assert.equal(changed.body.ok,true);
  const identity=readPrincipalIdentity(read(file));assert.ok(identity);assert.equal(identity.establishedBy,'change-password');
  const status=await server.request('/api/lock/status','GET',null,changed.body.token);
  assert.ok(!JSON.stringify(status.body).includes(identity.principalId));
  await server.close();server=null;
  server=await createFixture({count:0,privateSettingsDir:volume,loginPassword:nextPassword});
  assert.deepEqual(readPrincipalIdentity(read(file)),identity);
  assert.equal((await change(nextPassword,secondPassword)).body.ok,true);
  assert.deepEqual(readPrincipalIdentity(read(file)),identity,'password generations do not rotate the principal or system');
});

test('native private confirmation saves owner with the route, rejects config injection and survives process replacement',async t=>{
  const volume=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-principal-channel-http-'));
  let server; t.after(async()=>{if(server)await server.close();fs.rmSync(volume,{recursive:true,force:true});});
  const recoveryIdentifier='15500000032';
  server=await createPrivateMailboxFixture({privateSettingsDir:volume,defaultPhone:recoveryIdentifier});
  const accessFile=path.join(volume,'access.json'),configFile=path.join(volume,'config.json');
  const initial=(await server.request('/api/settings/feishu')).body;
  const staged=await server.request('/api/settings/feishu','POST',{channel:'private',action:'save',
    webhook:'https://open.feishu.cn/open-apis/bot/v2/hook/isolated-owner-private',oldPassword:server.password,expectedRevision:initial.revision});
  assert.equal(staged.body.stage,'awaiting_confirmation');assert.equal(readPrincipalIdentity(read(accessFile)),null);
  assert.equal(read(configFile).feishuPrivateOwnerBinding,undefined);
  const confirmation={channel:'private',action:'confirm',ticket:staged.body.pending.ticket,code:server.readCode(),expectedRevision:staged.body.revision};
  const held=path.join(volume,'held-access'),beforeAccess=fs.readFileSync(accessFile),beforeConfig=fs.readFileSync(configFile);
  fs.renameSync(accessFile,held);fs.mkdirSync(accessFile);
  try{
    const failed=await server.request('/api/settings/feishu','POST',confirmation);
    assert.equal(failed.body.ok,false);assert.equal(failed.status,503);
  }finally{fs.rmdirSync(accessFile);fs.renameSync(held,accessFile);}
  assert.deepEqual(fs.readFileSync(accessFile),beforeAccess);assert.deepEqual(fs.readFileSync(configFile),beforeConfig);
  assert.equal((await server.request('/api/settings/feishu')).body.private.configured,false);
  const confirmed=await server.request('/api/settings/feishu','POST',confirmation);
  assert.equal(confirmed.body.stage,'saved');
  const identity=readPrincipalIdentity(read(accessFile)),config=read(configFile),binding=config.feishuPrivateOwnerBinding;
  assert.ok(identity);assert.ok(binding);assert.equal(identity.establishedBy,'private-channel-confirm');
  assert.equal(verifyPrivateChannelOwnerBinding(binding,identity,{channelId:'isolated-owner-private',channelRevision:config.feishuPrivateRevision,now:Date.now()}).ok,true);
  assert.equal(fs.statSync(accessFile).mode&0o077,0);assert.equal(fs.statSync(configFile).mode&0o077,0);
  const rejected=await server.request('/api/config','POST',{expectedRevision:confirmed.body.revision,feishuPrivateOwnerBinding:{principalId:'forged'}});
  assert.equal(rejected.body.ok,false);assert.equal(rejected.status,400);assert.deepEqual(read(configFile).feishuPrivateOwnerBinding,binding);
  for(const url of ['/api/config','/api/settings/feishu','/api/lock/status']){
    const response=await server.request(url);assert.ok(!JSON.stringify(response.body).includes(identity.principalId));assert.ok(!JSON.stringify(response.body).includes(identity.systemId));
  }
  const deviceToken=server.deviceToken;
  await server.close();server=null;
  server=await createPrivateMailboxFixture({privateSettingsDir:volume,loginToken:deviceToken,defaultPhone:recoveryIdentifier});
  assert.deepEqual(readPrincipalIdentity(read(accessFile)),identity);assert.deepEqual(read(configFile).feishuPrivateOwnerBinding,binding);
  assert.equal((await server.request('/api/settings/feishu')).body.private.configured,true);

  // Redeem the actual isolated OTP HTTP/grant flow. This proves preservation
  // across reset; the mailbox is explicitly not a real Feishu/phone receipt.
  const client=createMailboxHttpClient(server),purpose='reset-password';
  const issued=(await client.request('/api/lock/forgot','POST',{purpose,phone:recoveryIdentifier})).body;assert.equal(issued.ok,true);
  const deadline=Date.now()+5000;let state;
  do{state=(await client.request('/api/lock/otp-delivery','POST',{purpose,ticket:issued.ticket})).body;if(state.deliveryStatus==='pending')await pause(40);}while(state.deliveryStatus==='pending'&&Date.now()<deadline);
  assert.equal(state.deliveryStatus,'accepted');
  const proof=(await client.request('/api/lock/verify-code','POST',{purpose,ticket:issued.ticket,code:server.readCode()})).body;assert.equal(proof.ok,true);
  const reset=(await client.request('/api/lock/reset-pwd','POST',{resetToken:proof.resetToken,newPassword:'isolated-principal-reset-password',fp:'principal-reset-device'})).body;
  assert.equal(reset.ok,true);assert.deepEqual(readPrincipalIdentity(read(accessFile)),identity);assert.deepEqual(read(configFile).feishuPrivateOwnerBinding,binding);
  assert.equal((await server.request('/api/settings/feishu','GET',null,reset.token)).body.private.configured,true);
});
