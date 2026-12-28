import { retiredOwnerItem } from '../public/nova/muse-wiring-permissions.mjs';
// P3-A 剩余 77 条可自主项隔离闭环专项（2026-12-19）。全 mock，零真实调用。
import test from 'node:test';
import assert from 'node:assert/strict';
import { P3A77_GROUPS, P3A77_IDS, p3a77Reconcile, runLockDryRun,
  runQueryIsolated, runPoolResponse, validatePoolPayload, runSensitiveGate,
  runP3a77Isolated } from '../public/nova/muse-p3a-write-closeout.mjs';

test('P3A77-1 四档互斥合计77且与medium+complex对账', () => {
  assert.deepEqual(Object.values(P3A77_GROUPS).map((g) => g.length),
    [4, 15, 35, 23]);
  assert.equal(new Set(P3A77_IDS).size, 77);
  assert.deepEqual(p3a77Reconcile(),
    { total: 77, unique: 77, matchesRest: true, overlapsSimple: false });
});

test('P3A77-2 本人设备2项隔离干跑done且失败终态不报成功', async () => {
  for (const id of P3A77_GROUPS.lockDryRun.filter(id=>!retiredOwnerItem(id))) {
    const r = await runLockDryRun(id, 'ok', { role: 'edit' });
    assert.equal(r.ok, true, id + JSON.stringify(r));
    assert.equal(r.state, 'done', id);
    assert.equal(r.calls, 2, id);
    assert.equal(r.countsAsReal, false, id);
    const view = await runLockDryRun(id, 'view', { role: 'edit' });
    assert.equal(view.ok, false, id); assert.equal(view.calls, 0, id);
    const dis = await runLockDryRun(id, 'disabled', { role: 'edit' });
    assert.equal(dis.state, 'disabled', id); assert.equal(dis.calls, 0, id);
    const unk = await runLockDryRun(id, 'unknown', { role: 'edit' });
    assert.equal(unk.state, 'error-unknown', id); assert.equal(unk.ok, false, id);
    if (id === 'FD086') {
      const col = await runLockDryRun(id, 'collision', { role: 'edit' });
      assert.equal(col.ok, false, id + ' collision须不报成功');
      assert.notEqual(col.state, 'done', id);
    }
    const mis = await runLockDryRun(id, 'mismatch', { role: 'edit' });
    assert.equal(mis.ok, false, id); assert.notEqual(mis.state, 'done', id);
  }
});

test('P3A77-3 当前查询9项只读隔离ok/view零调用/不一致不报ok', async () => {
  for (const id of P3A77_GROUPS.queryRead.filter(id=>!retiredOwnerItem(id))) {
    const r = await runQueryIsolated(id, { role: 'edit' });
    assert.equal(r.ok, true, id + JSON.stringify(r));
    assert.equal(r.state, 'isolated-query-ok', id);
    assert.equal(r.calls, 1, id);
    const view = await runQueryIsolated(id, { role: 'view' });
    assert.equal(view.ok, false, id); assert.equal(view.calls, 0, id);
    const bad = await runQueryIsolated(id, { role: 'edit', resp: { ok: true } });
    assert.equal(bad.ok, false, id);
    assert.notEqual(bad.state, 'isolated-query-ok', id);
  }
});

test('P3A77-4 pool35响应校验ok但写仍pending-backend', () => {
  for (const id of P3A77_GROUPS.poolResponse) {
    const r = runPoolResponse(id, undefined, undefined, { role: 'edit' });
    assert.equal(r.ok, true, id + JSON.stringify(r));
    assert.equal(r.writeState, 'pending-backend', id);
    assert.equal(r.calls, 0, id);
  }
});

test('P3A77-5 pool反例:quote三态/count/locked旧日/空池不冒充', () => {
  const okP = { ok: true, count: 1, boardFallback: false, note: '',
    marketFrozen: false, freezeUnavailable: false, snapshotRetained: false,
    snapshotDay: '20261219', ran: true, judged: true,
    items: [{ code: '600000', currentCardObservation: { quote: { price: 10 } } }] };
  assert.equal(validatePoolPayload(okP, '20261219').state, 'response-ok');
  const nullQ = structuredClone(okP);
  nullQ.items[0].currentCardObservation.quote = null;
  assert.equal(validatePoolPayload(nullQ, '20261219').state, 'response-ok');
  const missQ = structuredClone(okP);
  delete missQ.items[0].currentCardObservation.quote;
  assert.equal(validatePoolPayload(missQ, '20261219').state, 'invalid');
  const badCount = { ...structuredClone(okP), count: 99 };
  assert.equal(validatePoolPayload(badCount, '20261219').state, 'invalid');
  const locked = { ...structuredClone(okP), locked: true, items: [], count: 0,
    snapshotDay: '20261218', snapshotRetained: true };
  const lv = validatePoolPayload(locked, '20261219');
  assert.equal(lv.state, 'degraded');
  assert.ok(lv.issues.includes('locked') && lv.issues.includes('stale'));
  const empty = { ...structuredClone(okP), items: [], count: 0, ran: false };
  assert.equal(validatePoolPayload(empty, '20261219').state, 'not-run');
  const zero = { ...structuredClone(okP), items: [], count: 0 };
  assert.equal(validatePoolPayload(zero, '20261219').state, 'zeroHit');
  const fb = { ...structuredClone(okP), boardFallback: true };
  assert.equal(validatePoolPayload(fb, '20261219').state, 'degraded');
});

test('P3A77-6 sensitive23 fail-closed零调用', async () => {
  for (const id of P3A77_GROUPS.sensitiveGate) {
    const r = await runSensitiveGate(id, { role: 'edit' });
    assert.equal(r.ok, true, id + JSON.stringify(r));
    assert.equal(r.state, 'pending-backend-contract', id);
    assert.equal(r.calls, 0, id);
  }
});

test('P3A77-7 全77聚合隔离证据', async () => {
  const out = await runP3a77Isolated({ role: 'edit' });
  assert.equal(out.length, 77);
  assert.equal(out.filter(r=>r.ok).length,69);
  assert.equal(out.filter(r=>r.state==='retired').length,8);
  assert.ok(out.every(r=>retiredOwnerItem(r.id)?r.state==='retired'&&!r.ok:r.ok));
  assert.ok(out.every((r) => r.proof === 'isolated'
    && r.countsAsReal === false), JSON.stringify(out.filter((r) => !r.ok)));
});

// 红队 P3-A H4 永久回归：直调未知场景零调用不假 done。
test('P3A77-8 H4 runLockDryRun未知场景unsupported零调用', async () => {
  for (const id of P3A77_GROUPS.lockDryRun.filter(id=>!retiredOwnerItem(id)))
    for (const bogus of ['bogus', 'OK', ' ok', 'replay', ['ok'], null, 0,
        Object.create(null), Symbol('x')]) {
      const r = await runLockDryRun(id, bogus, { role: 'edit' });
      assert.equal(r.state, 'unsupported-scenario',
        id + ' ' + String(typeof bogus));
      assert.equal(r.ok, false, id);
      assert.equal(r.calls, 0, id);
    }
});
