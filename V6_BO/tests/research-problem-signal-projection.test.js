'use strict';
// DTL 检测结果进学习闭环（消费侧兼容投影）专项测试。
// 输入形状按 #1069 review-case-contract / aggregateReviewDiagnosticsHistory
// 与 #1077 stratifiedEvaluation 的真实产物构造；本层不造样本、不写状态。
const test = require('node:test');
const assert = require('node:assert/strict');
const { projectDetectionSignals } = require('../src/core/research-problem-signal-projection');
const H = c => c.repeat(64);
const caseRow = (type, extra = {}) => ({
  code: '600000', freezeHash: H('a'), role: type === 'correct-rejection' || type === 'missed' ? 'blocked' : 'selected',
  type, learningEligible: ['success', 'failure', 'missed', 'correct-rejection'].includes(type),
  changePct: type === 'failure' || type === 'correct-rejection' ? -3 : 6,
  target: '2026-12-11', horizonDays: 5,
  thresholds: { successPct: 0, missedPct: 5 }, inScanScope: false,
  missedReason: type === 'missed' ? 'normal-exclusion' : null,
  exclusionKind: type === 'correct-rejection' || type === 'missed' ? 'quote-gate' : null,
  exclusionKindStatus: type === 'correct-rejection' || type === 'missed' ? 'known' : 'missing',
  reason: null, ...extra,
});

test('四类案例进投影：pending-owner-ruling、方向区分、去重幂等、不改输入', () => {
  const cases = ['success', 'failure', 'missed', 'correct-rejection']
    .map((t, i) => caseRow(t, { freezeHash: H(String(i + 1)), code: '60000' + i }));
  const input = { asOf: Date.parse("2026-12-12T00:00:00+08:00"), cases: [...cases, cases[1]] }; // 同身份同内容重复
  const snapshot = JSON.stringify(input);
  const out = projectDetectionSignals(input);
  assert.equal(JSON.stringify(input), snapshot);
  assert.equal(out.counts.accepted, 4);
  assert.equal(out.counts.duplicateOccurrencesIgnored, 1);
  assert.deepEqual(out, projectDetectionSignals(input)); // 重复执行幂等
  for (const s of out.signals) {
    assert.equal(s.status, 'pending-owner-ruling');
    assert.equal(s.intakeCompatible, false);
    assert.equal(s.intakeRequestPreview.submittable, false);
    assert.equal(s.autoPromotion, false);
    assert.equal(s.validationPlan.cohortDisjointFromDiscovery, true);
    assert.match(s.signalId, /^[a-f0-9]{64}$/);
  }
  const byType = Object.fromEntries(out.signals.map(s => [s.source.caseType, s.direction]));
  assert.equal(byType.success, 'investigate-confirmation');
  assert.equal(byType['correct-rejection'], 'investigate-confirmation');
  assert.equal(byType.failure, 'investigate-defect');
  assert.equal(byType.missed, 'investigate-defect');
  // classify 产物形状 {cases:[...]} 同样可消费
  assert.equal(projectDetectionSignals({ cases: { cases } }).counts.accepted, 4);
});

