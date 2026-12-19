// 01 再下一波：中央裁决 A 落地。dispatchP1a 全路径统一派生
// ok = ready 且无 externalRemaining、非隔离账本、闭环非 open；
// 不按 FN072 或任何编号特判。ok=true 只表离线判定完整，
// acceptance 恒封顶、signoffDelta/formallyAcceptedNew 恒 0，
// 不等于真实回包已验、转完整或正式签收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchP1a, P1A_EXTRACTOR_IDS, P1A_SPEC_EXTRACTOR_IDS }
  from '../public/nova/muse-p1a-closeout.mjs';
import { createP1aLedger7 }
  from '../public/nova/muse-p1a-ledger7.mjs';
import { dispatchHubShape, normalizeHubResult }
  from '../public/nova/muse-hub-shape.mjs';

const NOW = { nowAt: '2026-12-19T10:00:00Z' };
const assertCapped = (r) => {
  assert.equal(r.acceptance, 'not-formally-accepted');
  assert.equal(r.signoffDelta, 0);
  assert.equal(r.formallyAcceptedNew, 0);
};

test('裁决A: FN072 ready 统一派生 ok:true, hub 离线绿不签收', () => {
  const payload = { pendingCount: 1,
    oldestPendingAt: '2026-12-19T09:00:00Z' };
  const owner = dispatchP1a('FN072', payload, NOW);
  assert.equal(owner.state, 'ready');
  assert.equal(owner.ok, true);
  assertCapped(owner);
  const shape = dispatchHubShape('FN072', payload, NOW);
  assert.equal(shape.verdict, 'ok');
  assert.equal(shape.green, true);
  assert.equal(shape.ok, true);
  assert.equal(shape.acceptance, 'not-formally-accepted');
  assert.equal(shape.signoffDelta, 0);
});

test('裁决A: conflict/missing ok:false 不洗白', () => {
  const conflict = { pendingCount: 0,
    oldestPendingAt: '2026-12-19T09:00:00Z' };
  const bad = dispatchP1a('FN072', conflict, NOW);
  assert.equal(bad.state, 'conflict');
  assert.equal(bad.ok, false);
  assertCapped(bad);
  assert.equal(dispatchHubShape('FN072', conflict, NOW).verdict,
    'rejected');
  const empty = dispatchP1a('FN072', {}, NOW);
  assert.equal(empty.state, 'missing');
  assert.equal(empty.ok, false);
  assert.equal(dispatchHubShape('FN072', {}, NOW).verdict, 'undecided');
});

test('防特判: 专用53/规格63 全有布尔 ok, 同规则 ready 转绿', () => {
  assert.equal(P1A_EXTRACTOR_IDS.length, 53);
  for (const id of P1A_EXTRACTOR_IDS) {
    const r = dispatchP1a(id, {});
    assert.equal(typeof r.ok, 'boolean', id);
    assert.equal(r.ok, false, id); // 空载荷无一 ready
    assertCapped(r);
  }
  assert.equal(P1A_SPEC_EXTRACTOR_IDS.length, 63);
  for (const id of P1A_SPEC_EXTRACTOR_IDS) {
    const r = dispatchP1a(id, {});
    assert.equal(r.ok, false, id);
    assertCapped(r);
  }
  // 收口/中等其它 ready 条目同规则 ok:true 并经 hub 转绿，
  // 证明 FN072 不是单条特判。
  for (const [id, payload, opts] of [
    ['FN048', { count: 0, devices: [] }, {}],
    ['EV14', { missingItems: ['x'], errorText: 'e', cause: 'c',
      impact: 'i', recheckCondition: 'r' }, {}],
    ['EV08', { poolId: 'POOL01', rowCount: 0,
      poolState: 'zero-hit' }, {}],
  ]) {
    const owner = dispatchP1a(id, payload, opts);
    assert.equal(owner.state, 'ready', id);
    assert.equal(owner.ok, true, id);
    assertCapped(owner);
    assert.equal(dispatchHubShape(id, payload, opts).verdict, 'ok', id);
  }
  // 规格63 partial 封顶：判定通过也不派生 ok。
  const spec = dispatchP1a('FN010',
    { '/api/reference-indexes': { day: '2026-12-18', indices: [
      { code: '000001', value: 3619.74, day: '2026-12-18' }] } },
    { tradeDay: '2026-12-18' });
  assert.equal(spec.state, 'partial');
  assert.equal(spec.ok, false);
  assertCapped(spec);
});

