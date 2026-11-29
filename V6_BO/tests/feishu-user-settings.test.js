'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {openUserConfigStore} = require('../src/server/user-config-store');
const {change, channelValues, view, hookId} = require('../src/server/feishu-settings');

const hook = id => 'https://open.feishu.cn/open-apis/bot/v2/hook/' + id;
function fixture(t, env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'fayo-channel-settings-'));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  const file = path.join(dir,'config.json');
  let clock = 1700000000000, identity = 'authorized-device', allowed = true, proof = true, invalidated = 0;
  const calls = [];
  function load() {
    const store = openUserConfigStore(file,file);
    const config = store.initial;
    return {
      config,env,now:()=>clock,binding:()=>identity,authorized:()=>allowed,revision:()=>store.verify(),
      commit(patch, {expectedRevision}) {
        const revision = store.persist({...config,...patch},expectedRevision);
        Object.assign(config,patch,{userSettingsRevision:revision});
        return {revision};
      },
      probe:async(id,secret,text) => { calls.push({id,secret,text}); return {ok:true,status:'accepted'}; },
      verifyIdentity(requiresOtp) { if (!allowed || requiresOtp && !proof) throw Error('missing old identity proof'); },
      invalidateOtp() { invalidated++; }
    };
  }
  return {file,load,calls,advance:n=>clock+=n,as:x=>identity=x,deny:()=>allowed=false,
    otp:x=>proof=x,invalidated:()=>invalidated};
}
const newPrivate = {channel:'private',action:'save',webhook:hook('candidate-bot'),secret:'candidate-key',expectedRevision:0};
test('old channel continues across candidate acceptance and restart until independently verified private proof',async t=>{
  const f=fixture(t,{V6_FEISHU_PRIVATE_WEBHOOK:hook('old-private'),V6_FEISHU_PRIVATE_SECRET:'old-key'});
  let d=f.load(); f.otp(false);
  await assert.rejects(change(newPrivate,d),/old identity/);assert.equal(f.calls.length,0);
  f.otp(true); const stage=await change(newPrivate,d);
  assert.equal(stage.stage,'awaiting_confirmation');assert.equal(stage.gatewayStatus,'accepted');
  assert.equal(f.calls[0].id,'candidate-bot');assert.equal(f.calls[0].secret,'candidate-key');
  assert.equal(channelValues(d.config,d.env,'private').id,'old-private');
  const code=/确认码 (\d{6})/.exec(f.calls[0].text)[1];
  for(const secret of [code,'candidate-key','candidate-bot','old-key','old-private']) assert.ok(!JSON.stringify(stage).includes(secret));
  assert.equal(fs.statSync(f.file).mode & 0o777,0o600);
  d=f.load(); assert.equal(view(d.config,d.env,d.revision(),d.binding(),d.now()).pending.ticket,stage.pending.ticket);
  const confirm={channel:'private',action:'confirm',ticket:stage.pending.ticket,code,expectedRevision:1};
  f.as('other-device');assert.equal(view(d.config,d.env,1,d.binding(),d.now()).pending,null);
  await assert.rejects(change(confirm,d),{code:'FEISHU_CHALLENGE_INVALID'});
  f.as('authorized-device');const result=await change(confirm,d);
  assert.equal(result.pending,null);assert.equal(f.invalidated(),1);
  const restarted=f.load();
  assert.equal(channelValues(restarted.config,d.env,'private').id,'candidate-bot');
  assert.equal(channelValues(restarted.config,d.env,'private').secret,'candidate-key');
  await assert.rejects(change({...confirm,expectedRevision:2},restarted),{code:'FEISHU_CHALLENGE_INVALID'});
});
test('public and private are independent on first linking, disabling and legacy same-bot configurations',async t=>{
  const env={V6_FEISHU_PUBLIC_WEBHOOK:hook('public-original'),V6_FEISHU_PUBLIC_SECRET:'existing-signature'};
  const f=fixture(t,env),d=f.load();
  assert.equal(channelValues({feishuSecWebhook:env.V6_FEISHU_PUBLIC_WEBHOOK},env,'private').id,'');
  await assert.rejects(change({...newPrivate,webhook:env.V6_FEISHU_PUBLIC_WEBHOOK},d),{code:'CHANNELS_MUST_BE_DISTINCT'});
  assert.equal(f.calls.length,0);
  const pub={channel:'public',action:'save',webhook:hook('public-updated'),secret:'',expectedRevision:0};
  const r=await change(pub,d);assert.equal(r.stage,'saved');
  assert.equal(f.calls[0].secret,'existing-signature');assert.doesNotMatch(f.calls[0].text,/\d{6}/);
  await change({channel:'public',action:'disable',expectedRevision:1},d);
  const state=channelValues(f.load().config,env,'public');
  assert.equal(state.id,'');assert.equal(state.secret,'');
  for(const addr of ['http://open.feishu.cn/open-apis/bot/v2/hook/unauthorized',hook('good-path')+'?q=bad',hook('good-path')+'.other','https://example.org/open-apis/bot/v2/hook/other-hook'])assert.equal(hookId(addr),'');
});
test('private challenge cannot be used after expiry or three incorrect attempts, including across restart',async t=>{
  const f=fixture(t),d=f.load();const r=await change(newPrivate,d);
  const confirm={channel:'private',action:'confirm',ticket:r.pending.ticket,code:'000000'};
  for(let n=1;n<=3;n++) await assert.rejects(change({...confirm,expectedRevision:n},f.load()),{code:'FEISHU_CONFIRMATION_FAILED',revision:n+1});
  assert.equal(f.load().config.feishuPendingPrivate,null);assert.equal(channelValues(f.load().config,{},'private').id,'');
  const d2=f.load(),second=await change({...newPrivate,expectedRevision:4},d2);
  f.advance(300000);
  await assert.rejects(change({...confirm,ticket:second.pending.ticket,expectedRevision:5},f.load()),{code:'FEISHU_CHALLENGE_INVALID'});
  assert.equal(f.invalidated(),0);assert.equal(f.calls.length,2);
});
test('late gateway response cannot mutate on CAS conflict, failed probe, revoked device or failed persistence',async t=>{
  for (const failure of ['rejected','conflict','revoked','disk']) {
    const f=fixture(t,{V6_FEISHU_PRIVATE_WEBHOOK:hook('old-private')}),d=f.load();
    d.probe=async()=>{
      if(failure==='conflict') d.commit({someOtherSetting:true},{expectedRevision:0});
      if(failure==='revoked') f.deny();
      if(failure==='disk') d.commit=()=>{throw Error('simulated disk failure');};
      return failure==='rejected'?{ok:false,status:'rejected'}:{ok:true,status:'accepted'};
    };
    await assert.rejects(change(newPrivate,d)); assert.equal(channelValues(d.config,d.env,'private').id,'old-private');
    assert.equal(f.load().config.feishuPendingPrivate,undefined);assert.equal(f.invalidated(),0);
  }
});
test('private acceptance is staged; stale attempts, duplicate sends and unconfirmed probes never promote candidates',async t=>{
  const f=fixture(t),d=f.load();
  let release;
  d.probe=()=>new Promise(resolve=>{release=resolve;});
  const first=change(newPrivate,d);
  await assert.rejects(change(newPrivate,d),{code:'FEISHU_CHALLENGE_COOLDOWN'});
  release({ok:true,status:'accepted'});const r=await first;
  await assert.rejects(change({...newPrivate,expectedRevision:r.revision},d),{code:'FEISHU_CHALLENGE_COOLDOWN'});
  await assert.rejects(change({...newPrivate,action:'confirm',expectedRevision:0},d),{code:'CONFIG_CONFLICT'});
  assert.equal(channelValues(d.config,d.env,'private').id,'');
});
