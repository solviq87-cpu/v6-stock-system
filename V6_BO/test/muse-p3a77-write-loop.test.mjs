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
  const a = store.post('/w', { x: 1, y: 2 }, 'key-00000001', 'u1');
  const b = store.post('/w', { y: 2, x: 1 }, 'key-00000001', 'u1');
  assert.equal(a.n, 1);
  assert.equal(b.n, 1);
  assert.equal(b.replayed, true);
  assert.equal(store.stats.applyCount, 1);
  const c = store.post('/w', { x: 9 }, 'key-00000001', 'u1');
  assert.equal(c.state, 'conflict');
  assert.equal(store.stats.applyCount, 1);
  assert.equal(store.post('/w', {}, 'bad key', 'u1').state, 'invalid');
  assert.equal(store.get('/never', 'key-00000001', 'u1'), null);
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

// 红队 P3-A H4/H5/H6 永久回归（原反例复跑，零真实 POST）。
test('P3A77L-10 H4 直调未知场景零调用不假ok', async () => {
  for (const bogus of ['bogus', 'OK', ' ok', 'missing-readback',
      ['ok'], null, 0]) {
    const r = await runLockWriteLoop('FD086', bogus);
    assert.equal(r.state, 'unsupported-scenario', String(bogus));
    assert.equal(r.ok, false, String(bogus));
    assert.equal(r.calls.length, 0, String(bogus));
    assert.equal(r.applyCount, 0, String(bogus));
  }
  for (const bogus of ['bogus', 'replay', 'OK', null]) {
    const r = runPoolContractLoop('FD187', bogus);
    assert.equal(r.state, 'unsupported-scenario', String(bogus));
    assert.equal(r.ok, false, String(bogus));
    assert.equal(r.applyCount, 0, String(bogus));
    assert.equal(r.replayCount, 0, String(bogus));
  }
  for (const bad of [0, -1, NaN, Infinity, 2.5, '3', null, 11]) {
    const r = await runSensitiveRetryLoop('FD264', bad);
    assert.equal(r.state, 'unsupported-scenario', String(bad));
    assert.equal(r.ok, false, String(bad) + ' 不得真空通过');
    assert.equal(r.calls, 0, String(bad));
    assert.deepEqual(r.states, [], String(bad));
  }
});

test('P3A77L-11 H5 仓actor作用域+回读按key绑定不串项', () => {
  let n = 0;
  const store = createIsolatedIdempotentStore((route, body) => {
    n++;
    return { ack: { ok: true, n, who: body.who },
      readback: { ok: true, n, who: body.who }, readRoute: '/back' };
  });
  const a = store.post('/w', { who: 'A' }, 'key-00000001', 'actorA');
  // 异 actor 同键同载荷：各自 apply，不拿 A 的 ack 重放
  const b = store.post('/w', { who: 'A' }, 'key-00000001', 'actorB');
  assert.equal(a.n, 1); assert.equal(b.n, 2);
  assert.notEqual(b.replayed, true);
  // B 同回读路由再落一笔后，A 重放 ack 与 A 回读仍同源
  store.post('/w', { who: 'B' }, 'key-00000002', 'actorB');
  const replayA = store.post('/w', { who: 'A' }, 'key-00000001', 'actorA');
  assert.equal(replayA.n, 1); assert.equal(replayA.replayed, true);
  assert.equal(store.get('/back', 'key-00000001', 'actorA').n, 1);
  assert.equal(store.get('/back', 'key-00000002', 'actorB').who, 'B');
  // 串 actor/串键/串路由/无绑定回读一律 null
  assert.equal(store.get('/back', 'key-00000001', 'actorC'), null);
  assert.equal(store.get('/back', 'key-99999999', 'actorA'), null);
  assert.equal(store.get('/other', 'key-00000001', 'actorA'), null);
  assert.equal(store.get('/back'), null);
  // 同 actor 同键跨路由仍 conflict；actor 缺失 invalid 零 apply
  assert.equal(store.post('/w2', { who: 'A' }, 'key-00000001', 'actorA')
    .state, 'conflict');
  const before = store.stats.applyCount;
  assert.equal(store.post('/w', { who: 'X' }, 'key-00000003').state,
    'invalid');
  assert.equal(store.post('/w', { who: 'X' }, 'key-00000003', '  ').state,
    'invalid');
  assert.equal(store.stats.applyCount, before);
  // FD064 ack 不得验 FD065（ack 绑定编号）
  const ack64 = { ok: true, caseId: 'FD064', req: 'r1', allow: true };
  const back = { ok: true, list: [] };
  assert.equal(verifyLockReadback('FD064', { req: 'r1', allow: true },
    ack64, back).ok, true);
  assert.equal(verifyLockReadback('FD065', { req: 'r1', allow: true },
    ack64, back).ok, false);
});