test('资格复验 fail-closed：unknown/普通未命中/资格标志/排除冲突/身份缺失全拒绝且原因可追溯', () => {
  const rows = [
    caseRow('unknown', { freezeHash: H('1'), reason: 'exclusion-reason-missing' }),
    caseRow('ordinary-non-hit', { freezeHash: H('2'), role: 'near' }),
    caseRow('failure', { freezeHash: H('3'), learningEligible: false }),
    caseRow('failure', { freezeHash: H('4'), learningEligible: 'true' }),
    caseRow('failure', { freezeHash: H('5'), learningEligible: undefined }),
    caseRow('correct-rejection', { freezeHash: H('6'), exclusionKindStatus: 'unknown-kind', exclusionKind: null }),
    caseRow('correct-rejection', { freezeHash: H('7'), exclusionKind: 'invented-kind' }),
    caseRow('failure', { freezeHash: H('8'), reason: 'duplicate-case-conflict' }),
    caseRow('failure', { freezeHash: 'not-a-hash' }),
    caseRow('failure', { freezeHash: H('9'), type: 'invented-type' }),
  ];
  const out = projectDetectionSignals({ cases: rows });
  assert.equal(out.counts.accepted, 0);
  assert.equal(out.counts.rejected, rows.length);
  const reasons = out.rejected.map(r => r.reason);
  for (const r of ['case-type-unknown-not-learning-eligible',
    'ordinary-non-hit-not-learning-eligible', 'learning-eligible-flag-not-true',
    'exclusion-kind-unknown-or-conflict', 'case-identity-conflict-reason-present',
    'case-identity-or-original-hash-missing-or-invalid', 'case-type-unknown-or-invalid'])
    assert.ok(reasons.includes(r), r);
  assert.equal(reasons.filter(r => r === 'learning-eligible-flag-not-true').length, 3);
});

test('同身份内容冲突整组拒绝，不取先到/后到', () => {
  const a = caseRow('failure'), b = caseRow('success'); // 同 freezeHash/code/horizon
  const out = projectDetectionSignals({ cases: [a, b] });
  assert.equal(out.counts.accepted, 0);
  assert.equal(out.counts.conflictingIdentities, 1);
  assert.equal(out.rejected[0].reason, 'identity-conflict-same-identity-different-content');
});

test('假设草案复验保留原文本/预算；与同案例合并草案优先；不合格草案拒绝', () => {
  const draft = { status: 'pending-owner-ruling', caseType: 'failure', learningEligible: true,
    code: '600000', originalHash: H('a'), horizonDays: 5, draftFingerprint: H('b'),
    hypothesis: '特征X与失败相关', target: '不重叠cohort复现', refutation: '未复现',
    budget: { maxTrials: 7 }, changePct: -3,
    classificationEvidence: { derivedType: 'failure', role: 'selected', changePct: -3,
      horizonDays: 5, thresholds: { successPct: 0, missedPct: 5 },
      exclusionKind: null, exclusionKindStatus: 'missing', inScanScope: false, missedReason: null },
    discoveryCaseRefs: [{ freezeHash: H('a'), code: '600000', role: 'selected', horizonDays: 5 }] };
  const out = projectDetectionSignals({ cases: [caseRow('failure')], hypothesisDrafts: [draft] });
  assert.equal(out.counts.accepted, 1);
  assert.equal(out.counts.mergedDraftOverCase, 1);
  assert.equal(out.signals[0].signalKind, 'hypothesis-draft');
  assert.equal(out.signals[0].hypothesis, '特征X与失败相关');
  assert.deepEqual(out.signals[0].budget, { maxTrials: 7 });
  const bad = projectDetectionSignals({ hypothesisDrafts: [
    { ...draft, status: 'rejected' }, { ...draft, originalHash: H('c'), learningEligible: false },
    { ...draft, originalHash: H('d'), caseType: 'unknown' }] });
  assert.equal(bad.counts.accepted, 0);
  assert.deepEqual(bad.rejected.map(r => r.reason).sort(),
    ['case-type-unknown-not-learning-eligible', 'draft-not-pending-owner-ruling',
     'learning-eligible-flag-not-true']);
});

const stratified = (status, extra = {}) => ({
  groups: [{ id: 'g1', horizon: 5, commonSamples: 80, inputFingerprint: H('e'),
    systems: [{ system: 'selected', conclusionId: H('f'),
      timeWindow: { status, splitDate: '2026-11-01', differencePct: -2.5, conclusive: true,
        ci95Pct: [-4, -1], reason: status === 'inconclusive' ? '区间含零' : null } }] }],
  conclusions: [{ id: H('f'), status: 'active', verificationStatus: 'unverified',
    inputFingerprint: H('e'), promotionEligible: false, ...extra }],
});

