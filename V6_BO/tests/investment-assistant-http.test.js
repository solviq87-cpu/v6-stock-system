'use strict';

// New recovery-candidate tests: real disposable original server and HTTP auth,
// original private configuration store, network denied by the fixture. These
// are persistence/authorization evidence, never Feishu or device-receipt proof.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createFixture}=require('./helpers/v6-studio-fixture');

async function environment(t,initial={},at='2026-11-30T08:50:00+08:00'){
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'assistant-http-'));
  const file=path.join(directory,'config.json'),clockFile=path.join(directory,'clock');
  fs.writeFileSync(file,JSON.stringify({pushRole:'primary',...initial}),{mode:0o600});
  fs.writeFileSync(clockFile,String(Date.parse(at)));
  let app;
  t.after(async()=>{try{if(app)await app.close();}finally{fs.chmodSync(file,0o600);fs.rmSync(directory,{recursive:true,force:true});}});
  const start=async()=>app=await createFixture({count:1,privateSettingsDir:directory,clockFile});
  await start();
  return {file,clockFile,get app(){return app;},async replace(){await app.close();app=null;await start();}};
}

test('assistant settings persist across authenticated devices, relogin and process replacement; stale edits cannot overwrite them',async t=>{
  const f=await environment(t,{qqMail:{authCode:'isolated-secret-not-an-api-field'},custom:{kept:true}});
  const first=(await f.app.request('/api/config')).body;
  assert.equal(first.investmentAssistant.enabled,false);
  assert.equal(JSON.stringify(first).includes('isolated-secret-not-an-api-field'),false);
  const login=await f.app.request('/api/lock/unlock','POST',{
    role:'edit',password:f.app.password,fp:'assistant-second-client',name:'isolated second client'
  },'');
  assert.ok(login.body.token);
  const changed={enabled:true,mode:'watchlist-only',categories:{research:false,operations:false},
    investmentHorizon:'short',minimumPriority:'P1',maxOrdinaryPerDay:0,cooldownMinutes:45,
    quietHours:{enabled:true,start:'23:00',end:'08:15'},
    schedule:{premarket:{time:'08:55'},close:{time:'15:20'},weekendSummary:true}};
  const saved=await f.app.request('/api/config','POST',{expectedRevision:first.revision,investmentAssistant:changed});
  assert.equal(saved.status,200);assert.equal(saved.body.ok,true);
  assert.equal(saved.body.revision,first.revision+1);
  const expected=saved.body.investmentAssistant;
  assert.equal(expected.minimumPriority,'P1');
  assert.equal(expected.maxOrdinaryPerDay,0);assert.equal(expected.schedule.premarket.time,'08:55');
  assert.equal(saved.body.cfgRange.pushDailyMsgs.cur,0);
  assert.equal(saved.body.cfgRange.pushCooldownMin.cur,45);
  assert.deepEqual((await f.app.request('/api/config','GET',null,login.body.token)).body.investmentAssistant,expected);
  const stale=await f.app.request('/api/config','POST',{
    expectedRevision:first.revision,investmentAssistant:{enabled:false}
  },login.body.token);
  assert.equal(stale.status,409);assert.equal(stale.body.code,'CONFIG_CONFLICT');
  const invalid=await f.app.request('/api/config','POST',{
    expectedRevision:saved.body.revision,investmentAssistant:{schedule:{auction:{time:'10:00'}}}
  });
  assert.equal(invalid.status,400);assert.equal(invalid.body.code,'CONFIG_INVALID');
  const invalidPriority=await f.app.request('/api/config','POST',{
    expectedRevision:saved.body.revision,investmentAssistant:{minimumPriority:'P9'}
  });
  assert.equal(invalidPriority.status,400);assert.equal(invalidPriority.body.code,'CONFIG_INVALID');
  assert.deepEqual((await f.app.request('/api/config')).body.investmentAssistant,expected);
  await f.replace();
  const restored=(await f.app.request('/api/config')).body;
  assert.equal(restored.revision,saved.body.revision);
  assert.deepEqual(restored.investmentAssistant,expected);
  assert.equal(restored.investmentAssistant.minimumPriority,'P1');
  const onDisk=JSON.parse(fs.readFileSync(f.file,'utf8'));
  assert.deepEqual(onDisk.investmentAssistant,expected);
  assert.deepEqual(onDisk.custom,{kept:true});
  assert.equal(onDisk.qqMail.authCode,'isolated-secret-not-an-api-field');
  const view=await f.app.request('/api/investment-assistant');
  assert.equal(view.status,200);assert.equal(view.body.canTrade,false);
  assert.deepEqual(view.body.preferences,expected);
  assert.equal(view.body.rules.available,true);
  assert.equal(view.body.rules.ruleSetVersion,'2026-11-30.3');
  assert.equal(view.body.rules.evidenceAdapterReady,false);
  assert.equal(view.body.rules.readiness.ready,false);
  assert.equal(view.body.deliveryReadiness.state,'blocked');
  assert.equal(view.body.deliveryReadiness.legacyDigestSuppressed,true);
  assert.ok(view.body.deliveryReadiness.blockerCodes.includes('FINAL_MESSAGE_REVIEWS_MISSING'));
  assert.equal(view.body.rules.readiness.checks.reservationContinuation.status,'supported');
  assert.equal(view.body.deliveryReadiness.blockerCodes.includes('RULE_ACTIVE_RESERVATION_UNSUPPORTED'),false);
  assert.equal(view.body.deliveryReadiness.messageApproved,false);
  assert.equal(view.body.channel.gatewayVerified,false);
  assert.equal(view.body.channel.receiverConfirmed,false);
  assert.equal(view.headers['cache-control'],'no-store');
});