test('P3A77L-12 H6 指纹类型canon防碰撞+异常fail-closed', () => {
  const pairs = [
    [{ qty: NaN }, { qty: null }], [{ qty: Infinity }, { qty: null }],
    [{ qty: -Infinity }, { qty: Infinity }],
    [{ qty: undefined }, {}], [{ qty: -0 }, { qty: 0 }],
    [{ a: { idempotencyKey: 'x' } }, { a: { idempotencyKey: 'y' } }],
    [{ d: new Date(0) }, { d: {} }],
    [{ d: new Date(0) }, { d: new Date(1) }],
    [{ m: new Map([['a', 1]]) }, { m: {} }],
    [{ qty: 1n }, { qty: 1 }], [{ qty: '1' }, { qty: 1 }],
  ];
  for (const [x, y] of pairs)
    assert.notEqual(payloadFingerprint('/w', x),
      payloadFingerprint('/w', y), JSON.stringify(Object.keys(x)));
  // 顶层幂等键仍不入指纹、键序无关
  assert.equal(payloadFingerprint('/w', { a: 1, idempotencyKey: 'k1' }),
    payloadFingerprint('/w', { idempotencyKey: 'k2', a: 1 }));
  // 同键异载荷（原碰撞对）仓层 conflict 不判重放
  const store = createIsolatedIdempotentStore(() => ({
    ack: { ok: true }, readback: { ok: true }, readRoute: '/back' }));
  assert.equal(store.post('/w', { qty: NaN }, 'key-00000001', 'u1').ok, true);
  assert.equal(store.post('/w', { qty: null }, 'key-00000001', 'u1').state,
    'conflict');
  assert.equal(store.post('/w', { qty: NaN }, 'key-00000001', 'u1')
    .replayed, true);
  assert.equal(store.stats.applyCount, 1);
  // BigInt/循环：原抛 TypeError/RangeError，现指纹可区分、不崩溃；
  // 同键异载荷 conflict，同载荷重放不重复 apply
  const cyc = {}; cyc.self = cyc;
  assert.equal(store.post('/w', { qty: 1n }, 'key-00000011', 'u1').ok, true);
  assert.equal(store.post('/w', { qty: 1 }, 'key-00000011', 'u1').state,
    'conflict');
  assert.equal(store.post('/w', cyc, 'key-00000012', 'u1').ok, true);
  assert.equal(store.post('/w', {}, 'key-00000012', 'u1').state, 'conflict');
  // 超深（指纹预算）/不可克隆：异常转 invalid，不消耗键、不 apply
  let deep = {}; let cur = deep;
  for (let i = 0; i < 200; i++) { cur.next = {}; cur = cur.next; }
  for (const [i, body] of [[3, deep], [4, { f: () => 1 }]]) {
    const key = `key-0000001${i}`;
    const r = store.post('/w', body, key, 'u1');
    assert.equal(r.state, 'invalid', 'case ' + i);
    assert.equal(r.ok, false, 'case ' + i);
    assert.equal(store.post('/w', { qty: 1 }, key, 'u1').ok, true,
      'case ' + i + ' 键未被消耗');
  }
});