test('退化进投影且未验证不晋级；inconclusive/improved/unknown 原样保留', () => {
  const out = projectDetectionSignals({ stratified: stratified('degraded') });
  assert.equal(out.counts.accepted, 1);
  assert.equal(out.signals[0].signalKind, 'strategy-degradation');
  assert.equal(out.signals[0].source.verificationStatus, 'unverified');
  assert.equal(out.signals[0].promotionEligible, false);
  assert.equal(out.signals[0].status, 'pending-owner-ruling');
  for (const st of ['inconclusive', 'improved', 'unknown']) {
    const r = projectDetectionSignals({ stratified: stratified(st) });
    assert.equal(r.counts.accepted, 0, st);
    assert.equal(r.retained.length, 1, st);
    assert.equal(r.retained[0].status, st);
  }
  // 已撤回结论 / 指纹冲突 fail-closed
  assert.equal(projectDetectionSignals({ stratified: stratified('degraded', { status: 'withdrawn' }) })
    .rejected[0].reason, 'conclusion-withdrawn-or-inactive');
  assert.equal(projectDetectionSignals({ stratified: stratified('degraded', { inputFingerprint: H('9') }) })
    .rejected[0].reason, 'conclusion-input-fingerprint-conflict');
});

test('跨日重复错误进投影；unknown 码拒绝；未重复保留', () => {
  const history = { conflictingIdentities: 1,
    byWarningCode: [
      { code: 'scan-evidence-incomplete', occurrenceCount: 3, dayCount: 3, repeated: true,
        days: ['2026-12-08', '2026-12-09', '2026-12-10'], freezeHashes: [H('1'), H('2')],
        daysTruncated: 0, freezeHashesTruncated: 0 },
      { code: 'unknown-warning-code', occurrenceCount: 4, dayCount: 4, repeated: true,
        days: [], freezeHashes: [] },
      { code: 'sector-concentration', occurrenceCount: 1, dayCount: 1, repeated: false,
        days: ['2026-12-10'], freezeHashes: [H('3')] }],
    byFailureKind: [
      { code: 'missing', occurrenceCount: 2, dayCount: 2, repeated: true,
        days: ['2026-12-09', '2026-12-10'], freezeHashes: [H('4')] }] };
  const out = projectDetectionSignals({ diagnosticsHistory: history });
  assert.equal(out.counts.accepted, 2);
  assert.ok(out.signals.every(s => s.signalKind === 'repeated-error'
    && s.objectiveProposed === 'repeated-review-error-v1'));
  assert.equal(out.rejected[0].reason, 'unknown-warning-code-not-learning-eligible');
  assert.equal(out.retained[0].status, 'not-repeated');
});

test('空输入/cohort=0 不造信号；采纳清单逐项待裁定；原入口再导出', () => {
  const out = projectDetectionSignals({});
  assert.equal(out.status, 'no-eligible-signal');
  assert.equal(out.counts.accepted, 0);
  assert.equal(out.adoption.intakeCompatible, false);
  assert.ok(out.adoption.requiredRulings.length >= 5);
  for (const r of out.adoption.requiredRulings) {
    assert.ok(r.owner && r.field && r.question && r.receiptRequired);
  }
  const intake = require('../src/core/research-problem-intake');
  assert.equal(typeof intake.projectDetectionSignals, 'function');
  assert.equal(intake.projectDetectionSignals({}).counts.accepted, 0);
  // 原入口准入语义不变：投影 objective 不被 register 接受（不假装采纳）
  assert.throws(() => intake.registerResearchProblem('/nonexistent', {
    action: 'register-research-problem', requestId: 'projection_probe_1',
    expectedRevision: 0, evidence: [], hypothesis: 'x', validUntil: Date.now() + 1000,
  }, { beforeCommit: () => true }), { code: 'PROBLEM_INPUT' });
});

