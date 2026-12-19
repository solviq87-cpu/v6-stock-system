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
  const fd = dispatchHubShape('FD003', { ts: new Date().toISOString() /* batch95: 写死日期跨日时炸,改相对时点 */ });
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

test('7 真绿可达:ok真值+有证据 ready 判定通过但不等于签收', () => {
  // 裁决A：dispatchP1a 统一派生 ok（ready 且无外部剩余/非隔离/
  // 闭环非 open），FN072 与其它同规则条目一致转离线绿；
  // acceptance/signoff 恒封顶，不等于真实回包已验或签收。
  const r = dispatchHubShape('FN072',
    { pendingCount: 1, oldestPendingAt: '2026-12-19T09:00:00Z' },
    { nowAt: '2026-12-19T10:00:00Z' });
  assert.equal(r.verdict, 'ok');
  assert.equal(r.green, true);
  assert.equal(r.ok, true);
  assert.ok(!r.shapeIssues.includes('ok-missing'));
  assert.equal(r.acceptance, 'not-formally-accepted');
  assert.equal(r.signoffDelta, 0);
  const g = normalizeHubResult(
    { id: 'X', ok: true, state: 'ready', wired: true, value: 1 });
  assert.equal(g.verdict, 'ok');
  assert.equal(g.green, true);
  assert.equal(g.ok, true);
  assert.ok(isHubGreen(
    { id: 'X', ok: true, state: 'ready', wired: true, value: 1 }));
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
    { id, ok: true, state: 'ready', wired: true, value: 1 });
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

test('11 R2 汇总逐行复核:伪造行/无id/expectedIds字符串不全绿', () => {
  // 红队 R2 原反例三件套
  const forged = summarizeHubShapes(
    [{ id: 'X1', verdict: 'ok', green: true, shapeIssues: [] }]);
  assert.equal(forged.allGreen, false);
  assert.equal(forged.ok, false);
  assert.equal(forged.verdict, 'undecided');
  assert.equal(forged.greenCount, 0);
  const greenFalse = summarizeHubShapes(
    [{ id: 'X1', verdict: 'ok', green: false,
      shapeIssues: ['id-mismatch'] }]);
  assert.equal(greenFalse.allGreen, false);
  assert.equal(greenFalse.verdict, 'rejected');
  const noId = summarizeHubShapes(
    [{ verdict: 'ok', green: true, shapeIssues: [] }]);
  assert.equal(noId.allGreen, false);
  assert.equal(noId.verdict, 'undecided');
  assert.ok(noId.rows[0].shapeIssues.includes('summary-id-missing'));
  // expectedIds 非数组/非法条目/重复一律 fail-closed,不静默忽略
  const green = (id) => normalizeHubResult(
    { id, ok: true, state: 'ready', wired: true, value: 1 });
  for (const bad of ['A', 42, { 0: 'A' }, ['A', 42], ['A', ''],
    ['A', 'a']]) {
    const s = summarizeHubShapes([green('A')], { expectedIds: bad });
    assert.equal(s.allGreen, false, JSON.stringify(bad));
    assert.equal(s.expectedIdsInvalid, true, JSON.stringify(bad));
    assert.equal(s.verdict, 'undecided', JSON.stringify(bad));
  }
  assert.equal(summarizeHubShapes([green('A')], null).allGreen, false);
  assert.equal(summarizeHubShapes([green('A')], 'A').allGreen, false);
  assert.equal(summarizeHubShapes([green('A')]).allGreen, true);
  // 形状齐全但 detail 原始结果不支持绿:复核取严降级
  const tampered = { ...green('A'),
    detail: { id: 'A', state: 'classified', wired: true, value: 1 } };
  const t = summarizeHubShapes([tampered], { expectedIds: ['A'] });
  assert.equal(t.allGreen, false);
  assert.equal(t.rows[0].verdict, 'undecided');
  assert.equal(t.rows[0].green, false);
  // 把未判定真行事后改 verdict/green 刷绿,detail 复核打回
  const flipped = normalizeHubResult(
    { id: 'B', state: 'missing', wired: true });
  flipped.verdict = 'ok'; flipped.green = true; flipped.ok = true;
  flipped.state = 'ready';
  assert.equal(summarizeHubShapes([flipped]).allGreen, false);
  // 签收封顶篡改不全绿且汇总恒封顶
  const signoff = { ...green('A'), signoffDelta: 1,
    acceptance: 'formally-accepted' };
  const so = summarizeHubShapes([signoff], { expectedIds: ['A'] });
  assert.equal(so.allGreen, false);
  assert.equal(so.signoffDelta, 0);
  assert.equal(so.acceptance, 'not-formally-accepted');
  // 真绿不误杀:原行与 JSON 往返行均可全绿;混合伪造行不全绿
  assert.equal(summarizeHubShapes([green('A'), green('B')],
    { expectedIds: ['A', 'B'] }).allGreen, true);
  const roundTrip = JSON.parse(JSON.stringify(green('A')));
  assert.equal(summarizeHubShapes([roundTrip],
    { expectedIds: ['A'] }).allGreen, true);
  assert.equal(summarizeHubShapes([green('A'),
    { id: 'B', verdict: 'ok', green: true, shapeIssues: [] }],
    { expectedIds: ['A', 'B'] }).allGreen, false);
  // getter 抛错行未判定不崩溃;汇总不改写调用方行对象
  const evil = { id: 'E' };
  Object.defineProperty(evil, 'verdict',
    { get() { throw new Error('boom'); } });
  const ev = summarizeHubShapes([evil]);
  assert.equal(ev.allGreen, false);
  assert.equal(ev.verdict, 'undecided');
  const input = { id: 'X1', verdict: 'ok', green: true, shapeIssues: [] };
  summarizeHubShapes([input]);
  assert.deepEqual(input,
    { id: 'X1', verdict: 'ok', green: true, shapeIssues: [] });
});

test('12 R1 自报/模拟/过期/嵌套拒绝/ok缺失不刷绿', () => {
  // 17 红队 R1 原反例四件套（此前全 green:true）
  const orig = [
    [{ id: 'X1', state: 'ok', wired: true, countsAsReal: true }, 'partial'],
    [{ id: 'X1', state: 'ok', wired: true, simulated: true }, 'partial'],
    [{ id: 'X1', state: 'ok', wired: true, stale: true }, 'undecided'],
    [{ id: 'X1', state: 'ok', wired: true, meta: { ok: false } }, 'rejected'],
  ];
  for (const [raw, verdict] of orig) {
    const r = normalizeHubResult(raw);
    assert.equal(r.green, false, JSON.stringify(raw));
    assert.equal(r.ok, false, JSON.stringify(raw));
    assert.equal(r.verdict, verdict, JSON.stringify(raw));
  }
  // 带 ok 真值+真证据也降级：自报标记/嵌套拒绝不因证据齐而放行
  for (const [extra, verdict] of [
    [{ countsAsReal: true }, 'partial'],
    [{ countsAsReal: false }, 'partial'],
    [{ simulated: true }, 'partial'],
    [{ simulated: 'true' }, 'partial'],
    [{ stale: true }, 'undecided'],
    [{ meta: { ok: false } }, 'rejected'],
    [{ meta: { deep: { state: 'stale' } } }, 'rejected'],
    [{ checks: [{ ok: true }, { ok: false }] }, 'rejected'],
    [{ detail: { success: false } }, 'rejected'],
  ]) {
    const r = normalizeHubResult({ id: 'X1', ok: true, state: 'ok',
      wired: true, value: 1, ...extra });
    assert.equal(r.green, false, JSON.stringify(extra));
    assert.equal(r.verdict, verdict, JSON.stringify(extra));
  }
  // ok 缺失不得 green（有证据也不行）；ok 真值+证据才绿
  const noOk = normalizeHubResult(
    { id: 'X1', state: 'ready', wired: true, value: 1 });
  assert.equal(noOk.verdict, 'undecided');
  assert.equal(noOk.green, false);
  assert.ok(noOk.shapeIssues.includes('ok-missing'));
  // 自报标记 false 不误杀真绿
  const g = normalizeHubResult({ id: 'X1', ok: true, state: 'ready',
    wired: true, value: 1, simulated: false, stale: false });
  assert.equal(g.verdict, 'ok');
  assert.equal(g.green, true);
});

test('13 R1复验变体:键名变体/深埋封顶/meta嵌套/字符串降级信号不刷绿', () => {
  const base = { id: 'X1', ok: true, state: 'ready', wired: true,
    value: 1 };
  const deep = (n, v) => (n ? { a: deep(n - 1, v) } : v);
  const cases = [
    [{ CountsAsReal: true }, 'partial'],
    [{ counts_as_real: true }, 'partial'],
    [{ SIMULATED: true }, 'partial'],
    [{ IsSimulated: true }, 'partial'],
    [{ Stale: true }, 'undecided'],
    [{ STALE: true }, 'undecided'],
    [{ meta: deep(10, { stale: true }) }, 'undecided'],
    [{ meta: deep(10, { ok: false }) }, 'undecided'],
    [{ rows: Array.from({ length: 600 }, (_, i) => ({ i })),
      meta: { ok: false } }, 'undecided'],
    [{ meta: { countsAsReal: true } }, 'partial'],
    [{ meta: { countsAsReal: false } }, 'partial'],
    [{ meta: { success: 'false' } }, 'rejected'],
    [{ success: 'false' }, 'partial'],
    [{ success: 0 }, 'partial'],
    [{ responseVerified: 0 }, 'partial'],
    [{ proof: 'Isolated' }, 'partial'],
    [{ level: 'Partial' }, 'partial'],
    [{ Level: 'partial' }, 'partial'],
    [{ issues: 'boom' }, 'partial'],
    [{ missing: 'price' }, 'undecided'],
    [{ missing: [123] }, 'undecided'],
    [{ conflicts: 'x' }, 'undecided'],
    [{ OK: false }, 'rejected'],
  ];
  for (const [extra, verdict] of cases) {
    const r = normalizeHubResult({ ...base, ...extra });
    assert.equal(r.green, false, JSON.stringify(Object.keys(extra)));
    assert.equal(r.ok, false, JSON.stringify(Object.keys(extra)));
    assert.equal(r.verdict, verdict, JSON.stringify(Object.keys(extra)));
  }
  // 深埋/超节点封顶 fail-closed 留痕,不静默放行
  const buried = normalizeHubResult(
    { ...base, meta: deep(10, { stale: true }) });
  assert.ok(buried.shapeIssues.includes('nested-scan-truncated'));
  // 真绿不误杀:明确 false 标记/空清单/level=full 仍可绿
  const g = normalizeHubResult({ ...base, simulated: false,
    stale: false, success: true, responseVerified: true,
    level: 'full', issues: [], missing: [], conflicts: [] });
  assert.equal(g.verdict, 'ok');
  assert.equal(g.green, true);
  // 汇总降级表同步:带 R1 降级 issue 的自报 ok 行不全绿
  const forged = { ...normalizeHubResult(base),
    shapeIssues: ['simulated-flag'] };
  assert.equal(summarizeHubShapes([forged]).allGreen, false);
  assert.equal(summarizeHubShapes([normalizeHubResult(base)])
    .allGreen, true);
});