test('a failed physical settings write preserves the last valid assistant configuration and reports failure',async t=>{
  const f=await environment(t,{investmentAssistant:{enabled:false,maxOrdinaryPerDay:7}});
  const original=(await f.app.request('/api/config')).body,bytes=fs.readFileSync(f.file,'utf8');
  fs.chmodSync(f.file,0o400);
  const response=await f.app.request('/api/config','POST',{
    expectedRevision:original.revision,investmentAssistant:{enabled:true,maxOrdinaryPerDay:3}
  });
  assert.equal(response.status,403);assert.equal(response.body.code,'CONFIG_READ_ONLY');
  assert.equal(fs.readFileSync(f.file,'utf8'),bytes);
  const after=(await f.app.request('/api/config')).body;
  assert.equal(after.revision,original.revision);assert.deepEqual(after.investmentAssistant,original.investmentAssistant);
  fs.chmodSync(f.file,0o600);
  const changed=JSON.parse(bytes);changed.userSettingsRevision=55;
  fs.writeFileSync(f.file,JSON.stringify(changed));
  const conflict=await f.app.request('/api/investment-assistant');
  assert.equal(conflict.status,503);assert.equal(conflict.body.code,'CONFIG_UNAVAILABLE');
  assert.equal(JSON.parse(fs.readFileSync(f.file,'utf8')).userSettingsRevision,55);
  fs.writeFileSync(f.file,bytes);
  const recovered=await f.app.request('/api/investment-assistant');
  assert.equal(recovered.status,200);
  assert.equal(recovered.body.revision,original.revision);
});

test('assistant preview/defaults/history require editor access and reset reuses the original configuration CAS',async t=>{
  const f=await environment(t,{investmentAssistant:{enabled:true,mode:'risk-only'}});
  for(const token of ['',f.app.viewerToken]){
    const denied=await f.app.request('/api/investment-assistant','GET',null,token);
    assert.notEqual(denied.body?.ok,true);
    assert.equal(denied.body?.preferences,undefined);
    const write=await f.app.request('/api/config','POST',{
      expectedRevision:0,investmentAssistant:{enabled:false}
    },token);
    assert.notEqual(write.body?.ok,true);
  }
  const before=(await f.app.request('/api/investment-assistant')).body;
  assert.equal(before.defaults.enabled,false);assert.equal(before.readOnly,true);
  const reset=await f.app.request('/api/config','POST',{
    expectedRevision:before.revision,investmentAssistant:before.defaults
  });
  assert.equal(reset.body.ok,true);
  assert.deepEqual(reset.body.investmentAssistant,before.defaults);
  const after=(await f.app.request('/api/investment-assistant')).body;
  assert.deepEqual(after.history,before.history);
  assert.equal(after.channel.receiverConfirmed,false);
  assert.equal(after.runtime.queued,0);
});

