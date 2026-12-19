import test from 'node:test';
import assert from 'node:assert/strict';
import { auditAllCards, auditCard, auditOfflineSample } from '../public/nova/muse-card-evidence.mjs';

test('card-evidence: 40卡三层证据口径统一,绑定不冒充回包验收', () => {
  const a = auditAllCards();
  assert.equal(a.cards, 40);
  assert.equal(a.contractCards, 22);
  assert.equal(a.noteCards, 12); // batch4 的11卡 + C14 补绑
  assert.deepEqual(a.noEvidenceCards, ['C20', 'C21', 'C26', 'C34', 'C35', 'C36']);
  assert.equal(a.uniqueContractBindings, 268);
  assert.equal(a.perCardContractFieldSum, 297); // 共享路由重复计,须与唯一数分开
  assert.equal(a.noteFieldTotal, 31);
  assert.equal(a.uniqueRoutes, 105);
  assert.equal(a.routesWithContractFields, 32);
  assert.equal(a.routesWithoutContractFields, 73);
  assert.equal(a.responseVerifiedCards, 0);
  assert.ok(a.perCard.every(c => c.responseVerified === false));
});

test('card-evidence: 语义映射口径正确,未知字段如实列', () => {
  const a = auditAllCards();
  assert.equal(a.semanticKnown, 253);
  assert.equal(a.semanticUnknownFields.length, 15);
  assert.equal(a.sensitiveFieldCount, 5);
  const c01 = auditCard('C01');
  assert.equal(c01.evidenceLevel, 'contract');
  assert.equal(c01.status, 'binding-only');
  assert.ok(c01.contractFieldCount > 0);
});

test('card-evidence: C14 note证据补绑,无证据卡与拒绝样本不计证据', () => {
  const c14 = auditCard('C14');
  assert.equal(c14.evidenceLevel, 'note');
  assert.deepEqual(c14.noteFields, ['ticket', 'otpToken']);
  const c20 = auditCard('C20');
  assert.equal(c20.status, 'no-evidence');
  assert.equal(auditCard('C99').status, 'unknown-card');
  assert.equal(auditOfflineSample('C01', { ok: false }).sampleState, 'rejected');
  assert.equal(auditOfflineSample('C01', null).sampleState, 'missing');
  const s = auditOfflineSample('C01', { snapshotDay: '2026-12-18' });
  assert.equal(s.sampleState, 'sample-present');
  assert.equal(s.responseVerified, false);
});
