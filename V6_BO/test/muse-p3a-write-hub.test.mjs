// 中央集成5：P3-A 写链89（simple12 idem + 77 write-loop）接汇总层回归。
// 原反例经 hub dispatchP3aWriteIsolated/runP3aWriteSummary 复跑，不只直调
// 子模块；同步 dispatchIntegrated 只贴标不执行写。全内存 mock，
// 零真实 POST，封顶 partial、签收新增 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchIntegrated, dispatchP3aWriteIsolated,
  runP3aWriteSummary, p3aWriteTier, P3A_WRITE_IDS, P3A_WRITE_WIRING,
  INTEGRATION_WIRED } from '../public/nova/muse-integration-hub.mjs';
import { P3A_GROUPS } from '../public/nova/muse-p3a-write-classify.mjs';

test('P3AHUB-1 计数对账:89=12+4+15+35+23 与 classify 三档零重叠', () => {
  assert.equal(P3A_WRITE_IDS.length, 89);
  assert.equal(new Set(P3A_WRITE_IDS).size, 89);
  assert.deepEqual({ ...P3A_WRITE_WIRING }, { total: 89, simple: 12,
    lockDryRun: 4, queryRead: 15, poolResponse: 35, sensitiveGate: 23,
    proof: 'isolated', countsAsReal: false, realPost: false,
    acceptance: 'not-formally-accepted', signoffDelta: 0 });
  assert.equal(INTEGRATION_WIRED.p3aWrite, 89);
  assert.equal(INTEGRATION_WIRED.p3aIdem, 12);
  assert.equal(INTEGRATION_WIRED.p3a77, 77);
  const classified = [...P3A_GROUPS.simple, ...P3A_GROUPS.medium,
    ...P3A_GROUPS.complex];
  assert.deepEqual([...P3A_WRITE_IDS].sort(), [...classified].sort());
  assert.equal(p3aWriteTier(' fd163 '), 'simple');
  assert.equal(p3aWriteTier('FD064'), 'lockDryRun');
  assert.equal(p3aWriteTier('FN055'), 'queryRead');
  assert.equal(p3aWriteTier('FD187'), 'poolResponse');
  assert.equal(p3aWriteTier('FD264'), 'sensitiveGate');
  assert.equal(p3aWriteTier('FD999'), null);
});

test('P3AHUB-2 同步派发89全贴标不执行:ok:false/隔离/不计真实', () => {
  for (const id of P3A_WRITE_IDS) {
    const r = dispatchIntegrated(id, {});
    assert.equal(r.wired, true, id);
    assert.equal(r.route, 'p3a-write-isolated', id);
    assert.equal(r.state, 'classified', id);
    assert.equal(r.ok, false, id + ' 同步贴标不得冒充写成功');
    assert.equal(r.proof, 'isolated', id);
    assert.equal(r.countsAsReal, false, id);
    assert.equal(r.realPost, false, id);
    assert.equal(r.acceptance, 'not-formally-accepted', id);
    assert.equal(r.writeTier, p3aWriteTier(id), id);
  }
  // 串项/非 edit fail-closed，不贴 classified
  assert.equal(dispatchIntegrated('FD187', { id: 'FD999' }).state,
    'rejected');
  assert.equal(dispatchIntegrated('FD163', { role: 'view' }).state,
    'rejected');
  assert.equal(dispatchIntegrated('FD163', { role: 'unknown' }).state,
    'rejected');
  assert.equal(dispatchIntegrated('FD163', { id: 'fd163', role: 'edit' })
    .state, 'classified');
  // rejected 载荷仍被判定真源先挡
  assert.equal(dispatchIntegrated('FD163', { ok: false }).state,
    'rejected');
});

test('P3AHUB-3 异步隔离派发:五档原反例经 hub 复跑', async () => {
  const simple = await dispatchP3aWriteIsolated('fd163', 'replay');
  assert.equal(simple.ok, true);
  assert.equal(simple.state, 'done');
  assert.equal(simple.applyCount, 1);
  assert.equal(simple.replayed, true);
  const lock = await dispatchP3aWriteIsolated('FD086', 'unknown-retry');
  assert.equal(lock.ok, true);
  assert.equal(lock.sameKey, true);
  assert.equal(lock.applyCount, 1);
  const query = await dispatchP3aWriteIsolated('FN055');
  assert.equal(query.state, 'isolated-query-ok');
  assert.notEqual(query.state, 'done');
  const pool = await dispatchP3aWriteIsolated('FD187', 'conflict');
  assert.equal(pool.state, 'conflict');
  assert.equal(pool.writeState, 'pending-backend-contract');
  const sensitive = await dispatchP3aWriteIsolated('FD264');
  assert.equal(sensitive.state, 'pending-backend-contract');
  assert.equal(sensitive.calls, 0);
  for (const r of [simple, lock, query, pool, sensitive]) {
    assert.equal(r.route, 'p3a-write-isolated');
    assert.equal(r.countsAsReal, false);
    assert.equal(r.realPost, false);
    assert.equal(r.acceptance, 'not-formally-accepted');
  }
  // 不支持场景/未知编号零调用不假通过
  const bad = await dispatchP3aWriteIsolated('FN055', 'conflict');
  assert.equal(bad.state, 'unsupported-scenario');
  assert.equal(bad.ok, false);
  const unknown = await dispatchP3aWriteIsolated('FD999');
  assert.equal(unknown.state, 'undecided');
  assert.equal(unknown.wired, false);
});

test('P3AHUB-4 汇总层89:done16/query15/待契约58 分开报不混签收',
  async () => {
    const s = await runP3aWriteSummary();
    assert.equal(s.total, 89);
    assert.equal(s.unique, 89);
    assert.equal(s.okCount, 89, JSON.stringify(
      s.results.filter((r) => r.ok !== true)));
    assert.equal(s.doneCount, 16); // simple12 + lock4 隔离闭环
    assert.equal(s.queryOkCount, 15);
    assert.equal(s.pendingBackendCount, 58); // pool35 + sensitive23
    assert.deepEqual(s.byTier, { simple: 12, lockDryRun: 4,
      queryRead: 15, poolResponse: 35, sensitiveGate: 23 });
    assert.equal(s.byState.done, 16);
    assert.equal(s.byState['isolated-query-ok'], 15);
    assert.equal(s.byState['response-ok'], 35);
    assert.equal(s.byState['pending-backend-contract'], 23);
    assert.equal(s.proof, 'isolated');
    assert.equal(s.countsAsReal, false);
    assert.equal(s.realPost, false);
    assert.equal(s.formalSignoff, '453/1229');
    assert.equal(s.signoffDelta, 0);
    assert.ok(s.results.every((r) => r.countsAsReal === false
      && r.proof === 'isolated'));
  });
