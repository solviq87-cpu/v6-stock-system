'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {ownerRoute,view}=require('../src/server/feishu-settings');
const {openUserConfigStore}=require('../src/server/user-config-store');
const {preparePrincipalIdentity,preparePrivateChannelOwnerBinding}=require('../src/server/assistant-principal-identity');

function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-owner-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const accessFile=path.join(dir,'access.json'),file=path.join(dir,'config.json');
  const now=Date.now(),verifiedAt=now-50,verify=()=>true;
  const create=()=>preparePrincipalIdentity({},{verifiedAction:'initial-setup',verifiedAt,verify}).identity;
  const access={identity:create()},channelId=crypto.randomUUID();
  const env={V6_FEISHU_PRIVATE_WEBHOOK:new URL('/open-apis/bot/v2/hook/'+channelId,'https://open.feishu.cn').href,
    V6_FEISHU_PRIVATE_SECRET:crypto.randomUUID()};
  const binding=preparePrivateChannelOwnerBinding(access.identity,{channelId,channelRevision:3,verifiedAt,verify});
  fs.writeFileSync(accessFile,JSON.stringify(access),{mode:0o600});
  const store=openUserConfigStore(file,file);
  const config={pushRole:'primary',feishuPrivateRevision:3,feishuPrivateOwnerBinding:binding};
  store.persist(config,0);
  const options={access,accessFile,env,store,now};
  return {options,config,file,create,read:changes=>ownerRoute({...options,...changes})};
}
test('guarded owner survives reload and preserves the original temporal scope',t=>{
  const {read,file,options,config}=fixture(t);
  const before=read();
  assert.equal(before.configRevision,1);
  assert.equal(before.channel.revision,3);
  assert.deepEqual(read({store:openUserConfigStore(file,file)}),before);
  assert.equal(read({eventAt:before.validFrom-1}),null);
  assert.ok(read({eventAt:before.validFrom}));
  assert.equal(read({eventAt:options.now+1}),null);
  const output=view(config,options.env,1,true);
  assert.equal(output.private.ownerBound,true);
  assert.equal(output.private.configured,true);
  assert.equal(output.diagnostics.private.deviceReceipt,'unknown');
  for(const value of [before.channel.id,before.channel.secret,before.identity.systemId,before.identity.principalId,before.binding.channelDigest]){
    assert.equal(JSON.stringify(output).includes(value),false);
    assert.equal(fs.readFileSync(file,'utf8').includes(before.channel.secret),false);
  }
});
test('unverified or swapped identity cannot use a saved channel',t=>{
  const {read,create,options}=fixture(t);
  assert.equal(read({access:{}}),null);
  assert.equal(read({access:{identity:create()}}),null);
  fs.writeFileSync(options.accessFile,JSON.stringify({identity:create()}));
  assert.equal(read(),null);
  fs.unlinkSync(options.accessFile);
  assert.equal(read(),null);
});
test('address replacement, replica, stale revision and broken binding all block delivery',t=>{
  const {options,read,config}=fixture(t);
  const {env,store}=options;
  assert.equal(read({env:{...env,V6_FEISHU_PRIVATE_WEBHOOK:env.V6_FEISHU_PRIVATE_WEBHOOK+'x'}}),null);
  for(const change of [{pushRole:'replica'},{feishuPrivateRevision:4},{feishuPrivateOwnerBinding:null},
    {feishuWebhook:env.V6_FEISHU_PRIVATE_WEBHOOK},{feishuPrivateOwnerBinding:{...config.feishuPrivateOwnerBinding,verifiedAt:options.now+1}}]){
    store.persist({...config,...change},store.verify());
    assert.equal(read(),null);
  }
  store.persist(config,store.verify());
  assert.ok(read());
});
test('external mutation of the durable configuration cannot redirect a queued item',t=>{
  const {read,file,config}=fixture(t);
  assert.ok(read());
  fs.writeFileSync(file,JSON.stringify({...config,feishuPrivateRevision:9}));
  assert.throws(()=>read(),{code:'CONFIG_UNAVAILABLE'});
});

test('changes during route verification cannot authorize a stale owner, destination or unknown instance',t=>{
  const {read,create,options,config}=fixture(t);
  const {store,access,accessFile,env}=options;
  for(const role of ['standby','PRIMARY',false,null]){
    store.persist({...config,pushRole:role},store.verify());
    assert.equal(read(),null);
  }
  store.persist(config,store.verify());
  for(const operation of [
    ()=>{access.identity=create();},
    ()=>fs.writeFileSync(accessFile,JSON.stringify({identity:create()})),
    ()=>{env.V6_FEISHU_PRIVATE_SECRET=crypto.randomUUID();},
    ()=>{env.V6_FEISHU_PRIVATE_WEBHOOK+='x';}
  ]){
    const prior={...env},id=access.identity;
    assert.equal(read({store:{...store,verify(){operation();return store.verify();}}}),null);
    access.identity=id;fs.writeFileSync(accessFile,JSON.stringify(access));Object.assign(env,prior);
    assert.ok(read());
  }
});

