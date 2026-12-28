'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const identity=require('../src/server/assistant-principal-identity');
const {loadAccessSettings}=require('../src/server/access-settings');
const {writePrivateSettings}=require('../src/server/settings-paths');
const {openUserConfigStore}=require('../src/server/user-config-store');
const AT=Date.parse('2026-11-30T08:50:00+08:00');
const principalUuid='11111111-1111-4111-8111-111111111111',systemUuid='22222222-2222-4222-8222-222222222222';
const legacy=()=>({salt:'isolated-salt',hash:'isolated-hash',setAt:'2024-01-01T00:00:00Z',gen:3,
  devices:{isolated:{role:'edit'}},phone:{salt:'isolated-phone-salt',hash:'isolated-phone-hash'},
  view:{salt:'isolated-view-salt',hash:'isolated-view-hash',gen:2},revoked:{isolated:AT-1}});
function options(extra={}){let n=0;return {verifiedAction:'change-password',verifiedAt:AT,verify:()=>true,
  randomUUID:()=>[principalUuid,systemUuid][n++],...extra};}
const principal=()=>identity.preparePrincipalIdentity(legacy(),options()).identity;
const channel={channelId:'private-isolated-recipient',channelRevision:1};
const binding=(owner=principal())=>identity.preparePrivateChannelOwnerBinding(owner,{...channel,verifiedAt:AT+1,verify:()=>true});
function temp(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-identity-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;}

test('legacy access loads without enrollment or a write, including original path migration',t=>{
  const root=temp(t),file=path.join(root,'access.json'),data=legacy(),raw=JSON.stringify(data);
  fs.writeFileSync(file,raw,{mode:0o600});
  assert.equal(identity.readPrincipalIdentity(loadAccessSettings(file,root)),null);
  assert.equal(fs.readFileSync(file,'utf8'),raw);
  const relocated=path.join(root,'private');fs.mkdirSync(relocated,{mode:0o700});
  const moved=loadAccessSettings(path.join(relocated,'access.json'),root);
  const {view,...owner}=data;
  assert.deepEqual(moved,owner);assert.equal(identity.readPrincipalIdentity(moved),null);
  assert.equal(moved.view,undefined);assert.ok(view.hash);
  assert.equal(fs.readFileSync(file,'utf8'),raw,'original legacy file is preserved');
});

test('verified preparation is side-effect free and survives the original atomic access writer and restart',t=>{
  const root=temp(t),file=path.join(root,'access.json'),original=legacy(),before=JSON.stringify(original);
  const prepared=identity.preparePrincipalIdentity(original,options());
  assert.equal(prepared.created,true);assert.equal(JSON.stringify(original),before);assert.deepEqual(fs.readdirSync(root),[]);
  assert.deepEqual(prepared.identity,{schemaVersion:1,principalId:'principal-'+principalUuid,systemId:'system-'+systemUuid,
    revision:1,establishedAt:AT,establishedBy:'change-password'});
  assert.equal(Object.isFrozen(prepared.identity),true);
  writePrivateSettings(file,JSON.stringify({...original,identity:prepared.identity}));
  const loaded=loadAccessSettings(file,root);assert.deepEqual(identity.readPrincipalIdentity(loaded,{now:AT}),prepared.identity);
  const {view,...owner}=original;
  assert.deepEqual(loaded,{...owner,identity:prepared.identity});
  assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')).view,view,'loading must leave the evidence bytes untouched');
  assert.equal(fs.statSync(file).mode&0o777,0o600);
});

test('password, recovery, device and phone changes retain the established principal and system',()=>{
  const original={...legacy(),identity:principal()};
  for(const verifiedAction of ['change-password','reset-password','private-channel-confirm']){
    const changed={...original,hash:'replaced-isolated-hash',salt:'replacement',setAt:'2026-11-30T09:00:00Z',
      phone:{salt:'changed',hash:'changed'},gen:99,devices:{}};
    const prepared=identity.preparePrincipalIdentity(changed,options({verifiedAction,verifiedAt:AT+600000,
      randomUUID:()=>assert.fail('an existing principal must never be regenerated')}));
    assert.equal(prepared.created,false);assert.deepEqual(prepared.identity,original.identity);
    assert.equal(prepared.identity.establishedAt,AT);
  }
});

test('all original verified action kinds may prepare first identity, ordinary reads and login are insufficient',()=>{
  for(const verifiedAction of ['initial-setup','change-password','reset-password','private-channel-confirm'])
    assert.equal(identity.preparePrincipalIdentity(null,options({verifiedAction})).created,true);
  for(const patch of [{verifiedAction:'login'},{verifiedAction:'load'},{verifiedAction:'test-push'},
    {verify:undefined},{verify:true},{verify:()=>false},{verify:()=>({verified:true})},
    {verify:()=>Promise.resolve(true)},{verify:()=>Promise.reject(Error('isolated'))},{verify:()=>{throw Error('isolated');}}]){
    const input=legacy(),before=JSON.stringify(input);
    assert.throws(()=>identity.preparePrincipalIdentity(input,options(patch)),{code:'ASSISTANT_IDENTITY_VERIFICATION_REQUIRED'});
    assert.equal(JSON.stringify(input),before);assert.equal(identity.readPrincipalIdentity(input),null);
  }
});

