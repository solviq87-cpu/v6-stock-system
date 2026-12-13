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

const finite = x => typeof x === 'number' && Number.isFinite(x);
// 多期限评价：显式 horizonDays 时只取该期限窗口；多窗口未声明期限 => 未知，
// 不拿 windows[0] 冒充成熟期限。单窗口沿用原行。
function matureWindow(row, horizonDays) {
  const ws = Array.isArray(row?.windows) ? row.windows : [];
  let w = null;
  if (finite(horizonDays)) w = ws.find(x => x && (x.horizonDays === horizonDays || x.days === horizonDays)) || null;
  else if (ws.length === 1) w = ws[0];
  else if (ws.length > 1) return { window: null, reason: 'multi-horizon-not-declared' };
  if (!w || w.status !== 'observed' || !finite(w.changePct))
    return { window: null, reason: 'outcome-not-mature-or-missing' };
  return { window: w, reason: null };
}
const explicitExclusion = row => Boolean(
  (typeof row.excludedBy === 'string' && row.excludedBy.trim()) ||
  (typeof row.exclusionReason === 'string' && row.exclusionReason.trim()));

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
  const { successPct, missedPct, horizonDays } = thresholds;
  const thresholdsValid = finite(successPct) && finite(missedPct);
  const cases = [];
  const seen=new Map(),dupKeys=new Set();
  for(const row of Array.isArray(rows)?rows:[]){
   const k=JSON.stringify([row?.freezeHash,row?.code,row?.role,finite(horizonDays)?horizonDays:null]);
   if(seen.has(k))dupKeys.add(k);else seen.set(k,row);}
  const counts = Object.fromEntries(CASE_TYPES.map(t => [t, 0]));
  const missedReasonCounts = Object.fromEntries(MISSED_REASONS.map(r => [r, 0]));
  for (const row of Array.isArray(rows) ? rows : []) {
    let type = 'unknown', reason = null;
    const { window: win, reason: winReason } = matureWindow(row, horizonDays);
    if (!thresholdsValid) reason = 'thresholds-not-declared';
    else if (!hash64(row.freezeHash)) reason = 'frozen-signal-identity-missing-or-invalid';
    else if (dupKeys.has(JSON.stringify([row.freezeHash,row.code,row.role,finite(horizonDays)?horizonDays:null])))
      reason = 'duplicate-case-conflict';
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
      const inScanScope = row.inScope === true || Boolean(row.scanStatus || row.scan?.status); // 已尝试扫描（含漏扫）才谈漏选
      if (win.changePct >= missedPct && inScanScope) { type = 'missed'; reason = missedReason(row); }
      else if (win.changePct >= missedPct) reason = 'not-in-scan-scope-or-unknown';
      else type = 'ordinary-non-hit';
    } else reason = 'role-unknown';
    counts[type]++;
    if (type === 'missed') missedReasonCounts[reason]++;
    cases.push({
      code: typeof row.code === 'string' ? row.code : null,
      freezeHash: typeof row.freezeHash === 'string' ? row.freezeHash : null,
      role: row.role || null,
      type,
      missedReason: type === 'missed' ? reason : null,
      changePct: win ? win.changePct : null,
      target: win?.target ?? null,
      horizonDays: finite(horizonDays) ? horizonDays : (win?.horizonDays ?? win?.days ?? null),
      // 错误/未知标签不得进入自动学习：仅证据齐全的四类可学习。
      learningEligible: LEARNING_ELIGIBLE_TYPES.includes(type),
      // 特征透传供 42.a 共同特征提取；只透传已有字段，不补造。
      score: finite(row.score)?row.score:null,
      opposition: finite(row.opposition)?row.opposition:null,
      sector: typeof row.sector==='string'?row.sector:null,
      ruleFingerprint: hash64(row.ruleFingerprint)?row.ruleFingerprint:null,
      benchmarkPct: finite(win?.benchmarkPct)?win.benchmarkPct:null,
      excessPct: win&&finite(win.benchmarkPct)?win.changePct-win.benchmarkPct:null,
      grossOnly: !(win&&finite(win.benchmarkPct)),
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
    ],
    canTrade: false, changesWeights: false, autoPromotion: false,
  };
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
function buildHypothesisDraft(caseRow, { hypothesis, target, refutation, budget } = {}) {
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
  if (!caseRow.code || !hash64(caseRow.freezeHash))
    return reject('case-identity-or-original-hash-missing-or-invalid');
  if (!text(hypothesis) || !text(target) || !text(refutation))
    return reject('hypothesis-target-refutation-required');
  if (!budget || !Number.isSafeInteger(budget.maxTrials) || budget.maxTrials < 1)
    return reject('trial-budget-required');
  const draftBody={caseType:caseRow.type,code:caseRow.code,
    originalHash:caseRow.freezeHash,horizonDays:caseRow.horizonDays??null,
    changePct:caseRow.changePct??null,targetDate:caseRow.target??null,
    missedReason:caseRow.missedReason??null,
    hypothesis:hypothesis.trim(),target:target.trim(),refutation:refutation.trim(),
    budget:{maxTrials:budget.maxTrials}};
  return {
    status: 'pending-owner-ruling',
    draftFingerprint:digest(draftBody),
    horizonDays:draftBody.horizonDays,changePct:draftBody.changePct,
    targetDate:draftBody.targetDate,missedReason:draftBody.missedReason,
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
   reasons:frozenEvent?.data?.reasons??null,
   examined:frozenEvent?.data?.examined??scan?.examined??null,
   validQuotes:frozenEvent?.data?.validQuotes??scan?.validQuotes??null,
   disclosure:'controls-capped-and-unassessed-rows-may-be-absent;see-C-structured-exclusion-code'}};
}
/** 多期限矩阵：同案例各期限类型并列，跨期限矛盾显式标注，不合并成单一结论。 */
function classifyReviewCasesMultiHorizon(rows=[],thresholds={},horizons=[1,3,5,10,20]){
 const perHorizon=horizons.map(h=>({horizonDays:h,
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
 return {schemaVersion:1,kind:'dtl-review-case-multi-horizon',horizons,cases,
  canTrade:false,autoPromotion:false};
}
module.exports = { classifyReviewCases, classifyFrozenReview, classifyReviewCasesMultiHorizon, buildHypothesisDraft, CASE_TYPES, MISSED_REASONS, LEARNING_ELIGIBLE_TYPES };
