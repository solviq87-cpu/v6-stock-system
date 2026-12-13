'use strict';
/**
 * DTL 检测结果进学习闭环：消费侧兼容投影（只读，待 QS/C 采纳裁定）。
 *
 * 背景：原研究问题入口 research-problem-intake 只接受
 * forecast-error-vs-naive-v1（成熟预测误差 vs 同输入 naive），四类案例
 * （成功/失败/漏选/正确拒绝，#1069）、策略退化（#1077 四维分层
 * timeWindow）与跨日重复错误（#1069 warnings/failure 聚合）的检测
 * 结果进不了学习闭环。本模块不另建引擎、不改原入口准入语义，只把
 * 这些信号只读投影成与原问题入口/假设草案/知识库/实验管理同形的
 * 研究问题草案（hypothesis/target/refutation/evidenceRefs/
 * validationPlan/budget），状态恒 pending-owner-ruling。
 *
 * 诚实边界（不假装已采纳）：
 * - 投影的 objective 是 proposed 值，原入口现行枚举不接受；
 *   intakeCompatible=false、intakeRequestPreview.submittable=false，
 *   blockers 与 adoption.requiredRulings 逐项列明需 QS/C 裁定的
 *   字段与回执要求。裁定前不得把投影写入 diagnostic 档案冒充
 *   已登记研究问题。
 * - 资格复验不绕 #1069：unknown/ordinary-non-hit/
 *   learningEligible!==true/排除身份未知或冲突/上游 reason 存在/
 *   身份冲突一律拒绝且原因可追溯；本层不信任调用方自报类型。
 *   下方词表是消费侧兼容表（与 #1069 review-case-contract 同步），
 *   新增枚举须先扩表再消费，未知值 fail-closed。
 * - 不支持的结果原样保留：退化 inconclusive/improved/unknown、
 *   未跨日重复的警告/失败进 retained，不删除、不改写成问题。
 * - 未验证不自动晋级：退化信号即使带 independently-verified
 *   回执也只作证据披露，草案恒 pending-owner-ruling，
 *   promotionEligible/autoPromotion 恒 false。
 * - 纯函数：不修改输入、不写任何状态；同输入重复执行结果一致，
 *   同身份同内容去重幂等，同身份内容冲突整组拒绝。
 */
const crypto = require('node:crypto');
const digest = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const hash64 = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const finite = x => typeof x === 'number' && Number.isFinite(x);
const text = (x, max = 600) => typeof x === 'string' && x.trim() && x.length <= max ? x.trim() : null;

// 消费侧兼容词表：与 #1069 review-case-contract 的 CASE_TYPES /
// LEARNING_ELIGIBLE_TYPES / EXCLUSION_KINDS 及 pick-review-diagnostics
// 的 WARNING_CODES / FAILURE_KINDS 保持一致；#1069/#1077 未合并前
// 本模块不 import 它们（dev 上不存在），合并后应改 import 单一来源。
const CASE_TYPES = ['success', 'failure', 'missed', 'correct-rejection', 'ordinary-non-hit', 'unknown'];
const LEARNING_ELIGIBLE_TYPES = ['success', 'failure', 'missed', 'correct-rejection'];
const EXCLUSION_KINDS = ['held-position', 'sealed-limit', 'plan-incomplete',
  'risk-reward-discipline', 'conclusion-not-watchable', 'weather-position-cap',
  'quote-gate', 'score-or-evidence-insufficient'];
const WARNING_CODES = ['duplicate-review-row', 'quote-coverage-declined-intraday',
  'scan-evidence-incomplete', 'no-selected-records', 'sector-concentration',
  'quote-coverage-below-prior-day', 'quote-latency-above-prior-day',
  'consecutive-zero-selection-days', 'consecutive-down-selection-days'];
