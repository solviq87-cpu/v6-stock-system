'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createPrivateMailboxFixture}=require('./helpers/v6-private-mailbox-fixture');

test('native source-package HTTP keeps viewer denial, saved operations preference and one accepted original private request',async t=>{
  const server=await createPrivateMailboxFixture();t.after(()=>server.close());
  const saved=(await server.request('/api/settings/feishu')).body;
  assert.equal(saved.private.ownerBound,true);
  const off=(await server.request('/api/config','POST',{expectedRevision:saved.revision,
    investmentAssistant:{enabled:true,categories:{operations:false}}})).body;
  assert.equal(off.ok,true);
  const zip=Buffer.alloc(2048,0);zip.write('PK');const upload={b64:zip.toString('base64'),ver:'isolated-http',name:'isolated.zip'};
  const denied=await server.request('/api/srcpkg','POST',upload,server.viewerToken);
  assert.equal(denied.status,403);assert.equal(denied.body.ok,false);assert.equal(denied.body.locked,true);
  const before=server.readDeliveries().length;
  const paused=(await server.request('/api/srcpkg','POST',upload)).body;
  assert.equal(paused.ok,true);assert.equal(paused.sent,false);assert.equal(server.readDeliveries().length,before);
  const on=(await server.request('/api/config','POST',{expectedRevision:off.revision,
    investmentAssistant:{categories:{operations:true}}})).body;assert.equal(on.ok,true);
  const accepted=(await server.request('/api/srcpkg','POST',upload)).body;
  assert.equal(accepted.ok,true);assert.equal(accepted.sent,true);assert.equal(accepted.gatewayStatus,'accepted');
  assert.equal(accepted.receiverConfirmed,false);assert.equal(server.readDeliveries().length,before+1);
  const download=new URL(accepted.url).pathname;
  for(const token of ['',server.viewerToken]){
    const blocked=await server.request(download,'GET',null,token);
    assert.notEqual(blocked.headers['content-type'],'application/zip');
  }
  assert.equal((await server.request(download+'?token='+server.token,'GET',null,'')).status,403);
  const owner=await server.request(download);
  assert.equal(owner.headers['content-type'],'application/zip');
  assert.equal(+owner.headers['content-length'],zip.length);
  assert.equal(owner.headers['cache-control'],'no-store');
  const duplicate=(await server.request('/api/srcpkg','POST',upload)).body;
  assert.equal(duplicate.sent,false);assert.equal(server.readDeliveries().length,before+1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(server.tmp,'pushgov.json'),'utf8')).modDay.n.srcpkg,1);
  const status=(await server.request('/api/srcpkg')).body;assert.equal(status.has,true);assert.equal(status.token,undefined);
});
