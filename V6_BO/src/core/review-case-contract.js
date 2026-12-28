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
const crypto=require('node:crypto');
const digest=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const hash64=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const CASE_TYPES = ['success', 'failure', 'missed', 'correct-rejection', 'ordinary-non-hit', 'unknown'];
// 唯一学习资格口径：分类层与假设草案准入层共用，防两处漂移。
// unknown/ordinary-non-hit 永不进入假设草案与自动学习。
const LEARNING_ELIGIBLE_TYPES = ['success', 'failure', 'missed', 'correct-rejection'];
const MISSED_REASONS = ['normal-exclusion', 'missing-data', 'missed-scan', 'late-signal', 'out-of-scope', 'design-defect', 'unknown'];
// 结构化排除类型词表（生产者与消费者共用口径，逐项对应真实分支）：
// decision-model.mjs buildDecisionBoard 的 control 分支与
// decision-center 天气上限分支直接写入 exclusionKind，near/contrast/
// qualified 行写 exclusionKind:null 并带 decisionStage/frozenWeather/score
//（decisionStage 与候选池扫描阶段 scanStage 是不同口径，禁止混用）；
// blockedKindCounts 为按股结构化分母。历史冻结行无 kind 时一律
// missing、自由文本 reason 不猜 kind；kind 不在表内/双源冲突一律
// unknown 且不可学习，新增枚举须先扩表再消费。
const EXCLUSION_KINDS = [
  'held-position', // 原模拟盘已持有该股（control 分支）
  'sealed-limit', // 当前已封板不能成交（control 分支）
  'plan-incomplete', // 买卖计划缺项 plan.missing（control 分支）
  'risk-reward-discipline', // 盈亏比未达原纪律（control 分支）
  'conclusion-not-watchable', // 结论非「可关注」（control 分支）
  'weather-position-cap', // 天气单票仓位上限（decision-center，计数口径）
  'quote-gate', // 原始报价门禁未过（blockedCounts 口径）
  'score-or-evidence-insufficient', // 精选评分或入选依据不足（blockedCounts 口径）
];
// 试验预算上限镜像原研究问题入口 experimentBudget=20
// （research-problem-intake），草案不得自报超限预算绕过配额裁定。
const MAX_TRIAL_BUDGET = 20;
const boundedText = (x, max = 200) => typeof x === 'string' && x.trim() ? x.trim().slice(0, max) : null;
// 归一排除身份：结构化 kind（exclusionKind 或 exclusion.kind）优先且
// 双源须一致；旧合同字段 excludedBy/exclusionReason 仅作兼容显式排除；
// 只有自由文本 reason 时 missing，不反推。未知/冲突 fail-closed。
function normalizeExclusion(row) {
  const direct = row?.exclusionKind, nested = row?.exclusion?.kind;
  const structured = [direct, nested].filter(v => v !== undefined && v !== null && v !== '');
  if (structured.length) {
    const source = direct !== undefined && direct !== null && direct !== '' ? 'exclusionKind' : 'exclusion.kind';
    if (structured.length > 1 && structured[0] !== structured[1])
      return { exclusionKind: null, exclusionKindStatus: 'conflict', exclusionSource: source, rawExclusionKind: boundedText(String(structured[0])) };
    const kind = structured[0];
    if (typeof kind === 'string' && EXCLUSION_KINDS.includes(kind))
      return { exclusionKind: kind, exclusionKindStatus: 'known', exclusionSource: source, rawExclusionKind: kind };
    return { exclusionKind: null, exclusionKindStatus: 'unknown-kind', exclusionSource: source, rawExclusionKind: boundedText(typeof kind === 'string' ? kind : String(kind)) };
  }
  if (boundedText(row?.excludedBy)) return { exclusionKind: null, exclusionKindStatus: 'legacy-field', exclusionSource: 'excludedBy', rawExclusionKind: null };
  if (boundedText(row?.exclusionReason)) return { exclusionKind: null, exclusionKindStatus: 'legacy-field', exclusionSource: 'exclusionReason', rawExclusionKind: null };
  return { exclusionKind: null, exclusionKindStatus: 'missing', exclusionSource: null, rawExclusionKind: null };
}

const finite = x => typeof x === 'number' && Number.isFinite(x);
// 阈值/涨跌幅合理性边界：防自报极端阈值把任意结果派生为成功/漏选，
// 防不可能的结果值（如跌幅超过 -100%）进入学习。边界只做合理性
// 校验，不代替 QS 声明的正式阈值。
const thresholdsSane = (successPct, missedPct) => finite(successPct) && finite(missedPct)
  && successPct >= -100 && successPct <= 100 && missedPct > successPct && missedPct <= 1000;
const changePctSane = x => finite(x) && x >= -100 && x <= 1000;
const validDay = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)
  && !Number.isNaN(Date.parse(x + 'T00:00:00Z'))
  && new Date(x + 'T00:00:00Z').toISOString().slice(0, 10) === x;
const stamp = x => Number.isSafeInteger(x) && x >= 946684800000 && x < 4102444800000;
const validHorizon = n => Number.isSafeInteger(n) && n >= 1 && n <= 250;
const horizonConflict = w => w?.horizonDays != null && w.days != null && w.horizonDays !== w.days;
const lateReceipt = (w, asOf) => stamp(asOf) && w?.receivedAt != null
  && (!stamp(w.receivedAt) || w.receivedAt > asOf);

// 研究行直报与原 closingIndex 嵌套记录并存时，两侧须一致。
// 已知冲突、错期或迟到基准不得参与超额收益，仍可保留独立的原始收益。
function observedBenchmark(w, asOf) {
  const direct = w?.benchmarkPct, nested = w?.benchmark;
  if (direct != null && !changePctSane(direct)) return null;
  if (nested == null) return direct ?? null;
  if (nested.status !== 'observed' || !changePctSane(nested.changePct)
    || (nested.target != null && nested.target !== w.target) || lateReceipt(nested, asOf)
    || (direct != null && direct !== nested.changePct)) return null;
  return nested.changePct;
}

