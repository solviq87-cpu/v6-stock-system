// P3-A77 隔离写闭环/回读/幂等专项。全内存 mock，零真实 POST。
import test from 'node:test';
import assert from 'node:assert/strict';
import { P3A77_GROUPS } from '../public/nova/muse-p3a-write-closeout.mjs';
import { createIsolatedIdempotentStore, payloadFingerprint,
  runLockWriteLoop, verifyLockReadback, runQueryRepeatLoop,
  runPoolContractLoop, runSensitiveRetryLoop, runP3a77WriteLoop }
  from '../public/nova/muse-p3a77-write-loop.mjs';

test('P3A77L-1 幂等仓:同键重放不重复apply/异载荷冲突/指纹键序无关', () => {
  let applied = 0;
  const store = createIsolatedIdempotentStore(() => {
    applied++;
    return { ack: { ok: true, n: applied },
      readback: { ok: true, n: applied }, readRoute: '/r' };
  });
  const a = store.post('/w', { x: 1, y: 2 }, 'key-00000001');
  const b = store.post('/w', { y: 2, x: 1 }, 'key-00000001');
  assert.equal(a.n, 1);
  assert.equal(b.n, 1);
  assert.equal(b.replayed, true);
  assert.equal(store.stats.applyCount, 1);
  const c = store.post('/w', { x: 9 }, 'key-00000001');
  assert.equal(c.state, 'conflict');
  assert.equal(store.stats.applyCount, 1);
  assert.equal(store.post('/w', {}, 'bad key').state, 'invalid');
  assert.equal(store.get('/never'), null);
  assert.equal(payloadFingerprint('/w', { a: 1, idempotencyKey: 'k1' }),
    payloadFingerprint('/w', { a: 1, idempotencyKey: 'k2' }));
  assert.notEqual(payloadFingerprint('/w', { a: '1' }),
    payloadFingerprint('/w', { a: 1 }));
});

test('P3A77L-2 lock4闭环:POST→GET回读绑定done/键头一致', async () => {
  for (const id of P3A77_GROUPS.lockDryRun) {
    const r = await runLockWriteLoop(id, 'ok');
    assert.equal(r.ok, true, id + JSON.stringify(r));
    assert.equal(r.state, 'done', id);
    assert.equal(r.applyCount, 1, id);
    assert.equal(r.calls.length, 2, id);
    assert.equal(r.calls[0].method, 'POST', id);
    assert.equal(r.calls[1].method, 'GET', id);
    assert.equal(r.calls[1].route, r.readRoute, id);
    assert.equal(r.keyConsistent, true, id);
    assert.equal(r.readbackBinding.ok, true, id);
    assert.equal(r.countsAsReal, false, id);
  }
});

test('P3A77L-3 lock4幂等:重放/断链同键重试/回读失败重试均只apply一次',
  async () => {
    for (const id of P3A77_GROUPS.lockDryRun) {
      const replay = await runLockWriteLoop(id, 'replay');
      assert.equal(replay.ok, true, id + ' replay ' + JSON.stringify(replay));
      assert.equal(replay.replayed, true, id);
      const unk = await runLockWriteLoop(id, 'unknown-retry');
      assert.equal(unk.firstState, 'error-unknown', id);
      assert.equal(unk.sameKey, true, id + ' 断链后须同键重试');
      assert.equal(unk.ok, true, id + ' unknown ' + JSON.stringify(unk));
      assert.equal(unk.applyCount, 1, id);
      const rb = await runLockWriteLoop(id, 'readback-retry');
      assert.equal(rb.firstState, 'readback-failed', id);
      assert.equal(rb.sameKey, true, id);
      assert.equal(rb.ok, true, id + ' readback ' + JSON.stringify(rb));
      assert.equal(rb.applyCount, 1, id);
    }
  });

