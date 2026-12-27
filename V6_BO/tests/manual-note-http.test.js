'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const {createPrivateMailboxFixture}=require('./helpers/v6-private-mailbox-fixture');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

test('native manual-note HTTP preserves permission, pause and private accepted-versus-receiver boundaries',async t=>{
  const server=await createPrivateMailboxFixture();t.after(()=>server.close());
  const unbound=await createPrivateMailboxFixture({privateRoute:false});t.after(()=>unbound.close());
  const unavailable=(await unbound.request('/api/push-note','POST',{text:'尚未配置通道',force:true})).body;
  assert.equal(unavailable.ok,false);assert.equal(unavailable.status,'blocked');assert.equal(unavailable.receiverConfirmed,false);
  const viewer=(await server.request('/api/push-note','POST',{text:'只读不能发送'},server.viewerToken)).body;
  assert.equal(viewer.ok,false);assert.equal(viewer.locked,true);
  const attempts=server.readDeliveries().length;
  for(const override of [{public:true},{private:false},{private:'true'},{channel:'public'},{webhook:'retired'},
    {feishuWebhook:'retired'},{feishuSecWebhook:'override'},{secret:'override'},{receiver:'other'},{text:{public:true}},{force:'true'},{title:['无效']}]){
    const denied=await server.request('/api/push-note','POST',{text:'拒绝改道',force:true,...override});
    assert.equal(denied.body.ok,false);assert.match(denied.body.error,/私密/);
  }
  for(const query of ['channel=public','private=false','receiver=other','feishuWebhook=override']){
    const denied=await server.request('/api/push-note?'+query,'POST',{text:'拒绝改道',force:true});
    assert.equal(denied.body.ok,false);assert.match(denied.body.error,/私密/);
  }
  assert.equal(server.readDeliveries().length,attempts);
  const saved=(await server.request('/api/settings/feishu')).body;
  assert.equal(saved.private.ownerBound,true);
  const off=(await server.request('/api/config','POST',{expectedRevision:saved.revision,investmentAssistant:{enabled:false}})).body;
  assert.equal(off.ok,true);const before=server.readDeliveries().length;
  const paused=(await server.request('/api/push-note','POST',{text:'暂停时不能强制发送',force:true})).body;
  assert.equal(paused.ok,false);assert.equal(paused.status,'blocked');assert.equal(server.readDeliveries().length,before);
  const on=(await server.request('/api/config','POST',{expectedRevision:off.revision,
    investmentAssistant:{enabled:true,mode:'holdings-only',categories:{operations:false}}})).body;
  assert.equal(on.ok,true);
  const queued=(await server.request('/api/push-note','POST',{title:'隔离手动通知',text:'用户明确提交的原文',force:true})).body;
  assert.equal(queued.ok,true);assert.equal(queued.status,'queued');assert.equal(queued.private,true);
  assert.equal(queued.gatewayAccepted,null);assert.equal(queued.receiverConfirmed,false);
  let receipt;
  for(let i=0;i<60;i++){
    const log=(await server.request('/api/push-log?n=100')).body;
    receipt=log.log?.find(row=>row.extra?.manualNote?.requestId===queued.requestId&&row.extra.manualNote.status==='accepted');
    if(receipt)break;await wait(100);
  }
  assert.ok(receipt,'same request has an original private gateway receipt');
  assert.equal(receipt.extra.manualNote.gatewayAccepted,true);assert.equal(receipt.extra.manualNote.receiverConfirmed,false);
  assert.equal(server.readDeliveries().length,before+1);
  assert.equal(receipt.extra.manualNote.automaticClassification,false);
});
