import test from 'node:test';
import assert from 'node:assert/strict';
import {READ_ONLY_ROUTES,planCardQuery,executeCardQuery,extractRows,pendingRoutes,bindableCards} from '../public/nova/muse-wiring-cards.mjs';

test('只读白名单不含写/敏感路由',()=>{
  for(const p of ['/api/test-push','/api/lock/change','/api/lock/forgot','/api/lock/revoke','/api/source','/api/settings/feishu']) assert.equal(READ_ONLY_ROUTES.has(p),false,p);
  assert.ok(READ_ONLY_ROUTES.size>=60);
});
test('plan参数校验与跳过原因',()=>{
  assert.match(planCardQuery('C05',{},'view').skipped[0].reason,/unknown-role/);
  assert.equal(planCardQuery('C05',{},'edit').skipped[0].reason,'缺少参数:q');
  assert.match(planCardQuery('C05',{}).skipped[0].reason,/unknown-role/);
  assert.equal(planCardQuery('C05',{keyword:'茅台'},'edit').requests[0].url,'/api/search?q='+encodeURIComponent('茅台'));
  assert.equal(planCardQuery('C06',{code:'abc'},'view').requests.length,0);
  assert.equal(planCardQuery('C06',{code:'abc'},'edit').requests.length,0);
  assert.equal(planCardQuery('C06',{code:'600000'},'view').requests.length,0);
  const p=planCardQuery('C06',{code:'600000'},'edit'); assert.equal(p.requests.length,4); assert.equal(p.skipped.length,0);
  assert.throws(()=>planCardQuery('C99',{}));
});
test('execute逐路由状态/失败不造数据',async()=>{
  let calls=0;
  const client={api:async u=>{ calls++; if(u.includes('diag')){const e=new Error('未登录');e.status=401;throw e;} return {sessionRole:'edit',authenticated:true}; }};
  const denied=await executeCardQuery(client,'C01',{role:'view'});
  assert.equal(calls,0);
  assert.deepEqual(Object.keys(denied.payloadByRoute),[]);
  const r=await executeCardQuery(client,'C01',{role:'edit'});
  assert.equal(r.routeStates['/api/state'].state,'ok');
  assert.notEqual(r.routeStates['/api/diag'].state,'ok');
  assert.equal('/api/diag' in r.payloadByRoute,false);
  assert.ok(r.viewModel.routes.length>=2);
});
test('extractRows与pending/bindable',()=>{
  assert.equal(extractRows([{code:'600000'}]).length,1);
  assert.equal(extractRows({picks:[{code:'000001'}]}).length,1);
  assert.equal(extractRows({a:1}).length,0);
  assert.ok(pendingRoutes().length<72);
  const b=bindableCards(); assert.ok(b.length>=35); assert.ok(b.find(c=>c.id==='C03').readOnlyRoutes.length===7);
});
