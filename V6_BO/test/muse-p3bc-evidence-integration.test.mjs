// 中央集成6 回归（2026-12-19）：muse-p3bc36-evidence（剩余36）+
// muse-p3bc-ev（全49）经集成 hub 中央汇总唯一入口复跑，不只直调
// 两模块。双视图 ready 对账、污染/反例未齐中央降级、子集不冒充
// 全量、外部阻断15 不解除、候选页展示证据规格、永不自签。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  dispatchIntegrated, INTEGRATION_WIRED, P3BC_IDS,
  P3BC_EVIDENCE_WIRING, p3bcEvidenceSpecFor,
  summarizeP3bcEvidenceCentral, P3BC36_COUNTEREXAMPLES,
} from '../public/nova/muse-integration-hub.mjs';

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
// 34 候选齐备 payload（同 p3bc-ev / p3bc36-evidence 正例口径）。
const PAYLOADS = {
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
  provenance: p3bcEvidenceSpecFor(id).provenance[0],
  capturedAt: OPT.nowMs - 60000, evidenceRef: `ev-${id}`,
  evidenceHash: sha256Hex(artifactContent(id)),
  payload: PAYLOADS[id], ...over });
const candidates34 = () => Object.keys(PAYLOADS).map((id, i) => item(id, i));
const central = over => summarizeP3bcEvidenceCentral(
  { items: candidates34(), revision: REV, options: OPT, ...over });

test('接线计数：49=简单13+剩余36，候选34/中等21/阻断15 分开统计', () => {
  assert.deepEqual({ ...P3BC_EVIDENCE_WIRING }, { total49: 49, simple13: 13,
    remaining36: 36, reviewCandidates34: 34, mediumCandidates21: 21,
    externalBlocked15: 15, route: 'p3bc-evidence-central',
    acceptance: 'not-formally-accepted', signoffDelta: 0 });
  assert.equal(INTEGRATION_WIRED.p3bcEvidence49, 49);
  assert.equal(INTEGRATION_WIRED.p3bc36, 36);
  assert.equal(INTEGRATION_WIRED.p3bcEvidenceCandidates, 34);
  assert.equal(INTEGRATION_WIRED.p3bcEvidenceBlocked, 15);
  assert.equal(Object.keys(PAYLOADS).length, 34);
  // 规格查询：大小写归一、原型链编号不误判、36 归属标注
  assert.equal(p3bcEvidenceSpecFor('80.I').id, '80.i');
  assert.equal(p3bcEvidenceSpecFor('__proto__'), null);
  assert.equal(p3bcEvidenceSpecFor('NOPE'), null);
  assert.equal(p3bcEvidenceSpecFor('ACT04').inRemaining36, false);
  assert.equal(p3bcEvidenceSpecFor('REPORT08').inRemaining36, true);
  assert.ok(p3bcEvidenceSpecFor('REPORT08').externalBlocker);
});

test('49 条派发结果带证据规格：来源/所需证据齐全，阻断恰 15', () => {
  let blocked = 0;
  for (const id of P3BC_IDS) {
    const r = dispatchIntegrated(id, {}, OPT);
    assert.equal(r.route, 'p3bc-overlay49', id);
    assert.equal(r.evidence.id, id, id);
    assert.ok(r.evidence.provenance.length, id);
    assert.ok(r.evidence.needs.length, id);
    assert.ok(!r.evidence.provenance.includes('self-reported'), id);
    if (r.evidence.externalBlocker) blocked++;
  }
  assert.equal(blocked, 15);
});

test('全49 中央汇总：34 齐备双视图一致，阻断15 未解除、永不自签', () => {
  const r = central();
  assert.equal(r.route, 'p3bc-evidence-central');
  assert.equal(r.reviewSubsetReady, true, r.reason);
  assert.equal(r.mediumSubsetReady, true, r.reason);
  assert.equal(r.scopeReady, true);
  assert.equal(r.readyForMainReview, false);
  assert.equal(r.consistent, true);
  assert.deepEqual(r.divergentIds, []);
  assert.equal(r.counts.readyForReview, 34);
  assert.equal(r.counts.readyMedium21, 21);
  assert.equal(r.counts.externalBlocked15, 15);
  assert.equal(r.gaps.counts.readyForReview, 34);
  assert.equal(r.gaps.counts.blockedExternal, 15);
  assert.equal(r.summary49.readyForReview, 34);
  assert.equal(r.summary36.readyForReview, 21);
  assert.equal(r.signoffAllowed, false);
  assert.equal(r.formalSignoffDelta, 0);
  // 空包如实缺口，不冒充就绪
  const empty = summarizeP3bcEvidenceCentral(
    { items: [], revision: REV, options: OPT });
  assert.equal(empty.scopeReady, false);
  assert.equal(empty.counts.missing, 49);
  assert.equal(empty.gaps.counts.missing, 34);
  assert.equal(empty.gaps.counts.blockedExternal, 15);
});

