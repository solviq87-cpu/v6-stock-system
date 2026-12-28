// 后台缺口清单专项：21 接线核对/字段路由派生/复杂明细/派生计数/缺陷探针。
import test from 'node:test';
import assert from 'node:assert/strict';
import { backendGapInventory, backendGapSummary, P1A_MEDIUM21_IDS }
  from '../public/nova/muse-backend-gaps.mjs';

test('P1-A中等21全部已接提取器,空载荷不假ready', () => {
  const inv = backendGapInventory();
  assert.equal(inv.p1a.medium21.length, 21);
  assert.deepEqual(inv.p1a.medium21.map(r => r.id), [...P1A_MEDIUM21_IDS]);
  for (const r of inv.p1a.medium21) {
    assert.equal(r.extractorWired, true, r.id);
    assert.notEqual(r.emptyPayloadState, 'ready', r.id);
    assert.ok(r.requiredFields.length > 0, r.id);
    assert.match(r.evidenceRemaining, /真实回包/);
  }
  const fn076 = inv.p1a.medium21.find(r => r.id === 'FN076');
  assert.equal(fn076.route, '/api/research/workspace');
  assert.equal(fn076.method, 'GET');
  assert.equal(inv.p1a.extractionRemaining, 0);
});

test('复杂缺口明细:P1-A22+P2-A52逐字段路由/类型/权限', () => {
  const inv = backendGapInventory();
  assert.equal(inv.p1a.complex22.length, 22);
  assert.equal(inv.p2aComplex52.length, 52);
  for (const r of inv.p2aComplex52) {
    assert.ok(r.route?.startsWith('/api/'), r.id);
    assert.ok(r.path && r.type && r.permission, r.id);
    assert.match(r.evidenceRemaining, /后端/);
  }
});

test('派生计数369与签收0分开,缺陷探针如实', () => {
  const s = backendGapSummary();
  assert.deepEqual(s, { medium21Wired: 21, medium21Total: 21,
    p1aComplex: 22, p2aComplex: 52, remainingDerived: 369,
    externalBlocked: 24, knownDefectsOpen: 0, formallyAcceptedNew: 0 });
  const d = backendGapInventory().knownDefects[0];
  assert.equal(d.id, 'FN100');
  assert.equal(d.envelopeRejected, false);
  assert.equal(d.currentState, 'conflict'); // batch84中央收口:FN100误杀已修
});
