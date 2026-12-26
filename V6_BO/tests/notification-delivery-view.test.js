'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {projectPushLogDelivery}=require('../src/core/notification-delivery-view');
const {pushLogKey,mergePushLogs}=require('../_pushlog_durable');

test('legacy success projects gateway acceptance without rewriting durable dedup identity or asserting receipt',()=>{
  for(const status of ['✅ 已送达','✅ 已送达(私密)','gateway-accepted','验证码(安全通道)']){
    const original={status,ts:1800000000000,title:'隔离通知',channel:'飞书·私密',codes:['600000']},before=JSON.stringify(original);
    const view=projectPushLogDelivery(original);
    assert.equal(view.status,status);assert.equal(view.deliveryStatus,'gateway-accepted');
    assert.equal(view.gatewayAccepted,true);assert.equal(view.receiverConfirmed,false);
    assert.match(view.deliveryLabel,/网关受理.*接收端未确认/);
    assert.equal(pushLogKey(view),pushLogKey(original));
    assert.equal(mergePushLogs([view],[original],500).length,1);
    assert.equal(JSON.stringify(original),before);
  }
});

test('uncertain, queued and locally blocked records retain different truthful delivery states',()=>{
  for(const [status,expected] of [['⚠️ 送达结果未知(私密)','unconfirmed'],['queued','queued'],
    ['夜间静默拦截','not-sent'],['🔒 私密未送达·不外发','not-sent'],['❌ 发送失败','unconfirmed']]){
    const view=projectPushLogDelivery({status});assert.equal(view.deliveryStatus,expected);
    assert.equal(view.receiverConfirmed,false);assert.equal(view.status,status);
  }
  const contradictory=projectPushLogDelivery({status:'✅ 已送达(私密)',error:'timeout'});
  assert.equal(contradictory.deliveryStatus,'unconfirmed');assert.equal(contradictory.gatewayAccepted,null);
});

test('plain log text, viewer state and unverified receiver labels cannot fabricate device confirmation',()=>{
  for(const row of [null,{}, {status:'receiver-confirmed',receiverConfirmed:true,viewed:true},
    {status:'已送达',receiverConfirmed:true}, {status:'🧠 学习完成'}]){
    const view=projectPushLogDelivery(row);assert.equal(view.receiverConfirmed,false);
    assert.notEqual(view.deliveryStatus,'receiver-confirmed');
    assert.doesNotMatch(view.deliveryLabel,/已送达|送达成功/);
  }
});

test('original private self-test receipt fields recover accepted and unknown history without rewriting it',()=>{
  for(const [status,detail,expected,accepted] of [
    ['网关已受理(私密)','accepted','gateway-accepted',true],
    ['✅ 网关已受理(私密)','accepted','gateway-accepted',true],
    ['❌ 发送失败','unknown','unconfirmed',null],
    ['⚠️ 送达结果未知(私密)','unknown','unconfirmed',null]]){
    const original={status,detail,ts:1800000000000,title:'推送通道自检',channel:'飞书·私密'},before=JSON.stringify(original);
    const view=projectPushLogDelivery(original);
    assert.equal(view.deliveryStatus,expected);assert.equal(view.gatewayAccepted,accepted);assert.equal(view.receiverConfirmed,false);
    assert.equal(view.status,status);assert.equal(view.detail,detail);assert.equal(JSON.stringify(original),before);
    assert.equal(pushLogKey(view),pushLogKey(original));assert.equal(mergePushLogs([view],[original],500).length,1);
    if(detail==='unknown')assert.match(view.deliveryBasis,/不据此重发/);
  }
});

test('private self-test success text cannot override missing, malformed or contradictory gateway evidence',()=>{
  for(const status of ['网关已受理(私密)','✅ 网关已受理(私密)'])for(const patch of [{},{detail:'unknown'},{detail:'rejected'},{detail:null},{detail:['accepted']},
    {detail:'accepted',error:'HTTP 502'},{detail:'accepted',gatewayAccepted:false}]){
    const view=projectPushLogDelivery({status,...patch});
    assert.equal(view.deliveryStatus,'unconfirmed');assert.equal(view.gatewayAccepted,null);assert.equal(view.receiverConfirmed,false);
    assert.doesNotMatch(view.deliveryLabel,/已受理|已送达|送达成功/);
  }
});

