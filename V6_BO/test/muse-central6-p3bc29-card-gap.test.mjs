// 中央集成路6：P3-BC 21已接+8内部证据组装(29) 与 40卡 gap 孤儿收口。
// 原反例：内部8/外部7 自报项冒充、空证据、串证、卡号大小写、
// C36 本地归属、语义未知/贴载荷不计不显、批量漏计四项。
import test from 'node:test';
import assert from 'node:assert/strict';
import { P3BC36_EVIDENCE_SPEC, P3BC36_REVIEW_CANDIDATE_IDS,
  assembleP3bc29Evidence, P3BC29_WIRED21_IDS,
  P3BC29_INTERNAL8_IDS, P3BC29_EXTERNAL7_IDS, P3BC29_IDS }
  from '../public/nova/muse-p3bc36-evidence.mjs';
import { createAuthoritativeDenominator, createIsolatedEntryRegistry,
  sha256Hex } from '../public/nova/muse-p3bc21-authority.mjs';
import { cardGapEvidenceSummary, formatCardGapSummary,
  judgeAllCardGaps } from '../public/nova/muse-card-gap.mjs';
import { evidenceDisplay, formatEvidenceDisplay, evidenceDisplayAll }
  from '../public/nova/muse-card-evidence-display.mjs';
import { auditCard } from '../public/nova/muse-card-evidence.mjs';
const NOW = Date.parse('2026-12-19T10:00:00Z');
const REV = 'rev-1';
const artifactContent = id => `artifact:${REV}:${id}`;
const OPT = { nowMs: NOW, today: '2026-12-19', revision: REV,
  denominators: {
    indicators: createAuthoritativeDenominator({ kind: 'indicators',
      ids: Array.from({ length: 268 }, (_, i) => `ind-${i + 1}`),
      revision: REV, sourceRef: 'main-roster/indicators', issuedAt: NOW - 60000 }),
    features: createAuthoritativeDenominator({ kind: 'features',
      ids: Array.from({ length: 117 }, (_, i) => `feat-${i + 1}`),
      revision: REV, sourceRef: 'main-roster/features', issuedAt: NOW - 60000 }),
  },
  isolatedEntries: createIsolatedEntryRegistry([{ entryRef: 'isolated-entry-1',
    environment: 'isolated', productionTouched: false, revision: REV,
    sourceRef: 'main-entry/isolated-1', criticalPath: ['open', 'pool', 'stock'] }]),
  artifactResolver: ref => { const id = String(ref).replace(/^ev-/, '');
    return { content: artifactContent(id), id, revision: REV }; } };
// 中等21 齐备 payload（同 p3bc-remaining36 正例口径）。
const PAYLOADS = {
  ACT01: { query: '600000', generation: 1, displayedGeneration: 1, items: [{ code: '600000' }] },
  ACT02: { filters: { sector: 'bank' }, beforeCount: 10, afterCount: 1, items: [{ code: '600000' }] },
  ACT03: { quoteAtBefore: 1000, quoteAtAfter: 2000, receivedAt: 3000, claimedRefreshed: true },
  ACT06: { from: 'market', to: 'stock', stack: ['market', 'pool', 'stock'] },
  ACT07: { stack: ['market', 'pool'], restoredState: { scroll: 10 }, savedState: { scroll: 10 } },
  ACT08: { selectedDay: '2026-12-18', displayedDay: '2026-12-18', generation: 1, displayedGeneration: 1 },
  ACT09: { historyDay: '2026-12-18', today: '2026-12-19', isHistoricalLabel: true },
  ACT10: { code: '600000', period: 'week', previousPeriod: 'day', barPeriod: 'week',
    bars: [{ day: '2026-12-11', code: '600000' }, { day: '2026-12-18', code: '600000' }] },
  ACT12: { mode: 'live', previousMode: 'history', displayedMode: 'live',
    dataDay: '2026-12-18', displayedDay: '2026-12-18' },
  ACT13: { sequence: ['医药', '科技', '半导体'], displayedCode: '000001',
    lastCode: '000001', staleShown: false },
  UI07: { accountId: 'a', ledgerRows: [{ id: 'l1', accountId: 'a' }],
    rejectedRows: [], page: 1, pageSize: 10, total: 1 },
  REPORT03: { cardsTotal: 40, cardsChecked: 40, unchecked: 0 },
  REPORT04: { indicatorsTotal: 268, indicatorsChecked: 268, evidenceMissing: 0 },
  REPORT11: { featuresBefore: 117, featuresAfter: 117, removed: [] },
  '80.i': { categories: ['selected', 'unselected-outperformer', 'excluded-good',
    'excluded-bad'].map(kind => ({ kind, count: 5 })) },
  REPORT01: { modules: Array.from({ length: 12 }, (_, i) =>
    ({ name: String(i + 1).padStart(2, '0'), checked: true, issues: 0 })) },
  REPORT02: { sources: [{ id: 'tencent', coveragePct: 99, staleRatePct: 1,
    conflictRatePct: 0, asOf: '2026-12-19' }] },
  REPORT07: { flows: [{ name: 'market-to-review', steps: 5, passedSteps: 5, ranAt: OPT.nowMs }] },
  REPORT12: { issues: [{ id: 'i1', rootCause: 'x', fix: 'y', verified: true, evidenceRef: 'ev-1' }] },
  SITE05: { entryKind: 'isolated', entryRef: 'isolated-entry-1', productionTouched: false,
    steps: [{ name: 'open', passed: true }, { name: 'pool', passed: true }, { name: 'stock', passed: true }] },
  OUT01: { version: 'v1', packageHash: 'a'.repeat(64), testedSteps: ['install', 'smoke'],
    rollbackPlan: 'rollback to previous package', testedRevision: 'r1', packageRevision: 'r1' },
};
const item = (id, i, over = {}) => ({ id, revision: REV,
  provenance: P3BC36_EVIDENCE_SPEC[id].provenance[0],
  capturedAt: OPT.nowMs - 60000, evidenceRef: `ev-${id}`,
  evidenceHash: sha256Hex(artifactContent(id)),
  payload: PAYLOADS[id], ...over });