test('P3A77L-4 lock4反例:冲突/并发/回读不一致不报done,门禁零调用',
  async () => {
    for (const id of P3A77_GROUPS.lockDryRun) {
      const conflict = await runLockWriteLoop(id, 'conflict');
      assert.equal(conflict.state, 'conflict', id);
      assert.equal(conflict.ok, true, id + JSON.stringify(conflict));
      assert.equal(conflict.applyCount, 1, id);
      const dup = await runLockWriteLoop(id, 'duplicate');
      assert.equal(dup.ok, true, id + ' dup ' + JSON.stringify(dup));
      assert.equal(dup.applyCount, 1, id);
      const mis = await runLockWriteLoop(id, 'mismatch');
      assert.equal(mis.ok, true, id + ' mismatch须非done ' + JSON.stringify(mis));
      assert.notEqual(mis.state, 'done', id);
      for (const s of ['view', 'disabled', 'bad-key']) {
        const g = await runLockWriteLoop(id, s);
        assert.equal(g.ok, true, id + ' ' + s);
        assert.equal(g.calls.length, 0, id + ' ' + s + ' 须零调用');
        assert.equal(g.applyCount, 0, id + ' ' + s);
      }
    }
  });

test('P3A77L-5 回读绑定复核:目标残留/剩余数不符判失败', () => {
  assert.equal(verifyLockReadback('FD086', { id: 'd1' },
    { ok: true, id: 'd1', removed: true },
    { ok: true, items: [{ id: 'd1' }] }).ok, false);
  assert.equal(verifyLockReadback('FD085', { action: 'prune' },
    { ok: true, prunedIds: ['d0'], prunedCount: 1, remainingCount: 5 },
    { ok: true, items: [{ id: 'd1' }] }).ok, false);
  assert.equal(verifyLockReadback('FD064', { req: 'r1', allow: true },
    { ok: true, req: 'r2', allow: true },
    { ok: true, list: [] }).ok, false);
});

test('P3A77L-6 query15重复一致/正文绑定/漂移被发现/永不写done', async () => {
  for (const id of P3A77_GROUPS.queryRead) {
    const r = await runQueryRepeatLoop(id);
    assert.equal(r.ok, true, id + JSON.stringify(r));
    assert.equal(r.state, 'isolated-query-ok', id);
    assert.equal(r.calls, 2, id);
    assert.equal(r.bodyBound, true, id);
  }
});

test('P3A77L-7 pool35隔离契约:重放回读ok/冲突/旧日降级/无回读不冒充', () => {
  for (const id of P3A77_GROUPS.poolResponse) {
    const r = runPoolContractLoop(id);
    assert.equal(r.ok, true, id + JSON.stringify(r));
    assert.equal(r.state, 'response-ok', id);
    assert.equal(r.applyCount, 1, id);
    assert.equal(r.writeState, 'pending-backend-contract', id);
    assert.equal(runPoolContractLoop(id, 'conflict').state, 'conflict', id);
    assert.equal(runPoolContractLoop(id, 'stale').state, 'degraded', id);
    const miss = runPoolContractLoop(id, 'missing-readback');
    assert.equal(miss.state, 'readback-missing', id);
    assert.equal(miss.ok, true, id);
  }
});

test('P3A77L-8 sensitive23带幂等键重试仍零调用', async () => {
  for (const id of P3A77_GROUPS.sensitiveGate) {
    const r = await runSensitiveRetryLoop(id);
    assert.equal(r.ok, true, id + JSON.stringify(r));
    assert.equal(r.calls, 0, id);
    assert.deepEqual(r.states, ['invalid', 'invalid', 'invalid'], id);
  }
});

test('P3A77L-9 全77聚合隔离证据', async () => {
  const out = await runP3a77WriteLoop();
  assert.equal(out.length, 77);
  assert.equal(new Set(out.map((r) => r.id)).size, 77);
  assert.ok(out.every((r) => r.ok && r.proof === 'isolated'
    && r.countsAsReal === false),
    JSON.stringify(out.filter((r) => !r.ok)));
});