// 多期限评价：显式 horizonDays 时只取该期限窗口；多窗口未声明期限 => 未知，
// 不拿 windows[0] 冒充成熟期限。单窗口沿用原行。
function matureWindow(row, horizonDays, asOf) {
  const ws = Array.isArray(row?.windows) ? row.windows : [];
  let w = null;
  if (finite(horizonDays)) {
    const matches = ws.filter(x => x && (x.horizonDays === horizonDays || x.days === horizonDays));
    // 期限、目标日、收益、基准与可知状态必须一致，不得按到达顺序取值。
    w = matches[0] || null;
    if (matches.some(horizonConflict)) return { window: null, reason: 'window-horizon-conflict' };
    if (matches.length > 1 && matches.some(x => x.status !== w.status || x.changePct !== w.changePct
      || (x.target ?? null) !== (w.target ?? null)
      || observedBenchmark(x, asOf) !== observedBenchmark(w, asOf)
      || lateReceipt(x, asOf) !== lateReceipt(w, asOf)))
      return { window: null, reason: 'duplicate-window-conflict' };
  }
  else if (ws.length === 1) w = ws[0];
  else if (ws.length > 1) return { window: null, reason: 'multi-horizon-not-declared' };
  if (horizonConflict(w)) return { window: null, reason: 'window-horizon-conflict' };
  const declared = w?.horizonDays ?? w?.days;
  if (declared != null && !validHorizon(declared)) return { window: null, reason: 'horizon-days-invalid' };
  if (lateReceipt(w, asOf)) return { window: null, reason: 'outcome-receipt-invalid-or-late' };
  if (!w || w.status !== 'observed' || !finite(w.changePct))
    return { window: null, reason: 'outcome-not-mature-or-missing' };
  if (!changePctSane(w.changePct))
    return { window: null, reason: 'outcome-change-pct-invalid' };
  if (w.target != null && !validDay(w.target))
    return { window: null, reason: 'outcome-target-date-invalid' };
  return { window: w, reason: null };
}
const explicitExclusion = row => ['known', 'legacy-field'].includes(normalizeExclusion(row).exclusionKindStatus);
const SCAN_STATUSES = ['finished', 'partial', 'failed', 'not-run', 'not-started', 'pending', 'disabled', 'unknown', 'timeout', 'unconfirmed'];
const chinaDay = t => new Date(t + 8 * 3600000).toISOString().slice(0, 10);
// Design-defect is a post-hoc QS/C ruling, never a self-reported string.
// The reference only points at an archived diagnostic event; verification
// (verifyMissedReasonEvidence) must resolve it against that archive index
// and re-check identity/source/hash/revision/time/case-freeze binding.
// A hash that merely recomputes over caller text proves nothing.
function designDefectEvidenceRefOf(row) {
  const r = row?.designDefectEvidenceRef;
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  const ref = {
    kind: r.kind ?? null, evidenceId: hash64(r.evidenceId) ? r.evidenceId : null,
    sourceInputHash: hash64(r.sourceInputHash) ? r.sourceInputHash : null,
    sourceRevision: Number.isSafeInteger(r.sourceRevision) && r.sourceRevision > 0 ? r.sourceRevision : null,
    owner: ['QS', 'C', 'QS/C'].includes(r.owner) ? r.owner : null,
    decision: r.decision ?? null,
    decidedAt: stamp(r.decidedAt) ? r.decidedAt : null,
    recordedAt: stamp(r.recordedAt) ? r.recordedAt : null,
    validUntil: stamp(r.validUntil) ? r.validUntil : null,
    supersedes: r.supersedes == null ? null : (hash64(r.supersedes) ? r.supersedes : 'invalid'),
    defectCode: boundedText(r.defectCode, 80),
    contentHash: hash64(r.contentHash) ? r.contentHash : null,
    caseRef: r.caseRef && typeof r.caseRef === 'object' && !Array.isArray(r.caseRef) ? {
      freezeHash: hash64(r.caseRef.freezeHash) ? r.caseRef.freezeHash : null,
      code: /^\d{6}$/.test(r.caseRef.code || '') ? r.caseRef.code : null,
      role: r.caseRef.role ?? null,
      horizonDays: Number.isSafeInteger(r.caseRef.horizonDays) ? r.caseRef.horizonDays : null,
      targetDate: validDay(r.caseRef.targetDate) ? r.caseRef.targetDate : null,
      ruleFingerprint: hash64(r.caseRef.ruleFingerprint) ? r.caseRef.ruleFingerprint : null,
    } : null,
  };
  return ref;
}
function designDefectEvidenceDigest(body) {
  // Canonical field order shared by producer archive and verifier.
  return digest({ kind: body?.kind ?? null, owner: body?.owner ?? null,
    decision: body?.decision ?? null, decidedAt: body?.decidedAt ?? null,
    validUntil: body?.validUntil ?? null, supersedes: body?.supersedes ?? null,
    defectCode: body?.defectCode ?? null, caseRefs: body?.caseRefs ?? null,
    summary: body?.summary ?? null });
}
function missedReasonCandidates(row) {
  if (!row || typeof row !== 'object') return [];
  const out = [];
  const scan = row.scanStatus || row.scan?.status;
  if (SCAN_STATUSES.includes(scan) && scan !== 'finished' && scan !== 'unknown') out.push('missed-scan');
  if (row.missingData === true || row.dataStatus === 'missing') out.push('missing-data');
  if (row.lateSignal === true || (finite(row.signalLagMs) && row.signalLagMs >= 0 && row.signalLagMs <= 86400000
      && finite(row.lateSignalThresholdMs) && row.lateSignalThresholdMs >= 0
      && row.lateSignalThresholdMs <= 86400000 && row.signalLagMs > row.lateSignalThresholdMs)) out.push('late-signal');
  if (row.outOfScope === true || row.applicability === 'out-of-scope') out.push('out-of-scope');
  if (row.designDefect === true && (boundedText(row.designDefectEvidence) || designDefectEvidenceRefOf(row))) out.push('design-defect');
  return out;
}
function missedReason(row) {
  const candidates = missedReasonCandidates(row);
  if (candidates.length) return candidates[0];
  if (explicitExclusion(row) || row.role === 'blocked' || row.role === 'near') return 'normal-exclusion';
  return 'unknown';
}
function missedReasonEvidenceOf(row) {
  const scan = row?.scanStatus || row?.scan?.status;
  return {
    scanStatus: SCAN_STATUSES.includes(scan) ? scan : null,
    missingData: row?.missingData === true || row?.dataStatus === 'missing',
    lateSignal: row?.lateSignal === true,
    signalLagMs: finite(row?.signalLagMs) && row.signalLagMs >= 0 ? row.signalLagMs : null,
    lateSignalThresholdMs: finite(row?.lateSignalThresholdMs) && row.lateSignalThresholdMs >= 0 ? row.lateSignalThresholdMs : null,
    outOfScope: row?.outOfScope === true || row?.applicability === 'out-of-scope',
    designDefectClaimed: row?.designDefect === true,
    designDefectEvidenceRef: designDefectEvidenceRefOf(row),
  };
}
// Resolve a design-defect reference against archived diagnostic events.
// evidenceIndex: Map/array of workspace events ({hash,revision,recordedAt,
// inputHash,data:{mode:'dtl-design-defect-evidence-v1',...}}). Missing
// index, unresolved id, superseded/withdrawn latest version, expired or
// future evidence, and any binding mismatch all fail closed.
function verifyMissedReasonEvidence(caseRow, { asOf = null, evidenceIndex = null } = {}) {
  const reason = caseRow?.missedReason;
  if (reason !== 'design-defect')
    return { status: reason == null ? 'not-applicable' : 'self-reported-unverified', verified: false };
  const ref = caseRow?.missedReasonEvidence?.designDefectEvidenceRef
    || caseRow?.designDefectEvidenceRef || null;
  const fail = code => ({ status: 'unverified', verified: false, reason: code });
  if (!stamp(asOf)) return fail('design-defect-evidence-asof-required');
  if (!ref || ref.kind !== 'dtl-design-defect-evidence-v1' || !hash64(ref.evidenceId)
      || !hash64(ref.sourceInputHash) || !hash64(ref.contentHash)
      || !['QS', 'C', 'QS/C'].includes(ref.owner) || ref.decision !== 'confirmed'
      || !stamp(ref.decidedAt) || !stamp(ref.recordedAt) || !stamp(ref.validUntil)
      || ref.decidedAt > ref.recordedAt || ref.recordedAt > asOf || asOf >= ref.validUntil
      || !ref.defectCode || ref.supersedes === 'invalid')
    return fail('design-defect-evidence-unverified');
  const cr = ref.caseRef;
  if (!cr || cr.freezeHash !== caseRow.freezeHash || cr.code !== caseRow.code
      || cr.role !== caseRow.role || cr.horizonDays !== (caseRow.horizonDays ?? null)
      || cr.targetDate !== (caseRow.target ?? null)
      || (caseRow.ruleFingerprint != null && cr.ruleFingerprint !== caseRow.ruleFingerprint))
    return fail('design-defect-evidence-case-binding-mismatch');
  if (validDay(caseRow.target)
      && ref.decidedAt < Date.parse(caseRow.target + 'T15:10:00+08:00'))
    return fail('design-defect-evidence-decided-before-maturity');
  const events = evidenceIndex instanceof Map ? [...evidenceIndex.values()]
    : Array.isArray(evidenceIndex) ? evidenceIndex : null;
  if (!events) return fail('design-defect-evidence-archive-index-missing');
  const archived = events.filter(e => e && e.data?.mode === 'dtl-design-defect-evidence-v1');
  const event = archived.find(e => e.hash === ref.evidenceId);
  if (!event || event.inputHash !== ref.sourceInputHash
      || event.revision !== ref.sourceRevision || event.recordedAt !== ref.recordedAt
      || event.recordedAt > asOf)
    return fail('design-defect-evidence-archive-unresolved');
  const body = event.data;
  if (body.owner !== ref.owner || body.decision !== 'confirmed'
      || body.decidedAt !== ref.decidedAt || body.validUntil !== ref.validUntil
      || (body.supersedes ?? null) !== (ref.supersedes ?? null)
      || body.defectCode !== ref.defectCode
      || designDefectEvidenceDigest(body) !== ref.contentHash)
    return fail('design-defect-evidence-content-mismatch');
  const caseRefs = Array.isArray(body.caseRefs) ? body.caseRefs : [];
  if (!caseRefs.some(x => x && x.freezeHash === cr.freezeHash && x.code === cr.code
      && x.role === cr.role && x.horizonDays === cr.horizonDays
      && x.targetDate === cr.targetDate && x.ruleFingerprint === cr.ruleFingerprint))
    return fail('design-defect-evidence-case-binding-mismatch');
  // A later archived version for the same case supersedes this reference;
  // withdrawn latest versions never verify.
  const sameCase = archived.filter(e => Array.isArray(e.data.caseRefs)
    && e.data.caseRefs.some(x => x && x.freezeHash === cr.freezeHash && x.code === cr.code
      && x.role === cr.role && x.horizonDays === cr.horizonDays));
  const latest = sameCase.sort((a, b) => (a.revision - b.revision)
    || (a.recordedAt - b.recordedAt)).at(-1);
  if (!latest || latest.hash !== ref.evidenceId || latest.data.decision !== 'confirmed')
    return fail('design-defect-evidence-superseded-or-withdrawn');
  return { status: 'verified', verified: true, evidenceId: ref.evidenceId,
    owner: ref.owner, knownAt: ref.recordedAt, defectCode: ref.defectCode };
}

