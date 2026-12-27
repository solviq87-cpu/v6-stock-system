'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createFixture}=require('./helpers/v6-studio-fixture');
const {createPrivateMailboxFixture,createMailboxHttpClient,privateGrant,authorizeDevice}=require('./helpers/v6-private-mailbox-fixture');

const random=()=>crypto.randomBytes(32).toString('hex');
const digest=token=>crypto.createHash('sha256').update(token).digest('hex');
const accessFile=f=>path.join(f.tmp,'access.json');
const noCredential=body=>{
  assert.notEqual(body?.ok,true);
  for(const key of ['token','deviceToken','otpToken','req','ticket'])assert.equal(Object.hasOwn(body||{},key),false,key);
};

// Observe the real stream socket. Closed connections must not wait for the
// next periodic heartbeat. Only synthetic owner credentials enter the test.
async function ownerStream(t,f,token){
  const http=require('node:http');
  const response=await new Promise((resolve,reject)=>{
    const req=http.get({hostname:'127.0.0.1',port:f.port,path:'/api/stream',agent:false,
      headers:{Authorization:'Bearer '+token}},resolve);
    req.once('error',reject);req.setTimeout(5000,()=>req.destroy(Error('stream timeout')));
  });
  t.after(()=>response.destroy());
  assert.equal(response.statusCode,200);
  assert.match(response.headers['cache-control'],/no-store/);
  assert.match(response.headers['content-type'],/text\/event-stream/);
  response.setTimeout(0);
  const end=new Promise(resolve=>response.once('end',resolve));
  response.resume();
  return async()=>{
    let timer;
    try{
      await Promise.race([end,new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Error('revoked stream remained open')),3000);
      })]);
    } finally {clearTimeout(timer);}
  };
}

test('loopback and local mode cannot claim the account, change its owner, or open a private stream',async t=>{
  const f=await createFixture({count:0,bootstrap:true,extraGuard:"process.env.QD_CLOUD='0';delete process.env.QD_REQUIRE_SETUP_TOKEN;"});
  t.after(()=>f.close());
  const status=(await f.request('/api/lock/status')).body;
  assert.equal(status.local,false);assert.equal(status.role,null);assert.equal(status.hasPassword,false);
  const setup={fp:'desktop-owner',password:f.password};
  assert.equal((await f.request('/api/lock/setup','POST',setup)).status,403);
  for(const role of ['view','guest','admin',null])
    noCredential((await f.request('/api/lock/setup','POST',{...setup,setupToken:f.setupToken,role})).body);
  assert.equal((await f.request('/api/lock/status')).body.hasPassword,false);
  for(const route of ['/api/state','/api/stream','/api/config','/api/lock/devices','/api/holdings','/api/heartbeat','/api/quant-picks','/api/fast-stock-moves']){
    const denied=await f.request(route);
    assert.equal(denied.body.locked,true);assert.equal(denied.body.items,undefined);
  }
  const archive=await f.request('/api/fayo/phoenix-contract?view=summary');
  assert.equal(archive.status,403);assert.equal(archive.body.summary,undefined);
  assert.equal((await f.request('/api/release/sync-box','POST',{requests:[]})).body.locked,true);
  const name='private-fixture.json';
  fs.writeFileSync(path.join(f.tmp,'public','nova',name),JSON.stringify({privateFixture:true}));
  assert.equal((await f.request('/nova/'+name)).body.locked,true);
  const accepted=await f.request('/api/lock/setup','POST',{...setup,setupToken:f.setupToken});
  assert.equal(accepted.body.role,'edit');assert.ok(accepted.body.deviceToken);assert.ok(accepted.body.token);
  const disk=JSON.parse(fs.readFileSync(accessFile(f),'utf8'));
  assert.ok(disk.identity.principalId);assert.ok(disk.identity.systemId);
  assert.equal(disk.devices[digest(accepted.body.deviceToken)].fp,setup.fp);
  assert.equal((await f.request('/api/lock/status','GET',null,accepted.body.token)).body.role,'edit');
  noCredential((await f.request('/api/lock/setup','POST',{...setup,setupToken:f.setupToken})).body);
  for(const p of ['/api/lock/unlock','/api/lock/trust']){
    const denied=await f.request(p,'POST',{...setup,fp:'second-device'},accepted.body.token);
    assert.equal(denied.body.code,'OTP_CHANNEL_UNAVAILABLE');noCredential(denied.body);
  }
  const change=await f.request('/api/lock/change','POST',{password:f.password,newPassword:random()},accepted.body.token);
  assert.equal(change.body.code,'OTP_CHANNEL_UNAVAILABLE');
  assert.equal(JSON.parse(fs.readFileSync(accessFile(f),'utf8')).hash,disk.hash);
});

