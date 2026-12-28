// 10卡片证据永久回归：畸形 ctx/opts/展示对象不抛错、不假展示。
import test from 'node:test';
import assert from 'node:assert/strict';
import { auditCard, auditOfflineSample }
  from '../public/nova/muse-card-evidence.mjs';
import { evidenceDisplay, evidenceDisplayAll, formatEvidenceDisplay }
  from '../public/nova/muse-card-evidence-display.mjs';

test('10-cards: 卡号归一与畸形 ctx/opts 降级未判定不抛错', () => {
  assert.equal(auditCard(' c01 ').status, 'binding-only');
  assert.equal(auditCard('c01').cardId, 'C01');
  assert.equal(evidenceDisplay('C01', {}, null).verdict, 'missing');
  assert.equal(evidenceDisplayAll(null, null).cards, 40);
  assert.equal(evidenceDisplayAll('x', []).responseVerifiedCards, 0);
  assert.equal(auditOfflineSample('C01', { code: '600000' }, null)
    .sampleState, 'unmatched');
});

test('10-cards: 畸形展示对象不抛错且不显假比率/假计数', () => {
  const text = formatEvidenceDisplay({ verdict: 'missing',
    tier: 'simple', evidenceLevel: 'contract', contractFieldCount: 1,
    semanticUnknown: {}, payloadNotCountedRoutes: 'x',
    sensitiveFieldCount: '2', fieldSummary: { ok: 99, total: 5 } });
  assert.ok(!text.includes('99/5'));
  assert.ok(text.includes('汇总口径异常，未判定'));
  assert.ok(!text.includes('字段含义未收录'));
  assert.ok(text.includes('responseVerified=false'));
});
