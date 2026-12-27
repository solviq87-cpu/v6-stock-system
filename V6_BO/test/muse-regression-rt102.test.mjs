// 永久回归：RT102 越权泄漏 + 全部 RT 路由权限矩阵（红蓝对抗缺陷转回归）
import test from 'node:test';
import assert from 'node:assert/strict';
import { permissionFor, EDIT_ONLY_ROUTES, READ_ONLY_ROUTES } from '../public/nova/muse-wiring-permissions.mjs';
import { C329_BINDINGS, dispatchBinding } from '../public/nova/muse-wiring-runtime.mjs';
import { semanticSpecFor, semanticHandlerFor } from '../public/nova/muse-wiring-semantics.mjs';

test('RT102 readiness: view/unknown 拒绝, edit 放行, POST 全拒', () => {
  assert.equal(permissionFor('view', 'GET', '/api/system/readiness').allow, false);
  assert.equal(permissionFor('unknown', 'GET', '/api/system/readiness').allow, false);
  assert.equal(permissionFor('edit', 'GET', '/api/system/readiness').allow, true);
  for (const r of ['view', 'edit', 'unknown'])
    assert.equal(permissionFor(r, 'POST', '/api/system/readiness').allow, false);
  assert.ok(EDIT_ONLY_ROUTES.has('/api/system/readiness'));
  assert.ok(READ_ONLY_ROUTES.has('/api/system/readiness'));
});

test('RT102 dispatch: view rejected 不泄漏', () => {
  assert.equal(dispatchBinding('RT102', { role: 'view', method: 'GET' }).state, 'rejected');
});

test('全部 RT 路由矩阵审计无查看越权泄漏', () => {
  const leaks = [];
  for (const b of C329_BINDINGS) {
    const sp = semanticSpecFor(b);
    if (sp?.kind !== 'route') continue;
    const res = semanticHandlerFor(b)({ audit: true });
    for(const method of ['GET','POST'])assert.equal(permissionFor('view',method,sp.route).allow,false,b.id);
    if (['RT032','RT033'].includes(b.id)) {
      assert.equal(res.state,'rejected',b.id);
      assert.equal(permissionFor('edit','POST',sp.route).allow,false,b.id);
      assert.match(res.reason,/已取消/,b.id);
    } else if (res.state === 'rejected') leaks.push(`${b.id} ${sp.route}: ${res.reason}`);
  }
  assert.deepEqual(leaks, []);
});

test('EDIT_ONLY 全部路由 view 拒绝 edit 放行', () => {
  for (const route of EDIT_ONLY_ROUTES) {
    assert.equal(permissionFor('view', 'GET', route).allow, false, route);
    if (READ_ONLY_ROUTES.has(route))
      assert.equal(permissionFor('edit', 'GET', route).allow, true, route);
  }
});
