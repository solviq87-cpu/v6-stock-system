import { ownerWriteSession } from './muse-owner-session.mjs';
// batch94 原反例回归:核心链/隔离执行/审计层红队探针实证缺陷。
// 对象为 batch88-93 未覆盖的 core-order/freshness/radar/
// closure3/5/64 裁决/板块指数取数/role-gate/backoff/p3bc
// 组装/语义审计/会话门/前端写;不扩 research/指标。
// 原反例:null 入参解构 TypeError 掩盖 fail-closed 判定、
// 配置天文值使超时/退避/记录上限形同虚设、弱 ok 直通。
import test from 'node:test';
import assert from 'node:assert/strict';
import { derivePaperOrder } from '../public/nova/muse-core-order.mjs';
import { classifyFreshness, produceCoreFreshness }
  from '../public/nova/muse-core-freshness.mjs';
import { computeRadarOffline } from '../public/nova/muse-radar-offline.mjs';
import { createIsolatedWriteLoop }
  from '../public/nova/muse-closure-batch3.mjs';
import { createCandidateChain } from '../public/nova/muse-closure-batch5.mjs';
import { summarizeAdjudication64 }
  from '../public/nova/muse-64-adjudication.mjs';
import { fetchSinaIndustryBoards } from '../public/nova/muse-sector-board.mjs';
import { fetchSinaIndexes } from '../public/nova/muse-index-quote.mjs';
import { checkP3aClaims } from '../public/nova/muse-p3a-role-gate.mjs';
import { backoffState } from '../public/nova/muse-backend-producers.mjs';
import { assembleP3CEvidence } from '../public/nova/muse-p3bc-closeout.mjs';
import { audit1229, semanticDistribution329, probeIndistinguishable }
  from '../public/nova/muse-wiring-semantics.mjs';
import { executorSessionGate } from '../public/nova/muse-wiring-envelope.mjs';
import { executeWrite, snapshotExpanded }
  from '../public/nova/muse-wiring-write.mjs';

test('batch94-1 core-order null 入参 invalid 不抛', () => {
  const r = derivePaperOrder(null);
  assert.equal(r.status, 'invalid');
  assert.equal(r.order, null);
  assert.equal(derivePaperOrder('x').status, 'invalid');
});

test('batch94-2 core-freshness null 入参 undecided 不抛', () => {
  assert.equal(classifyFreshness(null).status, 'undecided');
  const p = produceCoreFreshness(null);
  assert.equal(p.status, 'undecided');
  assert.deepEqual(p.gated.poolsView, []);
  assert.equal(p.gated.matchesPayload, null);
});

test('batch94-3 radar-offline null 入参 invalid 不抛', () => {
  assert.equal(computeRadarOffline(null).status, 'invalid');
});

test('batch94-4 closure3 null 降空/execute null 不抛/配置钳制', async () => {
  const loop = createIsolatedWriteLoop(null);
  assert.equal((await loop.execute(null)).state, 'needs-confirm');
  const r = await loop.execute({ route: '/api/paper', role: 'edit',
    body: { action: 'start', accountId: 'a' }, confirmed: true,
    subject: 'u1', idempotencyKey: 'key-9401' });
  assert.equal(r.state, 'missing');
  assert.equal(r.countsAsReal, false);
  // 天文 timeout/ttl/cap 钳制后正常路径仍可走通
  let store = {};
  const ok = createIsolatedWriteLoop({
    timeoutMs: 1e15, recordTtlMs: 1e15, maxRecords: 1e15,
    apply: async (route, body) => { store = { ...body };
      return { ok: true, ...body }; },
    readback: async () => ({ items: [{ ...store }] }) });
  const done = await ok.execute(
    { route: '/api/fast-stock-moves/watch', role: 'edit',
      body: { code: '600000', enabled: true }, confirmed: true,
      subject: 'u1', idempotencyKey: 'key-9402' });
  assert.equal(done.ok, true);
});

test('batch94-5 closure5 null 降空/run null 拒绝/fetchers 畸形', async () => {
  // 05: null 配置无角色统一 unknown，先 permission-denied 不跑 fetcher。
  assert.equal((await createCandidateChain(null)
    .run({ poolId: 'p', code: '600000' })).status, 'permission-denied');
  assert.equal((await createCandidateChain({ fetchers: 'x',
    timeoutMs: 1e15 }).run(null)).status, 'rejected');
});