function localRiskFixture(t){
  const {options,config,file,create}=fixture(t);
  const dir=path.dirname(file),watch=path.join(dir,'watch.json'),receipt=path.join(dir,'receipt.json');
  fs.writeFileSync(options.accessFile+'.guard','',{mode:0o600});
  fs.writeFileSync(watch,JSON.stringify({schemaVersion:1,mode:'manual-holding-watch',
    positions:[{symbol:'600001',name:'isolated',cost:10,shares:100,weightPct:40}],
    quotes:[{symbol:'600001',price:8,quoteAt:Date.now(),quoteSource:'eastmoney'}]}),{mode:0o600});
  const env={...options.env,V6_USER_SETTINGS_DIR:dir,V6_REQUIRE_EXISTING_USER_SETTINGS:'1',V6_RISK_NOTIFY_CONSENT:'YES'};
  const run=require('../scripts/private-risk-notify').run;
  const send=(transport,args=['--send'])=>run([watch,receipt,...args],env,transport);
  const change=patch=>options.store.persist({...config,...patch},options.store.verify());
  return {options,env,create,receipt,send,change};
}
test('the optional risk observer refuses missing consent, an unguarded volume, legacy hooks and unverified owners',async t=>{
  const {send,env,change,options,create,receipt}=localRiskFixture(t);
  let calls=0;const transport=async()=>{calls++;};
  assert.equal((await send(transport,[])).status,'dry-run');
  delete env.V6_RISK_NOTIFY_CONSENT;await assert.rejects(send(transport),/显式同意/);
  env.V6_RISK_NOTIFY_CONSENT='YES';
  env.V6_REQUIRE_EXISTING_USER_SETTINGS='0';await assert.rejects(send(transport),/绑定未核验/);
  env.V6_REQUIRE_EXISTING_USER_SETTINGS='1';
  for(const patch of [{pushRole:'replica'},{feishuWebhook:env.V6_FEISHU_PRIVATE_WEBHOOK},
    {feishuPrivateRevision:4},{feishuPrivateOwnerBinding:null}]){
    change(patch);await assert.rejects(send(transport),/绑定未核验/);
  }
  change({});fs.writeFileSync(options.accessFile,JSON.stringify({identity:create()}));
  await assert.rejects(send(transport),/绑定未核验/);
  assert.equal(calls,0);assert.equal(fs.existsSync(receipt),false);
});
for(const result of ['gateway-accepted','gateway-rejected','pending-unknown']){
  test('private risk observer uses only the verified signed channel and keeps the '+result+' reservation',async t=>{
    const {send,env,receipt}=localRiskFixture(t);
    const requests=[];
    const transport=async(url,opts)=>{
      requests.push({url,opts});
      if(result==='pending-unknown')throw Error('isolated socket timeout');
      const accepted=result==='gateway-accepted';
      return {status:accepted?200:429,json:async()=>({code:accepted?0:19021})};
    };
    const a=await send(transport),b=await send(transport);
    assert.equal(a.status,result);assert.equal(b.status,'deduplicated-'+result);
    assert.equal(a.deliveredToDevice,false);assert.equal(b.deliveredToDevice,false);
    assert.equal(requests.length,1);
    const {url,opts}=requests[0],body=JSON.parse(opts.body);
    assert.ok(url===env.V6_FEISHU_PRIVATE_WEBHOOK);assert.equal(opts.redirect,'error');
    assert.match(body.timestamp,/^\d+$/);
    const expected=crypto.createHmac('sha256',body.timestamp+'\n'+env.V6_FEISHU_PRIVATE_SECRET).update('').digest('base64');
    assert.ok(body.sign===expected);
    assert.doesNotMatch(body.content.text,/600001|isolated/);
    const history=fs.readFileSync(receipt,'utf8');
    for(const privateValue of [env.V6_FEISHU_PRIVATE_SECRET,env.V6_FEISHU_PRIVATE_WEBHOOK,body.sign,'600001']){
      assert.ok(!history.includes(privateValue)&&!JSON.stringify({a,b}).includes(privateValue));
    }
  });
}

for(const expected of ['accepted','rejected','unknown']){
  test('standalone account check shares the verified route and cannot repeat a '+expected+' attempt after restart',async t=>{
    const {env,change}=localRiskFixture(t);
    const {sendDailySelfCheck}=require('../src/server/feishu-private-deployment');
    const root=env.V6_USER_SETTINGS_DIR;
    const input={root,anyBad:false,holdOk:true,needRepair:false};
    const requests=[];
    const transport=async(url,opts)=>{
      requests.push({url,opts});
      if(expected==='unknown')throw Error('isolated interruption');
      return {status:expected==='accepted'?200:429,json:async()=>({code:expected==='accepted'?0:19021})};
    };
    change({pushRole:'replica'});
    assert.equal(await sendDailySelfCheck(input,env,transport),'blocked');
    change({feishuWebhook:env.V6_FEISHU_PRIVATE_WEBHOOK});
    assert.equal(await sendDailySelfCheck(input,env,transport),'blocked');
    assert.equal(requests.length,0);
    change({});
    assert.equal(await sendDailySelfCheck(input,env,transport),expected);
    assert.equal(await sendDailySelfCheck(input,env,transport),'duplicate');
    assert.equal(requests.length,1);
    const {url,opts}=requests[0];
    assert.ok(url===env.V6_FEISHU_PRIVATE_WEBHOOK);
    assert.equal(opts.redirect,'error');assert.ok(!opts.body.includes(root));
    const payload=JSON.parse(opts.body);
    assert.ok(payload.sign===crypto.createHmac('sha256',payload.timestamp+'\n'+env.V6_FEISHU_PRIVATE_SECRET).update('').digest('base64'));
    const archive=require('../src/server/pushlog-original-archive').createPushLogArchive(path.join(root,'durable','pushlog-original-audit.json'));
    const entries=[];archive.scanRecords(row=>entries.push(row));
    assert.equal(entries.filter(row=>row.extra.deliveryReservation.phase==='reserved').length,1);
    assert.equal(entries.at(-1).extra.deliveryReservation.gatewayStatus,expected);
    for(const value of [env.V6_FEISHU_PRIVATE_WEBHOOK,env.V6_FEISHU_PRIVATE_SECRET,payload.sign,root])assert.ok(!JSON.stringify(entries).includes(value));
  });
}