test('retired viewer and guest requests yield no device, pending approval, OTP or read access',async t=>{
  const former=random(),guest=random(),missingRole=random();
  const f=await createPrivateMailboxFixture({seedDevices:{
    [digest(former)]:{role:'view',fp:'studio-fixture-admin',ts:Date.now()+60000},[digest(guest)]:{role:'guest',fp:'guest'},
    [digest(missingRole)]:{fp:'unknown'}
  }});t.after(()=>f.close());
  const before=fs.readFileSync(accessFile(f),'utf8');
  for(const credential of ['',former,f.viewerToken,guest,missingRole]){
    const status=(await f.request('/api/lock/status','GET',null,credential)).body;
    assert.equal(status.role,null);assert.equal(status.local,false);
    for(const key of ['hasViewPassword','viewIdleHours','editableFiles','gen'])assert.equal(Object.hasOwn(status,key),false,key);
    for(const route of ['/api/state','/api/config','/api/stream','/api/lock/devices','/api/lock/pending-status?req=historical']){
      const denied=await f.request(route,'GET',null,credential);
      assert.equal(denied.body.locked,true);noCredential(denied.body);
      assert.equal(denied.body.items,undefined);
    }
  }
  for(const role of ['view','guest','developer','admin',null,['edit']]){
    for(const p of ['unlock','trust','forgot','change','reset-pwd']){
      const denied=await f.request('/api/lock/'+p,'POST',
        {role,fp:'new-browser',purpose:'new-device',password:f.password,newPassword:'unwanted'});
      noCredential(denied.body);
    }
  }
  for(const role of ['edit','auto',undefined]){
    const denied=await f.request('/api/lock/unlock','POST',{role,fp:'studio-fixture-admin',password:f.password+'-viewer'});
    noCredential(denied.body);
  }
  for(const route of ['pending-list','pending-status','pending-approve']){
    for(const method of ['GET','POST']){
      const response=await f.request('/api/lock/'+route,method,method==='POST'?{req:'historical',allow:true}:null);
      assert.equal(response.status,404);noCredential(response.body);
    }
  }
  for(const p of ['/api/state','/api/config','/api/stream','/api/lock/status']){
    const copied=await f.request(p+'?token='+encodeURIComponent(f.token),'GET',null,'');
    assert.equal(copied.status,403);noCredential(copied.body);
  }
  for(const route of ['/legacy/index.html','/legacy/mobile.html','/assets/app.js','/nova/muse-wiring-preview.html'])
    assert.equal((await f.request(route)).status,404);
  assert.equal(fs.readFileSync(accessFile(f),'utf8'),before,'retired auth paths performed no write');
  assert.deepEqual(f.readDeliveries(),[]);
});

// Former V permissions from the original 1,229-item inventory. Exercise
// the real server for every method without dispatching external requests.
test('all former viewer permissions are denied before the business handlers',async t=>{
 const routes={RT002:'auction-log',RT004:'auction-review',RT007:'backtest/result',RT013:'decision-sector-context',
  RT014:'diag',RT022:'kline',RT042:'opportunity-radar/receiver',RT050:'reference-indexes',
  RT052:'reference-strategy-stats',RT090:'review-detail',RT093:'search',RT095:'shortline',
  RT100:'stock-news-risk',RT101:'strategy/dashboard',RT104:'v6/matches'};
 const f=await createPrivateMailboxFixture();t.after(()=>f.close());
 const access=fs.readFileSync(accessFile(f));
 for(const [id,route] of Object.entries(routes)){
  for(const method of id==='RT042'?['GET','POST']:['GET']){
   for(const credential of [f.viewerToken,'']){
    const answer=await f.request('/api/'+route,method,method==='POST'?{action:'read',revision:0,items:[]}:null,credential);
    if(credential)assert.equal(answer.status,403,id);
    assert.equal(answer.body?.locked,true,id);
    noCredential(answer.body);
    for(const key of ['result','records','items','stocks','rows','account','receiver','data','preferences'])
      assert.equal(Object.hasOwn(answer.body,key),false,id+' '+key);
   }
  }
 }
 assert.deepEqual(fs.readFileSync(accessFile(f)),access);
 assert.deepEqual(f.readDeliveries(),[]);
 assert.equal((await f.request('/api/state')).body.authenticated,true);
});

