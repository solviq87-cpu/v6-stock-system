// hub 返回形状统一/空载荷不全绿判定层回归（红队假正常子集）。
// 全部离线判定，不计签收；真实回包/正式入口/真机/盘中/飞书仍未验。
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeHubResult, dispatchHubShape, summarizeHubShapes,
  isHubGreen, HUB_SHAPE_VERDICTS } from '../public/nova/muse-hub-shape.mjs';
import { dispatchIntegrated, P2B_IDS, P3BC_IDS, P3A_WRITE_IDS }
  from '../public/nova/muse-integration-hub.mjs';

const SHAPE_KEYS = ['id', 'ok', 'green', 'state', 'verdict', 'wired',
  'route', 'fieldRoute', 'level', 'acceptance', 'signoffDelta',
  'missing', 'reasons', 'shapeIssues', 'rawState', 'detail'];

test('1 各分支形状统一:固定键齐全,ok/green 恒布尔,签收恒封顶', () => {
  for (const id of ['C13', 'MD01', 'FD003', '15.a', '80.i', 'RT095',
    'STR05', '09.o', 'NOPE-404', '__proto__']) {
    const r = dispatchHubShape(id, {});
    for (const k of SHAPE_KEYS) assert.ok(k in r, `${id} 缺 ${k}`);
    assert.equal(typeof r.ok, 'boolean', id);
    assert.equal(r.ok, r.green, id);
    assert.ok(HUB_SHAPE_VERDICTS.includes(r.verdict), id);
    assert.equal(r.acceptance, 'not-formally-accepted', id);
    assert.equal(r.signoffDelta, 0, id);
  }
});

test('2 空载荷全域不全绿:P2B+P3BC+P3A写链272条零绿零partial', () => {
  const ids = [...P2B_IDS, ...P3BC_IDS, ...P3A_WRITE_IDS];
  const rows = ids.map((id) => dispatchHubShape(id, {}));
  assert.equal(rows.length, 272);
  assert.equal(rows.filter((r) => r.green).length, 0);
  assert.equal(rows.filter((r) => r.verdict === 'partial').length, 0);
  const s = summarizeHubShapes(rows, { expectedIds: ids });
  assert.equal(s.allGreen, false);
  assert.equal(s.greenCount, 0);
  assert.ok(s.counts.undecided > 0 && s.counts.rejected > 0);
});

test('3 空/垃圾载荷未判定不抛错,拒绝保持拒绝', () => {
  for (const p of [null, undefined, 'x', 42, [], {}, { a: '' },
    { a: null }, { a: [] }]) {
    const r = dispatchHubShape('FN072', p);
    assert.equal(r.verdict, 'undecided', JSON.stringify(p));
    assert.equal(r.green, false);
    assert.ok(r.shapeIssues.includes('empty-payload'));
  }
  // 空载荷下本就拒绝的编号不被洗成未判定/正常
  assert.equal(dispatchHubShape('RT095', {}).verdict, 'rejected');
  assert.equal(dispatchHubShape('15.a', {}).verdict, 'rejected');
  // classified（写链仅贴标）空载荷不得读成正常
  const w = dispatchHubShape(P3A_WRITE_IDS[0], {});
  assert.equal(w.verdict, 'undecided');
  assert.equal(w.rawState, 'classified');
});

test('4 形状残缺/裸绿未判定:无state、无证据、未知状态、未接线', () => {
  for (const raw of [null, undefined, 'ok', 42, [], {},
    { id: 'X', ok: true },                       // ok 真但无 state
    { id: 'X', state: 'ok', wired: true },       // 裸绿无证据
    { id: 'X', state: 'ok', wired: true, value: '' },
    { id: 'X', state: 'whatever-green', wired: true, value: 1 },
    { id: 'X', state: 'ready', wired: false, value: 1 },
    { id: 'X', state: 'ready', value: 1 },       // wired 缺失
    { id: 'X', state: 'ready', wired: true, value: 1, missing: ['day'] },
  ]) {
    const r = normalizeHubResult(raw);
    assert.equal(r.green, false, JSON.stringify(raw));
    assert.equal(r.verdict, 'undecided', JSON.stringify(raw));
  }
});

test('5 自相矛盾拒绝:ok非真值+绿状态、串项、conflicts/violations', () => {
  for (const ok of [false, 0, 'false', null, -1]) {
    const r = normalizeHubResult(
      { id: 'X', ok, state: 'ready', wired: true, value: 1 });
    assert.equal(r.verdict, 'rejected', String(ok));
    assert.ok(r.shapeIssues.includes('ok-state-conflict'));
  }
  const cross = normalizeHubResult(
    { id: 'FD999', state: 'ready', wired: true, value: 1 },
    { expectedId: 'FD003' });
  assert.equal(cross.verdict, 'rejected');
  assert.ok(cross.shapeIssues.includes('id-mismatch'));
  for (const k of ['conflicts', 'violations']) {
    const r = normalizeHubResult(
      { id: 'X', state: 'ready', wired: true, value: 1, [k]: ['a'] });
    assert.equal(r.verdict, 'rejected', k);
  }
});

