// 64 条裁决口径（P2-A45+P3-A19）回归：入口可达/仍 partial/
// 不转完整/剩余外部，判定真源防弱 ok。全部离线/隔离，不计签收。
import { retiredOwnerItem } from '../public/nova/muse-wiring-permissions.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { P2A45_IDS, P3A19_IDS, ADJUDICATION64_IDS, P2A_EXTERNAL7,
  P3A_EXTERNAL58_IDS, NOT_COMPLETE_CONDITIONS, REMAINING_EXTERNAL,
  adjudication64Roster, adjudicate64Entry, adjudicate64Claim,
  summarizeAdjudication64 } from '../public/nova/muse-64-adjudication.mjs';
import { P2A_COMPLEX52_IDS } from '../public/nova/muse-p2a-complex52.mjs';
import { P3A77_GROUPS } from '../public/nova/muse-p3a-write-closeout.mjs';

test('1 名册派生:45+19=64唯一零重叠,与真源对账', () => {
  assert.equal(P2A45_IDS.length, 45);
  assert.equal(P3A19_IDS.length, 19);
  assert.equal(ADJUDICATION64_IDS.length, 64);
  assert.equal(new Set(ADJUDICATION64_IDS).size, 64);
  assert.equal(P2A45_IDS.filter((id) => P3A19_IDS.includes(id)).length, 0);
  // 45 = 复杂52 − 外部7；19 = lock4+query15；58 = pool35+sensitive23
  assert.deepEqual([...P2A45_IDS, ...P2A_EXTERNAL7.map((r) => r.id)].sort(),
    [...P2A_COMPLEX52_IDS].sort());
  assert.deepEqual([...P3A19_IDS],
    [...P3A77_GROUPS.lockDryRun, ...P3A77_GROUPS.queryRead]);
  assert.deepEqual([...P3A_EXTERNAL58_IDS],
    [...P3A77_GROUPS.poolResponse, ...P3A77_GROUPS.sensitiveGate]);
  const roster = adjudication64Roster();
  assert.equal(roster.length, 64);
  for (const r of roster) {
    if (retiredOwnerItem(r.id)) {
      assert.equal(r.entry, null); assert.equal(r.verdict, 'retired');
      assert.equal(r.level, 'retired'); assert.equal(r.signoffDelta, 0);
      assert.equal(r.convertsToComplete, false); continue;
    }
    assert.equal(r.verdict, 'reachable-partial', r.id);
    assert.equal(r.level, 'partial', r.id);
    assert.equal(r.acceptance, 'not-formally-accepted', r.id);
    assert.equal(r.convertsToComplete, false, r.id);
    assert.equal(r.signoffDelta, 0, r.id);
    assert.ok(r.notCompleteConditions.length >= 4, r.id);
  }
});

test('2 入口可达:64条保留编号，53条只到partial，11条已取消', () => {
  for (const id of ADJUDICATION64_IDS) {
    const e = adjudicate64Entry(id, {});
    if (retiredOwnerItem(id)) {
      assert.equal(e.verdict, 'retired'); assert.equal(e.ok, false);
      assert.equal(e.route, null); assert.equal(e.reachable, false);
      const claim = adjudicate64Claim(id, {ok: true, state:'done'});
      assert.equal(claim.verdict, 'retired'); assert.equal(claim.claimAccepted, false);
      assert.equal(claim.evidenceOk, false); assert.equal(claim.signoffDelta, 0); continue;
    }
    assert.equal(e.reachable, true, `${id} ${e.route} ${e.reasons}`);
    assert.equal(e.verdict, 'reachable-partial', id);
    assert.equal(e.ok, false, id);
    assert.equal(e.level, 'partial', id);
    assert.equal(e.convertsToComplete, false, id);
    assert.equal(e.signoffDelta, 0, id);
  }
  // 路由口径：quote 子集走 p2a-quote，其余 P2-A 走逐卡，P3-A 走隔离
  assert.equal(adjudicate64Entry('FD182', {}).route, 'p2a-quote');
  assert.equal(adjudicate64Entry('FD138', {}).route,
    'p2a52-card-candidate');
  const lock = adjudicate64Entry('FD085', {});
  assert.equal(lock.route, 'p3a-write-isolated');
  assert.equal(lock.state, 'classified'); // 同步仅贴标，未执行写
  // 大小写/空白归一；64 外编号未判定不冒充
  assert.equal(adjudicate64Entry(' fd138 ', {}).reachable, true);
  for (const id of ['FD005', 'FD004', 'FD187', 'NOPE', null, 42]) {
    const e = adjudicate64Entry(id, {});
    assert.equal(e.verdict, 'undecided', String(id));
    assert.equal(e.reachable, false, String(id));
    assert.equal(e.ok, false, String(id));
  }
});

test('3 判定真源:拒绝/模拟载荷不放行,自报ok不洗白', () => {
  for (const p of [{ ok: false }, { ok: 'false' }, { ok: 0 },
    { ok: true, error: 'boom' }, { ok: true, locked: true },
    { ok: true, simulated: true }]) {
    const e = adjudicate64Entry('FD138', p);
    assert.equal(e.verdict, 'rejected', JSON.stringify(p));
    assert.equal(e.ok, false, JSON.stringify(p));
    assert.equal(e.convertsToComplete, false, JSON.stringify(p));
  }
});

