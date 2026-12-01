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
