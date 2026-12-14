'use strict';
// DTL slice F2: research-loop breakpoints — adopted hypothesis drafts enter
// the original experiment entry as a new kind, validation results (incl.
// refuted/failed) accumulate into the original knowledge index, and both
// stay research-only (no promotion, no formal strategy/weight change, no
// decision context). All inputs are explicit synthetic fixtures.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const E = require('../src/core/research-experiment-entry');
const S = require('../src/core/research-workspace-store');
const W = require('../src/core/research-workspace');
const K = require('../src/core/research-knowledge-index');
const { classifyReviewCases, buildHypothesisDraft } = require('../src/core/review-case-contract');

function root(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-loop-f2-'));
  fs.chmodSync(dir, 0o700); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const NOW = Date.now();
function draft(code = '000001', freeze = 'a'.repeat(64)) {
  const c = classifyReviewCases([{ code, freezeHash: freeze, role: 'selected',
    windows: [{ status: 'observed', changePct: -2, target: '2026-01-05', horizonDays: 5 }] }],
    { successPct: 0, missedPct: 5, horizonDays: 5 }).cases[0];
  const d = buildHypothesisDraft(c, { hypothesis: '入选后收低形态在不重叠窗口可重复',
    target: '不重叠成熟 cohort 多数仍收低', refutation: '多数未收低则推翻',
    budget: { maxTrials: 3 } });
  assert.equal(d.status, 'pending-owner-ruling');
  return d;
}
const receipt = (d, extra = {}) => ({ owner: 'QS/C', decision: 'adopted',
  receiptId: 'qs-ruling-f2-1', decidedAt: NOW - 1000, validUntil: NOW + 30 * 86400000,
  draftFingerprint: d.draftFingerprint, objective: 'review-case-learning-v1', ...extra });
const validation = { metric: 'changePct', direction: 'at-most', thresholdPct: 0,
  minSamples: 3, minSupportRate: 0.6 };
const adoptInput = d => ({ draft: d, receipt: receipt(d), experimentId: 'case-hyp-1',
  validation, budget: { maxTrials: 2, maxInputRows: 20 } });
// Synthetic H5 validation windows: each spans five subsequent weekdays,
// starts after the preceding target, and has already closed. These fixtures
// exercise the original research contract, not an authenticated exchange
// calendar or actual independent market samples.
const validationWindows = [
  ['2026-01-05', '2026-01-12'],
  ['2026-01-13', '2026-01-20'],
  ['2026-01-21', '2026-01-28'],
  ['2026-01-29', '2026-02-05'],
  ['2026-02-06', '2026-02-13'],
  ['2026-03-02', '2026-03-09'],
];
const row = (n, changePct, extra = {}) => ({ code: '00000' + n,
  freezeHash: String(n).repeat(64), originDate: validationWindows[n - 1][0],
  targetDate: validationWindows[n - 1][1],
  horizonDays: 5, changePct, matured: true, ...extra });
const auth = () => ({ beforeCommit: () => true, now: Date.now() });

test('adoption fail-closed: no receipt, wrong fingerprint, expired, no authority, tampered draft write nothing', t => {
  const dir = root(t), d = draft();
  const attempts = [
    () => E.adoptHypothesisDraft(dir, { draft: d }, auth()),
    () => E.adoptHypothesisDraft(dir, { ...adoptInput(d),
      receipt: receipt(d, { draftFingerprint: 'b'.repeat(64) }) }, auth()),
    () => E.adoptHypothesisDraft(dir, { ...adoptInput(d),
      receipt: receipt(d, { validUntil: NOW - 1 }) }, auth()),
    () => E.adoptHypothesisDraft(dir, { ...adoptInput(d),
      receipt: receipt(d, { owner: 'DTL' }) }, auth()),
    () => E.adoptHypothesisDraft(dir, { ...adoptInput(d),
      receipt: receipt(d, { autoPromotion: true }) }, auth()),
    () => E.adoptHypothesisDraft(dir, adoptInput(d), { now: NOW }),
    () => E.adoptHypothesisDraft(dir, adoptInput(d), { beforeCommit: () => false, now: NOW }),
    () => E.adoptHypothesisDraft(dir, { ...adoptInput(d),
      draft: { ...d, hypothesis: '篡改后的假设' } }, auth()),
    () => E.adoptHypothesisDraft(dir, { ...adoptInput(d),
      draft: { ...d, status: 'adopted' } }, auth()),
    () => E.adoptHypothesisDraft(dir, { ...adoptInput(d),
      budget: { maxTrials: 4, maxInputRows: 20 } }, auth()),
    () => E.adoptHypothesisDraft(dir, { ...adoptInput(d),
      validation: { ...validation, minSupportRate: 0.5 } }, auth()),
  ];
  for (const fn of attempts) assert.throws(fn);
  assert.equal(S.readEvents(dir).length, 0, 'fail-closed adoption must not write');
  assert.equal(E.readHypothesisAdoptions(dir).adoptions.length, 0);
});

test('adopted draft registers review-case-hypothesis under original entry; replay idempotent; conflict refused', t => {
  const dir = root(t), d = draft();
  // Original workspace settings entry is the actual consumer path.
  const out = W.saveSettings(dir, { action: 'adopt-hypothesis-draft', value: adoptInput(d) },
    { beforeCommit: () => true });
  assert.equal(out.status, 'adopted-research-experiment-registered');
  assert.equal(out.experimentRegistered, true);
  assert.equal(out.autoPromotion, false); assert.equal(out.canTrade, false);
  const again = E.adoptHypothesisDraft(dir, adoptInput(d), auth());
  assert.equal(again.reused, true); assert.equal(again.registrationReused, true);
  assert.equal(again.registrationId, out.registrationId);
  assert.throws(() => E.adoptHypothesisDraft(dir,
    { draft: d, receipt: receipt(d, { decision: 'rejected', receiptId: 'qs-ruling-f2-2' }) },
    auth()), /不同采纳回执/);
  const adoptions = E.readHypothesisAdoptions(dir);
  assert.equal(adoptions.adoptions.length, 1);
  assert.equal(adoptions.adoptions[0].decision, 'adopted');
  assert.equal(adoptions.invalid.length, 0);
  const view = W.workspaceView(dir, {}, {});
  assert.equal(view.hypothesisAdoptions.adoptions.length, 1);
  assert.equal(view.hypothesisAdoptions.autoPromotion, false);
  const diag = view.diagnostics.find(x => x.type === E.ADOPTION);
  assert.equal(diag.status, 'adopted-research-experiment-registered');
  assert.equal(diag.valid, true);
});

test('rejected ruling archives receipt only, registers no experiment, cannot run', t => {
  const dir = root(t), d = draft('000002', 'c'.repeat(64));
  const out = E.adoptHypothesisDraft(dir,
    { draft: d, receipt: receipt(d, { decision: 'rejected' }) }, auth());
  assert.equal(out.status, 'rejected-by-owner-ruling');
  assert.equal(out.experimentRegistered, false);
  assert.equal(E.readExperimentResults(dir).registrations, 0);
  assert.throws(() => E.runReviewCaseHypothesisExperiment(dir, 'case-hyp-1', []), /未登记/);
  assert.throws(() => E.adoptHypothesisDraft(dir,
    { draft: d, receipt: receipt(d, { decision: 'rejected' }), experimentId: 'x' }, auth()),
    /驳回回执不得携带/);
});

test('validation verdicts: supported, refuted, insufficient; discovery overlap/future/conflict fail and consume trial', t => {
  const dir = root(t), d = draft();
  E.adoptHypothesisDraft(dir, adoptInput(d), auth());
  const supported = E.runReviewCaseHypothesisExperiment(dir, 'case-hyp-1',
    [row(1, -3), row(2, -1), row(3, 2), row(4, -0.5)], auth());
  assert.equal(supported.summary.verdict, 'supported-research-only');
  assert.equal(supported.summary.samples, 4); assert.equal(supported.summary.support, 3);
  assert.equal(supported.summary.cohortDisjointFromDiscovery, true);
  assert.equal(supported.summary.independentSamplesCertified, false);
  assert.equal(supported.autoPromotion, false);
  // Discovery freeze reuse is self-proof and must fail (trial consumed).
  assert.throws(() => E.runReviewCaseHypothesisExperiment(dir, 'case-hyp-1',
    [row(1, -3, { freezeHash: d.originalHash })], auth()), /发现集冻结重叠/);
  const read = E.readExperimentResults(dir);
  assert.equal(read.results.length, 2);
  assert.equal(read.results[1].status, 'failed-research-experiment');
  assert.throws(() => E.runReviewCaseHypothesisExperiment(dir, 'case-hyp-1',
    [row(1, -3)], auth()), /预算已耗尽/);

  const dir2 = root(t), d2 = draft('000003', 'd'.repeat(64));
  E.adoptHypothesisDraft(dir2, { ...adoptInput(d2), experimentId: 'case-hyp-2',
    budget: { maxTrials: 3, maxInputRows: 20 } }, auth());
  const refuted = E.runReviewCaseHypothesisExperiment(dir2, 'case-hyp-2',
    [row(1, 3), row(2, 2), row(3, -1), row(4, 1)], auth());
  assert.equal(refuted.summary.verdict, 'refuted-research-only');
  const few = E.runReviewCaseHypothesisExperiment(dir2, 'case-hyp-2',
    [row(5, -3)], auth());
  assert.equal(few.summary.verdict, 'inconclusive-insufficient-samples');
  assert.throws(() => E.runReviewCaseHypothesisExperiment(dir2, 'case-hyp-2',
    [row(6, -3, { targetDate: '2999-01-01', originDate: '2998-12-31' })], auth()), /非未来/);
});

test('direct registration of new kind still requires adopted receipt parameters', t => {
  const dir = root(t), d = draft();
  assert.throws(() => E.registerExperiment(dir, { experimentId: 'direct-1',
    kind: 'review-case-hypothesis',
    hypothesis: { statement: 'h', falsification: 'r' },
    budget: { maxTrials: 1, maxInputRows: 10 },
    parameters: { draftFingerprint: d.draftFingerprint, caseType: d.caseType, code: d.code,
      originalHash: d.originalHash, horizonDays: d.horizonDays,
      adoption: { owner: 'QS', decision: 'pending', receiptId: 'x',
        decidedAt: NOW - 1000, validUntil: NOW + 86400000,
        objective: 'review-case-learning-v1' }, validation } }), /采纳回执/);
});

test('H5 validation rejects a one-day outcome, a different horizon and an immature declaration', t => {
  for (const extra of [{ targetDate: '2026-01-06' }, { horizonDays: 1 }, { matured: false }]) {
    const dir = root(t), d = draft();
    E.adoptHypothesisDraft(dir, adoptInput(d), auth());
    assert.throws(() => E.runReviewCaseHypothesisExperiment(dir, 'case-hyp-1',
      [row(1, -3, extra)], auth()), /须成熟、同期限、非未来/);
    const read = E.readExperimentResults(dir);
    assert.equal(read.results.length, 1);
    assert.equal(read.results[0].status, 'failed-research-experiment');
    assert.equal(read.results[0].trialNumber, 1);
  }
});

test('validation result accumulates into original knowledge index; research-only, never decision context', t => {
  const dir = root(t), d = draft();
  E.adoptHypothesisDraft(dir, adoptInput(d), auth());
  const run = E.runReviewCaseHypothesisExperiment(dir, 'case-hyp-1',
    [row(1, 3), row(2, 2), row(3, -1), row(4, 1)], auth());
  assert.equal(run.summary.verdict, 'refuted-research-only');
  const proj = E.projectExperimentKnowledgeSource(dir, run.resultId);
  assert.equal(proj.status, 'available-for-knowledge-registration');
  assert.equal(proj.source.type, 'experiment-result');
  assert.equal(proj.adoption.decisionEligible, false);
  // Original record-knowledge entry, explicit validUntil + writer authority.
  const saved = W.saveSettings(dir, { action: 'record-knowledge',
    requestId: 'f2_knowledge_record_1', expectedRevision:
      S.readEvents(dir).filter(e => e.kind === 'diagnostic').length,
    value: { sourceId: run.resultId, previousId: null, validUntil: NOW + 30 * 86400000 } },
    { beforeCommit: () => true });
  assert.match(saved.hash, /^[a-f0-9]{64}$/);
  const index = K.readKnowledgeIndex(dir, { asOf: Date.now() });
  assert.equal(index.rows.length, 1);
  const rowK = index.rows[0];
  assert.equal(rowK.type, 'experiment-result');
  assert.equal(rowK.status, 'current-research');
  assert.equal(rowK.usableForResearch, true);
  assert.equal(rowK.decisionEligible, false);
  assert.equal(rowK.canTrain, false); assert.equal(rowK.autoPromotion, false);
  assert.equal(rowK.summary.resultSummary.verdict, 'refuted-research-only');
  assert.equal(rowK.priceBasis, null);
  assert.deepEqual(index.current.map(r => r.type), ['experiment-result']);
  // Symbol view surfaces it by case code, decision context never does.
  assert.equal(K.readKnowledgeIndex(dir, { asOf: Date.now(), symbol: '000001' }).rows.length, 1);
  const ctx = K.readKnowledgeForDecision(dir, { symbol: '000001', provider: 'tencent',
    priceBasis: 'unadjusted', decisionAt: Date.now(), asOf: Date.now() });
  assert.equal(ctx.available, 0);
  // Workspace view consumes both projections.
  const view = W.workspaceView(dir, {}, {});
  assert.equal(view.knowledgeIndex.rows[0].type, 'experiment-result');
  assert.equal(view.experimentResults.results[0].summary.verdict, 'refuted-research-only');
  // Withdrawal keeps history, ends current use.
  W.saveSettings(dir, { action: 'withdraw-knowledge',
    requestId: 'f2_knowledge_withdraw_1', expectedRevision:
      S.readEvents(dir).filter(e => e.kind === 'diagnostic').length,
    value: { recordId: saved.hash } }, { beforeCommit: () => true });
  const after = K.readKnowledgeIndex(dir, { asOf: Date.now() });
  assert.equal(after.rows[0].status, 'withdrawn');
  assert.deepEqual(after.current, []);
});

test('orphan experiment result cannot enter knowledge; failed attempt can (negative knowledge)', t => {
  const dir = root(t);
  const orphan = S.appendEvent(dir, 'diagnostic',
    { schemaVersion: 1, mode: E.RESULT, registrationId: 'a'.repeat(64),
      experimentId: 'ghost', kind: 'review-case-hypothesis', trialNumber: 1,
      hypothesisFingerprint: 'b'.repeat(64), parametersFingerprint: 'c'.repeat(64),
      researchOnly: true, canTrade: false, canNotify: false, productionWeightsChanged: false,
      canTrain: false, autoPromotion: false, rankingAuthorized: false, verifiedLive: false,
      sourceAuthenticityVerified: false, summary: { verdict: 'supported-research-only' } },
    { requestId: 'exp_result_ghost_f2' });
  assert.throws(() => W.saveSettings(dir, { action: 'record-knowledge',
    requestId: 'f2_knowledge_orphan_1', expectedRevision: 1,
    value: { sourceId: orphan.hash, previousId: null, validUntil: NOW + 86400000 } },
    { beforeCommit: () => true }), /原知识来源/);
  assert.equal(K.readKnowledgeIndex(dir, { asOf: Date.now() }).rows.length, 0);

  const d = draft();
  E.adoptHypothesisDraft(dir, adoptInput(d), auth());
  assert.throws(() => E.runReviewCaseHypothesisExperiment(dir, 'case-hyp-1',
    [row(1, -3, { freezeHash: d.originalHash })], auth()), /重叠/);
  const failed = E.readExperimentResults(dir).results
    .find(r => r.status === 'failed-research-experiment');
  assert.ok(failed);
  W.saveSettings(dir, { action: 'record-knowledge',
    requestId: 'f2_knowledge_failed_1', expectedRevision:
      S.readEvents(dir).filter(e => e.kind === 'diagnostic').length,
    value: { sourceId: failed.id, previousId: null, validUntil: NOW + 30 * 86400000 } },
    { beforeCommit: () => true });
  const index = K.readKnowledgeIndex(dir, { asOf: Date.now() });
  assert.equal(index.rows.length, 1);
  assert.equal(index.rows[0].summary.status, 'failed-research-experiment');
  assert.equal(index.rows[0].usableForResearch, true);
  assert.equal(index.rows[0].decisionEligible, false);
});
