import test from 'node:test';
import assert from 'node:assert/strict';
import {projectPushLogDelivery} from '../src/core/notification-delivery-view.js';
import {projectReceiptList,channelSummary,projectPushLogReadout,projectPrivateChannel,projectChannelOverview,projectConfigurationHealth,pushLogDay,pushLogTimestamp,channelReadout,createChannelStatusReader,readPushHistorySlices} from '../public/nova/push-log-readout.mjs';

test('authoritative gateway acceptance is distinct from device receipt and raw success text',()=>{
 const row={status:'✅ 已送达(私密)',deliveryStatus:'gateway-accepted',gatewayAccepted:true,receiverConfirmed:true};
 const before=JSON.stringify(row),view=projectPushLogReadout(row);
 assert.equal(view.category,'accepted');assert.equal(view.deviceConfirmed,false);
 assert.match(view.label,/设备未确认/);assert.equal(JSON.stringify(row),before);
 assert.equal(projectPushLogReadout({status:'已送达',receiverConfirmed:true}).category,'unknown');
 assert.equal(projectPushLogReadout({...row,gatewayAccepted:false}).category,'unknown');
});
test('queued, blocked, not sent, failed, unknown and explicit internal records remain separate',()=>{
 for(const [row,category] of [
  [{deliveryStatus:'queued'},'queued'],
  [{deliveryStatus:'not-sent',status:'夜间静默拦截'},'blocked'],
  [{deliveryStatus:'not-sent'},'not-sent'],
  [{deliveryStatus:'unconfirmed',attemptFailed:true},'failed'],
  [{deliveryStatus:'unconfirmed'},'unknown'],
  [{deliveryStatus:'unknown',status:'↩️ 占位已退回'},'released'],
  [{deliveryStatus:'unknown',status:'🧠 学习完成'},'internal']
 ])assert.equal(projectPushLogReadout(row).category,category);
});
test('C11 distinguishes gateway rejection and exact timeouts without changing receipt filters or disclosing errors',()=>{
 const timeout='请求超时 · 投递状态未知 · 设备未确认',unknown='投递状态未知 · 设备未确认';
 const cases=[
  [{status:'gateway-rejected'},'fail','网关已拒绝 · 本次未发送 · 设备未确认'],
  [{status:'timeout'},'unknown',timeout],
  [{status:'⚠️ 送达结果未知(私密)',error:'送达结果未知：请求超时（8 秒无响应）'},'unknown',timeout],
  [{status:'⚠️ 送达结果未知(私密)',error:'送达结果未知：飞书请求超过8秒完整期限'},'unknown',timeout],
  [{status:'⚠️ 送达结果未知',error:'送达结果未知：请求超时（15s 无响应）'},'unknown',timeout],
  [{status:'⚠️ 送达结果未知',error:'送达结果未知：飞书请求超过15秒完整期限'},'unknown',timeout],
  [{status:'gateway-rejected',gatewayAccepted:true},'unknown',unknown],
  [{status:'gateway-rejected',error:'timeout'},'unknown',unknown],
  [{status:'⚠️ 送达结果未知',error:'送达结果未知：请求超时（15s 无响应） private-marker'},'unknown',unknown],
  [{status:'private-marker timeout'},'unknown',unknown],
  [{status:'❌ 发送失败',error:'private-marker'},'fail','发送失败记录 · 设备未确认']
 ];
 const log=cases.map(([row])=>projectPushLogDelivery({...row,note:'private-marker'}));
 const before=JSON.stringify(log);
 assert.deepEqual(projectReceiptList({log}).map(({st,stText})=>[st,stText]),cases.map(([,st,label])=>[st,label]));
 for(const row of log)assert.equal(projectPushLogReadout(row).deviceConfirmed,false);
 assert.equal(JSON.stringify(log),before);
 assert.equal(projectPushLogReadout({status:'timeout'}).label,unknown);
 assert.equal(projectPushLogReadout({status:'gateway-rejected'}).label,unknown);
});
test('log time is not event, generation, send or receipt time, and dates are Shanghai dates',()=>{
 const at=Date.parse('2026-12-01T16:01:00Z'),view=projectPushLogReadout({ts:at});
 assert.equal(view.recordedAt,at);assert.equal(view.day,'2026-12-02');
 for(const key of ['generatedAt','eventAt','sentAt','receiptAt'])assert.equal(view[key],null);
 assert.equal(pushLogTimestamp('2026-12-01'),null);
 assert.equal(pushLogDay(null),'');
 assert.equal(projectPushLogReadout({ts:at,receiptAt:at+1}).receiptAt,at+1);
});
test('notification time rejects normalized impossible civil dates and times instead of changing their day',()=>{
 for(const value of ['2026-02-30T09:30:00+08:00','2026-04-31T01:00:00Z','2026-12-01T24:00:00Z',
  '2026-12-01T09:60:00+08:00','2026-12-01T09:30:60+08:00','2026-12-01T09:30:00+24:00']){
  assert.equal(pushLogTimestamp(value),null,value);
  const view=projectPushLogReadout({time:value,generatedAt:value,eventAt:value,sentAt:value,receiptAt:value});
  assert.equal(view.day,'',value);
  for(const key of ['recordedAt','generatedAt','eventAt','sentAt','receiptAt'])assert.equal(view[key],null,key+' '+value);
 }
 assert.equal(pushLogTimestamp('2024-02-29T09:30:12.125+08:00'),Date.UTC(2024,1,29,1,30,12,125));
 assert.equal(pushLogTimestamp('2026-12-01T16:01Z'),Date.UTC(2026,11,1,16,1));
});
test('current private route requires a valid separate settings response; replicas never become writable',()=>{
 assert.equal(projectPrivateChannel(null,false).status,'unknown');
 assert.equal(projectPrivateChannel({ok:true,revision:2,private:{configured:false}},false).status,'unknown');
 assert.equal(projectPrivateChannel(configured(2,false),false).status,'missing');
 const settings={...configured(2),writable:true};settings.private.masked='never displayed here';
 const view=projectPrivateChannel(settings,true);
 assert.equal(view.status,'configured');assert.equal(view.writable,false);
 assert.doesNotMatch(JSON.stringify(view),/never displayed/);
 assert.equal(projectPrivateChannel({...settings,private:{configured:false,ownerBound:false,status:'invalid'}},false).status,'invalid');
});

