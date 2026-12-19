// P3-BC 子集验收证据回归（2026-12-19）：全49 规格（简单13 新增+
// 36 复用）、34 候选齐备可交复核、子集不冒充全量、自报/串证/串版/
// 过期不送审、外部阻断15 不解除、缺口清单、跨包回归、永不自签。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  P3BC_EV_IDS, P3BC_EV_SPEC, P3BC_EV_SIMPLE13_IDS,
  P3BC_EV_REVIEW_CANDIDATE_IDS, P3BC_EV_EXTERNAL_BLOCKED_IDS,
  validateP3bcEvidenceItem, assembleP3bcEvidence,
  p3bcEvidenceGaps, compareP3bcEvidenceBundles, p3bcEvidenceSummary,
} from '../public/nova/muse-p3bc-ev.mjs';
import { P3B_IDS, P3C_IDS } from '../public/nova/muse-p3bc-closeout.mjs';

import {
  createAuthoritativeDenominator, createIsolatedEntryRegistry, sha256Hex,
} from '../public/nova/muse-p3bc21-authority.mjs';
const H = n => String(n).padStart(64, '0');
// P3-BC21 真源注入夹具：合成名册/入口注册表/原件仅模拟主工程注入
// 通道（268/117 为既有夹具规模，非权威数值确认，E3 仍待主工程）。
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

// 换版须同步换真源（名册/入口/原件 revision 绑定，旧版真源不放行新版证据）。
const optForRev = rev => ({ ...OPT, revision: rev,
  denominators: {
    indicators: createAuthoritativeDenominator({ kind: 'indicators',
      ids: Array.from({ length: 268 }, (_, i) => `ind-${i + 1}`),
      revision: rev, sourceRef: 'main-roster/indicators', issuedAt: NOW - 60000 }),
    features: createAuthoritativeDenominator({ kind: 'features',
      ids: Array.from({ length: 117 }, (_, i) => `feat-${i + 1}`),
      revision: rev, sourceRef: 'main-roster/features', issuedAt: NOW - 60000 }),
  },
  isolatedEntries: createIsolatedEntryRegistry([{ entryRef: 'isolated-entry-1',
    environment: 'isolated', productionTouched: false, revision: rev,
    sourceRef: 'main-entry/isolated-1', criticalPath: ['open', 'pool', 'stock'] }]),
  artifactResolver: ref => { const id = String(ref).replace(/^ev-/, '');
    return { content: `artifact:${rev}:${id}`, id, revision: rev }; } });
const itemRev = (x, rev) => ({ ...x, revision: rev,
  evidenceHash: sha256Hex(`artifact:${rev}:${x.id}`) });
const PAYLOADS = {
  // 简单13
  ACT04: { expanded: true, contentVisible: true, collapsedHeight: 40, expandedHeight: 200 },
  ACT05: { page: 1, pageSize: 2, total: 3, items: [{ code: '600000' }, { code: '000001' }], count: 2, hasMore: true },
  ACT16: { width: 375, failed: true, retryVisible: true, retryCount: 1, succeededAfterRetry: true },
  UI02: { prototypeHash: 'a'.repeat(64), previewHash: 'a'.repeat(64), checksPassed: 10, checksTotal: 10 },
  UI03: { pagesCompared: 10, pagesTotal: 10, mismatches: 0 },
  UI04: { modules: 12, demoDataRemaining: 0, missingFilled: 0 },
  UI08: { receiptId: 'rc1', taskId: 'task-1', cancelState: 'cancel-requested', claimedStopped: false },
  UI09: { archiveDay: '2026-12-18', receiverId: 'r1', configRejected: true, rejectReason: 'bad-config' },
  UI10: { templateId: 't1', version: 'v1', readbackVersion: 'v1', deleted: true, replayed: true, replayRejected: true },
  UI11: { page: 1, pageSize: 2, total: 3, items: [{ code: '600000' }, { code: '000001' }], count: 2,
    generation: 2, displayedGeneration: 2, returnedPage: 1 },
  REPORT13: { items: [{ id: 'x', status: 'blocked', plan: 'p', nextWindow: '2026-12-20' }] },
  REPORT14: { version: 'v6', commit: 'abc1234def',
    evidence: { caseId: 'case-1', log: 'test log line ok', revision: 'abc1234', fingerprint: 'a'.repeat(64) },
    testStats: { total: 10, passed: 10, failed: 0, skipped: 0 } },
  OUT04: { batches: [{ id: 'b1', result: 'passed', dependsOn: [], nextWindow: '2026-12-20' }] },
  // 中等21（同 p3bc36 正例口径）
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
  provenance: P3BC_EV_SPEC[id].provenance[0],
  capturedAt: OPT.nowMs - 60000, evidenceRef: `ev-${id}`,
  evidenceHash: sha256Hex(artifactContent(id)),
  payload: PAYLOADS[id], ...over });
const candidates34 = () => P3BC_EV_REVIEW_CANDIDATE_IDS.map((id, i) => item(id, i));