test('污染门：未知/跨视图串证时中央降级（36 视图单独看似齐备也不放行）', () => {
  const unknown = central({ items: [...candidates34(), { id: 'XXX' }] });
  assert.equal(unknown.bundle36.mediumSubsetReady, true); // 36 视图已过滤
  assert.equal(unknown.polluted, true);
  assert.equal(unknown.reviewSubsetReady, false);
  assert.equal(unknown.mediumSubsetReady, false);
  assert.equal(unknown.scopeReady, false);
  const reuse = candidates34();
  reuse[0] = { ...reuse[0], evidenceHash: reuse[13].evidenceHash };
  const r2 = central({ items: reuse });
  assert.equal(r2.polluted, true);
  assert.equal(r2.scopeReady, false);
  // 缺 revision fail-closed
  assert.equal(summarizeP3bcEvidenceCentral(
    { items: candidates34(), options: OPT }).scopeReady, false);
});

test('子集/自报/拒绝信封：子集只算 subsetReady，自报与 ok=false 不送审', () => {
  const sub = ['ACT04', 'UI02', 'REPORT13'];
  const r = summarizeP3bcEvidenceCentral({ revision: REV, options: OPT,
    subsetIds: sub, items: sub.map((id, i) => item(id, i)) });
  assert.equal(r.subsetReady, true, r.reason);
  assert.equal(r.reviewSubsetReady, false);
  assert.equal(r.readyForMainReview, false);
  const selfReported = summarizeP3bcEvidenceCentral({ revision: REV,
    options: OPT, subsetIds: ['ACT01'],
    items: [item('ACT01', 0, { provenance: 'self-reported' })] });
  assert.equal(selfReported.subsetReady, false);
  // 中央集成6 信封真接：payload ok=false 即使结构齐备也不送审；
  // UI09 configRejected 等业务拒绝字段是证据数据，不误杀（34 正例已证）。
  const rejected = summarizeP3bcEvidenceCentral({ revision: REV,
    options: OPT, subsetIds: ['ACT01'],
    items: [item('ACT01', 0, { payload: { ...PAYLOADS.ACT01, ok: false } })] });
  assert.equal(rejected.subsetReady, false);
  assert.ok(rejected.bundle49.checks[0].evidenceIssues
    .some(x => x.includes('判定真源拒绝')));
});

test('原反例门 + 跨包回归：复跑未齐中央不就绪，ready 丢失标 regression', () => {
  const ids = Object.keys(P3BC36_COUNTEREXAMPLES);
  assert.ok(ids.length >= 25);
  const incomplete = central({ counterexampleResults:
    ids.slice(1).map(id => ({ id, passed: true, revision: REV })) });
  assert.equal(incomplete.counterexample.replayComplete, false);
  assert.equal(incomplete.reviewSubsetReady, false);
  const complete = central({ counterexampleResults:
    ids.map(id => ({ id, passed: true, revision: REV })) });
  assert.equal(complete.counterexample.replayComplete, true);
  assert.equal(complete.reviewSubsetReady, true, complete.reason);
  const prev = central().bundle49;
  const next = summarizeP3bcEvidenceCentral({ revision: 'rev-2',
    options: optForRev('rev-2'), prevBundle: prev,
    items: candidates34().slice(1).map(x => itemRev(x, 'rev-2')) });
  assert.equal(next.regression.regression, true);
  assert.equal(next.regression.readyLost.length, 1);
  assert.equal(next.signoffAllowed, false);
});

test('候选页展示证据规格：静态规格可见、不回显载荷', () => {
  const html = readFileSync(
    new URL('../public/nova/muse-candidate.html', import.meta.url), 'utf8');
  assert.ok(html.includes('P3-BC 证据规格'), '证据规格须展示');
  assert.ok(html.includes('integrated.evidence.provenance'), '来源须展示');
  assert.ok(html.includes('integrated.evidence.externalBlocker'), '阻断须展示');
  assert.ok(!html.includes('JSON.stringify(integrated.evidence)'),
    '不得整包回显证据对象');
});
