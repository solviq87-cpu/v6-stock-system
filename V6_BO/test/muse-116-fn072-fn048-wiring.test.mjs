// 116攻坚 FN072/FN048：白名单 edit-only + 页面 edit 取数接线
// + /api/state authenticated 前端消费 + 服务端承接材料。
// 隔离验证不销账：真实登录回包仍待本人/主工程。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { permissionFor }
  from '../public/nova/muse-wiring-permissions.mjs';
import { extractFN072, extractFN048 }
  from '../public/nova/muse-p1a-closeout.mjs';
import { createAuthRouteHandlers, stateAuthFields }
  from '../server/muse-server-auth-routes.mjs';

const live = readFileSync(new URL(
  '../public/nova/muse-live.html', import.meta.url), 'utf8');

test('白名单建议登记：两路由 edit 放行 view/unknown 拒绝', () => {
  for (const route of ['/api/lock/pending-status', '/api/devices']) {
    assert.equal(permissionFor('edit', 'GET', route).allow, true, route);
    assert.equal(permissionFor('view', 'GET', route).allow, false, route);
    assert.equal(permissionFor('unknown', 'GET', route).allow, false, route);
    assert.equal(permissionFor('edit', 'POST', route).allow, false, route);
  }
});

test('页面接线：edit 新鲜取数喂 fetched，view 不发，身份清残留', () => {
  assert.match(live, /async function loadAuthRoutes\(\)/);
  assert.match(live, /if \(sessionRole !== 'edit'\) return;/);
  assert.match(live,
    /\['\/api\/lock\/pending-status', '\/api\/devices'\]/);
  assert.match(live, /await loadPools\(\); await loadAuthRoutes\(\);/);
  assert.match(live, /Object\.entries\(authPayloadAll/);
  assert.match(live, /authPayloadAll = \{\}; \/\/ 身份变化/);
});

test('authenticated 只认 /api/state 严格布尔，不由 role 推断', () => {
  assert.match(live,
    /sessionAuthenticated = typeof data\?\.authenticated === 'boolean'/);
  assert.match(live,
    /getSessionAuthenticated: \(\) => sessionAuthenticated,/);
  assert.doesNotMatch(live,
    /getSessionAuthenticated: \(\) => sessionRole === 'edit'/);
});

test('服务端承接：形状对齐提取器，敏感字段不透传', async () => {
  const h = createAuthRouteHandlers({
    loadPending: async () => ({ pendingCount: 1,
      oldestPendingAt: '2026-12-19T10:00:00.000Z', secret: 'x' }),
    loadOnlineDevices: async () => ([
      { id: 'd1', role: 'edit', ts: 1766100000000, token: 'x' },
      { id: 'd2', role: 'view', online: false },
    ]),
    now: () => Date.parse('2026-12-19T11:00:00.000Z'),
  });
  const edit = { session: { role: 'edit', sub: 'acct-1' } };
  const p = await h['/api/lock/pending-status'](edit);
  assert.equal(extractFN072(p).state, 'ready');
  assert.equal('secret' in p, false);
  const d = await h['/api/devices'](edit);
  assert.equal(d.count, 1);
  assert.equal(extractFN048(d).state, 'ready');
  assert.equal(JSON.stringify(d).includes('token'), false);
  await assert.rejects(
    h['/api/devices']({ session: { role: 'view' } }), /edit/);
  await assert.rejects(createAuthRouteHandlers({})
    ['/api/lock/pending-status'](edit), /未注入/);
});

test('stateAuthFields：会话真源派生，无会话如实 false/null', () => {
  assert.deepEqual(stateAuthFields({ role: 'view', sub: 'a1' }),
    { authenticated: true, sessionRole: 'view', accountId: 'a1' });
  assert.deepEqual(stateAuthFields(null),
    { authenticated: false, sessionRole: null, accountId: null });
  assert.deepEqual(stateAuthFields({ role: 'admin', sub: 'a1' }),
    { authenticated: false, sessionRole: null, accountId: null });
});