test('an unrecorded future calendar remains unknown at the actual HTTP adapter',async t=>{
  const f=await environment(t,{investmentAssistant:{enabled:true}},'2028-11-30T08:50:00+08:00');
  const view=(await f.app.request('/api/investment-assistant')).body;
  assert.equal(view.ok,true);assert.equal(view.session.calendarKnown,false);
  assert.equal(view.session.openDay,null);assert.equal(view.session.tradeEligible,false);
  assert.deepEqual(view.preview.reports,[]);
  assert.equal(view.runtime.queued,0);assert.equal(view.channel.receiverConfirmed,false);
});

test('cold-start assistant overview accepts authenticated reads and keeps unavailable inputs visible',async t=>{
  const f=await environment(t,{},'2026-12-20T16:00:00+08:00');
  const {assistantAuditReadout,assistantAuditFacts}=await import('../public/nova/investment-assistant-view.mjs');
  const endpoint='/api/investment-assistant';
  const govFile=path.join(f.app.tmp,'pushgov.json');
  const policyBefore=fs.readFileSync(govFile,'utf8'),configBefore=fs.readFileSync(f.file,'utf8');
  for(const token of ['',f.app.viewerToken]){
    const denied=await f.app.request(endpoint,'GET',null,token);
    assert.notEqual(denied.body?.ok,true);assert.equal(denied.body?.preferences,undefined);
    assert.equal(denied.body?.history,undefined);
  }
  for(const [query,status,method] of [['',405,'POST'],['?view=history',400,'GET'],
    ['?token='+f.app.viewerToken,400,'GET'],['?token='+f.app.token+'&token='+f.app.token,400,'GET']]){
    const refused=await f.app.request(endpoint+query,method);
    assert.equal(refused.status,status);assert.equal(refused.body.ok,false);
    assert.equal(refused.body.preferences,undefined);
  }
  const response=await f.app.request(endpoint),data=response.body;
  assert.equal(response.status,200);assert.equal(response.headers['cache-control'],'no-store');
  assert.equal(data.preview.authorityReady,false);assert.equal(data.channel.receiverConfirmed,false);
  const projected=assistantAuditReadout(data);
  assert.equal(projected.preferences.enabled,false);
  assert.equal(projected.historyCoverage.transitions,0);
  assert.equal(projected.historyCoverage.wholeHistoryComplete,false);
  assert.equal(projected.historyReadout,'captured-range');
  assert.equal(projected.runtime.queued,0);assert.equal(projected.runtime.receiverConfirmed,false);
  assert.ok(assistantAuditFacts(projected).some(fact=>fact.includes('尚无绑定最终摘要')));
  for(const patch of [{ok:false},{permissionDenied:true},{status:'rejected'},{simulation:true},
    {center:{...data.center,simulated:true}},{deliveryReadiness:{...data.deliveryReadiness,receiverConfirmed:true}}])
    assert.throws(()=>assistantAuditReadout({...data,...patch}));
  assert.equal(fs.readFileSync(f.file,'utf8'),configBefore);
  assert.equal(fs.readFileSync(govFile,'utf8'),policyBefore);
  fs.writeFileSync(govFile,'{}');
  const degraded=await f.app.request(endpoint);
  assert.equal(degraded.status,200);
  assert.equal(assistantAuditReadout(degraded.body).historyReadout,'unavailable');
  const history=await f.app.request(endpoint+'/history');
  assert.equal(history.status,503);assert.equal(history.body.rows,undefined);
  fs.writeFileSync(govFile,policyBefore);
  const preserved=await f.app.request(endpoint+'/history');
  assert.equal(preserved.status,503);assert.equal(preserved.body.rows,undefined);
  assert.equal(fs.readFileSync(govFile,'utf8'),policyBefore);
});
