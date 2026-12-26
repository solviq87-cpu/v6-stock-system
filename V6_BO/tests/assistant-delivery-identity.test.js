'use strict';

// Real original server reader, actual guarded access/config reads, isolated
// owner and bot identifiers. No live credentials, external sends or approvals.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createRequire}=require('node:module');
const {preparePrincipalIdentity,preparePrivateChannelOwnerBinding,readPrincipalIdentity}=require('../src/server/assistant-principal-identity');
const {readPersistedPrincipalIdentity}=require('../src/server/access-settings');
const {openUserConfigStore}=require('../src/server/user-config-store');
const AT=Date.parse('2026-11-30T08:50:00+08:00');
const serverFile=path.resolve(__dirname,'../server.js'),source=fs.readFileSync(serverFile,'utf8');
const start=source.indexOf('function readInvestmentAssistantDeliveryIdentity('),end=source.indexOf('\n}',start);
assert.ok(start>=0&&end>start);
assert.match(source,/readDeliveryIdentity:readInvestmentAssistantDeliveryIdentity/);
const create=new Function('privateOwnerRoute',source.slice(start,end+2)+'\nreturn readInvestmentAssistantDeliveryIdentity;');
const {ownerRoute}=require('../src/server/feishu-settings');
function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-delivery-owner-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const accessFile=path.join(dir,'access.json'),configFile=path.join(dir,'config.json');
  const ids=['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'];
  const identity=preparePrincipalIdentity(null,{verifiedAction:'initial-setup',verifiedAt:AT-2000,verify:()=>true,
    randomUUID:()=>ids.shift()}).identity,access={identity};
  const channel={id:'isolated-owner-private',revision:2};
  const binding=preparePrivateChannelOwnerBinding(identity,{channelId:channel.id,channelRevision:2,verifiedAt:AT-1000,verify:()=>true});
  const config={userSettingsRevision:3,feishuPrivateRevision:2,feishuPrivateOwnerBinding:binding};
  fs.writeFileSync(accessFile,JSON.stringify(access),{mode:0o600});
  fs.writeFileSync(configFile,JSON.stringify(config),{mode:0o600});
  const store=openUserConfigStore(configFile,configFile);
  const f={identity,access,accessFile,configFile,config,store,channel,replica:false};
  f.reader=(opts={})=>create((now,eventAt)=>{
    if(f.replica)return null;
    const current=opts.channel??(()=>f.channel);
    try{
      const env={get V6_FEISHU_PRIVATE_WEBHOOK(){
        return new URL('/open-apis/bot/v2/hook/'+current().id,'https://open.feishu.cn').href;
      }};
      const route=ownerRoute({now,eventAt,env,store:opts.store??store,accessFile,access:opts.access??access});
      return route?.channel.revision===current().revision && route.channel.id===current().id ? route : null;
    }catch{return null;}
  });
  f.read=(eventAt=AT,opts={})=>f.reader(opts)({judgedAt:eventAt},{now:AT});
  return f;
}
test('the real server reader binds a durable identity and private owner without migration or credential projection',t=>{
  const f=fixture(t),originalAccess=fs.readFileSync(f.accessFile),originalConfig=fs.readFileSync(f.configFile);
  const value=f.read();
  assert.equal(value.principalId,f.identity.principalId);assert.equal(value.systemId,f.identity.systemId);
  assert.equal(value.configRevision,3);assert.equal(value.channelRevision,2);assert.equal(value.validFrom,AT-1000);
  assert.deepEqual(readPersistedPrincipalIdentity(f.accessFile,{now:AT}),f.identity);
  assert.ok(!JSON.stringify(value).includes(f.channel.id));
  assert.deepEqual(fs.readFileSync(f.accessFile),originalAccess);
  assert.deepEqual(fs.readFileSync(f.configFile),originalConfig);
});
test('old events, changed targets, replica, and missing or conflicting original records are refused',t=>{
  const f=fixture(t);
  assert.equal(f.read(AT-1001),null);
  f.channel.id='different-private-target';assert.equal(f.read(),null);f.channel.id='isolated-owner-private';
  f.channel.revision++;assert.equal(f.read(),null);f.channel.revision--;
  f.replica=true;assert.equal(f.read(),null);f.replica=false;
  assert.equal(f.read(AT,{access:{}}),null);
  assert.equal(f.read(AT,{store:{...f.store,verify:()=>4}}),null);
  let calls=0;
  assert.equal(f.read(AT,{channel:()=>({...f.channel,id:++calls===1?f.channel.id:'changed-during-read'})}),null);
  fs.writeFileSync(f.accessFile,'{}');assert.equal(f.read(),null);
  fs.writeFileSync(f.accessFile,JSON.stringify(f.access));
  fs.writeFileSync(f.configFile,'{}');assert.equal(f.read(),null);
});