test('private route overview never upgrades historical acceptance or unavailable settings to current connection or device proof',()=>{
 const settings={ok:true,revision:2,public:{configured:true},private:{configured:false,ownerBound:false,status:'invalid'},
  diagnostics:{private:{source:'environment',reason:'same-bot-conflict',webhook:'synthetic-redact-me'}}};
 const rows=[{ts:1000,title:'推送通道自检',channel:'飞书·私密',gatewayAccepted:true,deliveryStatus:'gateway-accepted'},
  {ts:2000,channel:'飞书',gatewayAccepted:true,deliveryStatus:'gateway-accepted'},
  {ts:3000,channel:'飞书·私密',attemptFailed:true,deliveryStatus:'unconfirmed'}];
 const v=projectChannelOverview(settings,'private',true,rows);
 assert.equal(v.status,'invalid');assert.match(v.reason,/同一机器人/);
 assert.equal(v.lastAcceptedLogAt,1000);assert.equal(v.lastFailureLogAt,3000);assert.equal(v.lastProbeLogAt,1000);
 assert.equal(v.lastSentAt,null);assert.equal(v.lastDeviceReceiptAt,null);assert.match(v.connection,/尚未验证/);
 assert.doesNotMatch(JSON.stringify(v),/synthetic-redact-me/);
 assert.equal(projectChannelOverview(null,'private',false,rows).status,'unknown');
 assert.equal(projectChannelOverview(settings,'public',false,rows).lastAcceptedLogAt,null);
 assert.equal(projectChannelOverview(settings,'public',false,rows).status,'unknown');
});

test('configuration health signals a mismatch without replacing authoritative readiness or inferring delivery',()=>{
 const settings={...configured(1),continuity:{strictRequired:true,explicitDirectory:true}};
 const h=projectConfigurationHealth(settings,{feishuSecReady:false},false);
 assert.equal(h.conflict,true);assert.equal(h.private.status,'configured');assert.match(h.private.persistence,/已启用连续性门禁/);
 assert.equal(h.healthy,false);assert.match(h.label,/核对/);assert.equal(h.private.lastDeviceReceiptAt,null);
 const unknown=projectConfigurationHealth(null,{},true);
 assert.equal(unknown.conflict,false);assert.equal(unknown.private.status,'unknown');assert.equal(unknown.ready,null);
 assert.match(unknown.private.instance,/副本/);
 const compatible=projectConfigurationHealth(settings,{feishuSecReady:true},false);
 assert.equal(compatible.issues.length,0);assert.equal(compatible.healthy,false);
});

