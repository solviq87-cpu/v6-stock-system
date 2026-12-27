// 三派发唯一真源路由表：归属去重判定回归（离线，不签收）。
import { retiredOwnerItem } from '../public/nova/muse-wiring-permissions.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DISPATCH_TRUTH_ROWS, DISPATCH_TRUTH_TABLE, DISPATCH_MEMBERSHIP_IDS,
  canonicalDispatchId, dispatchTruthFor, dispatchOwnerFor, dispatchByTruth,
  summarizeDispatchTruth, verifyDispatchTruth,
} from '../public/nova/muse-dispatch-truth.mjs';
import { dispatch423 } from '../public/nova/muse-semantics-423.mjs';
import { batch72RouteFor } from '../public/nova/muse-batch72-dispatch.mjs';
import { dispatchIntegrated } from '../public/nova/muse-integration-hub.mjs';

test('去重计数闭合：union=741，owner 分列 692/49/0（中央集成7 p1b82 无owner39入hub + 中央共享接线 backend10 owner10入hub）', () => {
  const s = summarizeDispatchTruth();
  assert.equal(s.union, 741);
  assert.deepEqual({ ...s.memberships },
    { integrated: 692, batch72: 72, dispatch423: 188 });
  assert.deepEqual({ ...s.byOwner },
    { integrated: 692, batch72: 49, dispatch423: 0 });
  assert.equal(s.byOwner.integrated + s.byOwner.batch72
    + s.byOwner.dispatch423, s.union);
  // memberships 含重叠不得相加冒充覆盖
  assert.ok(s.memberships.integrated + s.memberships.batch72
    + s.memberships.dispatch423 > s.union);
  assert.deepEqual({ ...s.overlaps }, {
    'integrated∩batch72': 23, 'integrated∩dispatch423': 188,
    'batch72∩dispatch423': 5, triple: 5, shadowed: 206,
    dualRunRecommended: 144,
  });
  assert.deepEqual({ ...s.internalDuplicates },
    { integrated: 6, batch72: 9, dispatch423: 0 });
  assert.equal(s.signoffDelta, 0);
  assert.equal(s.acceptance, 'not-formally-accepted');
});

test('每行恰一 owner 且合优先级 integrated>batch72>dispatch423', () => {
  const v = verifyDispatchTruth();
  assert.equal(v.ok, true, v.issues.join('; '));
  assert.equal(new Set(DISPATCH_TRUTH_ROWS.map((r) => r.id)).size,
    DISPATCH_TRUTH_ROWS.length);
  for (const r of DISPATCH_TRUTH_ROWS) {
    assert.ok(r.owner && r.members[r.owner], r.id);
    assert.ok(!r.shadowed.includes(r.owner), r.id);
  }
  assert.ok(Object.isFrozen(DISPATCH_TRUTH_TABLE));
  assert.ok(Object.isFrozen(DISPATCH_TRUTH_ROWS));
});

test('重叠编号归属与影子成员如实保留', () => {
  // 三路重叠：EV08 integrated(p1a) 归属，batch72 wire07+423 影子，双跑建议
  const ev08 = dispatchTruthFor('EV08');
  assert.equal(ev08.owner, 'integrated');
  assert.equal(ev08.ownerRoute, 'p1a-dispatch');
  assert.deepEqual([...ev08.shadowed], ['batch72', 'dispatch423']);
  assert.deepEqual([...ev08.batch72Wires], ['wire07']);
  assert.equal(ev08.dualRunRecommended, true);
  // 423 基础语义被 p1a 影子：FN011 双跑建议，不冒充已判定
  const fn011 = dispatchTruthFor('FN011');
  assert.equal(fn011.owner, 'integrated');
  assert.deepEqual([...fn011.shadowed], ['dispatch423']);
  assert.equal(fn011.dualRunRecommended, true);
  // P2-B 权威守卫影子化 423 不建议双跑（禁止 render423 假通过并列）
  const rt = DISPATCH_TRUTH_ROWS.find(
    (r) => r.integratedBranches[0] === 'p2b' && r.members.dispatch423);
  assert.ok(rt, '应有 p2b∩423 编号');
  assert.equal(rt.dualRunRecommended, false);
  // MD11：integrated 内 p1b+batch82 双核全列，batch72 wire01 影子
  const md11 = dispatchTruthFor('MD11');
  assert.equal(md11.ownerRoute, 'p1b-handler169');
  assert.deepEqual([...md11.integratedBranches],
    ['p1b-handler169', 'batch82-market']);
  assert.deepEqual([...md11.shadowed], ['batch72']);
  // 对账编号归 integrated readback，wire03 影子（同编号只一个入口）
  assert.equal(dispatchTruthFor('11.a').ownerRoute,
    'p1b-recon-health-readback');
  assert.deepEqual([...dispatchTruthFor('11.a').shadowed], ['batch72']);
  // batch72 独占
  assert.equal(dispatchOwnerFor('FN110'), 'batch72');
  assert.equal(dispatchTruthFor('FN110').ownerRoute, 'wire01');
  assert.equal(dispatchTruthFor('16.a').ownerRoute, 'wire05');
  assert.equal(dispatchTruthFor('action:add').owner, 'batch72');
});