test('reserved synchronization devices are denied interactive owner access and cannot be enrolled by password',async t=>{
  const credentials=new Map(require('../src/core/maintenance-fingerprints').map(fp=>[fp,random()]));
  const service=credentials.get('FPUB_SYNC02');
  const seedDevices=Object.fromEntries([...credentials].map(([fp,token])=>[digest(token),{role:'edit',fp}]));
  const f=await createPrivateMailboxFixture({seedDevices});
  t.after(()=>f.close());
  assert.equal((await f.request('/api/heartbeat?role=replica','GET',null,service)).body.ok,true);
  assert.equal((await f.request('/api/lock/status','GET',null,service)).body.role,null);
  for(const route of ['/api/state','/api/config','/api/stream','/api/lock/devices','/api/holdings'])
    assert.equal((await f.request(route,'GET',null,service)).status,403);
  for(const [fp,token] of credentials){
    for(const route of ['/api/holdings','/api/paper']){
      for(const method of ['GET','POST']){
        const response=await fetch('http://127.0.0.1:'+f.port+route,{
          method,headers:{Authorization:'Bearer '+token,'X-Qd-Sync':'replica','Content-Type':'application/json'},
          body:method==='POST'?JSON.stringify({action:'invalid-no-write'}):undefined
        });
        await response.text();
        assert.equal(response.status,fp==='FPUB_SYNC02'?200:403,fp+' '+method+' '+route);
      }
    }
    const command=await f.request('/api/release/command','GET',null,token);
    assert.equal(command.status,['FPUB_SYNC02','FPUBLISH01'].includes(fp)?200:403,fp+' release');
    const backup=await f.request('/api/sync/export','GET',null,token);
    assert.equal(backup.status,['FPUB_SYNC02','FPUBLISH01','FRESTORE01'].includes(fp)?200:403,fp+' export');
    assert.equal((await f.request('/api/config','GET',null,token)).status,403);
  }
  const denied=await f.request('/api/lock/unlock','POST',{role:'edit',fp:'FPUB_SYNC02',password:f.password},service);
  noCredential(denied.body);assert.deepEqual(f.readDeliveries(),[]);
});

test('phone and desktop use one identity and config, while revocation immediately isolates the targeted device',async t=>{
  const f=await createPrivateMailboxFixture();t.after(()=>f.close());
  const before=JSON.parse(fs.readFileSync(accessFile(f),'utf8'));
  const phone=await authorizeDevice(f,'owner-phone');
  assert.equal(phone.role,'edit');assert.notEqual(phone.token,f.token);
  assert.deepEqual(JSON.parse(fs.readFileSync(accessFile(f),'utf8')).identity,before.identity);
  const config=(await f.request('/api/config')).body;
  const patch={expectedRevision:config.revision,favoriteWorkspaces:['portfolio','stock']};
  const saved=await f.request('/api/config','POST',patch,phone.token);
  assert.equal(saved.body.ok,true);assert.deepEqual((await f.request('/api/config')).body.favoriteWorkspaces,patch.favoriteWorkspaces);
  const devices=(await f.request('/api/lock/devices')).body.items;
  assert.equal(devices.length,2);assert.ok(devices.every(x=>x.role==='edit'));
  const id=devices.find(x=>x.fp==='owner-phone').id;
  const closed=await ownerStream(t,f,phone.token);
  const closedDevice=await ownerStream(t,f,phone.deviceToken);
  for(const [route,body] of [['/api/lock/revoke',{id}],['/api/lock/devices',{act:'prune'}],['/api/auth/code',{role:'edit'}]]){
    const denied=await f.request(route,'POST',body);assert.equal(denied.body.code,'CONFIRM_REQUIRED');noCredential(denied.body);
  }
  assert.equal((await f.request('/api/lock/revoke','POST',{id,confirm:true})).body.revoked,1);
  await Promise.all([closed(),closedDevice()]);
  for(const token of [phone.token,phone.deviceToken])assert.equal((await f.request('/api/config','GET',null,token)).status,403);
  assert.equal((await f.request('/api/lock/status')).body.role,'edit');
  assert.deepEqual(f.readDeliveries().map(d=>d.kind),['otp']);
});