test('batch94-6 64 裁决 null/字符串载荷降空可达不误降', async () => {
  const a = await summarizeAdjudication64(null);
  assert.equal(a.entryReachable, 53); assert.equal(a.retired, 11);
  assert.equal(a.signoffDelta, 0);
  const b = await summarizeAdjudication64(
    { payloadByRoute: 'x', ctx: null });
  assert.equal(b.entryReachable, 53); assert.equal(b.retired, 11);
  assert.equal(b.convertsToComplete, 0);
});

test('batch94-7 板块/指数取数 null 入参 missing 不抛', async () => {
  assert.equal((await fetchSinaIndustryBoards(null)).status, 'missing');
  assert.equal((await fetchSinaIndexes(null)).status, 'missing');
});

test('batch94-8 role-gate null 入参 fail-closed 拒绝不抛', () => {
  const r = checkP3aClaims(null);
  assert.equal(r.ok, false);
  assert.equal(r.role, 'unknown');
});

test('batch94-9 backoff 小数/天文 cap/未来失败时点不产出', () => {
  assert.equal(backoffState(null).value, null);
  assert.equal(backoffState({ failures: 1.5 }).value, null);
  assert.equal(backoffState(
    { failures: 1, baseMs: 1e15, capMs: 1e15 }).value, null);
  const now = Date.now();
  assert.equal(backoffState({ failures: 1,
    lastFailureAt: now + 1e13, now }).value, null);
  assert.equal(backoffState({ failures: 3, baseMs: 1000 })
    .value.delayMs, 4000);
});

test('batch94-10 p3bc 组装 null/options null 不送审不抛', () => {
  const a = assembleP3CEvidence(null);
  assert.equal(a.ok, false);
  assert.equal(a.readyForMainReview, false);
  const b = assembleP3CEvidence(
    { items: [], revision: 'x', options: null });
  assert.equal(b.ok, false);
  assert.equal(b.signoffAllowed, false);
});

test('batch94-11 语义审计畸形清单/条目/signedCount 不抛不冒充', () => {
  const a = audit1229(null);
  assert.equal(a.byLedger.signed453.total, 453);
  const b = audit1229({ fourStateItems: 'abc',
    bindings329: [null], signedCount: '5' });
  assert.equal(b.invalidEntries, 2);
  assert.equal(b.byLedger.signed453.total, 453);
  const c = audit1229({ signedCount: 1e9 });
  assert.equal(c.byLedger.signed453.total, 453);
  const d = semanticDistribution329('abc');
  assert.equal(d.total, 0);
  assert.equal(d.invalidEntries, 1);
  assert.equal(semanticDistribution329([null]).total, 0);
  assert.deepEqual(probeIndistinguishable(null, () => ({}), {}), []);
});

test('batch94-12 会话门 null/权威抛错/弱 ok 均 fail-closed', () => {
  assert.equal(executorSessionGate(null).ok, false);
  assert.equal(executorSessionGate({ role: 'edit', session: {},
    authority: { gate() { throw new Error('boom'); } } }).ok, false);
  assert.equal(executorSessionGate({ role: 'edit', session: {},
    authority: { gate: () => ({ ok: 'yes' }) } }).ok, false);
  assert.equal(executorSessionGate({ role: 'edit', session: {},
    authority: { gate: () => ({ ok: true, role: 'edit' }) } }).ok, false);
  const { session, sessionAuthority } = ownerWriteSession();
  assert.equal(executorSessionGate({ role: 'edit', session, authority: sessionAuthority }).ok, true);
});

test('batch94-13 前端写 null 入参 disabled 不抛', async () => {
  const r = await executeWrite(null);
  assert.equal(r.ok, false);
  assert.equal(r.state, 'disabled');
});

test('batch94-14 snapshot opts null 降默认/天文上限钳制', () => {
  assert.deepEqual(snapshotExpanded({ a: 1 }, null),
    { ok: true, value: { a: 1 } });
  const big = { a: Array.from({ length: 5000 }, (_, i) => i) };
  assert.equal(snapshotExpanded(big,
    { maxNodes: 1e15, maxChars: 1e15 }).ok, true);
  assert.equal(snapshotExpanded(big, { maxNodes: 10 }).ok, false);
});
