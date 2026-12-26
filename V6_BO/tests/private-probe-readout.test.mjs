import test from 'node:test';
import assert from 'node:assert/strict';
import * as reader from '../public/nova/push-log-readout.mjs';

const probe={ok:true,gatewayStatus:'accepted',mask:'loca****vate',time:'2026/12/26 20:32:39',channel:'飞书·私密',tip:''};
const project=(data,success=true)=>reader.privateProbeReadout(data,success);

test('C11/C25 private probe distinguishes accepted, rejected and unknown without asserting delivery',()=>{
 const a=project(probe);
 assert.equal(a.tone,'success');
 assert.match(a.msg,/网关已受理.*设备接收待确认/);
 for(const key of ['time','mask','channel'])assert(a.line.includes(probe[key]));
 assert.equal(project({...probe,mask:'ab****',time:'2024/2/29 7:00:01'}).tone,'success');
 const b=project({...probe,ok:false,gatewayStatus:'rejected',tip:'飞书拒绝了请求参数，请检查消息格式；更换机器人地址通常不能解决。'},false);
 assert.equal(b.tone,'error');
 assert.match(b.msg,/网关已拒绝.*未发送.*消息格式/);
 const c=project({...probe,ok:false,gatewayStatus:'unknown'},false);
 assert.equal(c.tone,'info');
 assert.match(c.msg,/结果未知.*勿重复发送/);
 assert(c.line.includes(probe.mask));
 for(const item of [a,b,c])assert.doesNotMatch(item.line,/已收到|已送达|发送成功/);
});

test('incomplete, simulated, contradictory or foreign receipts stay unconfirmed',()=>{
 for(const receipt of [null,{},true,'accepted',...[
  {gatewayStatus:'unknown'},{ok:false},{ok:1},{ok:'true'},{channel:'飞书·公共'},
  {time:'2026/2/29 23:59:00'},{time:'2026/12/26 24:00:00'},{time:'12345678'},
  {simulated:true},{mask:'unsanitized-value'},{mask:['loca****vate']},{hidden:true},
  {gatewayAccepted:false},{receiverConfirmed:true},{tip:'拒绝'},{error:'拒绝'}
 ].map(p=>({...probe,...p}))]){
  const x=project(receipt);
  assert.equal(x.tone,'info');assert.match(x.msg,/结果未知/);
  assert.doesNotMatch(x.line,/unsanitized-value|网关已受理|网关已拒绝/);
 }
 assert.equal(project(probe,false).tone,'info');
 for(const key of ['ok','mask','time','channel','gatewayStatus']){
  const data={...probe};delete data[key];assert.equal(project(data).tone,'info');
 }
});

test('no raw provider errors, addresses or arbitrary tips enter the presentation',()=>{
 const secret='raw-personal-reference';
 for(const tip of [secret,'飞书限流了'+secret,'飞书返回：'+secret,'网关已受理'+secret]){
  const x=project({...probe,ok:false,gatewayStatus:'rejected',tip,detail:secret},false);
  assert.equal(x.tone,'error');
  assert(!x.line.includes(secret));assert(!x.msg.includes(secret));
 }
 const hidden=project({ok:false,error:secret},false);
 assert(!hidden.line.includes(secret));
 const noConfig=project({ok:false,error:'私密通道尚未配置，无法自检。公开机器人的测试请在通道设置中单独选择。'},false);
 assert.match(noConfig.msg,/未配置/);assert.doesNotMatch(noConfig.msg,/已拒绝/);
 assert.match(project({ok:false,code:'PROBE_IN_PROGRESS'},false).msg,/进行中/);
});
