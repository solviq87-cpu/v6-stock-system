'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {change,channelValues}=require('../src/server/feishu-settings');
const {openUserConfigStore}=require('../src/server/user-config-store');
const {readPrincipalIdentity,preparePrincipalIdentity,verifyPrivateChannelOwnerBinding}=require('../src/server/assistant-principal-identity');
const hook=id=>'https://open.feishu.cn/open-apis/bot/v2/hook/'+id;

function fixture(t,{identity=false}={}){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-principal-channel-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'config.json'),store=openUserConfigStore(file,file),config=store.initial;
  let at=1800000000000,access={},confirmations=0,invalidations=0,allowed=true;
  if(identity)access.identity=preparePrincipalIdentity(access,{verifiedAction:'initial-setup',verifiedAt:at-1000,verify:()=>true}).identity;
  const commits=[],calls=[],env={V6_FEISHU_PRIVATE_WEBHOOK:hook('previous-private-bot')};
  const deps={config,env,now:()=>at,authorized:()=>allowed,binding:()=> 'current-native-session',revision:()=>store.verify(),
    verifyIdentity(){assert.equal(allowed,true);},
    readPrincipal(){return readPrincipalIdentity(access,{now:at});},
    confirmPrincipal(){confirmations++;const prepared=preparePrincipalIdentity(access,{verifiedAction:'private-channel-confirm',verifiedAt:at,verify:()=>allowed});access={...access,identity:prepared.identity};return prepared.identity;},
    commit(patch,{expectedRevision}){const revision=store.persist({...config,...patch},expectedRevision);commits.push(structuredClone(patch));Object.assign(config,patch,{userSettingsRevision:revision});return {revision};},
    probe:async(id,secret,text)=>{calls.push({id,secret,text});return {ok:true,status:'accepted'};},
    invalidateOtp(){invalidations++;}
  };
  const stage=()=>change({channel:'private',action:'save',webhook:hook('candidate-private-bot'),secret:'isolated-signature',expectedRevision:deps.revision()},deps);
  const confirm=staged=>({channel:'private',action:'confirm',ticket:staged.pending.ticket,code:/确认码 ([0-9]{6})/.exec(calls.at(-1).text)[1],expectedRevision:deps.revision()});
  return {file,deps,commits,calls,stage,confirm,access:()=>access,replace:value=>access=value,advance:ms=>at+=ms,
    confirmations:()=>confirmations,invalidations:()=>invalidations,deny:()=>allowed=false};
}

test('private owner is established only by candidate code confirmation and shares the original route commit',async t=>{
  const f=fixture(t),staged=await f.stage();
  assert.equal(readPrincipalIdentity(f.access()),null);assert.equal(f.confirmations(),0);
  assert.equal(f.deps.config.feishuPrivateOwnerBinding,undefined);
  assert.equal(channelValues(f.deps.config,f.deps.env,'private').id,'previous-private-bot');
  const result=await change(f.confirm(staged),f.deps);
  assert.equal(result.stage,'saved');assert.equal(f.confirmations(),1);
  const identity=readPrincipalIdentity(f.access()),binding=f.deps.config.feishuPrivateOwnerBinding;
  assert.ok(identity);assert.ok(binding);
  assert.equal(f.commits.length,2);assert.deepEqual(f.commits[1].feishuPrivateOwnerBinding,binding);
  assert.equal(f.commits[1].feishuSecWebhook,hook('candidate-private-bot'));
  assert.equal(f.commits[1].feishuPendingPrivate,null);
  assert.equal(verifyPrivateChannelOwnerBinding(binding,identity,{channelId:'candidate-private-bot',channelRevision:1,now:f.deps.now(),eventAt:f.deps.now()}).ok,true);
  assert.equal(verifyPrivateChannelOwnerBinding(binding,identity,{channelId:'candidate-private-bot',channelRevision:1,now:f.deps.now(),eventAt:f.deps.now()-1}).ok,false);
  const persisted=JSON.parse(fs.readFileSync(f.file,'utf8'));
  assert.deepEqual(persisted.feishuPrivateOwnerBinding,binding);
  for(const secret of ['isolated-signature','candidate-private-bot',identity.principalId,identity.systemId])assert.ok(!JSON.stringify(result).includes(secret));
  assert.ok(!JSON.stringify(binding).includes('isolated-signature'));assert.equal(f.invalidations(),1);
});

test('wrong code, probe-only and public changes cannot enroll a principal or bind a private recipient',async t=>{
  const f=fixture(t),staged=await f.stage(),confirmation=f.confirm(staged);
  await assert.rejects(change({...confirmation,code:'000000'},f.deps),{code:'FEISHU_CONFIRMATION_FAILED'});
  assert.equal(readPrincipalIdentity(f.access()),null);assert.equal(f.confirmations(),0);
  await change({channel:'private',action:'test'},f.deps);
  await change({channel:'public',action:'save',webhook:hook('separate-public-bot'),expectedRevision:f.deps.revision()},f.deps);
  assert.equal(readPrincipalIdentity(f.access()),null);assert.equal(f.confirmations(),0);
  assert.equal(f.deps.config.feishuPrivateOwnerBinding,undefined);
});