const FAILURE_KINDS = ['down', 'missing', 'conflict', 'suspended', 'invalid', 'unknown'];
const MAX_INPUT = 500, MAX_REFS = 50;
// 试验预算上限镜像原研究问题入口 experimentBudget=20，与 #1069
// review-case-contract MAX_TRIAL_BUDGET 同口径；超限草案拒绝。
const MAX_TRIAL_BUDGET = 20;
const MISSED_REASONS = ['normal-exclusion', 'missing-data', 'missed-scan',
  'late-signal', 'out-of-scope', 'design-defect', 'unknown'];
const FLAGS = { readOnly: true, canTrade: false, canNotify: false,
  changesWeights: false, autoPromotion: false, promotionEligible: false,
  productionApproved: false, statisticalAdvantageVerified: false };

const thresholdsSane = (a, b) => finite(a) && finite(b)
  && a >= -100 && a <= 100 && b > a && b <= 1000;
const changePctSane = x => finite(x) && x >= -100 && x <= 1000;
const validDay = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)
  && !Number.isNaN(Date.parse(x + 'T00:00:00Z'))
  && new Date(x + 'T00:00:00Z').toISOString().slice(0, 10) === x;
const boundedRefs = xs => [...new Set((Array.isArray(xs) ? xs : []).filter(hash64))].sort().slice(0, MAX_REFS);
const boundedDays = xs => [...new Set((Array.isArray(xs) ? xs : [])
  .filter(d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort().slice(0, MAX_REFS);

function draftSignal({ signalKind, objectiveProposed, direction, identity, hypothesis,
  target, refutation, evidenceRefs, discoveryRefs, budget, source }) {
  const body = { signalKind, objectiveProposed, direction, identity, hypothesis,
    target, refutation, evidenceRefs, discoveryRefs };
  return {
    signalId: digest(['dtl-detection-signal-v1', body]),
    signalKind, objectiveProposed,
    objectiveStatus: 'proposed-pending-qs-c-ruling',
    direction, status: 'pending-owner-ruling', learningEligible: true,
    hypothesis, target, refutation, evidenceRefs, discoveryRefs,
    validationPlan: { cohortDisjointFromDiscovery: true,
      status: 'structure-declared-not-validated' },
    // 预算/有效期不发明：原入口 experimentBudget=20、validUntil<=30d
    // 仅作 proposed 镜像，须 QS/C 裁定后才可填入登记请求。
    budget: budget || null,
    budgetStatus: budget ? 'caller-declared-in-draft' : 'pending-qs-c-ruling',
    proposedExperimentBudget: 20, validUntil: null,
    validUntilStatus: 'pending-qs-c-ruling',
    intakeCompatible: false,
    intakeRequestPreview: {
      action: 'register-research-problem', hypothesis,
      evidence: evidenceRefs, validUntil: null, submittable: false,
      blockers: ['objective-not-in-original-intake-enum',
        'evidence-ref-schema-pending-ruling', 'valid-until-pending-ruling'],
    },
    source, ...FLAGS,
  };
}

/** 四类案例资格复验：与 #1069 buildHypothesisDraft 同口径，不放宽。
 * 不信任自报 type/learningEligible：依据证据（role/changePct/
 * horizonDays/阈值/排除身份/扫描范围）重分类派生类型，与自报
 * 不一致或证据缺失 fail-closed。阈值取案例携带值，或 classify
 * 产物外层 thresholds（wrapperThresholds）；两者冲突即拒绝。
 * 证据整体伪造且自洽者仍须冻结档案回读+C/QS 裁定，本层不宣称
 * 来源认证。 */
function reclassificationRejection(row, wrapperThresholds) {
  const embedded = row?.thresholds;
  if (wrapperThresholds != null && embedded != null
    && (wrapperThresholds.successPct !== embedded.successPct
      || wrapperThresholds.missedPct !== embedded.missedPct))
    return 'case-thresholds-conflict';
  const { successPct, missedPct } = embedded ?? wrapperThresholds ?? {};
  if (!thresholdsSane(successPct, missedPct)
    || !['selected', 'blocked', 'near', 'contrast'].includes(row?.role)
    || !changePctSane(row?.changePct)
    || (row?.horizonDays != null
      && (!Number.isSafeInteger(row.horizonDays) || row.horizonDays < 1
        || row.horizonDays > 250)))
    return 'case-evidence-incomplete-for-reclassification';
  const status = row.exclusionKindStatus ?? null;
  const explicit = status === 'legacy-field'
    || (status === 'known' && EXCLUSION_KINDS.includes(row.exclusionKind));
  let derived;
  if (row.role === 'selected') {
    if (explicit || row.exclusionKind != null) return 'case-reclassification-mismatch';
    derived = row.changePct >= successPct ? 'success' : 'failure';
  } else if (row.role === 'blocked') {
    if (!explicit) return 'case-evidence-incomplete-for-reclassification';
    derived = row.changePct >= missedPct ? 'missed' : 'correct-rejection';
  } else {
    if (explicit || row.exclusionKind != null) return 'case-reclassification-mismatch';
    if (row.changePct >= missedPct && row.inScanScope === true) derived = 'missed';
    else if (row.changePct >= missedPct) return 'case-reclassification-mismatch';
    else derived = 'ordinary-non-hit';
  }
  if (derived === 'missed' && !MISSED_REASONS.includes(row.missedReason))
    return 'case-evidence-incomplete-for-reclassification';
  if (derived !== 'missed' && row.missedReason != null)
    return 'case-reclassification-mismatch';
  return derived === row.type ? null : 'case-reclassification-mismatch';
}

function caseRejection(row, wrapperThresholds) {
  if (!row || typeof row !== 'object' || !CASE_TYPES.includes(row.type))
    return 'case-type-unknown-or-invalid';
  if (row.type === 'unknown') return 'case-type-unknown-not-learning-eligible';
  if (row.type === 'ordinary-non-hit') return 'ordinary-non-hit-not-learning-eligible';
  if (row.learningEligible !== true) return 'learning-eligible-flag-not-true';
  if (row.reason != null && row.reason !== '') return 'case-identity-conflict-reason-present';
  if (row.exclusionKindStatus === 'unknown-kind' || row.exclusionKindStatus === 'conflict')
    return 'exclusion-kind-unknown-or-conflict';
  if (row.exclusionKind != null && !EXCLUSION_KINDS.includes(row.exclusionKind))
    return 'exclusion-kind-unknown-or-conflict';
  if (!/^\d{6}$/.test(row.code || '') || !hash64(row.freezeHash))
    return 'case-identity-or-original-hash-missing-or-invalid';
  return reclassificationRejection(row, wrapperThresholds);
}

/** 草案复验：须携带 #1069 classificationEvidence 并独立重分类；
 * 无证据的自报草案（仅 caseType+learningEligible）拒绝。证据与
 * 草案顶层字段（horizonDays/changePct/derivedType）冲突亦拒绝。 */
function draftEvidenceRejection(d) {
  const ev = d?.classificationEvidence;
  if (!ev || typeof ev !== 'object')
    return 'case-evidence-incomplete-for-reclassification';
  if (ev.derivedType != null && ev.derivedType !== d.caseType)
    return 'case-reclassification-mismatch';
  if (ev.horizonDays != null && d.horizonDays != null && ev.horizonDays !== d.horizonDays)
    return 'case-reclassification-mismatch';
  if (finite(d.changePct) && finite(ev.changePct) && d.changePct !== ev.changePct)
    return 'case-reclassification-mismatch';
  return reclassificationRejection({
    type: d.caseType, role: ev.role, changePct: ev.changePct,
    horizonDays: ev.horizonDays ?? d.horizonDays ?? null,
    thresholds: ev.thresholds,
    exclusionKind: ev.exclusionKind ?? d.exclusionKind ?? null,
    exclusionKindStatus: ev.exclusionKindStatus ?? d.exclusionKindStatus ?? null,
    inScanScope: ev.inScanScope, missedReason: ev.missedReason ?? d.missedReason ?? null,
  }, null);
}

function projectDetectionSignals(input = {}) {
  const asOf = Number.isSafeInteger(input?.asOf) ? input.asOf : null;
  const casesIn = Array.isArray(input?.cases) ? input.cases
    : Array.isArray(input?.cases?.cases) ? input.cases.cases : [];
  const wrapperThresholds = !Array.isArray(input?.cases)
    && input?.cases?.thresholds && typeof input.cases.thresholds === 'object'
    ? input.cases.thresholds : null;
  const draftsIn = Array.isArray(input?.hypothesisDrafts) ? input.hypothesisDrafts : [];
  const stratified = input?.stratified && typeof input.stratified === 'object' ? input.stratified : null;
  const history = input?.diagnosticsHistory && typeof input.diagnosticsHistory === 'object'
    ? input.diagnosticsHistory : null;
  const truncated = {};
  const cap = (name, xs) => { if (xs.length > MAX_INPUT) truncated[name] = xs.length - MAX_INPUT;
    return xs.slice(0, MAX_INPUT); };

  const accepted = new Map(), conflicted = new Set(), rejected = [], retained = [];
  let duplicateOccurrencesIgnored = 0, mergedDraftOverCase = 0;
  // offer：同身份同内容去重；同身份异内容整组冲突拒绝；
  // 假设草案与同案例信号同身份时草案优先（带责任方假设文本）。
  const offer = (key, signal, rank = 0) => {
    if (conflicted.has(key)) return;
    const prior = accepted.get(key);
    if (!prior) { accepted.set(key, { signal, rank }); return; }
    if (prior.signal.signalId === signal.signalId) { duplicateOccurrencesIgnored++; return; }
    if (rank > prior.rank && prior.signal.signalKind === 'review-case'
      && signal.signalKind === 'hypothesis-draft'
      && prior.signal.source.caseType === signal.source.caseType) {
      accepted.set(key, { signal, rank }); mergedDraftOverCase++; return;
    }
    if (prior.rank > rank && signal.signalKind === 'review-case'
      && prior.signal.signalKind === 'hypothesis-draft'
      && prior.signal.source.caseType === signal.source.caseType) {
      mergedDraftOverCase++; return;
    }
    accepted.delete(key); conflicted.add(key);
    rejected.push({ signalKind: signal.signalKind, identity: signal.discoveryRefs,
      reason: 'identity-conflict-same-identity-different-content' });
  };
  const reject = (signalKind, identity, reason, extra = {}) =>
    rejected.push({ signalKind, identity, reason, ...extra });

  // 1) 四类案例（#1069 classifyReviewCases / projectReviewControlCases 产物）
  for (const row of cap('cases', casesIn)) {
    const identity = { freezeHash: hash64(row?.freezeHash) ? row.freezeHash : null,
      code: typeof row?.code === 'string' ? row.code : null,
      role: typeof row?.role === 'string' ? row.role : null,
      horizonDays: finite(row?.horizonDays) ? row.horizonDays : null };
    const reason = caseRejection(row, wrapperThresholds);
    if (reason) { reject('review-case', identity, reason,
      { caseType: typeof row?.type === 'string' ? row.type : null,
        caseReason: text(row?.reason, 200) }); continue; }
    const confirm = ['success', 'correct-rejection'].includes(row.type);
    const signal = draftSignal({
      signalKind: 'review-case', objectiveProposed: 'review-case-learning-v1',
      direction: confirm ? 'investigate-confirmation' : 'investigate-defect',
      identity,
      hypothesis: `复核${row.type}案例 ${row.code}（冻结 ${row.freezeHash.slice(0, 12)}…，`
        + `期限 ${identity.horizonDays ?? '未声明'} 日，changePct=${finite(row.changePct) ? row.changePct : '未知'}）：`
        + '检验该案例的冻结特征在与发现集不重叠的合格 cohort 中是否可重复出现同方向结果。',
      target: '在不重叠合格 cohort 上按原多期限评价复现同方向结果，并披露分母与独立样本数。',
      refutation: '不重叠 cohort 未复现同方向结果，或分母/身份证据不足以区分偶然波动。',
      evidenceRefs: [{ kind: 'frozen-review-case', freezeHash: row.freezeHash,
        code: row.code, role: identity.role, horizonDays: identity.horizonDays,
        targetDate: validDay(row.target) ? row.target : null, changePct: finite(row.changePct) ? row.changePct : null }],
      discoveryRefs: [identity], budget: null,
      source: { producer: 'review-case-contract', caseType: row.type,
        missedReason: text(row.missedReason, 80),
        exclusionKind: row.exclusionKind ?? null,
        exclusionKindStatus: text(row.exclusionKindStatus, 40) },
    });
    offer(JSON.stringify(['case', identity.freezeHash, identity.code, identity.horizonDays]), signal);
  }

  // 2) 假设草案（#1069 buildHypothesisDraft 产物）：复验后保留原文本/预算
  for (const d of cap('hypothesisDrafts', draftsIn)) {
    const identity = { freezeHash: hash64(d?.originalHash) ? d.originalHash : null,
      code: typeof d?.code === 'string' ? d.code : null,
      horizonDays: finite(d?.horizonDays) ? d.horizonDays : null };
    const reason = !d || typeof d !== 'object' ? 'draft-invalid'
      : d.status !== 'pending-owner-ruling' ? 'draft-not-pending-owner-ruling'
      : !LEARNING_ELIGIBLE_TYPES.includes(d.caseType) ? 'case-type-unknown-not-learning-eligible'
      : d.learningEligible !== true ? 'learning-eligible-flag-not-true'
      : !identity.freezeHash || !identity.code ? 'case-identity-or-original-hash-missing-or-invalid'
      : !text(d.hypothesis) || !text(d.target) || !text(d.refutation)
        ? 'hypothesis-target-refutation-required'
      : !Number.isSafeInteger(d.budget?.maxTrials) || d.budget.maxTrials < 1
        ? 'trial-budget-required'
      : d.budget.maxTrials > MAX_TRIAL_BUDGET ? 'trial-budget-exceeds-cap'
      : draftEvidenceRejection(d);
    if (reason) { reject('hypothesis-draft', identity, reason,
      { caseType: typeof d?.caseType === 'string' ? d.caseType : null }); continue; }
    // 发现集引用必须绑定本草案身份，防借用他人案例充当发现集
    if (Array.isArray(d.discoveryCaseRefs) && d.discoveryCaseRefs.length
      && d.discoveryCaseRefs.some(r => !r || r.freezeHash !== d.originalHash || r.code !== d.code)) {
      reject('hypothesis-draft', identity, 'draft-discovery-ref-mismatch',
        { caseType: d.caseType }); continue;
    }
    const confirm = ['success', 'correct-rejection'].includes(d.caseType);
    const signal = draftSignal({
      signalKind: 'hypothesis-draft', objectiveProposed: 'review-case-learning-v1',
      direction: confirm ? 'investigate-confirmation' : 'investigate-defect',
      identity, hypothesis: d.hypothesis.trim(), target: d.target.trim(),
      refutation: d.refutation.trim(),
      evidenceRefs: [{ kind: 'frozen-review-case', freezeHash: d.originalHash,
        code: d.code, horizonDays: identity.horizonDays,
        draftFingerprint: hash64(d.draftFingerprint) ? d.draftFingerprint : null }],
      discoveryRefs: Array.isArray(d.discoveryCaseRefs) && d.discoveryCaseRefs.length
        ? d.discoveryCaseRefs.slice(0, MAX_REFS) : [identity],
      budget: { maxTrials: d.budget.maxTrials },
      source: { producer: 'review-case-contract.buildHypothesisDraft', caseType: d.caseType },
    });
    offer(JSON.stringify(['case', identity.freezeHash, identity.code, identity.horizonDays]), signal, 1);
  }

  // 3) 策略退化（#1077 stratifiedEvaluation groups[].systems[].timeWindow）
  const conclusions = new Map((Array.isArray(stratified?.conclusions) ? stratified.conclusions : [])
    .filter(c => c && typeof c.id === 'string').map(c => [c.id, c]));
  for (const group of cap('stratifiedGroups', Array.isArray(stratified?.groups) ? stratified.groups : [])) {
    for (const sys of Array.isArray(group?.systems) ? group.systems : []) {
      const tw = sys?.timeWindow, status = tw?.status;
      const conclusion = conclusions.get(sys?.conclusionId) || null;
      const identity = { groupId: text(group?.id, 120), system: text(sys?.system, 80),
        horizon: finite(group?.horizon) ? group.horizon : null,
        conclusionId: hash64(sys?.conclusionId) ? sys.conclusionId : null };
      if (status !== 'degraded') {
        // inconclusive/improved/unknown 原样保留，不改写成研究问题。
        retained.push({ signalKind: 'strategy-degradation', identity,
          status: typeof status === 'string' ? status : 'unknown',
          reason: text(tw?.reason, 300) || 'not-degraded-no-problem-raised' });
        continue;
      }
      const reason = !identity.conclusionId || !hash64(group?.inputFingerprint)
          || !identity.groupId || !identity.system || identity.horizon === null
        ? 'conclusion-identity-or-input-fingerprint-missing-or-invalid'
        : !conclusion ? 'conclusion-not-found-in-stratified-output'
        : conclusion.status !== 'active' ? 'conclusion-withdrawn-or-inactive'
        : !hash64(conclusion.inputFingerprint)
          || conclusion.inputFingerprint !== group.inputFingerprint
          ? 'conclusion-input-fingerprint-conflict'
        : !validDay(tw.splitDate)
          || !Number.isSafeInteger(group?.commonSamples) || group.commonSamples < 2
          ? 'degradation-evidence-incomplete'
        : !finite(tw.differencePct) || !Array.isArray(tw.ci95Pct)
          ? 'degradation-evidence-incomplete'
        // 退化须与 #1077 生产者定义一致并独立复算：difference<0、
        // CI 为 [lo,hi] 有限数、lo<=difference<=hi、hi<0（区间不含
        // 零）、conclusive===true；自报 degraded 但 CI 含零/方向
        // 相反/区间畸形一律拒绝，不信任自报 status。
        : !(tw.differencePct < 0 && tw.conclusive === true
            && tw.ci95Pct.length === 2 && finite(tw.ci95Pct[0]) && finite(tw.ci95Pct[1])
            && tw.ci95Pct[0] <= tw.differencePct && tw.differencePct <= tw.ci95Pct[1]
            && tw.ci95Pct[1] < 0)
          ? 'degradation-ci-contains-zero-or-invalid'
        : null;
      if (reason) { reject('strategy-degradation', identity, reason); continue; }
      const signal = draftSignal({
        signalKind: 'strategy-degradation', objectiveProposed: 'strategy-degradation-v1',
        direction: 'investigate-defect', identity,
        hypothesis: `复核策略 ${identity.system} 在 horizon=${identity.horizon} 的时间窗退化`
          + `（recent-prior=${tw.differencePct}%，95%CI=${JSON.stringify(tw.ci95Pct)}，`
          + `split=${text(tw.splitDate, 10) || '未知'}）：区分数据/策略/环境/偶然波动归因，`
          + '并在不重叠后续窗口检验退化是否持续。',
        target: '后续不重叠窗口同评价函数复现退化方向且区间不含零，并给出归因证据。',
        refutation: '后续窗口区间含零或方向反转，或退化由已修正数据/标签解释。',
        evidenceRefs: [{ kind: 'stratified-conclusion', conclusionId: identity.conclusionId,
          inputFingerprint: group.inputFingerprint, groupId: identity.groupId,
          system: identity.system, horizon: identity.horizon,
          differencePct: tw.differencePct, ci95Pct: tw.ci95Pct }],
        discoveryRefs: [identity], budget: null,
        source: { producer: 'evolution-stratified-evaluation',
          verificationStatus: text(conclusion?.verificationStatus, 60) || 'unverified',
          commonSamples: finite(group?.commonSamples) ? group.commonSamples : null },
      });
      offer(JSON.stringify(['degradation', identity.conclusionId]), signal);
    }
  }

  // 4) 跨日重复错误（#1069 aggregateReviewDiagnosticsHistory 产物）
  const repeatedGroups = [
    ...(Array.isArray(history?.byWarningCode) ? history.byWarningCode : [])
      .map(g => ({ ...g, groupKind: 'warning' })),
    ...(Array.isArray(history?.byFailureKind) ? history.byFailureKind : [])
      .map(g => ({ ...g, groupKind: 'failure' })),
  ];
  for (const g of cap('diagnosticsGroups', repeatedGroups)) {
    const identity = { groupKind: g.groupKind, code: text(g?.code, 80),
      dayCount: Number.isSafeInteger(g?.dayCount) ? g.dayCount : null,
      occurrenceCount: Number.isSafeInteger(g?.occurrenceCount) ? g.occurrenceCount : null };
    const known = g.groupKind === 'warning'
      ? WARNING_CODES.includes(g?.code) : FAILURE_KINDS.includes(g?.code);
    if (!known) { reject('repeated-error', identity,
      g?.code === 'unknown-warning-code'
        ? 'unknown-warning-code-not-learning-eligible' : 'repeated-error-code-unknown'); continue; }
    if (g.repeated !== true || !(identity.dayCount >= 2)) {
      retained.push({ signalKind: 'repeated-error', identity, status: 'not-repeated',
        reason: 'single-day-occurrence-retained-not-a-learning-problem' }); continue;
    }
    const days = boundedDays(g.days), freezeHashes = boundedRefs(g.freezeHashes);
    // 重复证据一致性：dayCount 须与实际 days+截断数对账，出现次数
    // 不得少于天数，须有冻结身份可追溯；自报 repeated/dayCount
    // 无证据支撑时拒绝，防伪造重复错误进学习。
    const daysTruncated = Number.isSafeInteger(g.daysTruncated) && g.daysTruncated >= 0
      ? g.daysTruncated : 0;
    if (days.length + daysTruncated !== identity.dayCount || days.length < 1
      || !(identity.occurrenceCount >= identity.dayCount) || freezeHashes.length < 1) {
      reject('repeated-error', identity, 'repeated-error-evidence-inconsistent'); continue;
    }
    const signal = draftSignal({
      signalKind: 'repeated-error', objectiveProposed: 'repeated-review-error-v1',
      direction: 'investigate-defect', identity,
      hypothesis: `复核跨日重复${g.groupKind === 'warning' ? '警告' : '失败'} ${g.code}`
        + `（${identity.dayCount} 个交易日、${identity.occurrenceCount} 次）：`
        + '检验其共同成因（数据/扫描/策略/环境）及对复盘结论的影响范围。',
      target: '定位可复现成因并在后续交易日验证同类码不再重复或影响可界定。',
      refutation: '后续交易日不再出现且历史出现可由已披露的单日条件解释。',
      evidenceRefs: [{ kind: 'diagnostics-history-group', groupKind: g.groupKind,
        code: g.code, days, freezeHashes,
        daysTruncated: Number.isSafeInteger(g.daysTruncated) ? g.daysTruncated : null,
        freezeHashesTruncated: Number.isSafeInteger(g.freezeHashesTruncated)
          ? g.freezeHashesTruncated : null }],
      discoveryRefs: [identity], budget: null,
      source: { producer: 'pick-review-diagnostics.aggregateReviewDiagnosticsHistory',
        upstreamConflictingIdentities: Number.isSafeInteger(history?.conflictingIdentities)
          ? history.conflictingIdentities : null },
    });
    offer(JSON.stringify(['repeated', g.groupKind, g.code]), signal);
  }

  const signals = [...accepted.values()].map(v => v.signal)
    .sort((a, b) => a.signalKind.localeCompare(b.signalKind) || a.signalId.localeCompare(b.signalId));
  const byKind = xs => xs.reduce((m, x) => (m[x.signalKind] = (m[x.signalKind] || 0) + 1, m), {});
  return {
    schemaVersion: 1, kind: 'dtl-detection-signal-learning-projection', asOf,
    status: signals.length ? 'pending-owner-ruling' : 'no-eligible-signal',
    signals, rejected, retained,
    counts: { accepted: signals.length, acceptedByKind: byKind(signals),
      rejected: rejected.length, retained: retained.length,
      duplicateOccurrencesIgnored, mergedDraftOverCase,
      conflictingIdentities: conflicted.size },
    truncated,
    // 采纳路径裁定清单：逐项字段/问题/建议/回执要求，裁定前不假装采纳。
    adoption: {
      status: 'pending-owner-ruling', intakeCompatible: false,
      requiredRulings: [
        { owner: 'QS/C', field: 'objective',
          question: '原入口 objective 枚举是否扩展 review-case-learning-v1 / strategy-degradation-v1 / repeated-review-error-v1，或另设 mode？',
          proposed: '扩展枚举且与 forecast-error-vs-naive-v1 分开统计，不混算误差含义。',
          receiptRequired: 'QS/C 书面裁定 objective 取值与 errorMeaning 文案。' },
        { owner: 'C', field: 'evidenceRefs',
          question: 'evidenceRefs（frozen-review-case / stratified-conclusion / diagnostics-history-group）如何映射原入口 evidence[{forecastId,horizon,outcomeRunId}]，或新增引用 schema？',
          proposed: '新增类型化引用 schema 并在登记时回读原档案复验，禁止伪造 forecastId/outcomeRunId。',
          receiptRequired: 'C 给出引用 schema 与登记时复验规则。' },
        { owner: 'QS/C', field: 'hypothesis/target/refutation',
          question: '投影生成的描述性 hypothesis 是否可直接登记，还是必须责任方改写签署？',
          proposed: '草案文本须 QS/责任方确认后登记；success/correct-rejection 的 confirmation 方向语义一并裁定。',
          receiptRequired: 'QS 确认文本口径与 confirmation 方向是否入学习闭环。' },
        { owner: 'C', field: 'validUntil/experimentBudget/writer',
          question: 'validUntil 上限、experimentBudget、diagnostic 事件 mode 与写入授权沿用原入口还是新定？',
          proposed: '镜像原入口（<=30d、budget=20、同一 writer 授权与幂等 requestId）。',
          receiptRequired: 'C 确认数值与 append 路径，及与 MAX_PROBLEMS 的配额关系。' },
        { owner: 'QS/C', field: 'knowledge/experiment binding',
          question: '知识库 source kind 与实验管理 candidate 绑定如何引用 signalId/discoveryRefs？',
          proposed: '以 signalId 为问题身份、discoveryRefs 为发现集，验证 cohort 必须不重叠。',
          receiptRequired: 'QS/C 给出知识登记与实验绑定字段回执。' },
        { owner: 'QS', field: 'thresholds',
          question: '退化（#1077 minStratum/CI）与重复（>=2 交易日）门槛是否即学习准入门槛？',
          proposed: '沿用检测层门槛，本层不另设数值。',
          receiptRequired: 'QS 确认或给出替代门槛。' },
      ],
    },
    limitations: [
      '投影只解决消费侧形状兼容，不证明统计优势、因果或策略缺陷。',
      '合格 cohort 现为 0 时 signals 只来自调用方传入的检测结果，本模块不造样本。',
      '裁定前投影不得写入原 diagnostic 档案或知识库冒充已登记问题。',
    ],
    ...FLAGS,
  };
}

module.exports = { projectDetectionSignals, CASE_TYPES, LEARNING_ELIGIBLE_TYPES,
  EXCLUSION_KINDS, WARNING_CODES, FAILURE_KINDS, MAX_TRIAL_BUDGET };
