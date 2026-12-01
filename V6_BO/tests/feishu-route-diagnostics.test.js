'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {routeDiagnostics,view,channelValues}=require('../src/server/feishu-settings');
const hook=id=>'https://open.feishu.cn/open-apis/bot/v2/hook/'+id;
test('configuration diagnostic distinguishes explicit disable, invalid syntax, missing and collision without changing route authority',()=>{
 const cases=[
 [{},{},'missing'],
 [{feishuPrivateOverride:true},{V6_FEISHU_PRIVATE_WEBHOOK:hook('synthetic-private')},'explicit-disabled'],
 [{feishuSecWebhook:'invalid synthetic'},{},'invalid-url'],
 [{feishuSecWebhook:hook('synthetic-same'),feishuWebhook:hook('synthetic-same')},{},'same-bot-conflict'],
 [{feishuSecWebhook:hook('synthetic-private'),feishuSecSecret:'synthetic-signature'},{V6_FEISHU_PRIVATE_WEBHOOK:hook('synthetic-env')},'mixed-signature-origin'],
 [{feishuSecWebhook:hook('synthetic-private')},{},'configured-unverified']
 ];
 for(const [config,env,reason] of cases){
  const before=JSON.stringify([config,env]),v=routeDiagnostics(config,env,'private');
  assert.equal(v.reason,reason);assert.equal(v.connection,'not-verified');assert.equal(v.deviceReceipt,'unknown');
  assert.doesNotMatch(JSON.stringify(v),/synthetic-|https:/);assert.equal(JSON.stringify([config,env]),before);
 }
 assert.equal(channelValues(cases[3][0],{},'private').id,'');
 assert.equal(view(cases[3][0],{},0).diagnostics.private.reason,'same-bot-conflict');
});

test('gateway rejection guides original-link comparison and never claims link invalidity',async()=>{
 const {change}=require('../src/server/feishu-settings');
 const config={},env={},input={action:'test',channel:'public',webhook:hook('synthetic-fixture')};
 let probes=0;const deps={config,env,authorized:()=>true,binding:()=> 'fixture',revision:()=>0,probe:async()=>{probes++;return {status:'rejected',ok:false,code:19001};}};
 await assert.rejects(change(input,deps),err=>err.code==='FEISHU_PROBE_FAILED'&&err.gatewayStatus==='rejected'&&/逐字符核对/.test(err.message)&&!/失效|synthetic-fixture/.test(err.message));
 assert.equal(probes,1);assert.deepEqual(config,{});
 await assert.rejects(change(input,{...deps,probe:async()=>({status:'unknown'})}),err=>err.gatewayStatus==='unknown'&&/有效回执/.test(err.message));
});
