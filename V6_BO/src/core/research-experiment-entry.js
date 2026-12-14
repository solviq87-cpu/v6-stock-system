'use strict';
/**
 * Original experiment-management entry for previously orphan research
 * tools: the subcondition ablation driver
 * (docs/validation/digital-twin-20261211/native-subcondition-ablation.cjs)
 * and the feed-discrepancy quarantine classifier
 * (feed-discrepancy-quarantine.js). Neither had any entry/consumer; both
 * could be run ad hoc with no hypothesis, no trial budget and no archive.
 *
 * This adapter reuses the ORIGINAL workspace journal
 * (research-workspace-store diagnostic events, same chain/lock/capacity as
 * native-strategy-experiment and the knowledge index) — no new store, no new
 * replay engine, no scheduler. Registration binds hypothesis + budget +
 * frozen parameters BEFORE any run; a run cannot change thresholds/driver
 * identity, cannot exceed the registered trial budget (re-checked inside
 * the journal lock at append time), and every attempt — success or failure —
 * consumes one trial and is archived, mirroring the global trial-budget
 * rule that an inspected candidate costs a trial even if rejected.
 * Feed-quarantine semantics are not relaxed: the classifier is called
 * unchanged, quarantined-pair never disables or selects a provider, and
 * attribution stays unknown. Results are research-only, never promotion.
 */
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const S = require('./research-workspace-store');
const { classifyFeedDiscrepancies } = require('./feed-discrepancy-quarantine');
const { MAX_TRIALS } = require('./factor-global-trial-budget');
const REGISTER = 'research-experiment-registration-v1';
const RESULT = 'research-experiment-result-v1';
const FAILED = 'research-experiment-failed-v1';
const RESERVED = 'research-experiment-reserved-v1';
const KINDS = ['subcondition-ablation', 'feed-discrepancy-quarantine', 'review-case-hypothesis'];
const ADOPTION = 'research-hypothesis-adoption-v1';
const CASE_TYPES = ['success', 'failure', 'missed', 'correct-rejection'];
const hash64 = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const validDay = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) &&
  Number.isFinite(Date.parse(x + 'T00:00:00Z')) &&
  new Date(Date.parse(x + 'T00:00:00Z')).toISOString().slice(0, 10) === x;
const ABLATION_DRIVER = path.resolve(__dirname, '../../docs/validation/digital-twin-20261211/native-subcondition-ablation.cjs');
const flags = { ...S.FLAGS, canTrain: false, autoPromotion: false, rankingAuthorized: false,
  verifiedLive: false, sourceAuthenticityVerified: false };
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(x));
const text = (x, max) => typeof x === 'string' && x.trim() && x.length <= max && !/[\x00-\x1f\x7f]/.test(x) ? x.trim() : null;
const fail = msg => { throw Object.assign(Error(msg), { code: 'RESEARCH_EXPERIMENT_ENTRY' }); };
const driverFingerprint = () => sha(fs.readFileSync(ABLATION_DRIVER));


// Review-case hypothesis parameters are frozen at registration: the draft
// identity (54.a), the QS/C adoption receipt that authorized research use,
// and a structured falsifiable validation rule. Free-text target/refutation
// alone never decides a verdict; the numeric rule below does, and it can
// only produce a research verdict — never promotion or a formal change.
function validateReviewCaseParameters(parameters) {
  const keys = ['draftFingerprint', 'caseType', 'code', 'originalHash', 'horizonDays', 'adoption', 'validation'];
  if (!plain(parameters) || Object.keys(parameters).some(k => !keys.includes(k)) ||
    Object.keys(parameters).length !== keys.length) fail('案例假设实验参数无效');
  const { draftFingerprint, caseType, code, originalHash, horizonDays, adoption, validation } = parameters;
  if (!hash64(draftFingerprint) || !CASE_TYPES.includes(caseType) ||
    !/^\d{6}$/.test(code || '') || !hash64(originalHash) ||
    !Number.isSafeInteger(horizonDays) || horizonDays < 1 || horizonDays > 250)
    fail('案例假设草案身份无效');
  if (!plain(adoption) || Object.keys(adoption).some(k =>
      !['owner', 'decision', 'receiptId', 'decidedAt', 'validUntil', 'objective'].includes(k)) ||
    Object.keys(adoption).length !== 6 ||
    !['QS', 'C', 'QS/C'].includes(adoption.owner) || adoption.decision !== 'adopted' ||
    !text(adoption.receiptId, 120) ||
    !Number.isSafeInteger(adoption.decidedAt) || adoption.decidedAt <= 0 ||
    !Number.isSafeInteger(adoption.validUntil) || adoption.validUntil <= adoption.decidedAt ||
    adoption.validUntil - adoption.decidedAt > 90 * 86400000 ||
    adoption.objective !== 'review-case-learning-v1')
    fail('案例假设实验必须绑定 QS/C 采纳回执（adopted、期限内、研究目标）');
  if (!plain(validation) || Object.keys(validation).some(k =>
      !['metric', 'direction', 'thresholdPct', 'minSamples', 'minSupportRate'].includes(k)) ||
    Object.keys(validation).length !== 5 ||
    validation.metric !== 'changePct' ||
    !['at-least', 'at-most'].includes(validation.direction) ||
    typeof validation.thresholdPct !== 'number' || !Number.isFinite(validation.thresholdPct) ||
    validation.thresholdPct < -100 || validation.thresholdPct > 1000 ||
    !Number.isSafeInteger(validation.minSamples) || validation.minSamples < 1 ||
    validation.minSamples > 1000 ||
    typeof validation.minSupportRate !== 'number' || !Number.isFinite(validation.minSupportRate) ||
    validation.minSupportRate <= 0.5 || validation.minSupportRate > 1)
    fail('案例假设验证规则无效：须事前声明指标/方向/门槛/最小样本/支持率');
  return { draftFingerprint, caseType, code, originalHash, horizonDays,
    adoption: { owner: adoption.owner, decision: 'adopted', receiptId: text(adoption.receiptId, 120),
      decidedAt: adoption.decidedAt, validUntil: adoption.validUntil, objective: adoption.objective },
    validation: { metric: 'changePct', direction: validation.direction,
      thresholdPct: validation.thresholdPct, minSamples: validation.minSamples,
      minSupportRate: validation.minSupportRate } };
}

