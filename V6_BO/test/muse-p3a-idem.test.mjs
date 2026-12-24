// P3-A 子集 simple12 写幂等+回读专项。全内存 mock，零真实 POST。
import test from 'node:test';
import assert from 'node:assert/strict';
import { P3A_GROUPS, P3A_SIMPLE_CASES }
  from '../public/nova/muse-p3a-write-classify.mjs';
import { P3A_IDEM_IDS, verifyIdemReadback, runP3aIdem, runP3aIdemAll }
  from '../public/nova/muse-p3a-idem.mjs';

test('P3AIDEM-1 子集边界:恰 simple12 且与 medium/complex 互斥', async () => {
  assert.equal(P3A_IDEM_IDS.length, 12);
  assert.deepEqual([...P3A_IDEM_IDS].sort(), [...P3A_GROUPS.simple].sort());
  const rest = [...P3A_GROUPS.medium, ...P3A_GROUPS.complex];
  assert.ok(P3A_IDEM_IDS.every((id) => !rest.includes(id)));
  // 非 simple（lock/敏感/未知）不借本子集扩围，零调用
  for (const id of ['FD064', 'FD264', 'FD999']) {
    const r = await runP3aIdem(id, 'ok', { role: 'edit' });
    assert.equal(r.state, 'not-simple', id);
    assert.equal(r.calls.length, 0, id);
    assert.equal(r.applyCount, 0, id);
    assert.equal(r.countsAsReal, false, id);
  }
});

test('P3AIDEM-2 闭环:POST→GET回读绑定done/键头一致/只apply一次', async () => {
  for (const id of P3A_IDEM_IDS) {
    const r = await runP3aIdem(id, 'ok', { role: 'edit' });
    assert.equal(r.ok, true, id + JSON.stringify(r));
    assert.equal(r.state, 'done', id);
    assert.equal(r.applyCount, 1, id);
    assert.equal(r.calls.length, 2, id);
    assert.equal(r.calls[0].method, 'POST', id);
    assert.equal(r.calls[1].method, 'GET', id);
    assert.equal(r.calls[1].route, r.readRoute, id);
    assert.equal(r.keyConsistent, true, id);
    assert.equal(r.readbackBinding.ok, true, id);
    assert.equal(r.proof, 'isolated', id);
    assert.equal(r.countsAsReal, false, id);
  }
});

test('P3AIDEM-3 幂等:同键重放/断链重试/回读失败重试均只apply一次',
  async () => {
    for (const id of P3A_IDEM_IDS) {
      const replay = await runP3aIdem(id, 'replay', { role: 'edit' });
      assert.equal(replay.ok, true, id + ' replay ' + JSON.stringify(replay));
      assert.equal(replay.replayed, true, id);
      assert.equal(replay.applyCount, 1, id);
      const unk = await runP3aIdem(id, 'unknown-retry', { role: 'edit' });
      assert.equal(unk.firstState, 'error-unknown', id);
      assert.equal(unk.sameKey, true, id + ' 断链后须同键重试');
      assert.equal(unk.ok, true, id + ' unknown ' + JSON.stringify(unk));
      assert.equal(unk.applyCount, 1, id);
      const rb = await runP3aIdem(id, 'readback-retry', { role: 'edit' });
      assert.equal(rb.firstState, 'readback-failed', id);
      assert.equal(rb.sameKey, true, id);
      assert.equal(rb.ok, true, id + ' readback ' + JSON.stringify(rb));
      assert.equal(rb.applyCount, 1, id);
    }
  });

test('P3AIDEM-4 反例:冲突/并发/回读不一致/无回读不报done', async () => {
  for (const id of P3A_IDEM_IDS) {
    const conflict = await runP3aIdem(id, 'conflict', { role: 'edit' });
    assert.equal(conflict.state, 'conflict', id);
    assert.equal(conflict.ok, true, id + JSON.stringify(conflict));
    assert.equal(conflict.applyCount, 1, id);
    const dup = await runP3aIdem(id, 'duplicate', { role: 'edit' });
    assert.equal(dup.ok, true, id + ' dup ' + JSON.stringify(dup));
    assert.equal(dup.applyCount, 1, id);
    for (const s of ['mismatch', 'missing-readback']) {
      const r = await runP3aIdem(id, s, { role: 'edit' });
      assert.equal(r.ok, true, id + ' ' + s + ' 须非done ' + JSON.stringify(r));
      assert.notEqual(r.state, 'done', id + ' ' + s);
      assert.equal(r.applyCount, 1, id + ' ' + s);
    }
  }
});

test('P3AIDEM-5 门禁:view/disabled/bad-key 零调用零apply', async () => {
  for (const id of P3A_IDEM_IDS) {
    for (const s of ['view', 'disabled', 'bad-key']) {
      const g = await runP3aIdem(id, s, { role: 'edit' });
      assert.equal(g.ok, true, id + ' ' + s + JSON.stringify(g));
      assert.equal(g.calls.length, 0, id + ' ' + s + ' 须零调用');
      assert.equal(g.applyCount, 0, id + ' ' + s);
    }
  }
});

test('P3AIDEM-6 回读绑定复核:重复行/revision递增/runId漂移判失败', () => {
  const watch = P3A_SIMPLE_CASES.FD163;
  const dupWatch = structuredClone(watch.readback);
  dupWatch.items.push({ ...dupWatch.items[0] });
  assert.equal(verifyIdemReadback('FD163', watch.ack, dupWatch).ok, false);
  const recv = P3A_SIMPLE_CASES.FD129;
  const bumped = structuredClone(recv.readback);
  bumped.result.receiver.revision = 3; // 重放重复落库的痕迹
  assert.equal(verifyIdemReadback('FD129', recv.ack, bumped).ok, false);
  const hold = P3A_SIMPLE_CASES.FD113;
  const dupHold = structuredClone(hold.readback);
  dupHold.items.push({ ...dupHold.items[0] });
  assert.equal(verifyIdemReadback('FD113', hold.ack, dupHold).ok, false);
  const bt = P3A_SIMPLE_CASES.FN019;
  assert.equal(verifyIdemReadback('FN019', bt.ack, bt.mismatchReadback).ok,
    false);
  assert.equal(verifyIdemReadback('FD064', { ok: true }, { ok: true }).ok,
    false);
});

test('P3AIDEM-7 全12聚合隔离证据', async () => {
  const out = await runP3aIdemAll({ role: 'edit' });
  assert.equal(out.length, 12);
  assert.equal(new Set(out.map((r) => r.id)).size, 12);
  assert.ok(out.every((r) => r.ok && r.proof === 'isolated'
    && r.countsAsReal === false && r.replayApplyOnce
    && r.unknownRetrySameKey),
    JSON.stringify(out.filter((r) => !r.ok)));
});

// 红队 P3-A H4 永久回归：直调未知场景零调用零 apply 不假 done。
test('P3AIDEM-8 H4 直调未知场景unsupported零调用', async () => {
  for (const bogus of ['bogus', 'OK', ' ok', 'stale', ['ok'], null, 0]) {
    const r = await runP3aIdem('FD163', bogus, { role: 'edit' });
    assert.equal(r.state, 'unsupported-scenario', String(bogus));
    assert.equal(r.ok, false, String(bogus));
    assert.equal(r.calls.length, 0, String(bogus));
    assert.equal(r.applyCount, 0, String(bogus));
  }
});
