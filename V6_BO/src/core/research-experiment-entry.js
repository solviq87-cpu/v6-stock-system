'use strict';
/**
 * Original experiment-management entry for two previously orphan research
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
const KINDS = ['subcondition-ablation', 'feed-discrepancy-quarantine'];
const ABLATION_DRIVER = path.resolve(__dirname, '../../docs/validation/digital-twin-20261211/native-subcondition-ablation.cjs');
const flags = { ...S.FLAGS, canTrain: false, autoPromotion: false, rankingAuthorized: false,
  verifiedLive: false, sourceAuthenticityVerified: false };
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(x));
const text = (x, max) => typeof x === 'string' && x.trim() && x.length <= max && !/[\x00-\x1f\x7f]/.test(x) ? x.trim() : null;
const fail = msg => { throw Object.assign(Error(msg), { code: 'RESEARCH_EXPERIMENT_ENTRY' }); };
const driverFingerprint = () => sha(fs.readFileSync(ABLATION_DRIVER));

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
  const events = S.readEvents(root), prior = registrations(events, data.experimentId);
  if (prior.length > 1) fail('实验登记身份冲突');
  if (prior.length === 1) {
    const { asOf, ...priorBody } = prior[0].data, { asOf: _ignored, ...body } = data;
    if (S.digest(priorBody) !== S.digest(body)) fail('实验ID已冻结，不能更改假设、预算或参数');
    return { experimentId: data.experimentId, registrationId: prior[0].hash, reused: true, ...flags };
  }
  const saved = S.appendEvent(root, 'diagnostic', data,
    { requestId: 'exp_register_' + data.experimentId, now, beforeCommit,
      beforeCommitLocked: ctx => registrations(ctx.events, data.experimentId).length === 0 });
  return { experimentId: data.experimentId, registrationId: saved.hash, reused: Boolean(saved.reused), ...flags };
}
function requireRegistration(root, experimentId, kind) {
  const events = S.readEvents(root), found = registrations(events, experimentId);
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
    const used = usedTrials(S.readEvents(root), reg.hash);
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
      return S.appendEvent(root, 'diagnostic',
        { ...data, trialNumber, reservationId, asOf: now },
        { requestId: `exp_${data.mode === RESULT ? 'result' : 'failed'}_${reg.data.experimentId}_${trialNumber}`,
          now: now > Date.now() ? now : Date.now(), beforeCommit,
          beforeCommitLocked: ctx => ctx.events.some(e => e.hash === reservationId &&
              e.data?.mode === RESERVED && e.data.registrationId === reg.hash &&
              e.data.trialNumber === trialNumber) &&
            !ctx.events.some(e => e.kind === 'diagnostic' && [RESULT, FAILED].includes(e.data?.mode) &&
              e.data.registrationId === reg.hash && e.data.trialNumber === trialNumber) });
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
    return { experimentId, registrationId: reg.hash, reservationId, resultId: saved.hash, trialNumber,
      trialsRemaining: reg.data.budget.maxTrials -
        usedTrials(S.readEvents(root), reg.hash).size, summary, ...flags };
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
    const run = spawnSync(process.execPath, [ABLATION_DRIVER],
      { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
    if (run.error || run.status !== 0) fail('消融 driver 执行失败');
    let out; try { out = JSON.parse(run.stdout); } catch { fail('消融 driver 输出无效'); }
    if (out.methodId !== 'DTL46-48-49-subcondition-ablation-v1' || out.canTrade !== false ||
      out.canNotify !== false || out.rankingOrOptimizationPerformed !== false ||
      out.formalParametersChanged !== false || out.formalStrategyCalls !== 0 ||
      !Array.isArray(out.summaries) || out.summaries.length !== 4) fail('消融结果权限或结构边界无效');
    const { rows, observedAt, ...rest } = out;
    return { methodId: out.methodId, classification: out.classification, input: out.input,
      source: out.source, summaries: out.summaries, rowCount: Array.isArray(rows) ? rows.length : null,
      // Full output is reproducible from the frozen driver + frozen archive;
      // the fingerprint binds the exact bytes without bloating the journal.
      outputFingerprint: sha(run.stdout), summaryFingerprint: S.digest(rest),
      independentMatureFormalEffectSamples: out.independentMatureFormalEffectSamples };
  }, options);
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
    rows.push({ id: e.hash, experimentId: e.data.experimentId, kind: e.data.kind,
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
 * experiment result like the original knowledge sources
 * (type/identity/sourceId/references) so C/QS can adopt it by adding one
 * source branch. Orphan/invalid/unknown results fail closed to null;
 * this does not write knowledge records or certify the result.
 */
function projectExperimentKnowledgeSource(root, resultId, { asOf = Date.now(), events } = {}) {
  const read = readExperimentResults(root, { asOf, events });
  const row = read.results.find(r => r.id === resultId);
  if (!row) return { status: 'invalid-or-unknown-experiment-result',
    source: null, adoption: 'pending-c-qs-knowledge-source-branch', ...flags };
  return { status: 'pending-owner-ruling',
    source: { type: 'experiment-result',
      identity: { experimentId: row.experimentId, kind: row.kind },
      sourceId: row.id, sourceRecordedAt: row.recordedAt,
      summary: { status: row.status, trialNumber: row.trialNumber,
        maxTrials: row.maxTrials, hypothesis: row.hypothesis,
        resultSummary: row.summary, reason: row.reason,
        meaning: '原实验入口归档结果；未独立验证，不认证策略优势或可成交收益' },
      references: [{ kind: 'research-experiment-result', id: row.id }] },
    adoption: { status: 'pending-owner-ruling', requiredRulings: [
      { owner: 'C/QS', field: 'knowledge source kind',
        receiptRequired: 'research-knowledge-index.source 增加 experiment-result 分支并回读 journal 复验 linkage 后才可登记' },
      { owner: 'QS', field: 'validUntil/identity',
        receiptRequired: 'QS 确认知识有效期与 identity 口径（experimentId+kind）' }] },
    ...flags };
}
module.exports = { REGISTER, RESERVED, RESULT, FAILED, KINDS, registerExperiment,
  runFeedQuarantineExperiment, runAblationExperiment, readExperimentResults, projectDiagnostic,
  projectExperimentKnowledgeSource };