function validateRegistration(input) {
  if (!plain(input) || Object.keys(input).some(k =>
    !['experimentId', 'kind', 'hypothesis', 'budget', 'parameters'].includes(k))) fail('实验登记字段无效');
  const { experimentId, kind, hypothesis, budget, parameters } = input;
  if (typeof experimentId !== 'string' || !/^\w[\w-]{0,47}$/.test(experimentId)) fail('实验ID无效');
  if (!KINDS.includes(kind)) fail('实验类型无效');
  if (!plain(hypothesis) || Object.keys(hypothesis).some(k => !['statement', 'falsification'].includes(k)) ||
    !text(hypothesis.statement, 500) || !text(hypothesis.falsification, 500))
    fail('实验必须事前绑定假设与反证条件');
  if (!plain(budget) || Object.keys(budget).some(k => !['maxTrials', 'maxInputRows'].includes(k)) ||
    !Number.isSafeInteger(budget.maxTrials) || budget.maxTrials < 1 || budget.maxTrials > MAX_TRIALS ||
    !Number.isSafeInteger(budget.maxInputRows) || budget.maxInputRows < 1 || budget.maxInputRows > 1000)
    fail('实验预算无效：试验次数不得超过原全局上限，输入行数须有界');
  let params;
  if (kind === 'feed-discrepancy-quarantine') {
    if (!plain(parameters) || Object.keys(parameters).some(k => !['minimumReports', 'minimumFailures'].includes(k)) ||
      !Number.isSafeInteger(parameters.minimumReports) || parameters.minimumReports < 1 || parameters.minimumReports > 1000 ||
      !Number.isSafeInteger(parameters.minimumFailures) || parameters.minimumFailures < 1 ||
      parameters.minimumFailures > parameters.minimumReports) fail('饲料隔离门槛参数无效');
    params = { minimumReports: parameters.minimumReports, minimumFailures: parameters.minimumFailures };
  } else if (kind === 'review-case-hypothesis') {
    params = validateReviewCaseParameters(parameters);
  } else {
    if (parameters !== undefined && (!plain(parameters) || Object.keys(parameters).length)) fail('消融实验不接受运行期参数');
    // Freeze the exact driver identity at registration; a changed driver is
    // a different experiment and needs a new ID, never a silent substitution.
    params = { driver: 'native-subcondition-ablation.cjs', driverSha256: driverFingerprint() };
  }
  const cleanHypothesis = { statement: text(hypothesis.statement, 500), falsification: text(hypothesis.falsification, 500) };
  return { schemaVersion: 1, mode: REGISTER, experimentId, kind, hypothesis: cleanHypothesis,
    hypothesisFingerprint: S.digest(cleanHypothesis),
    budget: { maxTrials: budget.maxTrials, maxInputRows: budget.maxInputRows },
    parameters: params, parametersFingerprint: S.digest(params), ...flags };
}
function registrations(events, id) {
  return events.filter(e => e.kind === 'diagnostic' && e.data?.mode === REGISTER && e.data.experimentId === id);
}
function attempts(events, registrationHash) {
  return events.filter(e => e.kind === 'diagnostic' && [RESERVED, RESULT, FAILED].includes(e.data?.mode) &&
    e.data.registrationId === registrationHash);
}
// Distinct trial slots already occupied (reserved, completed or failed).
// A reservation occupies its slot permanently: a crash after reserving
// still spent the inspected trial, it is never silently refunded.
function usedTrials(events, registrationHash) {
  return new Set(attempts(events, registrationHash).map(e => e.data.trialNumber));
}
function registerExperiment(root, input, { beforeCommit, now = Date.now() } = {}) {
  const data = { ...validateRegistration(input), asOf: now };
  const events = S.readEventsWithGuard(root), prior = registrations(events, data.experimentId);
  if (prior.length > 1) fail('实验登记身份冲突');
  if (prior.length === 1) {
    const { asOf, ...priorBody } = prior[0].data, { asOf: _ignored, ...body } = data;
    if (S.digest(priorBody) !== S.digest(body)) fail('实验ID已冻结，不能更改假设、预算或参数');
    return { experimentId: data.experimentId, registrationId: prior[0].hash, revision: prior[0].revision, reused: true, ...flags };
  }
  const saved = S.appendEvent(root, 'diagnostic', data,
    { requestId: 'exp_register_' + data.experimentId, now, beforeCommit,
      beforeCommitLocked: ctx => registrations(ctx.events, data.experimentId).length === 0 });
  return { experimentId: data.experimentId, registrationId: saved.hash, revision: saved.revision, reused: Boolean(saved.reused), ...flags };
}
function requireRegistration(root, experimentId, kind) {
  const events = S.readEventsWithGuard(root), found = registrations(events, experimentId);
  if (found.length !== 1) fail('实验未登记或登记身份冲突，禁止无假设/无预算运行');
  const reg = found[0];
  if (reg.data.kind !== kind) fail('实验类型与登记不一致');
  if (Object.entries(flags).some(([k, v]) => reg.data[k] !== v) ||
    reg.data.hypothesisFingerprint !== S.digest(reg.data.hypothesis) ||
    reg.data.parametersFingerprint !== S.digest(reg.data.parameters)) fail('实验登记完整性或权限边界无效');
  return { events, reg };
}
// Budget is occupied ATOMICALLY BEFORE execution, not checked after it:
// the reservation event is appended under the journal lock with a locked
// re-check that its trial slot is still free and within budget. Concurrent
// runners therefore cannot all execute and only discover the overrun when
// archiving; a runner that loses the slot race either takes the next free
// slot or is refused before its execute callback ever runs.
// Transient journal contention (lock busy, snapshot extension, a peer's
// later recordedAt) is retried boundedly; it must neither refund a slot
// nor turn a budget refusal into an infrastructure error.
const sleepSync = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const transient = e => e?.lockCode === 'ACCOUNT_BUSY' ||
  e?.code === 'WORKSPACE_SNAPSHOT_CHANGED' ||
  /时钟回退|读取期间证据变化|账户正在处理/.test(e?.message || '');