/**
 * rows: 原复盘行 [{code, freezeHash, role, windows:[{status,changePct,target}], ...}]
 * thresholds: {successPct, missedPct} 必须显式有限数，否则全部 unknown。
 */
function classifyReviewCases(rows = [], thresholds = {}) {
  const { successPct, missedPct, horizonDays, asOf } = thresholds || {};
  const thresholdsValid = thresholdsSane(successPct, missedPct);
  const cases = [];
  const seen=new Map(),dupKeys=new Set();
  for(const row of Array.isArray(rows)?rows:[]){
   const k=JSON.stringify([row?.freezeHash,row?.code,row?.role,finite(horizonDays)?horizonDays:null]);
   if(seen.has(k))dupKeys.add(k);else seen.set(k,row);}
  const counts = Object.fromEntries(CASE_TYPES.map(t => [t, 0]));
  const missedReasonCounts = Object.fromEntries(MISSED_REASONS.map(r => [r, 0]));
  for (const rawRow of Array.isArray(rows) ? rows : []) {
    const row = rawRow && typeof rawRow === 'object' && !Array.isArray(rawRow) ? rawRow : {};
    let type = 'unknown', reason = null;
    const scanStatus = row.scanStatus || row.scan?.status;
    const inScanScope = row.inScope === true
      || (SCAN_STATUSES.includes(scanStatus) && !['not-run', 'not-started', 'pending', 'disabled', 'unknown'].includes(scanStatus));
    const exclusion = normalizeExclusion(row);
    const { window: win, reason: winReason } = matureWindow(row, horizonDays, asOf);
    if (!thresholdsValid) reason = 'thresholds-not-declared';
    else if (horizonDays != null && !validHorizon(horizonDays))
      reason = 'horizon-days-invalid';
    else if (!/^\d{6}$/.test(row.code || '')) reason = 'case-code-invalid';
    else if (!hash64(row.freezeHash)) reason = 'frozen-signal-identity-missing-or-invalid';
    else if (win?.target && stamp(asOf) && win.target > chinaDay(asOf)) reason = 'outcome-target-in-future';
    else if (dupKeys.has(JSON.stringify([row.freezeHash,row.code,row.role,finite(horizonDays)?horizonDays:null])))
      reason = 'duplicate-case-conflict';
    // 未知/冲突的结构化排除类型不猜测、不降级用自由文本补齐：
    // 无论涨跌一律 unknown 且 learningEligible=false。
    else if (exclusion.exclusionKindStatus === 'unknown-kind') reason = 'exclusion-kind-unknown';
    else if (exclusion.exclusionKindStatus === 'conflict') reason = 'exclusion-kind-conflict';
    // 排除身份只属于 blocked；selected/near/contrast 携带显式排除
    // 身份与角色矛盾，身份冲突 fail-closed，不取一侧冒充结论。
    else if (row.role !== 'blocked' && explicitExclusion(row)) reason = 'exclusion-identity-conflicts-with-role';
    else if (!win) reason = winReason;
    else if (row.role === 'selected') type = win.changePct >= successPct ? 'success' : 'failure';
    else if (row.role === 'blocked') {
      // 正确拒绝必须同时有明确排除原因、成熟期限与真实结果；
      // 未明显上涨本身不等于正确拒绝，无排除原因一律 unknown。
      if (!explicitExclusion(row)) reason = 'exclusion-reason-missing';
      else if (win.changePct >= missedPct) { type = 'missed'; reason = missedReason(row); }
      else type = 'correct-rejection';
    } else if (['near', 'contrast'].includes(row.role)) {
      // 普通未命中（未被门禁排除、只是未入选）不等于漏选；
      // 只有在原扫描范围内（scan finished 或显式 inScope）且明显上涨才是漏选。
      // 已尝试扫描（含漏扫）才谈漏选
      if (win.changePct >= missedPct && inScanScope) { type = 'missed'; reason = missedReason(row); }
      else if (win.changePct >= missedPct) reason = 'not-in-scan-scope-or-unknown';
      else type = 'ordinary-non-hit';
    } else reason = 'role-unknown';
    counts[type]++;
    if (type === 'missed') missedReasonCounts[reason]++;
    const benchmarkPct = observedBenchmark(win, asOf);
    // 入选行 opposition 是反对意见数组（council 非支持 views），对照行
    // 可为数值；特征层统一为反对计数，缺失保持 null 不补零冒充无反对。
    const opposition = finite(row.opposition) && row.opposition >= 0 && row.opposition <= 1000
      ? row.opposition
      : Array.isArray(row.opposition) && row.opposition.length <= 1000
        ? row.opposition.length : null;
    cases.push({
      code: typeof row.code === 'string' ? row.code : null,
      freezeHash: typeof row.freezeHash === 'string' ? row.freezeHash : null,
      role: row.role || null,
      type,
      missedReason: type === 'missed' ? reason : null,
      missedReasonCandidates: type === 'missed' ? missedReasonCandidates(row) : [],
      missedReasonEvidence: missedReasonEvidenceOf(row),
      missedReasonEvidenceStatus: type !== 'missed' ? 'not-applicable'
        : reason === 'design-defect' ? 'structured-reference-unverified-until-archive-check'
        : reason === 'normal-exclusion' ? 'derived-from-exclusion-identity'
        : reason === 'unknown' ? 'unknown' : 'self-reported-unverified',
      changePct: win ? win.changePct : null,
      target: win?.target ?? null,
      horizonDays: finite(horizonDays) ? horizonDays : (win?.horizonDays ?? win?.days ?? null),
      // 错误/未知标签不得进入自动学习：仅证据齐全的四类可学习。
      learningEligible: LEARNING_ELIGIBLE_TYPES.includes(type),
      // 分类证据随案例传递，供草案准入重分类复验（不信任自报
      // type/learningEligible）：阈值与扫描范围是派生类型的必要输入。
      thresholds: thresholdsValid ? { successPct, missedPct } : null,
      inScanScope,
      // 特征透传供 42.a 共同特征提取；只透传已有字段，不补造。
      score: finite(row.score)&&row.score>=-1000&&row.score<=1000?row.score:null,
      opposition,
      sector: boundedText(row.sector,120),
      ruleFingerprint: hash64(row.ruleFingerprint)?row.ruleFingerprint:null,
      benchmarkPct,
      excessPct: win&&benchmarkPct!=null?win.changePct-benchmarkPct:null,
      grossOnly: benchmarkPct==null,
      // 排除身份披露：kind/状态/来源字段分开，未知 kind 原值有界保留
      // 供 C/QS 对照扩表；自由文本原 reason 只披露不参与分类猜测。
      // 逐股阶段与冻结环境透传：scanStage 是候选池扫描阶段（原口径），
      // decisionStage 是生产者决策分支阶段（白名单）；两者分开披露，
      // 伪造/未知值降为 null，不参与类型派生、不冒充环境证据。
      scanStage: boundedText(row.scanStage, 64),
      decisionStage: ['decision-board-control','decision-board-qualified','decision-board-near',
        'decision-board-contrast','decision-center-weather-cap'].includes(row.decisionStage)
        ? row.decisionStage : null,
      frozenWeather: row.frozenWeather && ['green','yellow','red','unknown'].includes(row.frozenWeather.status)
        && validDay(row.frozenWeather.day)
        ? { day: row.frozenWeather.day, status: row.frozenWeather.status,
            label: boundedText(row.frozenWeather.label, 40),
            canConsider: row.frozenWeather.canConsider === true,
            missing: Array.isArray(row.frozenWeather.missing)
              ? row.frozenWeather.missing.filter(x=>typeof x==='string').slice(0,20).map(x=>x.slice(0,80)) : [],
            positionCapPct: finite(row.frozenWeather.positionCapPct)
              && row.frozenWeather.positionCapPct>=0 && row.frozenWeather.positionCapPct<=100
              ? row.frozenWeather.positionCapPct : null }
        : null,
      exclusionKind: exclusion.exclusionKind,
      exclusionKindStatus: exclusion.exclusionKindStatus,
      exclusionSource: exclusion.exclusionSource,
      rawExclusionKind: exclusion.rawExclusionKind,
      originalReason: boundedText(row.reason, 600),
      source: boundedText(row.source, 80),
      priceBasis: boundedText(row.priceBasis, 80),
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
      '未明显上涨不等于正确拒绝；普通未命中不等于漏选；unknown/ordinary-non-hit 不进入自动学习。',
      '生产者分支直接写入 exclusionKind；历史行缺 kind、未知/冲突 kind 与仅自由文本的 blocked 均 unknown，不猜测排除类型。',
    ],
    canTrade: false, changesWeights: false, autoPromotion: false,
  };
}

/**
 * 草案准入重分类复验：不信任自报 type/learningEligible，依据案例
 * 证据（role/changePct/horizonDays/阈值/排除身份/扫描范围）按与
 * classifyReviewCases 相同的规则重新派生类型，与自报不一致或证据
 * 缺失一律 fail-closed。阈值优先取调用方显式声明（callerThresholds，
 * 信任边界在调用方），否则取分类产物随案例携带的 thresholds；两者
 * 同时存在且不一致即身份冲突。注意：本复验封堵缺证据/自相矛盾的
 * 自报绕过；证据被整体伪造且自洽者仍须靠冻结档案回读与 C/QS
 * 采纳裁定识别，本层不宣称来源认证。
 * 返回 {derivedType, thresholds} 或 {reason}。
 */
function verifyCaseClassification(caseRow, callerThresholds, options = {}) {
  const embedded = caseRow?.thresholds;
  const hasCaller = callerThresholds != null;
  const hasEmbedded = embedded != null;
  if (hasCaller && hasEmbedded
    && (callerThresholds.successPct !== embedded.successPct
      || callerThresholds.missedPct !== embedded.missedPct))
    return { reason: 'case-thresholds-conflict' };
  const thresholds = hasCaller ? callerThresholds : embedded;
  const { successPct, missedPct } = thresholds || {};
  if (thresholds?.horizonDays != null && thresholds.horizonDays !== caseRow?.horizonDays)
    return { reason: 'case-horizon-conflict' };
  // horizonDays 可为 null（原窗口未登记期限，草案如实披露未知）；
  // 出现时须为正整数，伪造期限值 fail-closed。类型派生不依赖期限。
  if (!thresholdsSane(successPct, missedPct)
    || !/^\d{6}$/.test(caseRow?.code || '') || !hash64(caseRow?.freezeHash)
    || caseRow?.learningEligible !== LEARNING_ELIGIBLE_TYPES.includes(caseRow?.type)
    || (LEARNING_ELIGIBLE_TYPES.includes(caseRow?.type) && caseRow?.reason != null)
    || !['selected', 'blocked', 'near', 'contrast'].includes(caseRow?.role)
    || !changePctSane(caseRow?.changePct)
    || (caseRow?.target != null && !validDay(caseRow.target))
    || (stamp(options.asOf) && validDay(caseRow?.target) && caseRow.target > chinaDay(options.asOf))
    || (caseRow?.benchmarkPct != null && !changePctSane(caseRow.benchmarkPct))
    || (caseRow?.excessPct != null && (!finite(caseRow.excessPct)
        || caseRow.benchmarkPct == null
        || Math.abs(caseRow.excessPct - (caseRow.changePct - caseRow.benchmarkPct)) > 1e-9))
    || (caseRow?.grossOnly != null && caseRow.grossOnly !== (caseRow.benchmarkPct == null))
    || (caseRow?.score != null && (!finite(caseRow.score) || Math.abs(caseRow.score) > 1000))
    || (caseRow?.opposition != null && (!finite(caseRow.opposition)
        || caseRow.opposition < 0 || caseRow.opposition > 1000))
    || (caseRow?.horizonDays != null && !validHorizon(caseRow.horizonDays)))
    return { reason: 'case-evidence-incomplete-for-reclassification' };
  const exclusionStatus = caseRow.exclusionKindStatus ?? null;
  const explicit = exclusionStatus === 'legacy-field'
    || (exclusionStatus === 'known' && EXCLUSION_KINDS.includes(caseRow.exclusionKind));
  if (exclusionStatus === 'known' && !EXCLUSION_KINDS.includes(caseRow.exclusionKind))
    return { reason: 'exclusion-kind-unknown-or-conflict' };
  let derivedType;
  if (caseRow.role === 'selected') {
    if (explicit || caseRow.exclusionKind != null)
      return { reason: 'case-reclassification-mismatch' };
    derivedType = caseRow.changePct >= successPct ? 'success' : 'failure';
  } else if (caseRow.role === 'blocked') {
    // 正确拒绝/漏选都必须有明确排除身份；仅自报类型不算证据。
    if (!explicit) return { reason: 'case-evidence-incomplete-for-reclassification' };
    derivedType = caseRow.changePct >= missedPct ? 'missed' : 'correct-rejection';
  } else {
    if (explicit || caseRow.exclusionKind != null)
      return { reason: 'case-reclassification-mismatch' };
    if (caseRow.changePct >= missedPct && caseRow.inScanScope === true)
      derivedType = 'missed';
    else if (caseRow.changePct >= missedPct)
      return { reason: 'case-reclassification-mismatch' };
    else derivedType = 'ordinary-non-hit';
  }
  if (derivedType === 'missed' && !MISSED_REASONS.includes(caseRow.missedReason))
    return { reason: 'case-evidence-incomplete-for-reclassification', derivedType };
  if (derivedType !== 'missed' && caseRow.missedReason != null)
    return { reason: 'case-reclassification-mismatch', derivedType };
  if (derivedType !== caseRow.type)
    return { reason: 'case-reclassification-mismatch', derivedType };
  // Missed-reason layer is re-derived from preserved evidence, never trusted:
  // tampering normal-exclusion -> design-defect (or missed-scan etc.)
  // without the underlying evidence fails here and in every downstream
  // consumer that shares this verifier.
  let missedReasonEvidence = { status: 'not-applicable', verified: false };
  if (derivedType === 'missed') {
    const ev = caseRow.missedReasonEvidence || {};
    const derivedCandidates = missedReasonCandidates({
      scanStatus: ev.scanStatus, missingData: ev.missingData === true,
      lateSignal: ev.lateSignal === true, signalLagMs: ev.signalLagMs,
      lateSignalThresholdMs: ev.lateSignalThresholdMs,
      outOfScope: ev.outOfScope === true,
      designDefect: ev.designDefectClaimed === true,
      designDefectEvidenceRef: ev.designDefectEvidenceRef || null,
      designDefectEvidence: ev.designDefectClaimed === true
        && !ev.designDefectEvidenceRef ? 'self-reported' : null,
    });
    const expected = derivedCandidates[0]
      || (explicit || caseRow.role === 'near' ? 'normal-exclusion' : 'unknown');
    if (caseRow.missedReason !== expected)
      return { reason: 'missed-reason-evidence-mismatch', derivedType,
        derivedMissedReason: expected };
    if (caseRow.missedReason === 'design-defect') {
      missedReasonEvidence = verifyMissedReasonEvidence(caseRow, options);
      if (!missedReasonEvidence.verified)
        return { reason: missedReasonEvidence.reason
            || 'design-defect-evidence-unverified', derivedType,
          derivedMissedReason: expected, missedReasonEvidence };
    } else {
      missedReasonEvidence = { status: caseRow.missedReason === 'normal-exclusion'
          ? 'derived-from-exclusion-identity' : 'self-reported-unverified',
        verified: caseRow.missedReason === 'normal-exclusion' };
    }
  }
  return { derivedType, thresholds: { successPct, missedPct },
    thresholdsSource: hasCaller ? 'caller-declared' : 'embedded-unverified',
    missedReasonEvidence };
}

/**
 * 54.a: 四类案例 -> 类型化假设草案。缺身份/反证/预算即拒绝，不造假设。
 * 学习资格贯穿准入（fail-closed）：仅 learningEligible===true 且类型为
 * 成功/失败/漏选/正确拒绝者可入；unknown、ordinary-non-hit、资格标志
 * 为 false/缺失（历史行须经 classifyReviewCases 重分类）/非布尔、或
 * 类型与标志/上游 reason 冲突者一律拒绝，拒绝原因可追溯。准入只看
 * 本层显式校验，不信任调用方自报类型。纯函数：重复执行结果一致、
 * 不修改输入；草案恒 pending-owner-ruling，不自动晋级/学习/改权重。
 */
function buildHypothesisDraft(caseRow, { hypothesis, target, refutation, budget, thresholds, asOf, evidenceIndex } = {}) {
  const text = x => typeof x === 'string' && x.trim().length > 0 && x.length <= 600;
  const reject = reason => ({
    status: 'rejected', reason,
    caseType: typeof caseRow?.type === 'string' ? caseRow.type : null,
    learningEligible: caseRow?.learningEligible === true ? true
      : caseRow?.learningEligible === false ? false : null,
    code: typeof caseRow?.code === 'string' ? caseRow.code : null,
    // 上游分类拒绝原因透传，便于追溯为何不可学习。
    caseReason: typeof caseRow?.reason === 'string' && caseRow.reason ? caseRow.reason : null,
    canTrade: false, autoPromotion: false,
  });
  if (!caseRow || typeof caseRow !== 'object' || !CASE_TYPES.includes(caseRow.type))
    return reject('case-type-unknown-or-invalid');
  if (caseRow.type === 'unknown')
    return reject('case-type-unknown-not-learning-eligible');
  if (caseRow.type === 'ordinary-non-hit')
    return reject('ordinary-non-hit-not-learning-eligible');
  // 至此类型必在 LEARNING_ELIGIBLE_TYPES 内；仍须标志严格为 true，
  // false/缺失/伪造真值（如 'true'、1）均拒绝，防错误标签污染自动学习。
  if (caseRow.learningEligible !== true)
    return reject('learning-eligible-flag-not-true');
  if (caseRow.reason != null && caseRow.reason !== '')
    return reject('case-identity-conflict-reason-present');
  // 自报可学习类型但排除身份未知/冲突者仍拒绝，防绕过分类层直入草案。
  if (caseRow.exclusionKindStatus === 'unknown-kind' || caseRow.exclusionKindStatus === 'conflict')
    return reject('exclusion-kind-unknown-or-conflict');
  if (caseRow.exclusionKind != null && !EXCLUSION_KINDS.includes(caseRow.exclusionKind))
    return reject('exclusion-kind-unknown-or-conflict');
  if (!/^\d{6}$/.test(caseRow.code || '') || !hash64(caseRow.freezeHash))
    return reject('case-identity-or-original-hash-missing-or-invalid');
  // 重分类复验：自报类型/资格只是待核对声明，派生类型须与之一致。
  const verified = verifyCaseClassification(caseRow, thresholds, { asOf, evidenceIndex });
  if (verified.reason) return reject(verified.reason);
  if (!text(hypothesis) || !text(target) || !text(refutation))
    return reject('hypothesis-target-refutation-required');
  if (!budget || !Number.isSafeInteger(budget.maxTrials) || budget.maxTrials < 1)
    return reject('trial-budget-required');
  if (budget.maxTrials > MAX_TRIAL_BUDGET)
    return reject('trial-budget-exceeds-cap');
  const draftBody={caseType:caseRow.type,code:caseRow.code,
    originalHash:caseRow.freezeHash,horizonDays:caseRow.horizonDays??null,
    changePct:caseRow.changePct??null,targetDate:caseRow.target??null,
    missedReason:caseRow.missedReason??null,
    exclusionKind:caseRow.exclusionKind??null,
    exclusionKindStatus:caseRow.exclusionKindStatus??null,
    // 分类证据绑定进草案指纹，供下游（#1079 投影/知识库/实验入口）
    // 独立重分类复验，而不是只信草案自报 caseType/learningEligible。
    classificationEvidence:{derivedType:verified.derivedType,role:caseRow.role,
      changePct:caseRow.changePct,horizonDays:caseRow.horizonDays??null,
      thresholds:verified.thresholds,exclusionKind:caseRow.exclusionKind??null,
      exclusionKindStatus:caseRow.exclusionKindStatus??null,
      inScanScope:caseRow.inScanScope===true,missedReason:caseRow.missedReason??null,
      missedReasonEvidence:caseRow.missedReasonEvidence??null,
      missedReasonEvidenceStatus:verified.missedReasonEvidence?.status??null,
      designDefectEvidenceId:verified.missedReasonEvidence?.evidenceId??null},
    hypothesis:hypothesis.trim(),target:target.trim(),refutation:refutation.trim(),
    budget:{maxTrials:budget.maxTrials}};
  return {
    status: 'pending-owner-ruling',
    draftFingerprint:digest(draftBody),
    horizonDays:draftBody.horizonDays,changePct:draftBody.changePct,
    targetDate:draftBody.targetDate,missedReason:draftBody.missedReason,
    exclusionKind:draftBody.exclusionKind,exclusionKindStatus:draftBody.exclusionKindStatus,
    classificationEvidence:draftBody.classificationEvidence,
    discoveryCaseRefs:[{freezeHash:caseRow.freezeHash,code:caseRow.code,
      role:caseRow.role??null,horizonDays:draftBody.horizonDays}],
    validationPlan:{cohortDisjointFromDiscovery:true,
      status:'structure-declared-not-validated'},
    caseType: caseRow.type,
    // 资格随草案传递，下游知识库/实验管理入口可复验，不必只信类型。
    learningEligible: true,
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

/** B2 适配：真实冻结事件 scan 状态注入行集，分母披露透传；
 * 不把自由文本 reason 猜成 excludedBy（正确拒绝仍 fail-closed）。 */
function classifyFrozenReview(frozenEvent,rows=[],thresholds={}){
 const scan=frozenEvent?.data?.scan||null;
 const enriched=(Array.isArray(rows)?rows:[]).map(row=>({
  ...row,
  freezeHash:row.freezeHash||frozenEvent?.hash||null,
  scanStatus:row.scanStatus||scan?.status||null,
 }));
 const result=classifyReviewCases(enriched,thresholds);
 return {...result,scanStatus:scan?.status??null,
  denominator:{blockedCounts:frozenEvent?.data?.blockedCounts??null,
   blockedKindCounts:frozenEvent?.data?.blockedKindCounts??null,
   reasons:frozenEvent?.data?.reasons??null,
   examined:frozenEvent?.data?.examined??scan?.examined??null,
   validQuotes:frozenEvent?.data?.validQuotes??scan?.validQuotes??null,
   disclosure:'controls-capped-and-unassessed-rows-may-be-absent;producer-emits-structured-exclusionKind-and-blockedKindCounts;historical-rows-without-kind-stay-unknown'}};
}
/** 多期限矩阵：同案例各期限类型并列，跨期限矛盾显式标注，不合并成单一结论。 */
function classifyReviewCasesMultiHorizon(rows=[],thresholds={},horizons=[1,3,5,10,20]){
 const cleanHorizons=[...new Set((Array.isArray(horizons)?horizons:[]).filter(h=>Number.isSafeInteger(h)&&h>=1&&h<=250))];
 const perHorizon=cleanHorizons.map(h=>({horizonDays:h,
  result:classifyReviewCases(rows,{...thresholds,horizonDays:h})}));
 const matrix=new Map();
 for(const {horizonDays,result} of perHorizon)
  for(const c of result.cases){
   const k=JSON.stringify([c.freezeHash,c.code,c.role]);
   if(!matrix.has(k))matrix.set(k,{freezeHash:c.freezeHash,code:c.code,role:c.role,byHorizon:{}});
   matrix.get(k).byHorizon[horizonDays]=c.type;}
 const cases=[...matrix.values()].map(c=>{
  const types=new Set(Object.values(c.byHorizon).filter(t=>t!=='unknown'));
  return {...c,crossHorizonContradiction:types.has('success')&&types.has('failure')};});
 return {schemaVersion:1,kind:'dtl-review-case-multi-horizon',horizons:cleanHorizons,cases,
  canTrade:false,autoPromotion:false};
}
/**
 * 对照行只读投影（供 readPickReviewResearch 原复盘入口消费）：
 * near/contrast/blocked 行进入类型化合同视图，披露来源与学习资格；
 * 不改正式复盘 counts/diagnostics/阈值口径，不写回任何状态。
 * - 阈值仍须调用方声明（thresholds），未声明全部 unknown/不可学习，
 *   投影只披露行与来源，不发明 successPct/missedPct。
 * - horizonDays 未声明时用原登记主期限 1（pick-review-diagnostics
 *   registeredPrimaryHorizon=1），来源显式披露，可由调用方覆盖。
 * - near/contrast 的扫描范围来自生产者角色语义（qualified 池排名
 *   4-6 / 去策略对照，decision-model.mjs retain），以结构化 role 为
 *   据并披露 scopeSource；blocked 不借此获得排除身份，仍须
 *   exclusionKind/旧字段，自由文本 reason 不猜。
 * - 分母披露：生产者 blocked 对照上限 5、near 上限 3 且按 code 去重，
 *   未入对照的 unassessed/blockedCounts 行不在本投影内，案例数不
 *   等于全市场分母或独立样本数。
 */
function projectReviewControlCases({ day = null, asOf = null, rows = [], thresholds = {} } = {}) {
  const horizonDays = thresholds?.horizonDays ?? 1;
  const controls = (Array.isArray(rows) ? rows : []).filter(r => ['near', 'contrast', 'blocked'].includes(r?.role));
  const enriched = controls.map(row => ({
    ...row,
    inScope: row.inScope === true || ['near', 'contrast'].includes(row.role),
  }));
  const result = classifyReviewCases(enriched, { ...thresholds, horizonDays, asOf });
  const roleCounts = { near: 0, contrast: 0, blocked: 0 };
  for (const row of controls) roleCounts[row.role]++;
  return {
    schemaVersion: 1,
    kind: 'dtl-review-control-case-projection',
    day: boundedText(day, 10), asOf: Number.isSafeInteger(asOf) ? asOf : null,
    scope: 'current-review-day-controls-only',
    readOnly: true, formalReviewUnchanged: true,
    horizonDays, horizonSource: thresholds?.horizonDays != null ? 'caller-declared' : 'registered-primary-horizon-1',
    scopeSource: 'producer-role-near-contrast-qualified-pool;blocked-requires-exclusion-identity',
    thresholds: result.thresholds, thresholdsStatus: result.thresholdsStatus,
    roleCounts, counts: result.counts, missedReasonCounts: result.missedReasonCounts,
    learningEligibleCount: result.cases.filter(c => c.learningEligible).length,
    cases: result.cases,
    denominator: {
      controlRows: controls.length,
      disclosure: 'producer-caps-blocked-5-near-3-dedup-by-code;unassessed-and-blockedCounts-rows-absent;not-full-market-denominator;not-independent-samples',
    },
    limitations: result.limitations,
    canTrade: false, changesWeights: false, autoPromotion: false,
  };
}
/**
 * Hypothesis-draft chain consumer: declarations are caller-declared
 * {code, freezeHash, hypothesis, target, refutation, budget} — this layer
 * never invents hypothesis text. Each declaration must match exactly one
 * classified case (selector ambiguity / no match fail closed) and passes
 * buildHypothesisDraft re-verification; drafts stay pending-owner-ruling.
 */
function buildHypothesisDrafts(cases = [], declarations = [], thresholds = {}, options = {}) {
  const list = Array.isArray(cases) ? cases : [];
  const declared = Array.isArray(declarations) ? declarations : [];
  const drafts = [], rejected = [];
  for (const d of declared.slice(0, 50)) {
    const matches = list.filter(c => c && c.code === d?.code &&
      c.freezeHash === d?.freezeHash);
    if (matches.length !== 1) {
      rejected.push({ status: 'rejected',
        reason: matches.length ? 'draft-selector-ambiguous' : 'draft-selector-no-matching-case',
        code: typeof d?.code === 'string' ? d.code : null,
        canTrade: false, autoPromotion: false });
      continue;
    }
    const draft = buildHypothesisDraft(matches[0], { ...d, thresholds, asOf: options.asOf, evidenceIndex: options.evidenceIndex });
    (draft.status === 'rejected' ? rejected : drafts).push(draft);
  }
  return { schemaVersion: 1, kind: 'dtl-hypothesis-draft-chain',
    status: declared.length ? 'pending-owner-ruling' : 'no-declaration',
    declaredCount: declared.length, drafts, rejected,
    declarationsOverBudget: Math.max(0, declared.length - 50),
    adoption: { status: 'pending-owner-ruling', requiredRulings: [
      { owner: 'QS/C', field: 'objective/evidenceRefs',
        receiptRequired: '登记入口 objective 枚举与类型化 evidence 引用 schema 裁定（见 #1079 adoption 清单）' },
      { owner: 'QS', field: 'hypothesis/target/refutation/budget',
        receiptRequired: 'QS 确认草案文本与试验预算后才可登记，不自动晋级' }] },
    canTrade: false, autoPromotion: false };
}

// DTL 54.a preparation consumer: four-type hypothesis formation coverage
// over buildHypothesisDrafts. Formation is reported per type; a type with
// no verified case or no caller declaration stays explicitly unformed and
// no hypothesis text is ever invented here. Drafts remain
// pending-owner-ruling (no adoption, promotion or weight change).
function projectFourTypeHypothesisFormation({classification=null,declarations=[],thresholds=null,asOf=null,evidenceIndex=null}={}){
  const cases=Array.isArray(classification?.cases)?classification.cases:[];
  const chain=buildHypothesisDrafts(cases,declarations,thresholds,{asOf,evidenceIndex});
  const types={};
  for(const t of LEARNING_ELIGIBLE_TYPES){
    const present=cases.filter(c=>c?.type===t&&!verifyCaseClassification(c,thresholds??undefined,{asOf,evidenceIndex}).reason).length;
    const formed=chain.drafts.filter(d=>d.caseType===t).length;
    types[t]={verifiedCasesPresent:present,draftsFormed:formed,
      status:formed>0?'formed-pending-owner-ruling':present>0?'case-present-no-declaration':'unknown-no-verified-case'};
  }
  const missingTypes=LEARNING_ELIGIBLE_TYPES.filter(t=>!types[t].verifiedCasesPresent);
  const unformedTypes=LEARNING_ELIGIBLE_TYPES.filter(t=>!types[t].draftsFormed);
  return {schemaVersion:1,kind:'dtl-four-type-hypothesis-formation',
    originalConditions:['54.a'],
    status:unformedTypes.length?'incomplete-unknown':'formed-pending-owner-ruling',
    formationComplete:unformedTypes.length===0,types,missingTypes,unformedTypes,
    declaredCount:chain.declaredCount,drafts:chain.drafts,rejected:chain.rejected,
    declarationsOverBudget:chain.declarationsOverBudget,adoption:chain.adoption,
    acceptanceRegistered:false,canTrade:false,autoPromotion:false,
    limitations:['形成草案不等于QS/C采纳或验证通过；unknown/ordinary-non-hit永不形成假设',
      '合成/归档案例与真实案例须由调用方分列scope，本层不认证来源']};
}
module.exports = { projectFourTypeHypothesisFormation, buildHypothesisDrafts, classifyReviewCases, classifyFrozenReview, classifyReviewCasesMultiHorizon, buildHypothesisDraft, verifyCaseClassification, verifyMissedReasonEvidence, designDefectEvidenceDigest, missedReasonCandidates, projectReviewControlCases, normalizeExclusion, CASE_TYPES, MISSED_REASONS, LEARNING_ELIGIBLE_TYPES, EXCLUSION_KINDS, MAX_TRIAL_BUDGET };
