import test from 'node:test';
import assert from 'node:assert/strict';
import {MODULE11_IDS,MODULE10_IDS,MODULE07_IDS,MODULE11_FIELDS,MODULE07_FIELDS,holdingsView,lockView,devicesView,configView,uiStateView,maskSensitive,actionGuard,fieldView} from '../public/nova/muse-wiring-batch15.mjs';
test('编号规模55/26/20唯一',()=>{
  assert.equal(MODULE11_IDS.length,55);assert.equal(MODULE10_IDS.length,26);assert.equal(MODULE07_IDS.length,20);
  assert.equal(new Set([...MODULE11_IDS,...MODULE10_IDS,...MODULE07_IDS].map(x=>x.id)).size,101);
  assert.equal(MODULE11_FIELDS.length,47);assert.equal(MODULE07_FIELDS.length,15);
});
test('holdings账户不一致清空与缺价不显数',()=>{
  const p={account:'A',day:'2026-12-18',valuationStatus:'missing',summary:{capital:0,profit:99},items:[{code:'600000',price:10,profit:5},{code:'600000'}],brokerVerified:false,canTrade:true};
  const v=holdingsView(p,{account:'B'});assert.equal(v.count,0);assert.equal(v.mismatch,true);
  const v2=holdingsView(p,{account:'A'});assert.equal(v2.count,1);assert.equal(v2.capital,'0');
  assert.equal(v2.profit,'—');assert.equal(v2.rows[0].priceText,'—');assert.match(v2.canTrade,/否/);
});
test('lock敏感值不输出原值',()=>{
  const v=lockView({role:'edit',boundPhone:'13800000000',masked:'138****0000',appVer:'1.2'});
  assert.equal(v.boundPhone,'已绑定');assert.ok(!JSON.stringify(v).includes('138'));
  assert.equal(maskSensitive(NaN),'—');assert.equal(maskSensitive('  '),'—');
  assert.equal(lockView({}).versionKnown,false);
});
test('devices去重，仅显示所有者设备，旧空闲时限字段已取消',()=>{
  const v=devicesView({items:[{id:'d1',role:'edit',idleLeftHours:0},{id:'d1',role:'edit'},{id:'d2',role:'view'}]});
  assert.equal(v.count,1);assert.equal(v.rows[0].role,'edit');
  assert.ok(!JSON.stringify(v).includes('idleLeftHours'));
  assert.equal(actionGuard('view','GET').allowed,false);
  assert.equal(lockView({role:'view'}).state,'error');
});
test('config冲突不覆盖',()=>{
  const v=configView({revision:2,writable:true},{revision:3,writable:true});
  assert.equal(v.conflict,true);assert.equal(v.revision,'2');
});
test('ui代次隔离与写守卫',()=>{
  assert.equal(uiStateView({generation:1,rows:[1]},{generation:2}).rows.length,0);
  assert.equal(uiStateView({generation:2,rows:[1],error:{message:'断网'}},{generation:2,width:375}).retryable,true);
  assert.equal(actionGuard('viewer','POST').allowed,false);
  assert.equal(actionGuard('edit','POST').auto,false);
});
test('FD字段缺失显—真零保留',()=>{
  const rows=fieldView({summary:{capital:0}},MODULE07_FIELDS.filter(f=>f.method==='GET'));
  assert.ok(rows.some(r=>r.id==='FD103'&&r.text==='0'));
  assert.ok(rows.some(r=>r.text==='—'));
});
