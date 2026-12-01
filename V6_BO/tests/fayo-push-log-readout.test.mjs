import test from 'node:test';
import assert from 'node:assert/strict';
import {projectPushLogReadout,projectPrivateChannel,pushLogDay,pushLogTimestamp} from '../public/nova/push-log-readout.mjs';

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
