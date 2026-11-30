'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createPrivateMailboxFixture,createMailboxHttpClient}=require('./helpers/v6-private-mailbox-fixture');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const phone='15500000032';

async function installChannel(server){
  const before=(await server.request('/api/settings/feishu')).body;
  assert.equal(before.ok,true);assert.equal(before.private.configured,false);
  const staged=await server.request('/api/settings/feishu','POST',{
    channel:'private',action:'save',webhook:'https://open.feishu.cn/open-apis/bot/v2/hook/fixture-private-channel',
    oldPassword:server.password,expectedRevision:before.revision
  });
  assert.equal(staged.status,200);assert.equal(staged.body.stage,'awaiting_confirmation');
  assert.equal(staged.body.gatewayStatus,'accepted');assert.equal(staged.body.private.configured,false);
  const confirmed=await server.request('/api/settings/feishu','POST',{
    channel:'private',action:'confirm',ticket:staged.body.pending.ticket,code:server.readCode(),
    expectedRevision:staged.body.revision
  });
  assert.equal(confirmed.status,200);assert.equal(confirmed.body.private.configured,true);
  return staged.body;
}

async function acceptedTicket(client,request){
  const issued=(await client.request('/api/lock/forgot','POST',request)).body;
  assert.equal(issued.ok,true,'real OTP route issues a bound ticket');
  const states=[];let current=issued;
  const deadline=Date.now()+5000;
  do{
    current=(await client.request('/api/lock/otp-delivery','POST',{
      purpose:request.purpose,ticket:issued.ticket,...(request.fp?{fp:request.fp}:{})
    })).body;
    assert.equal(current.ok,true,'original request cookie may poll its ticket');
    states.push(current.deliveryStatus);
    if(current.deliveryStatus!=='pending')break;
    await pause(50);
  }while(Date.now()<deadline);
  assert.equal(current.deliveryStatus,'accepted','raw mailbox must cover security queue delivery');
  return {ticket:issued.ticket,states};
}

for(const purpose of ['new-device','reset-password'])test(`settings browser mailbox exercises real ${purpose} HTTP, queue, shared gap and grant`,async t=>{
  const server=await createPrivateMailboxFixture({defaultPhone:phone});
  t.after(()=>server.close());
  await installChannel(server);
  const client=createMailboxHttpClient(server),fp='mailbox-native-device';
  const request=purpose==='new-device'?{purpose,fp,password:server.password}:{purpose,phone};
  const {ticket,states}=await acceptedTicket(client,request);
  const events=server.readDeliveries();
  assert.deepEqual(events.map(event=>event.kind),['candidate','otp']);
  assert.ok(events[1].at-events[0].at>=1200,'original shared platform gap covers candidate probe and OTP');
  // A slow test runner may first observe accepted. Poll the real pending state
  // when present without requiring a particular network/timer arrival order.
  assert.ok(states.every(state=>state==='pending'||state==='accepted'));
  const code=server.readCode();
  const other=createMailboxHttpClient(server);
  assert.equal((await other.request('/api/lock/otp-delivery','POST',{purpose,ticket,fp})).body.ok,false);
  const verified=(await client.request('/api/lock/verify-code','POST',{purpose,ticket,code,fp})).body;
  assert.equal(verified.ok,true);assert.ok(verified.otpToken);
  assert.equal((await client.request('/api/lock/verify-code','POST',{purpose,ticket,code,fp})).body.ok,false);
  let entered;
  if(purpose==='new-device'){
    const login={role:'edit',password:server.password,fp,name:'isolated-new-device',otpToken:verified.otpToken};
    entered=(await client.request('/api/lock/unlock','POST',login)).body;
    assert.equal(entered.ok,true);assert.ok(entered.deviceToken);
    assert.equal((await client.request('/api/lock/unlock','POST',login)).body.code,'OTP_REQUIRED');
  }else{
    const reset={resetToken:verified.resetToken,newPassword:'isolated-mailbox-replacement-password',fp,name:'isolated-recovery'};
    entered=(await client.request('/api/lock/reset-pwd','POST',reset)).body;
    assert.equal(entered.ok,true);assert.ok(entered.deviceToken);
    assert.equal((await client.request('/api/lock/reset-pwd','POST',reset)).body.ok,false);
  }
  assert.equal((await server.request('/api/lock/status','GET',null,entered.token)).body.role,'edit');
  assert.equal((await server.request('/api/settings/feishu','GET',null,entered.token)).body.private.configured,true);
  t.diagnostic(JSON.stringify({firstObservedStatus:states[0],polls:states.length,
    actualSharedGapMs:events[1].at-events[0].at,realHttp:true,realGateway:false}));
});

test('legacy authorization code HTTP uses the same private security mailbox and keeps its ten-minute grant',async t=>{
  const server=await createPrivateMailboxFixture({defaultPhone:phone});
  t.after(()=>server.close());
  await installChannel(server);
  const issued=await server.request('/api/auth/code','POST',{role:'view'});
  assert.equal(issued.status,200);assert.equal(issued.body.ok,true);
  assert.equal(issued.body.role,'view');assert.equal(issued.body.expMin,10);
  assert.match(issued.body.code,/^\d{6}$/);
  const deadline=Date.now()+5000;
  while(server.readDeliveries().length<2&&Date.now()<deadline)await pause(50);
  const events=server.readDeliveries();
  assert.deepEqual(events.map(event=>event.kind),['candidate','otp']);
  assert.ok(events[1].at-events[0].at>=1200);
  assert.equal(server.readCode(),issued.body.code,'the original HTTP grant is the only notified code');
  assert.equal((await server.request('/api/settings/feishu')).body.private.configured,true);
  t.diagnostic(JSON.stringify({actualSharedGapMs:events[1].at-events[0].at,
    originalGrantMinutes:issued.body.expMin,realHttp:true,realGateway:false}));
});
