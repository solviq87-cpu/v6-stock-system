'use strict';
/**
 * DTL 42/44/45/54 四类案例类型化合同（可审查实现，待 QS/C 裁定语义）。
 *
 * 现状：dailyDiagnostics 只统计入选失败与 controls 涨跌，buildReviewCaseIndex
 * 只索引 loss/missing/nonexecution/modelCounterexample/pending；成功/失败/
 * 漏选/正确拒绝四类没有统一类型化消费合同，54 假设形成无 case 身份绑定。
 * 本模块在原复盘行（role + windows）之上做纯描述性分类：
 * - 阈值必须由调用方显式给出（successPct/missedPct），缺失即 unknown，
 *   不内置发明阈值、不把描述性分类冒充统计优势或因果结论。
 * - 漏选原因分类只依据行上已有证据字段（scanStatus/reason/excludedBy 等），
 *   无证据一律 'unknown'，不反推设计缺陷。
 * - 正确拒绝只记录排除后效，不自动归功过滤条件（45.b 待 QS 因果口径）。
 * - 假设草案绑定 case 身份/原 hash/目标/反证/预算，状态恒
 *   'pending-owner-ruling'，不自动晋级、不改权重。
 */
const CASE_TYPES = ['success', 'failure', 'missed', 'correct-rejection', 'unknown'];
const MISSED_REASONS = ['normal-exclusion', 'missing-data', 'missed-scan', 'late-signal', 'out-of-scope', 'design-defect', 'unknown'];

const finite = x => typeof x === 'number' && Number.isFinite(x);
const observed = row => row?.windows?.[0]?.status === 'observed' && finite(row.windows[0].changePct);

function missedReason(row) {
  const scan = row.scanStatus || row.scan?.status;
  if (scan && scan !== 'finished') return 'missed-scan';
  if (row.missingData === true || row.dataStatus === 'missing') return 'missing-data';
  if (row.lateSignal === true || (finite(row.signalLagMs) && finite(row.lateSignalThresholdMs) && row.signalLagMs > row.lateSignalThresholdMs)) return 'late-signal';
  if (row.outOfScope === true || row.applicability === 'out-of-scope') return 'out-of-scope';
  if (row.designDefect === true) return 'design-defect';
  if (row.excludedBy || row.exclusionReason || row.role === 'blocked' || row.role === 'near') return 'normal-exclusion';
  return 'unknown';
}

/**
 * rows: 原复盘行 [{code, freezeHash, role, windows:[{status,changePct,target}], ...}]
 * thresholds: {successPct, missedPct} 必须显式有限数，否则全部 unknown。
 */
function classifyReviewCases(rows = [], thresholds = {}) {
  const { successPct, missedPct } = thresholds;
  const thresholdsValid = finite(successPct) && finite(missedPct);
  const cases = [];
  const counts = Object.fromEntries(CASE_TYPES.map(t => [t, 0]));
  const missedReasonCounts = Object.fromEntries(MISSED_REASONS.map(r => [r, 0]));
  for (const row of Array.isArray(rows) ? rows : []) {
    let type = 'unknown', reason = null;
    if (!thresholdsValid) reason = 'thresholds-not-declared';
    else if (!observed(row)) reason = 'outcome-not-mature-or-missing';
    else if (row.role === 'selected') type = row.windows[0].changePct >= successPct ? 'success' : 'failure';
    else if (['blocked', 'near', 'contrast'].includes(row.role)) {
      // 未入选且明显上涨 = 漏选；未入选且未明显上涨 = 正确拒绝（描述性）。
      type = row.windows[0].changePct >= missedPct ? 'missed' : 'correct-rejection';
      if (type === 'missed') reason = missedReason(row);
    } else reason = 'role-unknown';
    counts[type]++;
    if (type === 'missed') missedReasonCounts[reason]++;
    cases.push({
      code: typeof row.code === 'string' ? row.code : null,
      freezeHash: typeof row.freezeHash === 'string' ? row.freezeHash : null,
      role: row.role || null,
      type,
      missedReason: type === 'missed' ? reason : null,
      changePct: observed(row) ? row.windows[0].changePct : null,
      target: row.windows?.[0]?.target ?? null,
      reason: type === 'unknown' ? reason : null,
    });
  }
  return {
    schemaVersion: 1,
    kind: 'dtl-review-case-contract',
    originalConditions: ['42.a', '42.b', '44.a', '44.d', '44.e', '44.f', '44.g', '45.a', '45.b', '54.a'],
    thresholds: thresholdsValid ? { successPct, missedPct } : null,
    thresholdsStatus: thresholdsValid ? 'caller-declared' : 'not-declared-pending-qs',
    counts, missedReasonCounts, cases,
    limitations: [
      '描述性分类，不证明统计优势、因果或过滤条件价值；42.b/45.b 待 QS 基准与因果口径。',
      '同日多股不是独立样本；案例数不等于独立样本数。',
      '漏选原因无证据时为 unknown，不反推设计缺陷。',
    ],
    canTrade: false, changesWeights: false, autoPromotion: false,
  };
}

/** 54.a: 四类案例 -> 类型化假设草案。缺身份/反证/预算即拒绝，不造假设。 */
function buildHypothesisDraft(caseRow, { hypothesis, target, refutation, budget } = {}) {
  const text = x => typeof x === 'string' && x.trim().length > 0 && x.length <= 600;
  if (!caseRow || !CASE_TYPES.includes(caseRow.type) || caseRow.type === 'unknown')
    return { status: 'rejected', reason: 'case-type-unknown-or-invalid' };
  if (!caseRow.code || !caseRow.freezeHash)
    return { status: 'rejected', reason: 'case-identity-or-original-hash-missing' };
  if (!text(hypothesis) || !text(target) || !text(refutation))
    return { status: 'rejected', reason: 'hypothesis-target-refutation-required' };
  if (!budget || !Number.isSafeInteger(budget.maxTrials) || budget.maxTrials < 1)
    return { status: 'rejected', reason: 'trial-budget-required' };
  return {
    status: 'pending-owner-ruling',
    caseType: caseRow.type,
    code: caseRow.code,
    originalHash: caseRow.freezeHash,
    hypothesis: hypothesis.trim(),
    target: target.trim(),
    refutation: refutation.trim(),
    budget: { maxTrials: budget.maxTrials },
    note: '草案待 C/QS 采纳路径裁定；不自动晋级、不改正式策略/权重。',
    canTrade: false, autoPromotion: false,
  };
}

module.exports = { classifyReviewCases, buildHypothesisDraft, CASE_TYPES, MISSED_REASONS };