test('重分类复验：伪造资格/证据不一致/超预算草案/退化CI含零全拒绝', () => {
  // 伪造资格：仅自报 type+learningEligible、无证据
  let out = projectDetectionSignals({ cases: [
    { type: 'success', learningEligible: true, code: '600000', freezeHash: H('a'), reason: null }] });
  assert.equal(out.counts.accepted, 0);
  assert.equal(out.rejected[0].reason, 'case-evidence-incomplete-for-reclassification');
  // 自报与证据派生不一致
  out = projectDetectionSignals({ cases: [
    caseRow('failure', { freezeHash: H('1'), changePct: 6 }),
    caseRow('correct-rejection', { freezeHash: H('2'), exclusionKind: null, exclusionKindStatus: 'missing' }),
    caseRow('missed', { freezeHash: H('3'), role: 'near', exclusionKind: null, exclusionKindStatus: 'missing' }),
  ] });
  assert.equal(out.counts.accepted, 0);
  assert.deepEqual(out.rejected.map(r => r.reason),
    ['case-reclassification-mismatch', 'case-evidence-incomplete-for-reclassification',
     'case-reclassification-mismatch']);
  // classify 外层 thresholds 可供无内嵌阈值的案例复验；冲突拒绝
  const bare = caseRow('failure'); delete bare.thresholds;
  assert.equal(projectDetectionSignals({ cases: { cases: [bare], thresholds: { successPct: 0, missedPct: 5 } } })
    .counts.accepted, 1);
  assert.equal(projectDetectionSignals({ cases: { cases: [caseRow('failure')], thresholds: { successPct: -9, missedPct: 5 } } })
    .rejected[0].reason, 'case-thresholds-conflict');
  // 草案：无 classificationEvidence / 超预算（>20）拒绝；20 可
  const draft = { status: 'pending-owner-ruling', caseType: 'failure', learningEligible: true,
    code: '600000', originalHash: H('a'), horizonDays: 5, hypothesis: 'h', target: 't',
    refutation: 'r', budget: { maxTrials: 7 } };
  out = projectDetectionSignals({ hypothesisDrafts: [draft] });
  assert.equal(out.rejected[0].reason, 'case-evidence-incomplete-for-reclassification');
  const ev = { derivedType: 'failure', role: 'selected', changePct: -3, horizonDays: 5,
    thresholds: { successPct: 0, missedPct: 5 }, exclusionKind: null,
    exclusionKindStatus: 'missing', inScanScope: false, missedReason: null };
  assert.equal(projectDetectionSignals({ hypothesisDrafts: [
    { ...draft, classificationEvidence: ev, budget: { maxTrials: 21 } }] })
    .rejected[0].reason, 'trial-budget-exceeds-cap');
  assert.equal(projectDetectionSignals({ hypothesisDrafts: [
    { ...draft, classificationEvidence: ev, budget: { maxTrials: 1000000000 } }] })
    .rejected[0].reason, 'trial-budget-exceeds-cap');
  assert.equal(projectDetectionSignals({ hypothesisDrafts: [
    { ...draft, classificationEvidence: ev, budget: { maxTrials: 20 } }] }).counts.accepted, 1);
  // 退化 CI：含零 / 方向相反 / diff 在区间外 / conclusive 非 true / 畸形
  const deg = tw => { const x = stratified('degraded');
    Object.assign(x.groups[0].systems[0].timeWindow, tw); return projectDetectionSignals({ stratified: x }); };
  for (const tw of [{ ci95Pct: [-4, 0.5] }, { ci95Pct: [-4, 0] },
      { differencePct: 2.5, ci95Pct: [1, 4] }, { ci95Pct: [-1, -0.5] },
      { conclusive: false }, { ci95Pct: [-4] }, { ci95Pct: ['-4', -1] },
      { ci95Pct: [-1, -4] }]) {
    const r = deg(tw);
    assert.equal(r.counts.accepted, 0, JSON.stringify(tw));
    assert.equal(r.rejected[0].reason, 'degradation-ci-contains-zero-or-invalid', JSON.stringify(tw));
  }
  assert.equal(deg({}).counts.accepted, 1); // 合法退化仍可进投影
});

