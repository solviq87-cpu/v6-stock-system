'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {createPrivateMailboxFixture}=require('./helpers/v6-private-mailbox-fixture');
const {channelValues}=require('../src/server/feishu-settings');

test('HTTP cannot stage, persist or probe an alternate route and leaves the owner binding intact',async t=>{
 const server=await createPrivateMailboxFixture();
 t.after(()=>server.close());
 const file=path.join(server.tmp,'config.json');
 const before=fs.readFileSync(file,'utf8');
 const route=await server.request('/api/settings/feishu');
 assert.equal(route.status,200);
 assert.equal(route.body.private.ownerBound,true);
 assert.match(route.headers['cache-control'],/no-store/);
 for(const key of ['feishuWebhook','feishuSecret','feishuSecWebhook','feishuSecSecret','feishuPrivateOwnerBinding',
   'feishuPendingPrivate','feishuPublicOverride','feishuPrivateOverride','qqMail']){
  const result=await server.request('/api/config','POST',{[key]:'retired-input',expectedRevision:route.body.revision});
  assert.equal(result.body?.ok,false,key);
 }
 const old=await server.request('/api/feishu/probe','POST',{webhook:'retired-input'});
 assert.notEqual(old.body?.ok,true);
 for(const token of ['',server.viewerToken]){
  const denied=await server.request('/api/settings/feishu','GET',null,token);
  assert.notEqual(denied.body?.ok,true);
  assert.equal(denied.body?.private,undefined);
 }
 assert.deepEqual(server.readDeliveries(),[]);
 assert.equal(fs.readFileSync(file,'utf8'),before);
 assert.doesNotMatch(server.logs(),/retired-input/);
});
test('legacy pending challenges, config overrides and public values cannot become new credentials',()=>{
 const config={feishuPendingPrivate:{webhook:'pending',secret:'pending'},feishuPrivateOverride:true,
   feishuPublicOverride:true,feishuWebhook:'retired',feishuSecret:'retired'};
 assert.equal(channelValues(config,{},'private').id,'');
 assert.equal(channelValues(config,{},'private').secret,'');
});