test('规格覆盖全49：B28+C21，简单13/候选34/外部阻断15', () => {
  assert.equal(P3BC_EV_IDS.length, 49);
  assert.deepEqual([...P3BC_EV_IDS], [...P3B_IDS, ...P3C_IDS]);
  assert.equal(P3BC_EV_SIMPLE13_IDS.length, 13);
  assert.equal(P3BC_EV_REVIEW_CANDIDATE_IDS.length, 34);
  assert.equal(P3BC_EV_EXTERNAL_BLOCKED_IDS.length, 15);
  assert.deepEqual(Object.keys(PAYLOADS).sort(),
    [...P3BC_EV_REVIEW_CANDIDATE_IDS].sort());
  for (const id of P3BC_EV_IDS) {
    assert.ok(P3BC_EV_SPEC[id].provenance.length, id);
    assert.ok(!P3BC_EV_SPEC[id].provenance.includes('self-reported'), id);
    assert.ok(!P3BC_EV_SPEC[id].provenance.includes('fixture'), id);
  }
  // 简单13 来源收紧：正式入口/包产物/权威名册，不接受自报
  assert.deepEqual([...P3BC_EV_SPEC.UI02.provenance],
    ['package-artifact', 'formal-entry-replay']);
  assert.ok(P3BC_EV_SPEC.UI04.provenance.includes('authoritative-roster'));
  assert.equal(P3BC_EV_SPEC.ACT04.externalBlocker, null);
  assert.ok(P3BC_EV_SPEC.STATE01.externalBlocker);
  assert.ok(P3BC_EV_SPEC.OUT06.externalBlocker);
});

test('全49：34 候选齐备可交复核，阻断15 未解除、永不自签', () => {
  const b = assembleP3bcEvidence({ items: candidates34(), revision: REV, options: OPT });
  assert.equal(b.reviewSubsetReady, true, b.reason);
  assert.equal(b.scopeReady, true);
  assert.equal(b.readyForMainReview, false);
  assert.equal(b.signoffAllowed, false);
  assert.equal(b.formalSignoffDelta, 0);
  assert.equal(b.counts.readyForReview, 34);
  assert.equal(b.counts.externalBlocked, 15);
  assert.equal(b.counts.simple, 13);
  assert.equal(b.missing.length, 15); // 阻断条缺席如实登记
  assert.equal(b.counts.readyBucketB + b.counts.readyBucketC, 34);
  // 指纹确定性 + 改 payload 变指纹
  const again = assembleP3bcEvidence({ items: candidates34(), revision: REV, options: OPT });
  assert.equal(again.bundleFingerprint, b.bundleFingerprint);
  const changed = candidates34();
  changed[0] = { ...changed[0], payload: { ...changed[0].payload, query: '000001',
    items: [{ code: '000001' }] } };
  assert.notEqual(assembleP3bcEvidence(
    { items: changed, revision: REV, options: OPT }).bundleFingerprint,
    b.bundleFingerprint);
  const s = p3bcEvidenceSummary(b);
  assert.equal(s.reviewCandidates, 34);
  assert.equal(s.readyForReview, 34);
  assert.equal(s.signoffAllowed, false);
});

test('子集：齐备只算 subsetReady，不冒充全量；含阻断/范围外不就绪', () => {
  const sub = ['ACT04', 'UI02', 'REPORT13'];
  const items = sub.map((id, i) => item(id, i));
  const b = assembleP3bcEvidence(
    { items, revision: REV, subsetIds: sub, options: OPT });
  assert.equal(b.subsetReady, true, b.reason);
  assert.equal(b.scope, 'subset');
  assert.equal(b.isFull49, false);
  assert.equal(b.readyForMainReview, false);
  assert.equal(b.reviewSubsetReady, false);
  // 子集含外部阻断条：即使提交来源标注也不就绪
  const withBlocked = assembleP3bcEvidence({ revision: REV, options: OPT,
    subsetIds: ['ACT04', 'STATE01'],
    items: [item('ACT04', 0), { id: 'STATE01', revision: REV,
      provenance: 'fault-injection', capturedAt: OPT.nowMs - 60000,
      evidenceRef: 'ev-STATE01',
      evidenceHash: sha256Hex(artifactContent('STATE01')),
      payload: { injectedState: 'normal',
        trace: [{ stage: 'quote', state: 'normal' }, { stage: 'signal', state: 'normal' }] } }] });
  assert.equal(withBlocked.subsetReady, false);
  assert.equal(withBlocked.blockedExternal[0].provenanceRecorded, true);
  assert.ok(withBlocked.blockedExternal[0].blocker);
  // 范围外条目污染子集 / 子集名册非法 fail-closed
  const polluted = assembleP3bcEvidence({ revision: REV, options: OPT,
    subsetIds: sub, items: [...items, item('ACT05', 50)] });
  assert.equal(polluted.subsetReady, false);
  assert.deepEqual(polluted.outOfScope, ['ACT05']);
  for (const bad of [[], ['ACT04', 'ACT04'], ['NOPE'], ['__proto__'], 'ACT04'])
    assert.equal(assembleP3bcEvidence(
      { items, revision: REV, subsetIds: bad, options: OPT }).scopeReady, false);
});

