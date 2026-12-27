'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {view,channelValues}=require('../src/server/feishu-settings');
const hook=id=>new URL('/open-apis/bot/v2/hook/'+id,'https://open.feishu.cn').href;
const guarded={V6_REQUIRE_EXISTING_USER_SETTINGS:'1',V6_USER_SETTINGS_DIR:'/isolated'};
test('private diagnostics separate deployment, binding and actual receipt without exposing credentials',()=>{
 const stored={feishuSecWebhook:hook('synthetic-private'),feishuSecSecret:'synthetic-signature'};
 for(const [config,env,reason] of [
   [{},{},'missing'],[stored,{},'missing'],
   [{feishuPrivateOverride:true},{V6_FEISHU_PRIVATE_WEBHOOK:hook('synthetic-private')},'explicit-disabled'],
   [{feishuSecWebhook:'invalid synthetic'},guarded,'invalid-url'],
   [{...stored,feishuWebhook:stored.feishuSecWebhook},guarded,'same-bot-conflict'],
   [stored,{...guarded,V6_FEISHU_PRIVATE_SECRET:'only-secret'},'missing'],
   [stored,guarded,'owner-unverified']
 ]){
   const result=view(config,env,3);
   assert.equal(result.diagnostics.private.reason,reason);
   assert.equal(result.private.ownerBound,false);
   assert.equal(result.diagnostics.private.connection,'not-verified');
   assert.doesNotMatch(JSON.stringify(result),/synthetic-|only-secret|https:|public/);
 }
});
test('environment and volume signatures cannot be mixed or silently trimmed',()=>{
 const config={feishuSecSecret:'stored',feishuSecWebhook:hook('volume-private')};
 const env={...guarded,V6_FEISHU_PRIVATE_WEBHOOK:hook('environment-private')};
 assert.equal(channelValues(config,env,'private').secret,'');
 for(const secret of [' bad','bad\n',{},'x'.repeat(513)])
   assert.equal(channelValues(config,{...env,V6_FEISHU_PRIVATE_SECRET:secret},'private').id,'');
 assert.equal(channelValues(config,guarded,'private').secret,'stored');
});
