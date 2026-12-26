'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createPrivateMailboxFixture,createMailboxHttpClient}=require('./helpers/v6-private-mailbox-fixture');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const phone='15500000032';

async function checkChannel(server){
  const before=(await server.request('/api/settings/feishu')).body;
  assert.equal(before.ok,true);
  assert.equal(before.private.ownerBound,true);
  assert.equal(Object.hasOwn(before,'public'),false);
  for(const channel of ['public','private']){
    for(const action of ['save','confirm','test','disable']){
      const denied=await server.request('/api/settings/feishu','POST',{channel,action,expectedRevision:before.revision});
      assert.equal(denied.status,405);
    }
  }
  assert.deepEqual((await server.request('/api/settings/feishu')).body,before);
  assert.deepEqual(server.readDeliveries(),[]);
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

for(const purpose of ['new-device','reset-password'])test(`settings browser mailbox exercises real ${purpose} HTTP, private queue and single-use grant`,async t=>{
  const server=await createPrivateMailboxFixture({defaultPhone:phone});
  t.after(()=>server.close());
  await checkChannel(server);
  const client=createMailboxHttpClient(server),fp='mailbox-native-device';
  const request=purpose==='new-device'?{purpose,fp,password:server.password}:{purpose,phone};
  const {ticket,states}=await acceptedTicket(client,request);
  const events=server.readDeliveries();
  assert.deepEqual(events.map(event=>event.kind),['otp']);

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
    deliveryCount:events.length,realHttp:true,realGateway:false}));
});

test('the former viewer grant cannot authorize another identity or send an OTP',async t=>{
  const server=await createPrivateMailboxFixture({defaultPhone:phone});
  t.after(()=>server.close());
  await checkChannel(server);
  const issued=await server.request('/api/auth/code','POST',{role:'view',confirm:true});
  assert.notEqual(issued.body.ok,true);
  assert.deepEqual(server.readDeliveries(),[]);
});
