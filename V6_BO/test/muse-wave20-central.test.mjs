import test from 'node:test';
import assert from 'node:assert/strict';
import { createLiveEntryMount } from '../public/nova/muse-live-entry.mjs';
import { permissionFor } from '../public/nova/muse-wiring-permissions.mjs';

test('wave20 dispatchLive ok 不假绿：空载荷未判定 ok=false 且带 shape', () => {
  const m = createLiveEntryMount({ getSessionRole: () => 'view' });
  for (const id of ['80.i', '15.a', '18.a']) {
    const r = m.dispatchLive(id, { manualText: '{}' });
    assert.equal(r.ok, false, id);
    assert.equal(r.shape.green, false, id);
    assert.equal(r.acceptance, 'not-formally-accepted');
  }
});

test('wave20 risk-center 权限：edit 可读 view 拒绝', () => {
  assert.equal(permissionFor('edit', 'GET', '/api/research/risk-center').allowed, true);
  assert.equal(permissionFor('view', 'GET', '/api/research/risk-center').allowed, false);
  assert.equal(permissionFor('unknown', 'GET', '/api/research/risk-center').allowed, false);
});
