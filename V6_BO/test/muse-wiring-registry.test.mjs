import test from 'node:test';
import assert from 'node:assert/strict';
import { registry, CARD_REGISTRY, FIELD_BINDINGS } from '../public/nova/muse-wiring-registry.mjs';
import { formatField } from '../public/nova/muse-wiring-batch1.mjs';

test('40卡/105路由/268字段完整提取', () => {
  const s = registry.stats();
  assert.equal(CARD_REGISTRY.length, 40);
  assert.equal(FIELD_BINDINGS.length, 268);
  assert.equal(s.routes, 105);
  assert.equal(s.local + s.confirmed + s.partial + s.pending, 40);
  assert.equal(registry.bindingStatus('C36'), 'local');
});

test('按关键词/优先级/路由/状态筛选', () => {
  assert.ok(registry.searchCards({ keyword: '雷达' }).some(c => c.id === 'C38'));
  assert.equal(registry.searchCards({ priority: 'P0' }).length, 18);
  assert.ok(registry.cardsForRoute('/api/state').length >= 3);
  assert.ok(registry.searchCards({ route: '/api/state' }).every(c => c.routes.some(r => r.path === '/api/state')));
  assert.ok(registry.searchCards({ status: 'pending' }).every(c => registry.bindingStatus(c) === 'pending'));
});

test('字段绑定只取已确认契约，pending不虚构', () => {
  const vm = registry.buildCardViewModel('C12', { '/api/diag': { ok: true } }, v => formatField(v));
  const diag = vm.routes.find(r => r.path === '/api/diag');
  assert.equal(diag.status, 'confirmed');
  assert.equal(diag.fields.find(f => f.field === 'ok').displayValue, 'true');
  const c38 = registry.buildCardViewModel('C38', {}, v => formatField(v));
  assert.ok(c38.routes.some(r => r.status === 'pending' && r.label === '待后台确认' && r.fields.length === 0));
});

test('缺失字段显—不填零，真实零保留', () => {
  const vm = registry.buildCardViewModel('C12', { '/api/diag': { ok: false } }, v => formatField(v));
  const f = vm.routes[0].fields.find(x => x.field === 'ok');
  assert.equal(f.missing, false);
  const empty = registry.buildCardViewModel('C12', {}, v => formatField(v));
  assert.ok(empty.routes[0].fields.every(x => x.displayValue === '—'));
});

test('保留原编号索引，旧审批和查看字段不能从旧回包变成可用卡片', () => {
  const payload = {
    '/api/lock/pending-list': {ok:true,items:[{id:'retired-approval'}]},
    '/api/lock/devices': {ok:true,viewIdleHours:72,items:[{role:'edit',idleLeftHours:48}]},
    '/api/lock/status': {ok:true,hasViewPassword:true}
  };
  for (const card of registry.cards) {
    const view=registry.buildCardViewModel(card,payload);
    for (const route of view.routes) {
      assert.ok(!route.path.startsWith('/api/lock/pending-'));
      assert.ok(!route.fields.some(field => ['viewIdleHours','items[].idleLeftHours','hasViewPassword'].includes(field.field)));
    }
  }
  assert.equal(registry.stats().routes,105);
  assert.equal(registry.stats().fields,268);
});