test('封顶 ready: external/闭环open/隔离账本 ok:false 且 hub partial', () => {
  const open = dispatchP1a('C22',
    { taskId: 't1', resultTaskId: 't1', cancelQueried: true,
      claimedStopped: false });
  assert.equal(open.state, 'ready');
  assert.ok(open.externalRemaining);
  assert.equal(open.closure.closure, 'open');
  assert.equal(open.ok, false);
  assertCapped(open);
  const openShape = normalizeHubResult(open, { expectedId: 'C22' });
  assert.equal(openShape.verdict, 'partial');
  assert.equal(openShape.green, false);
  assert.ok(openShape.shapeIssues.includes('external-remaining-cap'));
  assert.ok(openShape.shapeIssues.includes('closure-open-cap'));

  // 闭环 closed 仍有 externalRemaining，同样不绿。
  const c31Payload = { scanState: 'done', cacheState: 'hit',
    persisted: true, writeConfirmed: true, readbackOk: true,
    priorStateKept: true };
  const closed = dispatchP1a('C31', c31Payload, { steps: [
    { kind: 'scan', at: 1 }, { kind: 'confirm', at: 2 },
    { kind: 'write', digest: 'h1', at: 3 },
    { kind: 'readback', digest: 'h1', readbackOk: true, at: 4 }] });
  assert.equal(closed.state, 'ready');
  assert.equal(closed.closure.closure, 'closed');
  assert.ok(closed.externalRemaining);
  assert.equal(closed.ok, false);
  assert.equal(normalizeHubResult(closed).verdict, 'partial');

  // 隔离账本回读 ready 不冒充真实回包。
  const ledger = createP1aLedger7();
  ledger.recordEV10({ day: '20261218',
    inputCodes: ['600000', '000001'], keptCodes: ['600000'],
    invalidatedCodes: ['000001'] });
  const isolated = dispatchP1a('EV10', {},
    { tradeDay: '2026-12-18', p1aLedger7: ledger });
  assert.equal(isolated.state, 'ready');
  assert.equal(isolated.payloadSource, 'p1a-ledger7-isolated');
  assert.equal(isolated.ok, false);
  assertCapped(isolated);
  const isolatedShape = normalizeHubResult(isolated);
  assert.equal(isolatedShape.verdict, 'partial');
  assert.equal(isolatedShape.green, false);
});

test('hub 防伪造: 自报 ok:true 带封顶/签收声称最高 partial', () => {
  const base = { id: 'X', ok: true, state: 'ready', wired: true,
    value: 1, acceptance: 'not-formally-accepted', signoffDelta: 0 };
  assert.equal(normalizeHubResult(base).verdict, 'ok');
  for (const [extra, issue] of [
    [{ externalRemaining: '真机未验' }, 'external-remaining-cap'],
    [{ ExternalRemaining: '真机未验' }, 'external-remaining-cap'],
    [{ payloadSource: 'p1a-ledger7-isolated' },
      'isolated-ledger7-cap'],
    [{ closure: { closure: 'open' } }, 'closure-open-cap'],
    [{ closure: { closure: 'closed',
      externalRemaining: '写链未验' } }, 'external-remaining-cap'],
    [{ acceptance: 'formally-accepted' }, 'acceptance-cap-claim'],
    [{ signoffDelta: 1 }, 'signoff-cap-claim'],
    [{ formallyAcceptedNew: 1 }, 'signoff-cap-claim'],
  ]) {
    const r = normalizeHubResult({ ...base, ...extra });
    assert.equal(r.verdict, 'partial', JSON.stringify(extra));
    assert.equal(r.green, false, JSON.stringify(extra));
    assert.ok(r.shapeIssues.includes(issue), JSON.stringify(extra));
    assert.equal(r.acceptance, 'not-formally-accepted');
    assert.equal(r.signoffDelta, 0);
  }
});