test('malformed established identity fails closed in the original loader and is never regenerated',t=>{
  const root=temp(t),file=path.join(root,'access.json'),good=principal();
  for(const value of [null,{},[],{...good,principalId:'owner'},{...good,systemId:good.principalId},
    {...good,revision:0},{...good,establishedAt:0},{...good,establishedBy:'login'},{...good,secret:'forbidden'}]){
    const original={...legacy(),identity:value},raw=JSON.stringify(original);fs.writeFileSync(file,raw,{mode:0o600});
    assert.throws(()=>loadAccessSettings(file,root),/私有认证配置无效/);
    assert.throws(()=>identity.preparePrincipalIdentity(original,options({randomUUID:()=>assert.fail('no repair by regeneration')})),{code:'ASSISTANT_IDENTITY_INVALID'});
    assert.equal(fs.readFileSync(file,'utf8'),raw);
  }
});

test('UUID failure, authority revocation or input replacement cannot commit a new identity',()=>{
  for(const randomUUID of [()=> 'not-a-uuid',()=>principalUuid,()=>({toString(){assert.fail('random identity must not coerce objects');}}),()=>{throw Error('isolated random failure');}])
    assert.throws(()=>identity.preparePrincipalIdentity(legacy(),options({randomUUID})),{code:'ASSISTANT_IDENTITY_RANDOMNESS_UNAVAILABLE'});
  const input=legacy();let reviews=0;
  assert.throws(()=>identity.preparePrincipalIdentity(input,options({verify:()=>++reviews===1})),{code:'ASSISTANT_IDENTITY_AUTHORITY_CHANGED'});
  assert.equal(Object.hasOwn(input,'identity'),false);
  let checks=0;const changed=legacy();
  assert.throws(()=>identity.preparePrincipalIdentity(changed,options({verify:()=>{if(++checks===2)changed.identity=principal();return true;}})),{code:'ASSISTANT_IDENTITY_AUTHORITY_CHANGED'});
});

test('strict principal records reject custom prototypes, hidden or symbol fields, and accessors without reading them',()=>{
  const good=principal();let getters=0;
  const cases=[Object.assign(Object.create({polluted:true}),good),{...good,[Symbol('hidden')]:true},
    Object.defineProperty({...good},'extra',{value:true}),
    Object.defineProperty({...good},'systemId',{value:good.systemId,enumerable:false}),
    Object.defineProperty({...good},'principalId',{enumerable:true,get(){getters++;return good.principalId;}}),
    new Proxy(good,{getPrototypeOf(){getters++;throw Error('must not inspect proxy');}})];
  for(const value of cases)assert.throws(()=>identity.readPrincipalIdentity({identity:value}),{code:'ASSISTANT_IDENTITY_INVALID'});
  const access=Object.defineProperty(legacy(),'identity',{enumerable:true,get(){getters++;return good;}});
  assert.throws(()=>identity.readPrincipalIdentity(access),{code:'ASSISTANT_IDENTITY_INVALID'});
  assert.equal(getters,0,'no getter, proxy or prototype field may manufacture trusted identity');
  assert.deepEqual(identity.readPrincipalIdentity({identity:Object.assign(Object.create(null),good)}),good);
});

test('strict private-owner records reject hidden fields and accessors without invoking them',()=>{
  const owner=principal(),good=binding(owner);let getters=0;
  const cases=[Object.assign(Object.create({polluted:true}),good),{...good,[Symbol('hidden')]:true},
    Object.defineProperty({...good},'extra',{value:true}),
    Object.defineProperty({...good},'verifiedAt',{value:good.verifiedAt,enumerable:false}),
    Object.defineProperty({...good},'channelDigest',{enumerable:true,get(){getters++;return good.channelDigest;}}),
    new Proxy(good,{ownKeys(){getters++;throw Error('must not inspect proxy');}})];
  for(const value of cases)assert.equal(identity.verifyPrivateChannelOwnerBinding(value,owner,{...channel,now:AT+10}).ok,false);
  assert.equal(getters,0);
  assert.equal(identity.verifyPrivateChannelOwnerBinding(Object.assign(Object.create(null),good),owner,{...channel,now:AT+10}).ok,true);
});

test('clock rollback does not erase a well-formed identity or authorize it before establishment',t=>{
  const root=temp(t),file=path.join(root,'access.json'),data={...legacy(),identity:principal()};
  writePrivateSettings(file,JSON.stringify(data));
  assert.deepEqual(loadAccessSettings(file,root).identity,data.identity,'loader validates shape without inventing a replacement on clock rollback');
  assert.throws(()=>identity.readPrincipalIdentity(data,{now:AT-1}),{code:'ASSISTANT_IDENTITY_NOT_YET_VALID'});
  assert.throws(()=>identity.preparePrincipalIdentity(data,options({verifiedAt:AT-1})),{code:'ASSISTANT_IDENTITY_NOT_YET_VALID'});
});