const medium21 = () => P3BC36_REVIEW_CANDIDATE_IDS.map((id, i) => item(id, i));


test('29 对账：21已接+8内部互斥，+外部7=36，编号全列', () => {
  assert.equal(P3BC29_WIRED21_IDS.length, 21);
  assert.deepEqual([...P3BC29_INTERNAL8_IDS],
    ['STATE01','STATE02','STATE03','STATE04','STATE05','STATE06',
     'STATE08','UI05']);
  assert.deepEqual([...P3BC29_EXTERNAL7_IDS],
    ['ACT11','ACT17','REPORT08','REPORT06','REPORT10','80.p','OUT06']);
  assert.equal(new Set(P3BC29_IDS).size, 29);
  assert.equal(new Set([...P3BC29_IDS, ...P3BC29_EXTERNAL7_IDS]).size, 36);
  assert.deepEqual([...P3BC29_WIRED21_IDS].sort(),
    [...P3BC36_REVIEW_CANDIDATE_IDS].sort());
});

test('21齐备+8隔离组装：29可交中央复核，外部7 pending不签收', () => {
  const b = assembleP3bc29Evidence(
    { items: medium21(), revision: REV, options: OPT });
  assert.equal(b.wired21Ready, true, b.reason);
  assert.equal(b.internal8IsolatedReady, true);
  assert.deepEqual(b.internal8.isolatedOkIds, [...P3BC29_INTERNAL8_IDS]);
  assert.equal(b.ready29ForCentralReview, true, b.reason);
  assert.equal(b.readyForMainReview, false);
  assert.equal(b.signoffAllowed, false);
  assert.equal(b.formalSignoffDelta, 0);
  assert.equal(b.countsAsReal, false);
  assert.deepEqual(b.external7.pendingIds, [...P3BC29_EXTERNAL7_IDS]);
  assert.ok(b.internal8.results.every(r => r.proof === 'isolated'
    && r.countsAsReal === false));
  const ui05 = b.internal8.results.find(r => r.id === 'UI05');
  assert.deepEqual(ui05.scenarios.map(s => s.scenario),
    ['ok','change-clears','late-response','cross-day']);
  assert.ok(ui05.scenarios.every(s => s.ok));
  // 指纹确定性
  const again = assembleP3bc29Evidence(
    { items: medium21(), revision: REV, options: OPT });
  assert.equal(again.bundleFingerprint, b.bundleFingerprint);
});

test('空证据：8内部隔离仍组装，21缺失如实，29不就绪', () => {
  const b = assembleP3bc29Evidence(
    { items: [], revision: REV, options: OPT });
  assert.equal(b.internal8IsolatedReady, true);
  assert.equal(b.wired21Ready, false);
  assert.equal(b.ready29ForCentralReview, false);
  assert.equal(b.counts.wiredMissing, 21);
  assert.equal(b.wired21.missing.length, 21);
});