test('自报来源/串版/过期/串证/重复/未知/无 payload：不送审', () => {
  const base = { revision: REV, nowMs: OPT.nowMs };
  assert.ok(validateP3bcEvidenceItem(item('ACT04', 0, { provenance: 'self-reported' }), base)
    .some(x => x.includes('永不构成证明')));
  assert.ok(validateP3bcEvidenceItem(item('UI02', 0, { provenance: 'real-return' }), base)
    .some(x => x.includes('不满足本条规格')));
  assert.ok(validateP3bcEvidenceItem(item('ACT04', 0, { revision: 'old' }), base)
    .some(x => x.includes('串版')));
  assert.ok(validateP3bcEvidenceItem(item('ACT04', 0, { capturedAt: OPT.nowMs + 3600000 }), base)
    .some(x => x.includes('未来')));
  assert.ok(validateP3bcEvidenceItem(item('ACT04', 0, { capturedAt: OPT.nowMs - 86400000 }),
    { ...base, maxAgeMs: 3600000 }).some(x => x.includes('过期')));
  assert.ok(validateP3bcEvidenceItem({ id: '__proto__' }, base).length);
  assert.ok(validateP3bcEvidenceItem(null, base).length);
  // 自报 status 无 payload
  const noPayload = candidates34();
  noPayload[0] = { ...noPayload[0], payload: undefined, status: 'passed' };
  let b = assembleP3bcEvidence({ items: noPayload, revision: REV, options: OPT });
  assert.equal(b.reviewSubsetReady, false);
  assert.ok(b.notReady.length);
  // 串证 / 重复 / 未知 / 缺 revision
  const dupHash = candidates34();
  dupHash[1] = { ...dupHash[1], evidenceHash: dupHash[0].evidenceHash };
  b = assembleP3bcEvidence({ items: dupHash, revision: REV, options: OPT });
  assert.equal(b.reviewSubsetReady, false);
  assert.ok(b.hashReuse.length);
  b = assembleP3bcEvidence(
    { items: [...candidates34(), item('ACT04', 99)], revision: REV, options: OPT });
  assert.deepEqual(b.duplicates, ['ACT04']);
  assert.equal(b.reviewSubsetReady, false);
  b = assembleP3bcEvidence({ items: [{ id: 'XXX' }], revision: REV, options: OPT });
  assert.deepEqual(b.unknown, ['XXX']);
  b = assembleP3bcEvidence({ items: candidates34(), options: OPT });
  assert.equal(b.scopeReady, false);
  assert.ok(b.reason.includes('revision'));
});

test('缺口清单：逐项状态与下一步，畸形 bundle fail-closed', () => {
  const partial = candidates34().slice(0, 10);
  const b = assembleP3bcEvidence({ items: partial, revision: REV, options: OPT });
  const g = p3bcEvidenceGaps(b);
  assert.equal(g.rows.length, 49);
  assert.equal(g.counts.readyForReview, 10);
  assert.equal(g.counts.blockedExternal, 15);
  assert.equal(g.counts.missing, 24);
  assert.equal(g.signoffAllowed, false);
  const blocked = g.rows.find(r => r.id === 'REPORT08');
  assert.equal(blocked.status, 'blocked-external');
  assert.ok(blocked.nextAction.includes('真机') || blocked.nextAction.length > 3);
  const missingRow = g.rows.find(r => r.status === 'missing');
  assert.ok(missingRow.needs.length);
  assert.equal(p3bcEvidenceGaps(null).rows.length, 0);
  assert.equal(p3bcEvidenceGaps({}).counts, null);
});

test('跨包对比：ready 丢失标 regression，新增/无丢失不误报', () => {
  const full = assembleP3bcEvidence({ items: candidates34(), revision: REV, options: OPT });
  const fewer = assembleP3bcEvidence({ revision: 'rev-2',
    options: optForRev('rev-2'),
    items: candidates34().slice(1).map(x => itemRev(x, 'rev-2')) });
  let c = compareP3bcEvidenceBundles(full, fewer);
  assert.equal(c.regression, true);
  assert.deepEqual(c.readyLost, [P3BC_EV_REVIEW_CANDIDATE_IDS[0]]);
  assert.equal(c.revisionChanged, true);
  assert.equal(c.signoffAllowed, false);
  c = compareP3bcEvidenceBundles(fewer, full);
  assert.equal(c.regression, false);
  assert.equal(c.readyGained.length, 1);
  assert.equal(c.stillBlocked.length, 15);
  c = compareP3bcEvidenceBundles(full, full);
  assert.equal(c.regression, false);
  assert.equal(c.fingerprintChanged, false);
  assert.equal(compareP3bcEvidenceBundles(null, full).regression, true);
});
