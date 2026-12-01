'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {dashboardView}=require('../src/core/dashboard-view');
const {projectPushLogDelivery}=require('../src/core/notification-delivery-view');
const now=Date.parse('2026-12-01T10:00:00+08:00'),code='600001';
const signal={code,type:'趋势票',ts:now-2000,quoteAt:now-2100,price:10,quoteSource:'tencent'};
function receipt(status,patch={}) {
 return {status,ts:now-100,channel:'飞书·私密',extra:{codes:[code],signalRefs:[signal]},...patch};
}
function card(log,extra={}) {
 return dashboardView({candidatePool:[signal],signals:[signal]},null,now,{pushLog:log,...extra}).pushes;
}
test('one original signal is bound to the same dispatch fact in the dashboard and the private receipt projection',()=>{
 for(const [row,stage,status] of [
  [receipt('✅ 网关已受理(私密)',{detail:'accepted'}),'sent','gateway-accepted'],
  [receipt('✅ 已送达(私密)',{error:'socket timeout'}),'pending','unconfirmed'],
  [receipt('✅ 网关已受理(私密)',{detail:'unknown'}),'pending','unconfirmed'],
  [receipt('✅ 已经查看',{receiverConfirmed:true}),'pending','unknown'],
  [receipt('queued'),'pending','queued'],
  [receipt('gateway-rejected'),'failed','not-sent']]){
  const before=JSON.stringify(row),projected=projectPushLogDelivery(row),item=card([row]).items[0];
  assert.equal(projected.receiverConfirmed,false);
  assert.equal(projected.deliveryStatus,status);
  assert.equal(item.stage,stage);assert.equal(item.deliveryStatus,status);
  assert.equal(item.pushHistory[0].sent,projected.gatewayAccepted===true);
  assert.equal(JSON.stringify(row),before);
 }
 assert.equal(card([],{pushLast:{sent:null,ret:true}}).channels.lastDispatch.sent,null);
});
test('gateway timeout and acceptance for the same signal, channel and clock cannot both settle that attempt',()=>{
 const accepted=receipt('✅ 网关已受理(私密)',{detail:'accepted'});
 const unknown=receipt('✅ 网关已受理(私密)',{detail:'unknown'});
 for(const pair of [[accepted,unknown],[unknown,accepted]]){
  const item=card(pair).items[0];assert.equal(item.pushHistory.length,2);
  assert.equal(item.stage,'pending');assert.equal(item.deliveryStatus,'unconfirmed');
 }
 const another={...accepted,channel:'飞书'};
 assert.equal(card([accepted,unknown,another]).items[0].stage,'sent');
 const unrelated=receipt('gateway-accepted',{extra:{codes:[code],signalRefs:[{...signal,ts:signal.ts-1}]}});
 assert.equal(card([unrelated]).items[0].stage,'triggered');
});