test('6 离线绿降 partial:success=false/隔离/level=partial/issues', () => {
  // 原反例 FD003:state=ok 但 success=false,且 route 是接口路径
  const fd = dispatchHubShape('FD003', { ts: '2026-12-19T10:00:00Z' });
  assert.equal(fd.rawState, 'ok');
  assert.equal(fd.verdict, 'partial');
  assert.equal(fd.green, false);
  assert.equal(fd.route, null);
  assert.equal(fd.fieldRoute, '/api/diag');
  for (const extra of [{ success: false }, { responseVerified: false },
    { countsAsReal: false }, { proof: 'isolated' },
    { level: 'partial' }, { issues: ['x'] }]) {
    const r = normalizeHubResult({ id: 'X', state: 'ready', wired: true,
      value: 1, ...extra });
    assert.equal(r.verdict, 'partial', JSON.stringify(extra));
    assert.equal(r.green, false);
  }
  // C13 证据齐也只是 partial（真实会话未实操）
  const c13 = dispatchHubShape('C13', { role: 'edit', action: 'logout',
    clearedProtectedState: true, staleResponseRestored: false });
  assert.equal(c13.verdict, 'partial');
  assert.equal(c13.route, 'p2b69-guard');
});

test('7 真绿可达:有证据 ready 判定通过但不等于签收', () => {
  const r = dispatchHubShape('FN072',
    { pendingCount: 1, oldestPendingAt: '2026-12-19T09:00:00Z' },
    { nowAt: '2026-12-19T10:00:00Z' });
  assert.equal(r.verdict, 'ok');
  assert.equal(r.green, true);
  assert.equal(r.ok, true);
  assert.equal(r.acceptance, 'not-formally-accepted');
  assert.equal(r.signoffDelta, 0);
  assert.ok(isHubGreen({ id: 'X', state: 'ready', wired: true, value: 1 }));
});

test('8 status 兜底与形状问题留痕:STR05 空载荷未判定', () => {
  const r = dispatchHubShape('STR05', {});
  assert.equal(r.rawState, 'incomplete-denominator');
  assert.equal(r.verdict, 'undecided');
  assert.ok(r.shapeIssues.includes('state-missing-status-used'));
  assert.ok(r.shapeIssues.includes('ok-missing'));
  assert.equal(r.route, 'p1b-recon-health-readback');
});

test('9 汇总不真空全绿:空清单/缺项/重复/多余/partial 混入', () => {
  const empty = summarizeHubShapes([]);
  assert.equal(empty.verdict, 'undecided');
  assert.equal(empty.allGreen, false);
  assert.equal(summarizeHubShapes(null).allGreen, false);
  const green = (id) => normalizeHubResult(
    { id, state: 'ready', wired: true, value: 1 });
  assert.equal(summarizeHubShapes([green('A'), green('B')],
    { expectedIds: ['A', 'B'] }).allGreen, true);
  const miss = summarizeHubShapes([green('A')], { expectedIds: ['A', 'B'] });
  assert.equal(miss.allGreen, false);
  assert.deepEqual(miss.missingIds, ['B']);
  assert.equal(miss.verdict, 'undecided');
  const dup = summarizeHubShapes([green('A'), green('a')],
    { expectedIds: ['A'] });
  assert.equal(dup.allGreen, false);
  assert.equal(dup.duplicateIds.length, 1);
  const extra = summarizeHubShapes([green('A'), green('Z')],
    { expectedIds: ['A'] });
  assert.equal(extra.allGreen, false);
  assert.deepEqual(extra.extraIds, ['Z']);
  const mixed = summarizeHubShapes([green('A'),
    normalizeHubResult({ id: 'B', state: 'partial', wired: true })]);
  assert.equal(mixed.verdict, 'partial');
  assert.equal(mixed.allGreen, false);
  // 原始 hub 结果直喂汇总也先归一,不按 ok!==false 计数
  const raw = summarizeHubShapes([dispatchIntegrated('MD01', {}),
    dispatchIntegrated('NOPE-404', {})]);
  assert.equal(raw.greenCount, 0);
  assert.equal(raw.allGreen, false);
});

test('10 detail 脱敏与 getter 抛错不崩溃', () => {
  const r = normalizeHubResult({ id: 'X', state: 'ready', wired: true,
    value: 1, token: 'SECRET-CANARY-123' });
  assert.ok(!JSON.stringify(r).includes('SECRET-CANARY-123'));
  const evil = { id: 'X', wired: true, value: 1 };
  Object.defineProperty(evil, 'state', { get() { throw new Error('boom'); } });
  const e = normalizeHubResult(evil);
  assert.equal(e.verdict, 'undecided');
  assert.equal(e.green, false);
});