const configured=(revision,configured=true)=>({ok:true,revision,
 private:{configured,ownerBound:configured,status:configured?'configured':'unconfigured'},pending:{ticket:'not-for-display'},diagnostics:{private:{source:'environment',reason:'configured-unverified',webhook:'never-copy'}}});
test('private configuration requires confirmed owner binding regardless of historical receipts or public flags',()=>{
 const snapshot={status:'ready',settings:configured(3)},old=[{status:'私密通道未配置',deliveryStatus:'not-sent',channel:'飞书·私密',ts:1000}];
 assert.equal(channelReadout(snapshot,{feishuSecReady:true},'private',false,old).status,'configured');
 const unverified={...configured(4),private:{configured:true,ownerBound:false,status:'unverified'}};
 const denied=channelReadout({status:'ready',settings:unverified},{wecomReady:true},'private',false);
 assert.equal(denied.status,'unverified');assert.match(denied.reason,/禁止发送/);
 const conflict=channelReadout(snapshot,{feishuSecReady:false},'private',false);
 assert.equal(conflict.conflict,true);assert.equal(conflict.status,'configured');assert.match(conflict.reason,/不一致/);
 const unavailable={status:'unavailable',reason:'配置接口读取超时'};
 for(const state of [null,{}, {feishuSecReady:null},{feishuSecReady:false},{feishuSecReady:true}]){
  const view=channelReadout(unavailable,state,'private',false);
  assert.equal(view.status,'unknown');assert.doesNotMatch(view.label,/未配置/);
 }
 assert.equal(channelReadout(unavailable,{wecomReady:true},'private',true).runtime,null);
});
test('latest read wins even if an aborted transport resolves late, and lower revisions cannot restore stale status',async()=>{
 let pending=[];const reader=createChannelStatusReader({read:options=>new Promise(resolve=>pending.push({resolve,signal:options.signal}))});
 const old=reader.refresh();await Promise.resolve();
 const next=reader.refresh(true);await Promise.resolve();
 assert.equal(pending[0].signal.aborted,true);
 pending[1].resolve(configured(4));await next;
 pending[0].resolve(configured(3,false));await old;
 assert.equal(reader.snapshot().settings.revision,4);
 assert.doesNotMatch(JSON.stringify(reader.snapshot()),/not-for-display|never-copy/);
 const stale=reader.refresh(true);await Promise.resolve();pending[2].resolve(configured(3,false));await stale;
 assert.equal(reader.snapshot().status,'unavailable');assert.equal(reader.snapshot().settings,null);
});
test('session invalidation clears prior reads and updates subscribers after a new read',async()=>{
 let pending=[],active=true;const controller=new AbortController();
 const reader=createChannelStatusReader({read:()=>new Promise(resolve=>pending.push(resolve)),active:()=>active});
 reader.subscribe(()=>{},controller.signal);await Promise.resolve();
 pending[0](configured(1));await new Promise(resolve=>setImmediate(resolve));
 const stale=reader.refresh(true);await Promise.resolve();
 active=false;reader.invalidate('会话已结束');assert.equal(reader.snapshot().settings,null);
 await reader.refresh(true);assert.equal(pending.length,2);
 active=true;void reader.refresh(true);await Promise.resolve();pending[2](configured(2,false));await new Promise(resolve=>setImmediate(resolve));
 pending[1](configured(1));await stale;
 assert.equal(reader.snapshot().settings.private.configured,false);
 active=false;reader.invalidate('会话已结束');controller.abort();
 assert.equal(reader.hasSubscribers(),false);assert.equal(reader.snapshot().settings,null);
});
test('failed configuration read cannot retain prior configured data or classify missing',async()=>{
 let fail=false;const reader=createChannelStatusReader({read:async()=>{if(fail)throw Object.assign(Error('private diagnostic text'),{status:403});return configured(1);}});
 await reader.refresh();fail=true;await reader.refresh(true);
 assert.equal(reader.snapshot().status,'unavailable');assert.equal(reader.snapshot().settings,null);
 assert.doesNotMatch(JSON.stringify(reader.snapshot()),/private diagnostic text/);
 assert.equal(channelReadout(reader.snapshot(),{},'private',true).status,'unknown');
});