const budgetExhausted = () => Object.assign(
  Error('实验试验预算已耗尽，禁止绕预算继续运行；请审查后以新假设登记新实验'),
  { code: 'RESEARCH_EXPERIMENT_BUDGET_EXHAUSTED' });
function reserveAttempt(root, reg, base, { beforeCommit, now }) {
  for (let attempt = 0; attempt < 64; attempt++) {
    let used;
    try { used = usedTrials(S.readEventsWithGuard(root), reg.hash); }
    catch (error) {
      if (!transient(error) || attempt === 63) throw error;
      sleepSync(10 + attempt * 5); continue;
    }
    if (used.size >= reg.data.budget.maxTrials) throw budgetExhausted();
    let trialNumber = 1;
    while (used.has(trialNumber)) trialNumber++;
    if (trialNumber > reg.data.budget.maxTrials) throw budgetExhausted();
    try {
      const saved = S.appendEvent(root, 'diagnostic',
        { mode: RESERVED, ...base, budget: { maxTrials: reg.data.budget.maxTrials, trialNumber },
          trialNumber, asOf: now },
        { requestId: `exp_reserved_${reg.data.experimentId}_${trialNumber}_${crypto.randomBytes(6).toString('hex')}`,
          now: now > Date.now() ? now : Date.now(), beforeCommit,
          beforeCommitLocked: ctx => {
            const locked = usedTrials(ctx.events, reg.hash);
            return !locked.has(trialNumber) && locked.size < reg.data.budget.maxTrials &&
              trialNumber <= reg.data.budget.maxTrials;
          } });
      return { trialNumber, reservationId: saved.hash };
    } catch (error) {
      // Slot taken by a concurrent runner (locked re-check denied) or a
      // request-id collision: re-read and take the next free slot. Any
      // other failure (authorization, clock, capacity) is not a race.
      if (transient(error)) { sleepSync(10 + attempt * 5); continue; }
      if (error?.code !== 'WORKSPACE_AUTHORIZATION' && error?.workspaceConflict !== 'request')
        throw error;
      if (beforeCommit && beforeCommit() !== true) throw error;
    }
  }
  throw budgetExhausted();
}
function appendAttempt(root, reg, data, { beforeCommit, now, trialNumber, reservationId }) {
  for (let attempt = 0; ; attempt++) {
    try {
      // Count slots under the same journal lock. A post-commit read can
      // race another publisher and misclassify a committed result as failed.
      let used;
      const saved = S.appendEvent(root, 'diagnostic',
        { ...data, trialNumber, reservationId, asOf: now },
        { requestId: `exp_${data.mode === RESULT ? 'result' : 'failed'}_${reg.data.experimentId}_${trialNumber}`,
          now: now > Date.now() ? now : Date.now(), beforeCommit,
          beforeCommitLocked: ctx => {
            used = usedTrials(ctx.events, reg.hash).size;
            return ctx.events.some(e => e.hash === reservationId &&
              e.data?.mode === RESERVED && e.data.registrationId === reg.hash &&
              e.data.trialNumber === trialNumber) &&
            !ctx.events.some(e => e.kind === 'diagnostic' && [RESULT, FAILED].includes(e.data?.mode) &&
              e.data.registrationId === reg.hash && e.data.trialNumber === trialNumber);
          } });
      return {...saved, used};
    } catch (error) {
      if (!transient(error) || attempt >= 63) throw error;
      sleepSync(10 + attempt * 5);
    }
  }
}
function runExperiment(root, experimentId, kind, execute, { beforeCommit, now = Date.now() } = {}) {
  let reg;
  for (let attempt = 0; ; attempt++) {
    try { ({ reg } = requireRegistration(root, experimentId, kind)); break; }
    catch (error) {
      if (!transient(error) || attempt >= 63) throw error;
      sleepSync(10 + attempt * 5);
    }
  }
  const base = { schemaVersion: 1, registrationId: reg.hash, experimentId, kind,
    hypothesisFingerprint: reg.data.hypothesisFingerprint,
    parametersFingerprint: reg.data.parametersFingerprint, ...flags };
  // Reserve first: execute is only ever called with a committed slot.
  const { trialNumber, reservationId } = reserveAttempt(root, reg, base, { beforeCommit, now });
  const bound = { ...base, budget: { maxTrials: reg.data.budget.maxTrials, trialNumber } };
  try {
    const summary = execute(reg.data);
    const saved = appendAttempt(root, reg, { mode: RESULT, ...bound, summary },
      { beforeCommit, now, trialNumber, reservationId });
    return { experimentId, registrationId: reg.hash, reservationId, resultId: saved.hash, revision: saved.revision, trialNumber,
      trialsRemaining: reg.data.budget.maxTrials - saved.used, summary, ...flags };
  } catch (error) {
    // A failed/inspected attempt still consumes its reserved slot and stays
    // archived; fixed reason avoids copying paths or provider details.
    try {
      appendAttempt(root, reg, { mode: FAILED, ...bound,
        reason: '实验执行或结果校验未完成；失败保留并消耗试验预算，未编造结果' },
        { beforeCommit, now, trialNumber, reservationId });
    } catch { if (error && typeof error === 'object') error.experimentFailureArchive = 'unavailable'; }
    throw error;
  }
}
function runFeedQuarantineExperiment(root, experimentId, reports, options = {}) {
  return runExperiment(root, experimentId, 'feed-discrepancy-quarantine', reg => {
    if (!Array.isArray(reports) || reports.length > reg.budget.maxInputRows)
      fail('饲料核对输入超过登记预算行数');
    // Registered thresholds only: run-time loosening is not accepted here.
    const result = classifyFeedDiscrepancies(reports, reg.parameters);
    return { mode: result.mode, inputReports: reports.length,
      inputFingerprint: S.digest(reports), thresholds: reg.parameters,
      pairs: result.pairs, canAutoSelectProvider: false, providerIndependenceVerified: false,
      warning: result.warning, resultFingerprint: S.digest(result) };
  }, options);
}
function runAblationExperiment(root, experimentId, options = {}) {
  return runExperiment(root, experimentId, 'subcondition-ablation', reg => {
    if (driverFingerprint() !== reg.parameters.driverSha256)
      fail('消融 driver 身份已变化，与登记不一致，禁止替代运行');
    // The hash-bound original driver has one fixed 120-bar input.
    if (reg.budget.maxInputRows < 120) fail('消融原件需要120行，超出已登记输入预算');
    const run = spawnSync(process.execPath, [ABLATION_DRIVER],
      { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
    if (run.error || run.status !== 0) fail('消融 driver 执行失败');
    let out; try { out = JSON.parse(run.stdout); } catch { fail('消融 driver 输出无效'); }
    if (out.input?.bars !== 120 || !Array.isArray(out.rows) || out.rows.length !== 120 ||
      out.methodId !== 'DTL46-48-49-subcondition-ablation-v1' || out.canTrade !== false ||
      out.canNotify !== false || out.rankingOrOptimizationPerformed !== false ||
      out.formalParametersChanged !== false || out.formalStrategyCalls !== 0 ||
      !Array.isArray(out.summaries) || out.summaries.length !== 4) fail('消融结果权限或结构边界无效');
    const { rows, observedAt, ...rest } = out;
    // DTL data-kind consumer in the original experiment entry: this driver
    // is subcondition ablation on one OHLCV archive, NOT with-vs-without
    // data-kind removal, so the projection must stay unknown and archive
    // that boundary with the result instead of laundering it into an
    // independent-contribution claim. Market-quote arm is absent.
    const factorShadow = require('./factor-shadow-evolution');
    const dataKindContribution = factorShadow
      .projectDataKindContribution({ asOf: options.now ?? Date.now(), arms: [{
        dataKind: 'technical-pattern', scope: 'subcondition-ablation',
        cohortFingerprint: hash64(out.source?.eventHash) ? out.source.eventHash : null,
        windowFingerprint: S.digest(out.input || {}),
        costFingerprint: S.digest({ basis: 'gross-price-change-no-cost-model' }),
        horizonDays: 5, source: 'native-subcondition-ablation-driver',
        pairs: (Array.isArray(rows) ? rows : []).slice(0, 1000).map(r => ({
          pairId: String(r.date), symbol: out.source?.symbol || null,
          signalDate: r.date, targetDate: null, outcomeKnownAt: null,
          receiptHash: sha(JSON.stringify(r)), withValuePct: null, withoutValuePct: null })),
      }] });
    // 80.j incremental-study assembly over the same contribution: scope
    // mismatch keeps every kind unknown; archived with the result so the
    // workspace experimentResults consumer surfaces it, never a claim.
    const dataFactorIncrementalStudy = factorShadow.projectDataFactorIncrementalStudy(
      { contribution: dataKindContribution, asOf: options.now ?? Date.now() });
    return { methodId: out.methodId, classification: out.classification, input: out.input,
      source: out.source, summaries: out.summaries, dataKindContribution, dataFactorIncrementalStudy,
      rowCount: Array.isArray(rows) ? rows.length : null,
      // Full output is reproducible from the frozen driver + frozen archive;
      // the fingerprint binds the exact bytes without bloating the journal.
      outputFingerprint: sha(run.stdout), summaryFingerprint: S.digest(rest),
      independentMatureFormalEffectSamples: out.independentMatureFormalEffectSamples };
  }, options);
}

// Validation run for an adopted review-case hypothesis. The cohort must be
// disjoint from the discovery freeze, same horizon, matured, non-overlapping
// windows with distinct target days; any identity conflict, future target,
// discovery overlap or impossible changePct fails the whole run (the trial
// is still consumed and archived as failed). The verdict is descriptive
// research evidence only: samples are caller-supplied mature outcomes, not
// certified independent, tradable or statistically advantageous.
function runReviewCaseHypothesisExperiment(root, experimentId, rows, options = {}) {
  const now = options.now ?? Date.now();
  return runExperiment(root, experimentId, 'review-case-hypothesis', reg => {
    const v = reg.parameters.validation;
    if (!Array.isArray(rows) || rows.length > reg.budget.maxInputRows)
      fail('案例假设验证输入超过登记预算行数');
    if (now >= reg.parameters.adoption.validUntil)
      fail('QS/C 采纳回执已过期，禁止继续运行案例假设实验');
    // Asia/Shanghai calendar day of the run: a target day after it is future
    // evidence and must never validate a hypothesis today.
    const today = new Date(now + 8 * 3600000).toISOString().slice(0, 10);
    const seen = new Map(), clean = [];
    for (const row of rows) {
      if (!plain(row) || Object.keys(row).some(k =>
          !['code', 'freezeHash', 'originDate', 'targetDate', 'horizonDays', 'changePct', 'matured'].includes(k)) ||
        Object.keys(row).length !== 7 ||
        !/^\d{6}$/.test(row.code || '') || !hash64(row.freezeHash) ||
        !validDay(row.originDate) || !validDay(row.targetDate) ||
        row.originDate >= row.targetDate || row.targetDate > today ||
        (Date.parse(row.targetDate+'T00:00:00Z')-
         Date.parse(row.originDate+'T00:00:00Z')) < row.horizonDays*86400000 ||
        now < Date.parse(row.targetDate+'T15:00:00+08:00') ||
        row.horizonDays !== reg.parameters.horizonDays ||
        typeof row.changePct !== 'number' || !Number.isFinite(row.changePct) ||
        row.changePct < -100 || row.changePct > 1000 || row.matured !== true)
        fail('案例假设验证行无效：须成熟、同期限、非未来、涨跌幅合理');
      if (row.freezeHash === reg.parameters.originalHash)
        fail('验证 cohort 与发现集冻结重叠，禁止用发现案例自证假设');
      const key = row.freezeHash + '/' + row.code;
      const prior = seen.get(key);
      if (prior) {
        if (S.digest(prior) !== S.digest(row)) fail('验证行身份冲突：同冻结同代码结论不一致');
        continue;
      }
      seen.set(key, row); clean.push(row);
    }
    const sorted = clean.slice().sort((a, b) =>
      a.targetDate.localeCompare(b.targetDate) || a.originDate.localeCompare(b.originDate));
    let through = '';
    for (const row of sorted) {
      if (row.originDate <= through) fail('验证窗口重叠，禁止把重叠窗口冒充独立样本');
      through = row.targetDate;
    }
    if (new Set(sorted.map(r => r.targetDate)).size !== sorted.length)
      fail('验证目标日重复，禁止重复计数');
    const support = sorted.filter(r => v.direction === 'at-least'
      ? r.changePct >= v.thresholdPct : r.changePct <= v.thresholdPct).length;
    const samples = sorted.length;
    const supportRate = samples ? support / samples : null;
    const verdict = samples < v.minSamples ? 'inconclusive-insufficient-samples'
      : supportRate >= v.minSupportRate ? 'supported-research-only'
      : supportRate <= 1 - v.minSupportRate ? 'refuted-research-only'
      : 'inconclusive-mixed';
    const mean = samples ? sorted.reduce((a, r) => a + r.changePct, 0) / samples : null;
    return { mode: 'review-case-hypothesis-validation-v1', verdict,
      draftFingerprint: reg.parameters.draftFingerprint, caseType: reg.parameters.caseType,
      code: reg.parameters.code, horizonDays: reg.parameters.horizonDays,
      validation: v, samples, support, refute: samples - support, supportRate,
      meanChangePct: mean, inputRows: rows.length, deduplicatedRows: rows.length - samples,
      inputFingerprint: S.digest(sorted),
      cohortDisjointFromDiscovery: true, windowsNonOverlapping: true,
      independentSamplesCertified: false, statisticalAdvantageVerified: false,
      tradableReturnVerified: false,
      meaning: '采纳草案在不重叠成熟 cohort 上的描述性验证；不认证统计优势、可成交收益，不自动晋级、不改正式策略/权重/阈值' };
  }, options);
}

// --- Hypothesis-draft adoption interface (fail-closed) ---------------------
// A draft stays pending-owner-ruling until an explicit QS/C receipt adopts
// or rejects THIS draft fingerprint. Adoption only registers a research
// experiment under the original entry (hypothesis + budget + frozen rule);
// it never promotes, trains, or changes formal strategy/weights/thresholds.
// Without a receipt, with a mismatched/expired receipt, or without writer
// authority, nothing is written.
function draftFingerprintOf(d) {
  // Recompute exactly as review-case-contract.buildHypothesisDraft does
  // (insertion-ordered JSON digest of the draft body).
  const body = { caseType: d.caseType, code: d.code, originalHash: d.originalHash,
    horizonDays: d.horizonDays ?? null, changePct: d.changePct ?? null,
    targetDate: d.targetDate ?? null, missedReason: d.missedReason ?? null,
    exclusionKind: d.exclusionKind ?? null,
    exclusionKindStatus: d.exclusionKindStatus ?? null,
    // Rebuild evidence in producer key order so a JSON round-trip that
    // reorders keys does not spuriously invalidate a genuine draft.
    classificationEvidence: (() => { const ev = d.classificationEvidence || {};
      return { derivedType: ev.derivedType, role: ev.role, changePct: ev.changePct,
        horizonDays: ev.horizonDays ?? null,
        thresholds: ev.thresholds ? { successPct: ev.thresholds.successPct,
          missedPct: ev.thresholds.missedPct } : ev.thresholds,
        exclusionKind: ev.exclusionKind ?? null,
        exclusionKindStatus: ev.exclusionKindStatus ?? null,
        inScanScope: ev.inScanScope === true, missedReason: ev.missedReason ?? null,
        missedReasonEvidence: ev.missedReasonEvidence ?? null,
        missedReasonEvidenceStatus: ev.missedReasonEvidenceStatus ?? null,
        designDefectEvidenceId: ev.designDefectEvidenceId ?? null }; })(),
    hypothesis: typeof d.hypothesis === 'string' ? d.hypothesis.trim() : d.hypothesis,
    target: typeof d.target === 'string' ? d.target.trim() : d.target,
    refutation: typeof d.refutation === 'string' ? d.refutation.trim() : d.refutation,
    budget: { maxTrials: d.budget?.maxTrials } };
  return sha(JSON.stringify(body));
}
function validateAdoptionReceipt(receipt, draft, now) {
  if (!plain(receipt) || Object.keys(receipt).some(k =>
      !['owner', 'decision', 'receiptId', 'decidedAt', 'validUntil', 'draftFingerprint', 'objective'].includes(k)) ||
    Object.keys(receipt).length !== 7 ||
    !['QS', 'C', 'QS/C'].includes(receipt.owner) ||
    !['adopted', 'rejected'].includes(receipt.decision) ||
    !text(receipt.receiptId, 120) ||
    !Number.isSafeInteger(receipt.decidedAt) || receipt.decidedAt <= 0 || receipt.decidedAt > now ||
    !Number.isSafeInteger(receipt.validUntil) || receipt.validUntil <= now ||
    receipt.validUntil <= receipt.decidedAt ||
    receipt.validUntil - receipt.decidedAt > 90 * 86400000 ||
    receipt.draftFingerprint !== draft.draftFingerprint ||
    receipt.objective !== 'review-case-learning-v1')
    fail('草案采纳回执无效：须 QS/C 对本草案指纹的明确 adopted/rejected 裁定且在有效期内');
  return { owner: receipt.owner, decision: receipt.decision,
    receiptId: text(receipt.receiptId, 120), decidedAt: receipt.decidedAt,
    validUntil: receipt.validUntil, draftFingerprint: receipt.draftFingerprint,
    objective: receipt.objective };
}
function adoptionEvents(events) {
  return events.filter(e => e.kind === 'diagnostic' && e.data?.mode === ADOPTION);
}
function adoptionValid(e) {
  const d = e?.data;
  return !!d && d.schemaVersion === 1 && hash64(d.draftFingerprint) &&
    plain(d.receipt) && d.receipt.draftFingerprint === d.draftFingerprint &&
    ['adopted', 'rejected'].includes(d.receipt.decision) &&
    d.receiptFingerprint === S.digest(d.receipt) &&
    Object.entries(flags).every(([k, v]) => d[k] === v);
}
function readHypothesisAdoptions(root, { asOf = Date.now(), events: supplied } = {}) {
  const events = supplied || S.readEvents(root, { asOf });
  const rows = [], invalid = [], byDraft = new Map();
  for (const e of adoptionEvents(events)) {
    if (!adoptionValid(e) || byDraft.has(e.data.draftFingerprint)) {
      invalid.push({ id: e.hash, reason: 'adoption-receipt-invalid-or-duplicate' }); continue;
    }
    byDraft.set(e.data.draftFingerprint, e);
    rows.push({ id: e.hash, draftFingerprint: e.data.draftFingerprint,
      caseType: e.data.caseType, code: e.data.code, experimentId: e.data.experimentId ?? null,
      decision: e.data.receipt.decision, owner: e.data.receipt.owner,
      receiptId: e.data.receipt.receiptId, decidedAt: e.data.receipt.decidedAt,
      validUntil: e.data.receipt.validUntil, recordedAt: e.recordedAt, ...flags });
  }
  return { schemaVersion: 1, mode: 'research-hypothesis-adoptions-v1', asOf,
    adoptions: rows, invalid, ...flags };
}
function adoptHypothesisDraft(root, input, { beforeCommit, now = Date.now() } = {}) {
  let allowed = false;
  try { allowed = typeof beforeCommit === 'function' && beforeCommit() === true; } catch {}
  if (!allowed) throw Object.assign(Error('编辑授权或主实例角色已变化，草案采纳取消'),
    { code: 'WORKSPACE_AUTHORIZATION', httpStatus: 403 });
  if (!plain(input) || Object.keys(input).some(k =>
      !['draft', 'receipt', 'experimentId', 'validation', 'budget'].includes(k)) ||
    !plain(input.draft)) fail('草案采纳字段无效');
  const { draft, experimentId, validation, budget } = input;
  // Re-verify the draft through the original signal projection (independent
  // reclassification from classificationEvidence) and its fingerprint;
  // a self-reported or tampered draft never reaches registration.
  const projection = require('./research-problem-signal-projection')
    .projectDetectionSignals({ hypothesisDrafts: [draft], asOf: now,
      evidenceIndex: S.readEvents(root, { asOf: now }) });
  if (projection.signals.length !== 1 || projection.rejected.length ||
    draft.status !== 'pending-owner-ruling' || !hash64(draft.draftFingerprint) ||
    draftFingerprintOf(draft) !== draft.draftFingerprint ||
    draft.autoPromotion !== false || draft.canTrade !== false)
    fail('假设草案复验未通过，仍为 pending-owner-ruling，不登记实验');
  const receipt = validateAdoptionReceipt(input.receipt, draft, now);
  if (receipt.decision === 'adopted') {
    if (typeof experimentId !== 'string' || !/^\w[\w-]{0,47}$/.test(experimentId) ||
      !plain(budget) || !Number.isSafeInteger(budget.maxTrials) ||
      budget.maxTrials < 1 || budget.maxTrials > Math.min(draft.budget.maxTrials, MAX_TRIALS) ||
      !Number.isSafeInteger(budget.maxInputRows) || budget.maxInputRows < 1 ||
      budget.maxInputRows > 1000)
      fail('采纳预算无效：不得超过草案预算与原全局试验上限');
    // Validate the frozen rule before any write, so a bad rule cannot leave
    // an orphan adoption receipt behind.
    validateReviewCaseParameters({ draftFingerprint: draft.draftFingerprint,
      caseType: draft.caseType, code: draft.code, originalHash: draft.originalHash,
      horizonDays: draft.horizonDays, adoption: { owner: receipt.owner, decision: 'adopted',
        receiptId: receipt.receiptId, decidedAt: receipt.decidedAt,
        validUntil: receipt.validUntil, objective: receipt.objective }, validation });
  } else if (experimentId !== undefined || validation !== undefined || budget !== undefined) {
    fail('驳回回执不得携带实验登记字段');
  }
  const data = { schemaVersion: 1, mode: ADOPTION, asOf: now,
    draftFingerprint: draft.draftFingerprint, caseType: draft.caseType, code: draft.code,
    originalHash: draft.originalHash, experimentId: receipt.decision === 'adopted' ? experimentId : null,
    receipt, receiptFingerprint: S.digest(receipt), ...flags };
  const prior = adoptionEvents(S.readEvents(root))
    .filter(e => e.data.draftFingerprint === draft.draftFingerprint);
  if (prior.length > 1) fail('草案采纳回执身份冲突');
  let saved, reused = false;
  if (prior.length === 1) {
    if (!adoptionValid(prior[0]) || prior[0].data.receiptFingerprint !== data.receiptFingerprint ||
      prior[0].data.experimentId !== data.experimentId)
      fail('草案已有不同采纳回执，禁止覆盖裁定；须以新草案指纹重新裁定');
    saved = prior[0]; reused = true;
  } else {
    saved = S.appendEvent(root, 'diagnostic', data,
      { requestId: 'exp_adopt_' + draft.draftFingerprint.slice(0, 32), now, beforeCommit,
        beforeCommitLocked: ctx => !adoptionEvents(ctx.events)
          .some(e => e.data.draftFingerprint === draft.draftFingerprint) });
    reused = Boolean(saved.reused);
  }
  if (receipt.decision === 'rejected')
    return { status: 'rejected-by-owner-ruling', hash: saved.hash, revision: saved.revision,
      adoptionId: saved.hash, draftFingerprint: draft.draftFingerprint, reused,
      experimentRegistered: false, ...flags };
  // Receipt first, registration second: a crash between them is recovered by
  // replaying the same adoption call (receipt reused, registration retried).
  const registration = registerExperiment(root, { experimentId, kind: 'review-case-hypothesis',
    hypothesis: { statement: draft.hypothesis.trim(), falsification: draft.refutation.trim() },
    budget: { maxTrials: budget.maxTrials, maxInputRows: budget.maxInputRows },
    parameters: { draftFingerprint: draft.draftFingerprint, caseType: draft.caseType,
      code: draft.code, originalHash: draft.originalHash, horizonDays: draft.horizonDays,
      adoption: { owner: receipt.owner, decision: 'adopted', receiptId: receipt.receiptId,
        decidedAt: receipt.decidedAt, validUntil: receipt.validUntil, objective: receipt.objective },
      validation } }, { beforeCommit, now });
  return { status: 'adopted-research-experiment-registered', hash: saved.hash,
    revision: saved.revision, adoptionId: saved.hash,
    draftFingerprint: draft.draftFingerprint, reused, experimentRegistered: true,
    experimentId, registrationId: registration.registrationId,
    registrationReused: registration.reused, ...flags };
}

// A registration is only consumable when its own integrity holds: frozen
// hypothesis/parameter fingerprints, permission flags and a bounded budget.
// A forged or corrupted registration must not launder orphan attempts.
function registrationValid(reg) {
  const d = reg?.data;
  return !!d && KINDS.includes(d.kind) &&
    typeof d.experimentId === 'string' && /^\w[\w-]{0,47}$/.test(d.experimentId) &&
    plain(d.hypothesis) && plain(d.parameters) && plain(d.budget) &&
    Number.isSafeInteger(d.budget.maxTrials) && d.budget.maxTrials >= 1 &&
    d.budget.maxTrials <= MAX_TRIALS &&
    Number.isSafeInteger(d.budget.maxInputRows) && d.budget.maxInputRows >= 1 &&
    d.budget.maxInputRows <= 1000 &&
    d.hypothesisFingerprint === S.digest(d.hypothesis) &&
    d.parametersFingerprint === S.digest(d.parameters) &&
    Object.entries(flags).every(([k, v]) => d[k] === v);
}
// Shared linkage check for archive consumption AND workspace projection, so
// an orphan attempt can never appear as a completed experiment in one
// consumer while being invalid in another.
function attemptValid(e, reg) {
  return !!reg && registrationValid(reg) && e.sequence > reg.sequence &&
    e.data.experimentId === reg.data.experimentId &&
    e.data.kind === reg.data.kind &&
    e.data.hypothesisFingerprint === reg.data.hypothesisFingerprint &&
    e.data.parametersFingerprint === reg.data.parametersFingerprint &&
    Number.isSafeInteger(e.data.trialNumber) && e.data.trialNumber >= 1 &&
    e.data.trialNumber <= reg.data.budget.maxTrials &&
    Object.entries(flags).every(([k, v]) => e.data[k] === v);
}
// Original-archive consumption: validate registration/result linkage and
// budget from the journal itself; orphan or over-budget attempts are
// reported invalid, never consumed as results.
function readExperimentResults(root, { asOf = Date.now(), events: supplied } = {}) {
  const events = supplied || S.readEvents(root, { asOf });
  const regEvents = events.filter(e => e.kind === 'diagnostic' && e.data?.mode === REGISTER);
  const regs = new Map(regEvents.map(e => [e.hash, e]));
  // Duplicate registration identity: two registrations claiming one
  // experimentId (even with different hashes) make every linked attempt
  // ambiguous, exactly as requireRegistration refuses to run under them.
  const idCounts = new Map();
  for (const e of regEvents) idCounts.set(e.data.experimentId, (idCounts.get(e.data.experimentId) || 0) + 1);
  const rows = [], invalid = [], seenTrials = new Set();
  for (const e of events.filter(x => x.kind === 'diagnostic' && [RESULT, FAILED].includes(x.data?.mode))) {
    const reg = regs.get(e.data.registrationId);
    const trialKey = reg ? reg.hash + '#' + e.data.trialNumber : null;
    // New attempts must link the reservation that occupied their slot
    // before execution; legacy attempts without one stay readable.
    const reservation = e.data.reservationId === undefined ? null
      : events.find(x => x.hash === e.data.reservationId);
    const reservationOk = e.data.reservationId === undefined || (!!reservation &&
      reservation.data?.mode === RESERVED &&
      reservation.data.registrationId === reg?.hash &&
      reservation.data.trialNumber === e.data.trialNumber &&
      reservation.sequence < e.sequence);
    const valid = attemptValid(e, reg) && idCounts.get(reg.data.experimentId) === 1 &&
      reservationOk && !seenTrials.has(trialKey);
    if (!valid) { invalid.push({ id: e.hash, reason: 'registration-linkage-or-budget-invalid' }); continue; }
    seenTrials.add(trialKey);
    rows.push({ id: e.hash, registrationId: reg.hash, sourceRevision: e.revision,
      sourceInputHash: e.inputHash, sourceAsOf: e.data.asOf ?? e.recordedAt,
      parameters: reg.data.parameters,
      experimentId: e.data.experimentId, kind: e.data.kind,
      status: e.data.mode === RESULT ? 'completed-research-not-certified' : 'failed-research-experiment',
      trialNumber: e.data.trialNumber, maxTrials: reg.data.budget.maxTrials,
      hypothesis: reg.data.hypothesis, recordedAt: e.recordedAt,
      summary: e.data.mode === RESULT ? e.data.summary : null,
      reason: e.data.mode === FAILED ? e.data.reason : null, ...flags });
  }
  return { schemaVersion: 1, mode: 'research-experiment-results-v1', asOf,
    registrations: regs.size,
    reservations: events.filter(e => e.kind === 'diagnostic' && e.data?.mode === RESERVED).length,
    results: rows, invalid, ...flags };
}
// Bounded projection for the original workspace diagnostics consumer. The
// journal context is required to tell a real attempt from an orphan: a
// result/failed event whose registration is absent, duplicated, corrupted
// or mismatched is projected as invalid, never as completed/failed. Without
// context the linkage is unverified and must not claim completion either.
function projectDiagnostic(event, events) {
  const d = event?.data;
  if (d?.mode === ADOPTION) {
    const duplicates = Array.isArray(events) ? adoptionEvents(events)
      .filter(e => e.data.draftFingerprint === d.draftFingerprint).length : 0;
    const valid = adoptionValid(event) && duplicates <= 1;
    return { id: event.hash, type: ADOPTION, recordedAt: event.recordedAt,
      draftFingerprint: d.draftFingerprint, caseType: d.caseType, code: d.code,
      experimentId: d.experimentId ?? null,
      status: valid ? (d.receipt.decision === 'adopted'
          ? 'adopted-research-experiment-registered' : 'rejected-by-owner-ruling')
        : 'invalid-adoption-receipt',
      valid, ...flags };
  }
  if (![REGISTER, RESERVED, RESULT, FAILED].includes(d?.mode)) return null;
  const base = { id: event.hash, type: d.mode, recordedAt: event.recordedAt,
    experimentId: d.experimentId, kind: d.kind,
    trialNumber: d.trialNumber ?? null, ...flags };
  if (d.mode === REGISTER) {
    const duplicates = Array.isArray(events) ? events.filter(e => e.kind === 'diagnostic' &&
      e.data?.mode === REGISTER && e.data.experimentId === d.experimentId).length : 0;
    const valid = registrationValid(event) && duplicates <= 1;
    return { ...base, status: valid ? 'registered-research-experiment'
        : 'invalid-registration-research-experiment',
      valid, maxTrials: valid ? d.budget.maxTrials : null };
  }
  if (!Array.isArray(events))
    return { ...base, status: 'unverified-research-experiment-projection', valid: false, maxTrials: null };
  const regEvents = events.filter(e => e.kind === 'diagnostic' && e.data?.mode === REGISTER);
  const reg = regEvents.find(e => e.hash === d.registrationId);
  const duplicateIdentity = reg && regEvents.filter(e =>
    e.data.experimentId === reg.data.experimentId).length > 1;
  const duplicateTrial = reg && events.some(e => e !== event && e.kind === 'diagnostic' &&
    (d.mode === RESERVED ? e.data?.mode === RESERVED
      : [RESULT, FAILED].includes(e.data?.mode)) &&
    e.data.registrationId === reg.hash &&
    e.data.trialNumber === d.trialNumber && e.sequence < event.sequence);
  const valid = attemptValid(event, reg) && !duplicateIdentity && !duplicateTrial;
  return { ...base, status: valid
      ? (d.mode === RESERVED ? 'reserved-research-experiment'
        : d.mode === RESULT ? 'completed-research-not-certified' : 'failed-research-experiment')
      : 'invalid-orphan-research-experiment',
    valid, maxTrials: valid ? reg.data.budget.maxTrials : null };
}
/**
 * Knowledge-index source projection (read-only): shape a validated
 * experiment result like the original knowledge sources. The knowledge
 * index consumes this shape via its experiment-result branch and
 * re-validates linkage from the journal; orphan/invalid/unknown results
 * fail closed to null. This projection itself writes nothing.
 */
function projectExperimentKnowledgeSource(root, resultId, { asOf = Date.now(), events } = {}) {
  const read = readExperimentResults(root, { asOf, events });
  const row = read.results.find(r => r.id === resultId);
  if (!row) return { status: 'invalid-or-unknown-experiment-result',
    source: null, adoption: 'not-registrable-fail-closed', ...flags };
  // The original knowledge index now consumes this exact shape through its
  // experiment-result source branch, re-validating journal linkage at
  // record time and at every read. Registration still requires an explicit
  // caller-declared validUntil and writer authority (record-knowledge);
  // knowledge stays research-only and decision-ineligible.
  return { status: 'available-for-knowledge-registration',
    source: { type: 'experiment-result',
      identity: { experimentId: row.experimentId, kind: row.kind },
      sourceId: row.id, sourceRevision: row.sourceRevision,
      sourceRecordedAt: row.recordedAt, sourceAsOf: row.sourceAsOf,
      sourceInputHash: row.sourceInputHash, validUntil: null,
      summary: { experimentId: row.experimentId, kind: row.kind,
        code: row.parameters?.code ?? null,
        status: row.status, trialNumber: row.trialNumber,
        maxTrials: row.maxTrials, hypothesis: row.hypothesis,
        resultSummary: row.summary, reason: row.reason,
        meaning: '原实验入口归档结果（含失败/被推翻）；未独立验证，不认证策略优势或可成交收益，不作决策/训练依据' },
      references: [{ kind: 'research-experiment-result', id: row.id, inputHash: row.sourceInputHash },
        { kind: 'research-experiment-registration', id: row.registrationId }] },
    adoption: { status: 'adopted-in-research-knowledge-index',
      registration: 'record-knowledge 以 sourceId=结果事件 hash 登记，validUntil 由登记调用方显式声明',
      decisionEligible: false },
    ...flags };
}
module.exports = { REGISTER, RESERVED, RESULT, FAILED, ADOPTION, KINDS, registerExperiment,
  runFeedQuarantineExperiment, runAblationExperiment, runReviewCaseHypothesisExperiment,
  adoptHypothesisDraft, readHypothesisAdoptions, readExperimentResults, projectDiagnostic,
  projectExperimentKnowledgeSource };