test('深层证据校验：退化结论缺失/重复证据不一致/草案引用借用/极端自报全拒绝', () => {
  // 退化：结论不在 stratified 输出内、splitDate 无效、commonSamples 不足
  let x = stratified('degraded'); x.conclusions = [];
  assert.equal(projectDetectionSignals({ stratified: x }).rejected[0].reason,
    'conclusion-not-found-in-stratified-output');
  x = stratified('degraded'); x.groups[0].systems[0].timeWindow.splitDate = 'not-a-date';
  assert.equal(projectDetectionSignals({ stratified: x }).rejected[0].reason,
    'degradation-evidence-incomplete');
  x = stratified('degraded'); x.groups[0].commonSamples = 1;
  assert.equal(projectDetectionSignals({ stratified: x }).rejected[0].reason,
    'degradation-evidence-incomplete');
  // 重复错误：dayCount 与 days 对不上 / 无冻结身份 / 次数少于天数
  const hist = g => ({ byWarningCode: [g], byFailureKind: [] });
  const base = { code: 'scan-evidence-incomplete', occurrenceCount: 3, dayCount: 3,
    repeated: true, days: ['2026-12-08', '2026-12-09', '2026-12-10'],
    freezeHashes: [H('1')], daysTruncated: 0, freezeHashesTruncated: 0 };
  assert.equal(projectDetectionSignals({ diagnosticsHistory: hist(base) }).counts.accepted, 1);
  for (const bad of [{ ...base, dayCount: 99 }, { ...base, days: [] },
      { ...base, freezeHashes: [] }, { ...base, occurrenceCount: 2 },
      { ...base, days: ['2026-12-08', 'bad-day', '2026-12-10'] }]) {
    const r = projectDetectionSignals({ diagnosticsHistory: hist(bad) });
    assert.equal(r.counts.accepted, 0, JSON.stringify(bad));
    assert.equal(r.rejected[0].reason, 'repeated-error-evidence-inconsistent');
  }
  // 草案发现集引用借用他人身份拒绝
  const ev = { derivedType: 'failure', role: 'selected', changePct: -3, horizonDays: 5,
    thresholds: { successPct: 0, missedPct: 5 }, exclusionKind: null,
    exclusionKindStatus: 'missing', inScanScope: false, missedReason: null };
  const draft = { status: 'pending-owner-ruling', caseType: 'failure', learningEligible: true,
    code: '600000', originalHash: H('a'), horizonDays: 5, hypothesis: 'h', target: 't',
    refutation: 'r', budget: { maxTrials: 3 }, classificationEvidence: ev,
    discoveryCaseRefs: [{ freezeHash: H('b'), code: '600001', role: 'selected', horizonDays: 5 }] };
  assert.equal(projectDetectionSignals({ hypothesisDrafts: [draft] }).rejected[0].reason,
    'draft-discovery-ref-mismatch');
  // 极端阈值/不可能涨跌幅/代码格式自报拒绝
  for (const bad of [caseRow('success', { thresholds: { successPct: -999, missedPct: 5 } }),
      caseRow('failure', { changePct: -150 }), caseRow('failure', { code: 'ABC' })]) {
    assert.equal(projectDetectionSignals({ cases: [bad] }).counts.accepted, 0);
  }
});

test('intake readiness consumer: re-verified, read-only, pending ruling, no writes', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const intake = require('../src/core/research-problem-intake');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-signal-intake-'));
  fs.chmodSync(dir, 0o700);
  try {
    const out = intake.reviewDetectionSignalIntake(dir,
      { cases: [caseRow('failure'), caseRow('unknown')] }, { asOf: Date.now() });
    assert.equal(out.status, 'pending-owner-ruling');
    assert.equal(out.signals.length, 1);
    assert.equal(out.signals[0].submittable, false);
    assert.equal(out.signals[0].alreadyRegisteredHypothesis, false);
    assert.ok(out.signals[0].requiredReceiptFields.includes('objective'));
    assert.equal(out.writesPerformed, false);
    assert.equal(out.autoPromotion, false);
    assert.equal(fs.readdirSync(dir).length, 0); // nothing written
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