test('independent runtime failure withdraws only runtime evidence; successful settings stay visible',async()=>{
 let runtime={feishuSecReady:false},renders=[],reads=0;
 const reader=createChannelStatusReader({read:async()=>{reads++;return configured(5);}});
 const abort=new AbortController();
 reader.subscribe(()=>renders.push(channelReadout(reader.snapshot(),runtime,'private',false)),abort.signal);
 await reader.refresh();
 assert.equal(renders.at(-1).conflict,true);
 runtime=null;reader.runtimeChanged();
 assert.equal(renders.at(-1).status,'configured');assert.equal(renders.at(-1).conflict,false);
 assert.equal(reader.snapshot().settings.revision,5);assert.equal(reads,1);
 abort.abort();reader.runtimeChanged();assert.equal(reader.hasSubscribers(),false);
});
test('old runtime readiness cannot establish owner binding after losing settings access',async()=>{
 const reader=createChannelStatusReader({read:async()=>configured(2)});
 await reader.refresh();reader.invalidate('授权待核验');
 for(const ready of [true,false,null]){
  const v=channelReadout(reader.snapshot(),{feishuSecReady:ready},'private',false);
  assert.equal(v.status,'unknown');assert.equal(v.reason,'授权待核验');assert.equal(v.ownerBound,null);
 }
 await reader.refresh();assert.equal(reader.snapshot().status,'ready');
});

test('re-entering after an unavailable read retries without waiting for the polling interval',async()=>{
 let reads=0;
 const reader=createChannelStatusReader({clock:()=>1000,read:async()=>{reads++;if(reads===1)throw Object.assign(Error('fixture'),{status:404});return configured(4);}});
 const stop=reader.subscribe(()=>{});await reader.refresh();assert.equal(reader.snapshot().status,'unavailable');stop();
 const stop2=reader.subscribe(()=>{});await reader.refresh();assert.equal(reader.snapshot().status,'ready');assert.equal(reads,2);stop2();
});

test('returning to a configuration view reads the latest revision even when the old read was ready',async()=>{
 let revision=1;const reader=createChannelStatusReader({clock:()=>1000,read:async()=>configured(revision)});
 const stop=reader.subscribe(()=>{});await reader.refresh();assert.equal(reader.snapshot().settings.revision,1);stop();revision=2;
 const stop2=reader.subscribe(()=>{});await reader.refresh();assert.equal(reader.snapshot().settings.revision,2);stop2();
});
test('leaving the last configuration view rejects a pending read from that view',async()=>{
 const pending=[];const reader=createChannelStatusReader({read:({signal})=>new Promise(resolve=>pending.push({signal,resolve}))});
 const stop=reader.subscribe(()=>{});const old=reader.refresh();await Promise.resolve();stop();assert.equal(pending[0].signal.aborted,true);
 const stop2=reader.subscribe(()=>{});const fresh=reader.refresh();await Promise.resolve();pending[1].resolve(configured(2));await fresh;pending[0].resolve(configured(1));await old;
 assert.equal(reader.snapshot().settings.revision,2);stop2();
});

