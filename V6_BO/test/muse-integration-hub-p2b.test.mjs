// P2-B134 守卫接共享派发回归：134 全覆盖、65 守卫判定、69 fail-closed 剩余。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const hub = await import('../public/nova/muse-integration-hub.mjs');
const g = await import('../public/nova/muse-p2b-permission-guard.mjs');

test('接线条数：134/134 入共享派发，守卫65，剩余69（中等61+复杂8）', () => {
  assert.deepEqual(hub.P2B_WIRING, { total: 134, guard: 65, medium: 61, complex: 8, blockedRemaining: 69, acceptance: 'not-formally-accepted' });
  assert.equal(hub.P2B_IDS.length, 134);
  assert.equal(hub.INTEGRATION_WIRED.p2bGuard, 65);
  assert.equal(hub.INTEGRATION_WIRED.p2bBlockedRemaining, 69);
  let guard = 0, blocked = 0;
  for (const id of hub.P2B_IDS) {
    const r = hub.dispatchIntegrated(id, { role: 'edit', executed: true });
    assert.equal(r.wired, true, id);
    assert.equal(r.authoritative, true, id);
    assert.equal(r.p2bClass, g.P2B_CLASSIFICATION[id], id);
    assert.equal(r.ok, false, id);
    assert.equal(r.acceptance, 'not-formally-accepted', id);
    assert.notEqual(r.state, 'executed', id);
    if (r.route === 'p2b-guard') guard++; else { assert.equal(r.route, 'p2b-guard-blocked', id); assert.equal(r.state, 'rejected', id); blocked++; }
  }
  assert.equal(guard, 65); assert.equal(blocked, 69);
});

test('原反例经共享派发拒绝，不落回 dispatch423 假通过', () => {
  const route = '/api/reference-strategy-stats';
  assert.equal(hub.dispatchIntegrated('RT052', { role: 'edit', route, method: 'DELETE' }).state, 'rejected');
  assert.equal(hub.dispatchIntegrated('RT052', { role: 'view', route, method: 'GET' }).state, 'partial');
  assert.equal(hub.dispatchIntegrated('RT025', { role: 'edit', route: '/api/state', method: 'GET' }).state, 'rejected');
  assert.equal(hub.dispatchIntegrated('C13', { role: 'view' }).state, 'rejected');
  assert.equal(hub.dispatchIntegrated('SYS30', { cpuPct: 9999, memMb: -1, diskMb: 0, uptimeMs: -5 }).state, 'rejected');
  const fd = hub.dispatchIntegrated('FD057', { role: 'view', token: 'SECRET-CANARY-123' });
  assert.equal(fd.state, 'rejected'); assert.ok(!JSON.stringify(fd).includes('SECRET-CANARY-123'));
});

test('中等/复杂剩余 fail-closed：自报 executed 也不放行，RT095 不擅自放开', () => {
  for (const id of ['RT073', 'C14', 'FN068', 'SYS11', 'STATE07', 'RT095', 'RT030', 'RT039']) {
    const r = hub.dispatchIntegrated(id, { role: 'edit', executed: true, state: 'executed' });
    assert.equal(r.state, 'rejected', id); assert.equal(r.route, 'p2b-guard-blocked', id);
  }
  assert.equal(hub.dispatchIntegrated('RT095', {}).p2bClass, 'complex');
  assert.equal(hub.dispatchIntegrated('RT073', {}).p2bClass, 'medium');
});

test('候选页权威接线：P2-B 时不并列 render423，且展示 P2-B 原因', () => {
  const html = readFileSync(new URL('../public/nova/muse-candidate.html', import.meta.url), 'utf8');
  assert.ok(html.includes('in423 && !integrated.authoritative ? render423'));
  assert.ok(html.includes("integrated.p2bClass?' · P2-B '"));
});