test('private owner preparation binds a verified recipient revision without a secret or historical ownership claim',()=>{
  const owner=principal(),value=binding(owner);
  const accepted=identity.verifyPrivateChannelOwnerBinding(value,owner,{...channel,now:AT+10,eventAt:AT+1});
  assert.equal(accepted.ok,true);assert.equal(accepted.validFrom,AT+1);assert.equal(Object.isFrozen(accepted.binding),true);
  assert.match(value.channelDigest,/^[a-f0-9]{64}$/);assert.equal(value.principalId,owner.principalId);assert.equal(value.systemId,owner.systemId);
  assert.doesNotMatch(JSON.stringify(value),/private-isolated-recipient|isolated-hash|isolated-salt|secret|token|webhook/i);
  assert.equal(identity.verifyPrivateChannelOwnerBinding(value,owner,{...channel,now:AT+10,eventAt:AT}).code,'PRIVATE_OWNER_HISTORICAL_SCOPE_UNAVAILABLE');
});

test('ordinary probe, async proof and changed authority cannot prepare a private-owner binding',()=>{
  for(const verify of [undefined,true,()=>false,()=>({ok:true}),()=>Promise.resolve(true),()=>Promise.reject(Error('isolated'))])
    assert.throws(()=>identity.preparePrivateChannelOwnerBinding(principal(),{...channel,verifiedAt:AT+1,verify}),{code:'PRIVATE_OWNER_VERIFICATION_REQUIRED'});
  let calls=0;
  assert.throws(()=>identity.preparePrivateChannelOwnerBinding(principal(),{...channel,verifiedAt:AT+1,verify:()=>++calls===1}),{code:'PRIVATE_OWNER_AUTHORITY_CHANGED'});
  assert.throws(()=>identity.preparePrivateChannelOwnerBinding(null,{...channel,verifiedAt:AT+1,verify:()=>true}),{code:'ASSISTANT_IDENTITY_INVALID'});
});

test('private ownership refuses replaced routes, revisions, principals, systems, clocks and historical messages',()=>{
  const owner=principal(),value=binding(owner),current={...channel,now:AT+10,eventAt:AT+2};
  for(const patch of [{channelId:'different-private-recipient'},{channelRevision:2},{channelRevision:0},
    {now:AT},{now:AT-1},{eventAt:AT},{eventAt:AT+11},{eventAt:NaN}])
    assert.equal(identity.verifyPrivateChannelOwnerBinding(value,owner,{...current,...patch}).ok,false,JSON.stringify(patch));
  for(const patch of [{principalId:'principal-'+systemUuid},{systemId:'system-'+principalUuid},{revision:2}])
    assert.equal(identity.verifyPrivateChannelOwnerBinding(value,{...owner,...patch},current).ok,false);
  for(const malformed of [null,{},[],{...value,verifiedAt:AT-1},{...value,channelDigest:'broken'},{...value,ownerId:'injected'}])
    assert.equal(identity.verifyPrivateChannelOwnerBinding(malformed,owner,current).ok,false);
  assert.equal(identity.verifyPrivateChannelOwnerBinding(value,null,current).ok,false);
});

test('owner binding persists with the original config CAS writer and a changed config revision is not overwritten',t=>{
  const root=temp(t),file=path.join(root,'config.json'),owner=principal(),value=binding(owner);
  const store=openUserConfigStore(file,file),config={unchangedSetting:{value:'original'},feishuPrivateRevision:1,feishuPrivateOwnerBinding:value};
  assert.equal(store.persist(config,0),1);assert.equal(store.verify(),1);
  const restarted=openUserConfigStore(file,file);
  assert.deepEqual(restarted.initial.unchangedSetting,config.unchangedSetting);
  assert.equal(identity.verifyPrivateChannelOwnerBinding(restarted.initial.feishuPrivateOwnerBinding,owner,{...channel,now:AT+10,eventAt:AT+2}).ok,true);
  const bytes=fs.readFileSync(file,'utf8');
  assert.throws(()=>restarted.persist({...config,feishuPrivateOwnerBinding:null},0),{code:'CONFIG_CONFLICT'});
  assert.equal(fs.readFileSync(file,'utf8'),bytes);
});

test('a failed original access save leaves the existing owner bytes and prepared values unchanged',t=>{
  const root=temp(t),file=path.join(root,'access.json'),original={...legacy(),identity:principal()};
  writePrivateSettings(file,JSON.stringify(original));const before=fs.readFileSync(file,'utf8');
  const prepared=identity.preparePrincipalIdentity(original,options({verifiedAt:AT+10}));
  assert.throws(()=>writePrivateSettings(path.join(root,'missing','access.json'),JSON.stringify({...original,identity:prepared.identity})));
  assert.equal(fs.readFileSync(file,'utf8'),before);assert.deepEqual(prepared.identity,original.identity);
  const {view,...owner}=original;
  assert.deepEqual(loadAccessSettings(file,root),owner);
  assert.deepEqual(JSON.parse(before).view,view,'the original backup still contains the retired fields');
});