const readerTick=()=>new Promise(resolve=>setImmediate(resolve));
test('synchronous invalidation during loading cannot leave a dead flight blocking a normal retry',async()=>{
 let reads=0,cancel=true;
 const reader=createChannelStatusReader({clock:()=>1000,read:async()=>configured(++reads)});
 const stop=reader.subscribe(()=>{if(cancel&&reader.snapshot().status==='loading'){cancel=false;reader.invalidate('fixture');}});
 await readerTick();assert.equal(reads,0);await reader.refresh();
 assert.equal(reads,1);assert.equal(reader.snapshot().status,'ready');stop();
});
test('leaving the last view during loading cancels the read before transport begins',async()=>{
 const ctrl=new AbortController();let reads=0;
 const reader=createChannelStatusReader({read:async()=>configured(++reads)});
 reader.subscribe(()=>{if(reader.snapshot().status==='loading')ctrl.abort();},ctrl.signal);
 await readerTick();assert.equal(reader.hasSubscribers(),false);assert.equal(reads,0);
 const stop=reader.subscribe(()=>{});await reader.refresh();assert.equal(reader.snapshot().status,'ready');assert.equal(reads,1);stop();
});
test('a consumer detached during initial paint does not start a request',async()=>{
 const ctrl=new AbortController();let reads=0;
 const reader=createChannelStatusReader({read:async()=>configured(++reads)});
 reader.subscribe(()=>ctrl.abort(),ctrl.signal);await readerTick();
 assert.equal(reader.hasSubscribers(),false);assert.equal(reads,0);
});
test('a throwing initial paint does not block a healthy subscriber or break cleanup',async()=>{
 let reads=0;
 const reader=createChannelStatusReader({read:async()=>configured(++reads)});
 const stopBad=reader.subscribe(()=>{throw Error('fixture');});
 const stopGood=reader.subscribe(()=>{});await reader.refresh();
 assert.equal(reader.snapshot().status,'ready');assert.equal(reads,1);stopBad();stopGood();assert.equal(reader.hasSubscribers(),false);
});
test('reentrant forced refresh during loading keeps latest request deduplicated',async()=>{
 let next,forced=false;const pending=[];
 const reader=createChannelStatusReader({read:({signal})=>new Promise(resolve=>pending.push({signal,resolve}))});
 const stop=reader.subscribe(()=>{if(!forced&&reader.snapshot().status==='loading'){forced=true;next=reader.refresh(true);}});
 await readerTick();assert.equal(pending.length,1);
 const joined=reader.refresh();assert.equal(joined,next);
 pending[0].resolve(configured(7));await joined;assert.equal(reader.snapshot().settings.revision,7);stop();
});

test('unfiltered channel diagnostics stay independent of the server-filtered sent list',async()=>{
 const calls=[],all={ok:true,replica:false,log:[{channel:'飞书·私密',ts:1000,deliveryStatus:'unconfirmed',attemptFailed:true}]},sent={ok:true,replica:false,log:[]};
 const read=async path=>{calls.push(path);return path.includes('only=sent')?sent:all;};
 const slices=await readPushHistorySlices(read,true);
 assert.equal(slices.overview,all);assert.equal(slices.list,sent);
 assert.equal(projectChannelOverview(null,'private',false,slices.overview.log).lastFailureLogAt,1000);
 assert.deepEqual(calls,['/api/push-log?n=200','/api/push-log?n=200&only=sent']);
 calls.length=0;const both=await readPushHistorySlices(read,false);
 assert.equal(both.overview,all);assert.equal(both.list,all);assert.equal(calls.length,1);
});
test('malformed and unavailable diagnostic/list slices fail independently without inventing empty history',async()=>{
 const good={ok:true,log:[]};
 for(const bad of [null,{ok:false,log:[]},{ok:true,log:null},new Error('synthetic failure')]){
  const read=async path=>{const value=path.includes('only=sent')?good:bad;if(value instanceof Error)throw value;return value;};
  const a=await readPushHistorySlices(read,true);assert.equal(a.overview,null);assert.equal(a.list,good);
  const readOther=async path=>{const value=path.includes('only=sent')?bad:good;if(value instanceof Error)throw value;return value;};
  const b=await readPushHistorySlices(readOther,true);assert.equal(b.overview,good);assert.equal(b.list,null);
 }
 const missing=await readPushHistorySlices(async()=>({ok:true}),false);
 assert.equal(missing.overview,null);assert.equal(missing.list,null);
});

test('push receipt counters distinguish a filtered empty list from inconsistent evidence',async()=>{
 const exact={ok:true,count:4,shown:0,sentToday:0,log:[]};
 for(const values of [{shown:1},{count:-1},{count:0,sentToday:1},{shown:null},{sentToday:undefined}]){
  const pair=await readPushHistorySlices(async path=>path.includes('only=sent')?exact:{...exact,...values},true);
  assert.equal(pair.overview,null);
  assert.equal(pair.list,exact);
 }
});