test('内部8/外部7 自报项冒充+未知+缺revision：fail-closed', () => {
  const fake = id => ({ id, revision: REV, provenance: 'real-device',
    capturedAt: OPT.nowMs - 1000, evidenceRef: `ev-${id}`,
    evidenceHash: sha256Hex(artifactContent(id)),
    payload: { realDevice: true } });
  for (const extra of [fake('STATE01'), fake('UI05'), fake('ACT11'),
      fake('OUT06'), { id: 'NOPE' }, { id: '__proto__' }]) {
    const b = assembleP3bc29Evidence(
      { items: [...medium21(), extra], revision: REV, options: OPT });
    assert.equal(b.ready29ForCentralReview, false, extra.id);
    assert.equal(b.signoffAllowed, false);
  }
  const b = assembleP3bc29Evidence({ items: [...medium21(),
    fake('STATE01'), fake('ACT11')], revision: REV, options: OPT });
  assert.deepEqual(b.misplacedInternal, ['STATE01']);
  assert.deepEqual(b.misplacedExternal, ['ACT11']);
  assert.equal(assembleP3bc29Evidence({ items: [] })
    .ready29ForCentralReview, false);
  assert.equal(assembleP3bc29Evidence({ items: 'x', revision: REV })
    .ready29ForCentralReview, false);
  // 拒绝信封证据项不送审
  const items = medium21();
  items[0] = { ...items[0], payload: { ok: false } };
  assert.equal(assembleP3bc29Evidence(
    { items, revision: REV, options: OPT }).wired21Ready, false);
});

test('40卡 gap+evidence+tier 合并出口：对账/分布/归属全列', () => {
  const s = cardGapEvidenceSummary({}, { role: 'view' });
  assert.equal(s.cards, 40);
  assert.equal(s.reconciliation.ok, true);
  assert.deepEqual(s.byGapVerdict, { 'contract-full-routes': 5,
    'contract-partial-routes': 17, 'note-only': 12,
    'no-evidence': 5, 'local-no-route': 1 });
  assert.deepEqual(s.byTier,
    { simple: 5, medium: 17, complex: 17, local: 1 });
  assert.equal(s.ownerQueue['main-engine-contract'].length, 34);
  assert.deepEqual(s.ownerQueue['login-real-response'],
    ['C01','C03','C05','C12','C18']);
  assert.deepEqual(s.ownerQueue['owner-confirm'], ['C36']);
  assert.equal(s.totals.missingFieldInstances, 293);
  assert.equal(s.totals.retiredInstances, 4);
  assert.equal(s.totals.noteFieldsAbsentTotal, 31);
  assert.equal(s.totals.skippedRouteInstances, 126);
  assert.equal(s.totals.semanticUnknownInstances, 0);
  assert.equal(s.totals.semanticUnknownUniqueFields, 0);
  assert.deepEqual(s.totals.cardsWithSemanticUnknown, []);
  assert.equal(s.responseVerifiedCards, 0);
  assert.equal(s.formallyAcceptedNew, 0);
  assert.equal(s.wiredToEntry, false); // 待中央接 candidate/hub
  assert.ok(s.perCard.every(c => c.responseVerified === false
    && c.nextAction && c.displayText.includes('responseVerified=false')));
  assert.equal(s.dispatchQueue.length, 40);
  assert.equal(s.dispatchQueue.at(-1).cardId, 'C36');
  const text = formatCardGapSummary(s);
  assert.ok(text.includes('main-engine-contract 34')
    && text.includes('responseVerified=0/40'));
  assert.ok(formatCardGapSummary(null).includes('不可用'));
  // 与 gap 真源逐卡一致（防合并层口径漂移）
  const g = judgeAllCardGaps();
  for (const c of s.perCard) {
    const src = g.perCard.find(x => x.cardId === c.cardId);
    assert.equal(c.gapVerdict, src.verdict, c.cardId);
    assert.equal(c.primaryOwner, src.primaryOwner, c.cardId);
  }
});

test('display 整改：卡号归一/C36归属/语义未知/敏感/ok-total', () => {
  assert.equal(evidenceDisplay(' c01 ', {}, { role: 'view' }).cardId, 'C01');
  assert.notEqual(evidenceDisplay('c01', {}, { role: 'view' }).verdict,
    'unknown-card');
  const c36 = evidenceDisplay('C36', { '/api/state': { ok: true } },
    { role: 'view' });
  assert.ok(!c36.gaps.join('').includes('待主工程补契约'));
  assert.ok(!auditCard('C36').gaps.join('').includes('待主工程补契约'));
  const c06 = evidenceDisplay('C06', {}, { role: 'view' });
  assert.equal(c06.semanticUnknown, 0);
  assert.ok(!formatEvidenceDisplay(c06).includes('字段含义未收录'));
  assert.ok(formatEvidenceDisplay(c06).includes('契约字段已见'));
  const all = evidenceDisplayAll({}, { role: 'view' });
  assert.equal(all.skippedRouteInstances, 126);
  assert.equal(all.semanticUnknownUniqueFields, 0);
  // 贴载荷不计：skipped 路由带载荷须列名（view 角色找一卡实测）
  const c03 = evidenceDisplay('C03',
    { '/api/wash-trend': { ok: true, rows: [] } }, { role: 'view' });
  assert.deepEqual(c03.payloadNotCountedRoutes, ['/api/wash-trend']);
  assert.ok(formatEvidenceDisplay(c03).includes('贴载荷不计完成1条'));
  assert.equal(evidenceDisplayAll(
    { C03: { '/api/wash-trend': { ok: true } } }, { role: 'view' })
    .payloadNotCountedInstances, 1);
});
