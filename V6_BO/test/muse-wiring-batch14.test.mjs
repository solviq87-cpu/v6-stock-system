import test from 'node:test';
import assert from 'node:assert/strict';
import {MODULE06_IDS,MODULE09_IDS,MODULE06_FIELDS,MODULE09_FIELDS,radarView,receiverView,capitalPolicyView,reviewView,learningView,actionGuard,fieldView} from '../public/nova/muse-wiring-batch14.mjs';

test('编号规模48/45唯一',()=>{
  assert.equal(MODULE06_IDS.length,48);assert.equal(MODULE09_IDS.length,45);
  assert.equal(new Set([...MODULE06_IDS,...MODULE09_IDS].map(x=>x.id)).size,93);
  assert.equal(MODULE06_FIELDS.length,13);assert.equal(MODULE09_FIELDS.length,7);
});
test('radar时效与去重真零',()=>{
  const v=radarView({batches:[{at:'2026-12-18T10:00:00Z',expiresAt:'2026-12-18T09:00:00Z'},{at:'2999-01-01'}],rows:[{code:'600000',condition:'a',value:0},{code:'600000',condition:'a',value:1},{condition:'x'}]},{now:'2026-12-18T10:30:00Z'});
  assert.equal(v.batches[0].freshness,'stale');assert.equal(v.batches[0].live,false);
  assert.equal(v.batches[1].freshness,'future');assert.equal(v.count,1);assert.equal(v.rows[0].valueText,'0');
});
test('receiver冲突不覆盖',()=>{
  const g={result:{receiver:{status:'on',revision:2,focus:'a',preferences:{minimumPriority:3}}}};
  const p={result:{receiver:{status:'off',revision:2,focus:'a',preferences:{minimumPriority:3}}}};
  const v=receiverView(g,p);assert.equal(v.conflict,true);assert.equal(v.status,'on');assert.equal(v.minimumPriority,'3');
});
test('capital研究限定',()=>{
  const v=capitalPolicyView({result:{mode:'research',researchOnly:true,canTrade:true,canNotify:true}});
  assert.match(v.canTrade,/否/);assert.match(v.canNotify,/否/);
  assert.equal(capitalPolicyView({result:{}}).mode,'—');
});
test('review日期不一致清空与windows分列',()=>{
  const p={result:{day:'2026-12-17',status:'ok',rows:[{code:'600000',windows:[{due:false},{valuable:false},{change:0},{change:1.2}]}]}};
  assert.equal(reviewView(p,{day:'2026-12-18'}).count,0);
  const v=reviewView(p,{day:'2026-12-17'});
  assert.equal(v.rows[0].windows.notDue.length,1);
  assert.equal(v.rows[0].windows.unvaluable.length,1);
  assert.equal(v.rows[0].windows.zeroChange.length,1);
  assert.equal(v.rows[0].windows.observed.length,1);
});
test('learning缺失不显成功与写守卫',()=>{
  assert.equal(learningView({}).success,false);
  assert.equal(learningView({status:'ok',success:true,rows:[{missingFactors:['x']}]}).success,false);
  assert.deepEqual(actionGuard('viewer','POST').allowed,false);
  assert.equal(actionGuard('edit','POST').auto,false);
});
test('FD字段缺失显—',()=>{
  const rows=fieldView({result:{day:'2026-12-18'}},MODULE09_FIELDS);
  assert.equal(rows[0].text,'2026-12-18');assert.equal(rows[1].text,'—');
});