test('scoped plan detail requires the original delivery, trigger and matching observation',async()=>{
 const {checkedNoticeReview:check}=await import('../public/nova/push-log-readout.mjs');
 const ref={code:'600418',kind:'entry',quoteAt:10000,deliveryId:'a'.repeat(64),alertId:'b'.repeat(64),
   accountEpoch:'c'.repeat(64),observationId:'d'.repeat(64)};
 const row={extra:{planNotice:ref,signalRefs:[{code:ref.code,type:'plan-entry',ts:ref.quoteAt,signalId:ref.alertId}]}};
 const original={...ref,price:10};
 const reply={ok:true,deliveryId:ref.deliveryId,result:{canTrade:false,accountMutated:false,checkedAt:20000,
   status:'historical',reason:'historical review',current:null,original}};
 assert.equal(check(reply,row),reply.result);
 assert.throws(()=>check({...reply,deliveryId:ref.alertId},row));
 assert.throws(()=>check(reply,{extra:{...row.extra,signalRefs:[]}}));
 for(const patch of [{original:{...original,code:'600419'}},{status:'observed'},{canTrade:true},{accountMutated:true},
    {status:'observed',current:{price:9,quoteAt:15000,observationId:ref.observationId,validUntil:30000,gate:true}}])
   assert.throws(()=>check({...reply,result:{...reply.result,...patch}},row));
});

test('channel card renders only private owner status and never displays a credential or mask',()=>{
 const settings={ok:true,revision:0,pending:{ticket:'never-render-ticket'},
   private:{configured:true,ownerBound:true,status:'configured',masked:'ABCD****0123',hasSecret:true}};
 const summary=channelSummary(settings);
 assert.equal(summary.revision,0);
 assert.match(summary.rows[0][1],/所有者绑定已核验/);
 assert.deepEqual(summary.rows[1],['所有者绑定','已核验']);
 assert.doesNotMatch(JSON.stringify(summary),/ABCD|0123|配置异常/);
 assert.ok(!JSON.stringify(summary).includes(settings.pending.ticket));
 for(const patch of [{ownerBound:null},{ownerBound:false},{configured:false},{masked:'never-render-address'},{masked:null},{hasSecret:1},{status:'invalid'}]){
   const bad=channelSummary({...settings,private:{...settings.private,...patch}});
   assert.equal(bad.revision,null);
   assert.equal(bad.rows[0][1],'配置状态待核验');
   assert.deepEqual(bad.rows[1],['所有者绑定','待核验']);
 }
 for(const invalid of [null,{}, {...settings,ok:false},{...settings,revision:-1}]){
   assert.equal(channelSummary(invalid).revision,null);
 }
});

test('plan detail cross-checks current and historical clocks, context and precheck state',async()=>{
 const {checkedNoticeReview:check}=await import('../public/nova/push-log-readout.mjs');
 const ref={code:'600418',kind:'entry',quoteAt:10000,deliveryId:'a'.repeat(64),alertId:'b'.repeat(64),
   accountEpoch:'c'.repeat(64),observationId:'d'.repeat(64)};
 const row={extra:{planNotice:ref,signalRefs:[{code:ref.code,type:'plan-entry',ts:ref.quoteAt,signalId:ref.alertId}]}};
 const original={...ref,price:10,receivedAt:10010,observedAt:10020,originalQuoteValidUntil:25000};
 const current={price:10,quoteAt:15000,receivedAt:15010,observedAt:15020,validUntil:30000,observationId:'e'.repeat(64),
   sameOriginalContext:true,conditionObserved:true,gate:true};
 const read=(status,point,old=original)=>check({ok:true,deliveryId:ref.deliveryId,result:{status,current:point,
   original:old,reason:'review',checkedAt:30000,canTrade:false,accountMutated:false}},row);
 assert.equal(read('observed',current).current,current);
 assert.equal(read('waiting',{...current,conditionObserved:false,gate:false}).status,'waiting');
 assert.equal(read('blocked',{...current,gate:false}).status,'blocked');
 assert.equal(read('unknown',{...current,gate:null}).status,'unknown');
 for(const status of ['waiting','blocked','historical','unknown'])assert.throws(()=>read(status,current));
 for(const patch of [{receivedAt:14999},{observedAt:15009},{observedAt:30001},{receivedAt:null},{sameOriginalContext:false}])
   assert.throws(()=>read('observed',{...current,...patch}));
 for(const patch of [{originalQuoteValidUntil:25001},{observedAt:25001},{receivedAt:9999}])
   assert.throws(()=>read('historical',null,{...original,...patch}));
 const later={...original,quoteAt:ref.quoteAt,price:11,validUntil:25000,receivedAt:10001,observedAt:10002,
   sameOriginalContext:true,conditionObserved:true,gate:true};
 assert.throws(()=>check({ok:true,deliveryId:ref.deliveryId,result:{status:'observed',current:later,
   original,reason:'review',checkedAt:20000,canTrade:false,accountMutated:false}},row));
});