test('owner refresh cannot downgrade to public quotes or continue a review after device revocation',async t=>{
  // Pause only the data provider. The live HTTP gates, task guard, revocation
  // and response path remain intact. A review must not start after revocation.
  const source=fs.readFileSync(require.resolve('../server'),'utf8');
  const marker='const _sectorRun = await guardedSectorRefresh();';
  const route=source.indexOf("if (p === '/api/refresh' && req.method === 'POST')");
  const start=source.indexOf(marker,route),finish=source.indexOf('await computeReview();',start);
  assert.ok(route>=0&&start>route&&finish>start&&finish<source.indexOf('}));',start));
  const barrier=[
    "const markerPath=require('node:path').join(__dirname,'refresh-paused');",
    "require('node:fs').writeFileSync(markerPath,'ready');",
    "while(!require('node:fs').existsSync(markerPath+'-resume')) await new Promise(done=>setTimeout(done,10));",
    "const _sectorRun={ok:true};",
  ].join('\n');
  const serverSource=source.slice(0,start)+barrier+source.slice(start+marker.length,finish)+
    "require('node:fs').writeFileSync(markerPath+'-review','started');"+source.slice(finish+'await computeReview();'.length);
  const f=await createPrivateMailboxFixture({serverSource});t.after(()=>f.close());
  const phone=await authorizeDevice(f,'owner-refresh-phone');
  const devices=(await f.request('/api/lock/devices')).body.items;
  const id=devices.find(x=>x.fp==='owner-refresh-phone').id;
  const file=path.join(f.tmp,'refresh-paused');
  for(const module of ['all','stocks','abmove','paper','review','news','holdings','nextplan','myrules','pre']){
    for(const token of [f.viewerToken,'']){
      const r=await f.request('/api/refresh','POST',{module},token);
      assert.equal(r.body?.locked,true);noCredential(r.body);
      assert.equal(Object.hasOwn(r.body,'module'),false);
    }
  }
  assert.equal(fs.existsSync(file),false);
  const pending=f.request('/api/refresh','POST',{module:'review'},phone.token);
  try{
    const end=Date.now()+3500;
    while(!fs.existsSync(file)&&Date.now()<end)await new Promise(done=>setTimeout(done,10));
    assert.ok(fs.existsSync(file),'an authorized refresh must reach its provider');
    assert.equal((await f.request('/api/lock/revoke','POST',{id,confirm:true})).body.revoked,1);
  }finally{fs.writeFileSync(file+'-resume','resume');}
  const reply=await pending;
  assert.equal(reply.body.locked,true);
  assert.equal(reply.body.ok,false);
  assert.equal(Object.hasOwn(reply.body,'reviewVerification'),false);
  assert.equal(fs.existsSync(file+'-review'),false);
  assert.equal((await f.request('/api/lock/status')).body.role,'edit');
  assert.deepEqual(f.readDeliveries().map(d=>d.kind),['otp']);
});

test('trust binds the owner grant to the original requester and fingerprint, then consumes it once',async t=>{
  const f=await createPrivateMailboxFixture();t.after(()=>f.close());
  const client=createMailboxHttpClient(f),other=createMailboxHttpClient(f);
  const body={password:f.password,fp:'owner-tablet',role:'edit'};
  const route='/api/lock/trust';
  assert.equal((await client.request(route,'POST',body)).body.code,'OTP_REQUIRED');
  body.otpToken=await privateGrant(f,client,{purpose:'new-device',fp:body.fp,password:f.password});
  assert.equal((await other.request(route,'POST',body)).body.code,'OTP_REQUIRED');
  assert.equal((await client.request(route,'POST',{...body,fp:'owner-second-tablet'})).body.code,'OTP_REQUIRED');
  const result=await client.request(route,'POST',body);
  assert.equal(result.body.ok,true);assert.equal(result.body.role,'edit');
  assert.equal((await client.request(route,'POST',body)).body.code,'OTP_REQUIRED');
  assert.equal((await f.request('/api/lock/status','GET',null,result.body.token)).body.role,'edit');
  assert.equal((await f.request('/api/lock/revoke','POST',{id:digest(result.body.deviceToken),confirm:true})).body.revoked,1);
  assert.equal((await f.request('/api/lock/status','GET',null,result.body.token)).body.role,null);
  assert.deepEqual(f.readDeliveries().map(d=>d.kind),['otp']);
});