test('principal changes while the gateway waits prevent staging despite an unchanged session token',async t=>{
  const f=fixture(t,{identity:true}),original=f.deps.probe;
  f.deps.probe=async(...args)=>{f.replace({identity:preparePrincipalIdentity({}, {verifiedAction:'initial-setup',verifiedAt:f.deps.now(),verify:()=>true}).identity});return original(...args);};
  await assert.rejects(f.stage(),{code:'FEISHU_PRINCIPAL_CHANGED'});
  assert.equal(f.deps.config.feishuPendingPrivate,undefined);assert.equal(f.commits.length,0);
  assert.equal(f.confirmations(),0);assert.equal(channelValues(f.deps.config,f.deps.env,'private').id,'previous-private-bot');
});

test('confirmation cannot attach a staged challenge to another stable principal',async t=>{
  const f=fixture(t,{identity:true}),staged=await f.stage();
  f.replace({identity:preparePrincipalIdentity({}, {verifiedAction:'initial-setup',verifiedAt:f.deps.now(),verify:()=>true}).identity});
  await assert.rejects(change(f.confirm(staged),f.deps),{code:'FEISHU_PRINCIPAL_CHANGED'});
  assert.equal(f.confirmations(),0);assert.equal(f.commits.length,1);
  assert.equal(f.deps.config.feishuPrivateOwnerBinding,undefined);
});

test('an older unscoped candidate challenge cannot become a trusted owner during an upgrade',async t=>{
  const f=fixture(t),staged=await f.stage();delete f.deps.config.feishuPendingPrivate.principal;
  await assert.rejects(change(f.confirm(staged),f.deps),{code:'FEISHU_PRINCIPAL_CHANGED'});
  assert.equal(f.confirmations(),0);assert.equal(f.deps.config.feishuPrivateOwnerBinding,undefined);
  assert.equal(channelValues(f.deps.config,f.deps.env,'private').id,'previous-private-bot');
});

test('failed identity persistence retains the original recipient and the original challenge',async t=>{
  const f=fixture(t),staged=await f.stage(),before=fs.readFileSync(f.file,'utf8');
  f.deps.confirmPrincipal=()=>{throw Object.assign(Error('private access storage failed'),{code:'ACCESS_PERSIST_FAILED'});};
  await assert.rejects(change(f.confirm(staged),f.deps),{code:'ACCESS_PERSIST_FAILED'});
  assert.equal(fs.readFileSync(f.file,'utf8'),before);assert.equal(f.invalidations(),0);
  assert.equal(channelValues(f.deps.config,f.deps.env,'private').id,'previous-private-bot');
});

test('failed route persistence never publishes a partial owner binding or replaces the old recipient',async t=>{
  const f=fixture(t),staged=await f.stage(),before=fs.readFileSync(f.file,'utf8');
  f.deps.commit=()=>{throw Error('private config storage failed');};
  await assert.rejects(change(f.confirm(staged),f.deps),/private config storage failed/);
  assert.ok(readPrincipalIdentity(f.access()),'successfully established identity remains stable after route save failure');
  assert.equal(fs.readFileSync(f.file,'utf8'),before);assert.equal(f.deps.config.feishuPrivateOwnerBinding,undefined);
  assert.equal(channelValues(f.deps.config,f.deps.env,'private').id,'previous-private-bot');assert.equal(f.invalidations(),0);
});

test('disabling a private route clears only that route binding and preserves its stable principal',async t=>{
  const f=fixture(t),staged=await f.stage();await change(f.confirm(staged),f.deps);
  const identity=readPrincipalIdentity(f.access());
  await change({channel:'private',action:'disable',expectedRevision:f.deps.revision()},f.deps);
  assert.deepEqual(readPrincipalIdentity(f.access()),identity);assert.equal(f.confirmations(),1);
  assert.equal(f.deps.config.feishuPrivateOwnerBinding,null);assert.equal(channelValues(f.deps.config,f.deps.env,'private').id,'');
});

test('partial principal dependencies cannot downgrade a private confirmation to the legacy unowned path',async t=>{
  const f=fixture(t);delete f.deps.confirmPrincipal;
  await assert.rejects(f.stage(),{code:'FEISHU_PRINCIPAL_UNAVAILABLE'});
  assert.equal(f.calls.length,0);assert.equal(f.commits.length,0);
});

test('channel settings UI binds local write receipts to the channel, operation and next persisted revision',async t=>{
  const {channelReceiptMatches}=await import('../public/nova/push-log-readout.mjs');
  const {view}=require('../src/server/feishu-settings');
  const f=fixture(t),d=f.deps;
  const read=()=>view(d.config,d.env,d.revision(),d.binding(),d.now());
  const check=async(channel,action,fields={})=>{
    const before=read();
    const r=await change({channel,action,expectedRevision:before.revision,...fields},d);
    const after=read();
    const valid=(reply,current=after)=>channelReceiptMatches(before,channel,action,reply,current);
    assert.equal(valid(r),true,channel+' '+action);
    for(const patch of [{ok:false},{testedChannel:null},{gatewayStatus:'unknown'},{stage:null},{revision:-1}])
      assert.equal(valid({...r,...patch}),false);
    if(action!=='test'){
      assert.equal(valid(r,before),false);
      assert.equal(valid(r,{...after,[channel]:{...after[channel],masked:'ABCD****5678'}}),false);
      assert.equal(valid({...r,revision:before.revision},before),false);
    }
    return r;
  };
  await check('public','save',{webhook:hook('separate-public-bot')});
  await check('public','test');
  const staged=await check('private','save',{webhook:hook('candidate-private-bot')});
  await check('private','confirm',f.confirm(staged));
  await check('private','disable');
  await check('public','disable');
  assert.equal(f.calls.length,3);
});