test('4 防弱ok:弱ok/越级自报全驳回,严格ok也只算partial证据', () => {
  for (const ok of [1, 'true', 'ok', 'yes', {}, []]) {
    const c = adjudicate64Claim('FD138', { ok, state: 'consumed' });
    assert.equal(c.claimAccepted, false, JSON.stringify(ok));
    assert.equal(c.evidenceOk, false, JSON.stringify(ok));
    assert.equal(c.verdict, 'still-partial', JSON.stringify(ok));
    assert.equal(c.ok, false, JSON.stringify(ok));
  }
  for (const claim of [
    { ok: true, level: 'full' },
    { ok: true, level: 'complete' },
    { ok: true, acceptance: 'accepted' },
    { ok: true, countsAsReal: true },
    { ok: true, realPost: true },
    { ok: true, responseVerified: true },
    { ok: true, signoffDelta: 1 },
    { ok: true, error: 'boom' },
    { ok: true, simulated: true },
  ]) {
    const c = adjudicate64Claim('FD085', claim);
    assert.equal(c.claimAccepted, false, JSON.stringify(claim));
    assert.equal(c.evidenceOk, false, JSON.stringify(claim));
    assert.equal(c.level, 'partial', JSON.stringify(claim));
    assert.equal(c.convertsToComplete, false, JSON.stringify(claim));
    assert.equal(c.signoffDelta, 0, JSON.stringify(claim));
  }
  // 严格 ok=true 且无越级：只算离线/隔离证据，仍 partial 不转完整
  const good = adjudicate64Claim('FD085',
    { ok: true, state: 'done', level: 'partial',
      acceptance: 'not-formally-accepted', countsAsReal: false });
  assert.equal(good.claimAccepted, true);
  assert.equal(good.evidenceOk, true);
  assert.equal(good.verdict, 'still-partial');
  assert.equal(good.ok, false);
  assert.equal(adjudicate64Claim('FD005', { ok: true }).verdict,
    'undecided');
});

test('5 剩余外部:P2-A7+P3-A58=65逐条登记,不进64', () => {
  assert.equal(REMAINING_EXTERNAL.total, 65);
  assert.deepEqual(P2A_EXTERNAL7.map((r) => r.id),
    ['FD005', 'FD118', 'FD119', 'FD091', 'FD261', 'FD017', 'FD004']);
  assert.deepEqual(P2A_EXTERNAL7.map((r) => r.state),
    ['needs-backend', 'needs-backend', 'needs-backend',
      'needs-backend', 'needs-backend', 'missing', 'ok-null']);
  assert.equal(REMAINING_EXTERNAL.p3a58.pool35.length, 35);
  assert.equal(REMAINING_EXTERNAL.p3a58.sensitive23.length, 23);
  for (const id of [...P2A_EXTERNAL7.map((r) => r.id),
    ...P3A_EXTERNAL58_IDS])
    assert.ok(!ADJUDICATION64_IDS.includes(id), id);
  assert.ok(NOT_COMPLETE_CONDITIONS.p2a45.some(
    (s) => s.includes('真实回包')));
  assert.ok(NOT_COMPLETE_CONDITIONS.p3a19.some(
    (s) => s.includes('countsAsReal=false')));
});

test('6 全量汇总:53可达partial，11取消，P3-A11有隔离证据,签收新增0', async () => {
  const s = await summarizeAdjudication64();
  assert.equal(s.total, 64);
  assert.equal(s.p2a45, 45);
  assert.equal(s.p3a19, 19);
  assert.equal(s.unique, 64);
  assert.equal(s.entryReachable, 53);
  assert.equal(s.retired, 11);
  assert.deepEqual(s.retiredIds.slice().sort(), ['FD050','FD059','FD060','FD061','FD062','FD063','FD064','FD065','FD083','FD084','FN055']);
  assert.ok(s.isolated.every(r => !retiredOwnerItem(r.id)));
  assert.equal(s.reachablePartial, 53);
  assert.equal(s.stillPartial, 53);
  assert.equal(s.okCount, 0);
  assert.equal(s.convertsToComplete, 0);
  assert.equal(s.signoffDelta, 0);
  assert.equal(s.formalSignoff, '453/1229');
  assert.equal(s.acceptance, 'not-formally-accepted');
  // 本人设备2 done + query9 isolated-query-ok，隔离证据严格计数
  assert.equal(s.isolated.length, 11);
  assert.equal(s.isolatedEvidenceOk, 11);
  assert.deepEqual(s.isolated.filter((r) => r.tier === 'lockDryRun')
    .map((r) => r.state), ['done', 'done']);
  assert.ok(s.isolated.filter((r) => r.tier === 'queryRead')
    .every((r) => r.state === 'isolated-query-ok'));
  assert.equal(s.remainingExternal.total, 65);
});
