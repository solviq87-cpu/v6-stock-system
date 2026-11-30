'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createPrivateMailboxFixture}=require('./helpers/v6-private-mailbox-fixture');

test('native source-package HTTP keeps viewer denial, saved operations preference and one accepted original private request',async t=>{
  const server=await createPrivateMailboxFixture();t.after(()=>server.close());
  const initial=(await server.request('/api/settings/feishu')).body;
  const stage=(await server.request('/api/settings/feishu','POST',{channel:'private',action:'save',
    webhook:'https://open.feishu.cn/open-apis/bot/v2/hook/isolated-source-package',oldPassword:server.password,expectedRevision:initial.revision})).body;
  assert.equal(stage.stage,'awaiting_confirmation');
  const saved=(await server.request('/api/settings/feishu','POST',{channel:'private',action:'confirm',
    ticket:stage.pending.ticket,code:server.readCode(),expectedRevision:stage.revision})).body;
  assert.equal(saved.stage,'saved');
  const off=(await server.request('/api/config','POST',{expectedRevision:saved.revision,
    investmentAssistant:{enabled:true,categories:{operations:false}}})).body;
  assert.equal(off.ok,true);
  const zip=Buffer.alloc(2048,0);zip.write('PK');const upload={b64:zip.toString('base64'),ver:'isolated-http',name:'isolated.zip'};
  const denied=await server.request('/api/srcpkg','POST',upload,server.viewerToken);
  // This original route uses its legacy 200/ok:false editor rejection.
  assert.equal(denied.status,200);assert.equal(denied.body.ok,false);assert.match(denied.body.error,/只读|开发者|编辑/);
  const before=server.readDeliveries().length;
  const paused=(await server.request('/api/srcpkg','POST',upload)).body;
  assert.equal(paused.ok,true);assert.equal(paused.sent,false);assert.equal(server.readDeliveries().length,before);
  const on=(await server.request('/api/config','POST',{expectedRevision:off.revision,
    investmentAssistant:{categories:{operations:true}}})).body;assert.equal(on.ok,true);
  const accepted=(await server.request('/api/srcpkg','POST',upload)).body;
  assert.equal(accepted.ok,true);assert.equal(accepted.sent,true);assert.equal(accepted.gatewayStatus,'accepted');
  assert.equal(accepted.receiverConfirmed,false);assert.equal(server.readDeliveries().length,before+1);
  const duplicate=(await server.request('/api/srcpkg','POST',upload)).body;
  assert.equal(duplicate.sent,false);assert.equal(server.readDeliveries().length,before+1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(server.tmp,'pushgov.json'),'utf8')).modDay.n.srcpkg,1);
  const status=(await server.request('/api/srcpkg')).body;assert.equal(status.has,true);assert.equal(status.token,undefined);
});