test('private password recovery with explicit sign-out closes active streams and invalidates cached credentials',async t=>{
  const phone='13900000001';
  const f=await createPrivateMailboxFixture({defaultPhone:phone});t.after(()=>f.close());
  const initial=JSON.parse(fs.readFileSync(accessFile(f),'utf8'));
  const sessionEnd=await ownerStream(t,f,f.token);
  const deviceEnd=await ownerStream(t,f,f.deviceToken);
  const client=createMailboxHttpClient(f);
  const resetToken=await privateGrant(f,client,{purpose:'reset-password',phone});
  const newPassword=random();
  const reset=await client.request('/api/lock/reset-pwd','POST',{resetToken,newPassword,kick:true});
  assert.equal(reset.body.ok,true);assert.equal(reset.body.keptDevices,0);
  await Promise.all([sessionEnd(),deviceEnd()]);
  const persisted=JSON.parse(fs.readFileSync(accessFile(f),'utf8'));
  assert.deepEqual(persisted.identity,initial.identity);
  assert.deepEqual(persisted.devices,{});
  assert.equal(persisted.gen,(initial.gen??0)+1);
  for(const credential of [f.token,f.deviceToken]){
    const status=await f.request('/api/lock/status','GET',null,credential);
    assert.equal(status.body.role,null);
    assert.match(status.headers['cache-control'],/no-store/);
    for(const route of ['/api/stream','/api/config','/api/state']){
      const denied=await f.request(route,'GET',null,credential);
      assert.equal(denied.status,403);assert.match(denied.headers['cache-control'],/no-store/);
    }
  }
  noCredential((await client.request('/api/lock/reset-pwd','POST',{resetToken,newPassword,kick:true})).body);
  assert.equal((await f.request('/api/lock/status','GET',null,reset.body.token)).body.role,'edit');
  assert.equal(f.readDeliveries().filter(d=>d.kind==='otp').length,1);
});

test('C07 private preference display and versioned write work without any viewer timeout field',async t=>{
  const {pushPolicySnapshot}=await import('../public/nova/investment-assistant-view.mjs');
  const f=await createPrivateMailboxFixture();t.after(()=>f.close());
  const calls=f.readDeliveries().length;
  const config=(await f.request('/api/config')).body;
  const old=pushPolicySnapshot(config);
  assert.equal(old.writable,true);
  assert.equal(Object.hasOwn(config.cfgSet,'viewIdleHours'),false);
  const legacy={...config,cfgSet:{...config.cfgSet,viewIdleHours:{label:'撤销项',value:24}}};
  assert.deepEqual(pushPolicySnapshot(legacy),old);
  for(const key of ['auctionPreview','quietStart','quietEnd','digestSilent']){
    const incomplete=structuredClone(config);delete incomplete.cfgSet[key];
    assert.throws(()=>pushPolicySnapshot(incomplete),/开关不完整/);
  }
  for(const key of ['viewIdleHours','viewPassword','feishuWebhook','feishuSecWebhook','feishuSecSecret']){
    const response=await f.request('/api/config','POST',{expectedRevision:old.revision,[key]:'retired',digestSilent:true});
    assert.equal(response.body.ok,false);
    assert.deepEqual((await f.request('/api/config')).body,config);
  }
  const patch={expectedRevision:old.revision,investmentAssistant:{enabled:false,maxOrdinaryPerDay:12,cooldownMinutes:45,
    quietHours:{enabled:true,start:'22:00',end:'08:30'}}};
  const saved=pushPolicySnapshot((await f.request('/api/config','POST',patch)).body);
  assert.equal(saved.revision,old.revision+1);
  assert.equal(saved.ranges.pushDailyMsgs.using,12);
  assert.equal(saved.ranges.pushCooldownMin.using,45);
  assert.equal(saved.settings.quietStart,'22:00');assert.equal(saved.settings.quietEnd,'08:30');
  assert.equal((await f.request('/api/config','POST',patch)).body.ok,false);
  assert.deepEqual(pushPolicySnapshot((await f.request('/api/config')).body),saved);
  assert.equal(f.readDeliveries().length,calls);
});