test('canonical 归一：trim/大小写/别名不扩大成员，未知 fail-closed', () => {
  assert.equal(canonicalDispatchId(' fn011 '), 'FN011');
  assert.equal(canonicalDispatchId('15.A'), '15.a');
  assert.equal(canonicalDispatchId('09.A'), '09.a');
  assert.equal(canonicalDispatchId('paper.repairPositions'), 'FN038');
  assert.equal(dispatchTruthFor('paper.repairPositions').owner, 'batch72');
  assert.equal(dispatchTruthFor('paper.repairPositions').normalizedFrom,
    'paper.repairPositions');
  for (const bad of ['NOPE999', '', '   ', null, undefined, 123, {},
    '__proto__', 'constructor', 'toString']) {
    const t = dispatchTruthFor(bad);
    assert.equal(t.owner, null, String(bad));
    assert.equal(t.state, 'unknown', String(bad));
    assert.equal(t.wired, false, String(bad));
  }
});

test('成员表与三派发实际派发交叉核对（空载荷）', () => {
  for (const id of DISPATCH_MEMBERSHIP_IDS.integrated) {
    const r = dispatchIntegrated(id, {});
    assert.notEqual(r.state, 'undecided', `integrated ${id}`);
    if(retiredOwnerItem(id)) assert.equal(r.wired, false, id);
    else assert.notEqual(r.wired, false, `integrated ${id}`);
    if (retiredOwnerItem(id)) {
      assert.equal(r.state, 'retired', id);
      assert.equal(r.ok, false, id);
      assert.equal(r.countsAsReal, false, id);
      assert.equal(r.realPost, false, id);
      assert.equal(r.calls, 0, id);
      assert.equal(r.applyCount, 0, id);
      assert.equal(r.acceptance, 'not-formally-accepted', id);
    }
  }
  for (const id of DISPATCH_MEMBERSHIP_IDS.batch72)
    assert.ok(batch72RouteFor(id), `batch72 ${id}`);
  for (const id of DISPATCH_MEMBERSHIP_IDS.dispatch423)
    assert.doesNotMatch(dispatch423(id, {}).reason ?? '',
      /不在 423/, `dispatch423 ${id}`);
  // 反例：batch72 独占编号 integrated 确实未接，不误认领
  assert.equal(dispatchIntegrated('FN110', {}).state, 'undecided');
  assert.equal(batch72RouteFor('FN011'), null);
});

test('dispatchByTruth 只跑 owner 一路，未知零调用不抛', () => {
  const b72 = dispatchByTruth('FN110', {});
  assert.equal(b72.owner, 'batch72');
  assert.equal(b72.result.route, 'wire01');
  const ev08 = dispatchByTruth('EV08', {});
  assert.equal(ev08.owner, 'integrated');
  assert.equal(ev08.result.route, 'p1a-dispatch');
  assert.equal(ev08.dualRunRecommended, true);
  const unknown = dispatchByTruth('NOPE999', {});
  assert.equal(unknown.owner, null);
  assert.equal(unknown.state, 'undecided');
  assert.equal(unknown.result, undefined);
  const evil = {};
  Object.defineProperty(evil, 'x', { get() { throw new Error('boom'); } });
  assert.ok(dispatchByTruth('FN110', evil));
  assert.ok(dispatchByTruth(null, null));
  assert.equal(dispatchByTruth('FN110', {}).acceptance,
    'not-formally-accepted');
});
