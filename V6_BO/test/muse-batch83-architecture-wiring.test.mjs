// batch83：本地并行线模块接判定真源原反例回归。
// 拒绝回包（ok=false 等）不得在任一模块报正常/通过/接线完成。
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractField } from '../public/nova/muse-p2a-fdget158.mjs';
import { p2bGuard, c13Guard } from '../public/nova/muse-p2b-permission-guard.mjs';
import { p3aPayloadGate } from '../public/nova/muse-p3a-write-classify.mjs';
import { p3bcCheck, assembleP3CEvidence } from '../public/nova/muse-p3bc-closeout.mjs';
import { auditMarketTimeliness, BATCH82_IDS } from '../public/nova/muse-batch82-market-timeliness.mjs';
import { runMarketPoolStockFlow } from '../public/nova/muse-flow-market-pool-stock.mjs';
import { executeTieredCard } from '../public/nova/muse-card-wiring-tiers.mjs';
import { verifyCardWithTier } from '../public/nova/muse-card-tier-verify.mjs';
import { dispatchIntegrated } from '../public/nova/muse-integration-hub.mjs';
import { linkFourDomainCore } from '../public/nova/muse-radar-review-paper-risk-core.mjs';

test('p2a 拒绝回包字段不消费', () => {
  const r = extractField({ ok: false, ts: '2026-12-19T10:00:00Z' }, 'FD003');
  assert.equal(r.state, 'rejected');
  assert.equal(r.value, null);
});

test('p2b 拒绝载荷守卫不放行', () => {
  assert.equal(p2bGuard('C13', { ok: false, role: 'edit', action: 'logout',
    clearedProtectedState: true, staleResponseRestored: false }).state, 'rejected');
  assert.equal(c13Guard({ status: 'error', role: 'edit', action: 'logout',
    clearedProtectedState: true, staleResponseRestored: false }).state, 'rejected');
});

test('p3a ack/回读拒绝闸门', () => {
  assert.equal(p3aPayloadGate({ ok: false }), false);
  assert.equal(p3aPayloadGate({ ok: true }), true);
});

test('p3bc 拒绝载荷不复核、拒绝证据不送审', () => {
  const r = p3bcCheck('ACT01', { ok: false });
  assert.equal(r.state, 'rejected');
  assert.equal(r.closeoutReady, false);
  const a = assembleP3CEvidence({ expectedIds: ['X1'], revision: 'r1',
    items: [{ id: 'X1', status: 'passed', evidenceRef: 'e', revision: 'r1', ok: false }] });
  assert.equal(a.readyForMainReview, false);
});

test('batch82 市场时效 ok 非真值拒绝', () => {
  const r = auditMarketTimeliness(BATCH82_IDS[0], { ok: false });
  assert.notEqual(r.state, 'pass');
  assert.equal(r.ok, false);
});

test('flow 市场/十四/36 拒绝回包未判定', () => {
  const r = runMarketPoolStockFlow({ code: '600000', day: '2026-12-19',
    market: { ok: false, indices: [{ name: '上证', price: 3000 }] },
    analyzePayload: { ok: false }, analyzeCode: '600000',
    strategy36Payload: { ok: false }, strategy36Code: '600000' });
  const byStep = Object.fromEntries(r.steps.map(s => [s.step, s.state]));
  assert.equal(byStep.market, 'undecided');
  assert.equal(byStep.fourteen, 'undecided');
  assert.equal(byStep.rules36, 'undecided');
  assert.equal(r.state, 'undecided');
});

test('card tiers 拒绝路由不计接线完成', async () => {
  const client = { api: async () => ({ ok: false }) };
  const r = await executeTieredCard(client, 'C01', { code: '600000', role: 'edit' });
  assert.notEqual(r.wiringState, 'wiring-complete-offline');
  assert.ok(r.routeOutcomes.every(o => !['ok', 'ready'].includes(o.state)));
  assert.ok(Array.isArray(r.rejectedRoutes));
  assert.equal(r.responseVerified, false);
});

test('card tier verify 拒绝载荷 verdict=rejected 且不计', () => {
  const auditRoutes = verifyCardWithTier('C01', {}, { role: 'edit' })
    .routeOutcomes.map(o => o.path);
  const payloads = Object.fromEntries(auditRoutes.map(p => [p, { ok: false }]));
  const r = verifyCardWithTier('C01', payloads, { role: 'edit' });
  assert.equal(r.verdict, 'rejected');
  assert.ok(r.routeOutcomes.every(o => !o.payloadCounted));
});

test('integration hub 拒绝载荷统一派发不放行', () => {
  const r = dispatchIntegrated('FD003', { ok: false, ts: '2026-12-19T10:00:00Z' });
  assert.equal(r.state, 'rejected');
  assert.equal(r.route, 'truth-source-gate');
});

test('四域核心拒绝回包整包隔离', () => {
  const r = linkFourDomainCore({ code: '600000', today: '2026-12-19',
    paperPayload: { ok: false }, holdingsPayload: { status: 'error' } });
  assert.ok(r.rejectedPayloads.includes('paperPayload'));
  assert.ok(r.rejectedPayloads.includes('holdingsPayload'));
  assert.notEqual(r.status, 'complete');
});
