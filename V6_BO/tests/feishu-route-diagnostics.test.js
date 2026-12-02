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


test('explicit webhook drafts are never trimmed or substituted for the saved route',async()=>{
 const {change}=require('../src/server/feishu-settings');
 const address=hook('synthetic-exact-address');
 const config={feishuWebhook:address},env={};
 const original=JSON.stringify(config);const probes=[];let writes=0;
 const deps={config,env,authorized:()=>true,binding:()=> 'fixture',revision:()=>0,
  probe:async(id)=>{probes.push(id);return {status:'accepted',ok:true};},
  commit:()=>{writes++;throw Error('unexpected write');},verifyIdentity:()=>{throw Error('unexpected identity check');}};
 for(const webhook of [' '+address,address+' ',address+'\n','\t'+address,' ','\u3000',address+'\u00a0']){
  await assert.rejects(change({action:'test',channel:'public',webhook},deps),e=>e.code==='INVALID_FEISHU_CREDENTIALS'&&e.statusCode===400&&!e.message.includes(address));
  await assert.rejects(change({action:'save',channel:'public',webhook,expectedRevision:0},deps),e=>e.code==='INVALID_FEISHU_CREDENTIALS'&&e.statusCode===400);
 }
 assert.deepEqual(probes,[]);assert.equal(writes,0);assert.equal(JSON.stringify(config),original);
 for(const fields of [{},{webhook:''},{webhook:address},{webhook:address+'/'}]){
  const result=await change({action:'test',channel:'public',...fields},deps);
  assert.equal(result.stage,'tested');assert.equal(result.gatewayStatus,'accepted');
 }
 assert.deepEqual(probes,Array(4).fill('synthetic-exact-address'));
 assert.equal(JSON.stringify(config),original);assert.equal(writes,0);
});
