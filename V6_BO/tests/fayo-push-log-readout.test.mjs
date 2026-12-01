import test from 'node:test';
import assert from 'node:assert/strict';
import {projectPushLogReadout,projectPrivateChannel,projectChannelOverview,projectConfigurationHealth,pushLogDay,pushLogTimestamp} from '../public/nova/push-log-readout.mjs';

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
test('log time is not event, generation, send or receipt time, and dates are Shanghai dates',()=>{
 const at=Date.parse('2026-12-01T16:01:00Z'),view=projectPushLogReadout({ts:at});
 assert.equal(view.recordedAt,at);assert.equal(view.day,'2026-12-02');
 for(const key of ['generatedAt','eventAt','sentAt','receiptAt'])assert.equal(view[key],null);
 assert.equal(pushLogTimestamp('2026-12-01'),null);
 assert.equal(pushLogDay(null),'');
 assert.equal(projectPushLogReadout({ts:at,receiptAt:at+1}).receiptAt,at+1);
});
test('current private route requires a valid separate settings response; replicas never become writable',()=>{
 assert.equal(projectPrivateChannel(null,false).status,'unknown');
 assert.equal(projectPrivateChannel({ok:true,revision:2,private:{configured:false}},false).status,'missing');
 const settings={ok:true,revision:2,writable:true,private:{configured:true,masked:'never displayed here'}};
 const view=projectPrivateChannel(settings,true);
 assert.equal(view.status,'configured');assert.equal(view.writable,false);
 assert.doesNotMatch(JSON.stringify(view),/never displayed/);
 assert.equal(projectPrivateChannel({...settings,private:{configured:false,status:'invalid'}},false).status,'invalid');
});

test('dual route overview never upgrades historical acceptance or unavailable settings to current connection or device proof',()=>{
 const settings={ok:true,revision:2,public:{configured:true},private:{configured:false,status:'invalid'},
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
 assert.equal(projectChannelOverview(settings,'public',false,rows).lastAcceptedLogAt,2000);
});

test('configuration health signals a mismatch without replacing authoritative readiness or inferring delivery',()=>{
 const settings={ok:true,revision:1,public:{configured:true},private:{configured:true},continuity:{strictRequired:true,explicitDirectory:true}};
 const h=projectConfigurationHealth(settings,{feishuSecReady:false},false);
 assert.equal(h.conflict,true);assert.equal(h.private.status,'configured');assert.match(h.private.persistence,/已启用连续性门禁/);
 assert.equal(h.healthy,false);assert.match(h.label,/核对/);assert.equal(h.private.lastDeviceReceiptAt,null);
 const unknown=projectConfigurationHealth(null,{},true);
 assert.equal(unknown.conflict,false);assert.equal(unknown.private.status,'unknown');assert.equal(unknown.ready,null);
 assert.match(unknown.private.instance,/副本/);
 const compatible=projectConfigurationHealth(settings,{feishuSecReady:true},false);
 assert.equal(compatible.issues.length,0);assert.equal(compatible.healthy,false);
});