test('three-state sample counts reconcile and unknown is never counted as delivered',()=>{
  // One row per producer wording the push log actually writes. Expected
  // buckets follow the dashboard derivation: sent only on gatewayAccepted,
  // failed on attemptFailed/not-sent, everything else stays unknown.
  const samples=[
    [{status:'✅ 网关已受理',detail:'accepted'},'gateway-accepted'],
    [{status:'✅ 网关已受理(私密)',detail:'accepted'},'gateway-accepted'],
    [{status:'✅ 已送达'},'gateway-accepted'],
    [{status:'⚠️ 送达结果未知'},'unconfirmed'],
    [{status:'⚠️ 送达结果未知(私密)',detail:'unknown'},'unconfirmed'],
    [{status:'❌ 发送失败',detail:'unknown'},'unconfirmed'],
    [{status:'✅ 已送达',error:'HTTP 502'},'unconfirmed'],
    [{status:'✅ 网关已受理'},'unconfirmed'],
    [{status:'❌ 发送失败'},'unconfirmed'],
    [{status:'gateway-rejected'},'not-sent'],
    [{status:'🔒 私密未送达·不外发'},'not-sent'],
    [{status:'夜间静默拦截'},'not-sent'],
    [{status:'queued'},'queued'],
    [{status:'🧠 学习完成'},'unknown'],
    [{},'unknown'],
  ];
  const byStatus={},buckets={sent:0,failed:0,unknown:0};
  for(const [row,expected] of samples){
    const view=projectPushLogDelivery(row);
    assert.equal(view.deliveryStatus,expected,JSON.stringify(row));
    assert.equal(view.receiverConfirmed,false);
    byStatus[view.deliveryStatus]=(byStatus[view.deliveryStatus]||0)+1;
    const sent=view.gatewayAccepted===true;
    const failed=view.attemptFailed||view.deliveryStatus==='not-sent';
    assert.ok(!(sent&&failed),JSON.stringify(row));
    buckets[sent?'sent':failed?'failed':'unknown']++;
    if(expected!=='gateway-accepted')assert.notEqual(view.gatewayAccepted,true,JSON.stringify(row));
  }
  assert.deepEqual(byStatus,{'gateway-accepted':3,unconfirmed:6,'not-sent':3,queued:1,unknown:2});
  // Delivered 3 / failed 4 (one channel-failure record + three not-sent) /
  // unknown 8; the three buckets must account for every sample exactly once.
  assert.deepEqual(buckets,{sent:3,failed:4,unknown:8});
  assert.equal(buckets.sent+buckets.failed+buckets.unknown,samples.length);
  assert.equal(Object.values(byStatus).reduce((sum,n)=>sum+n,0),samples.length);
});

test('historical fields and nested provider messages are sanitized on a copy only',()=>{
 const {safeNotificationRecord}=require('../src/core/notification-delivery-view');
 const secret=require('node:crypto').randomUUID(),id=require('node:crypto').randomUUID();
 const url=new URL('/open-apis/bot/v2/hook/'+id,'https://open.feishu.cn').href;
 const row={ts:1800000000000,status:'gateway-rejected',channel:'历史通道',title:'旧通知',
   note:'HTTP 403 '+url,error:'secret='+secret,feishuSecSecret:secret,feishuWebhook:url,
   extra:[{feishuPrivateSecret:secret,signature:secret,endpoint:url,detail:'HTTP 403',receiverConfirmed:false}]};
 const before=JSON.stringify(row);
 for(const out of [safeNotificationRecord(row),projectPushLogDelivery(row)]){
  assert.equal(JSON.stringify(out).includes(secret),false);assert.equal(JSON.stringify(out).includes(id),false);
  assert.equal(out.ts,row.ts);assert.equal(out.title,row.title);assert.equal(out.status,row.status);
  assert.deepEqual(out.extra,[{detail:'HTTP 403',receiverConfirmed:false}]);
 }
 assert.equal(JSON.stringify(row),before);
 const free={title:secret,extra:{detail:'provider '+secret}};
 assert.equal(JSON.stringify(projectPushLogDelivery(free,text=>text.replaceAll(secret,'***'))).includes(secret),false);
});
