'use strict';
/**
 * WB-129 · 阶段③/⑦ 与附录B A5/A6 的调度容错真实缺口闭合层。
 *
 * 本模块不新建第二套队列/线程/定时器/调度系统：所有计时、限流、熔断半开、
 * 排队、取消、优先级、发布号、消费者隔离、幂等重放、心跳与去重回执都由
 * 下面 require 的原模块真实计算，本文件只做「原模块计算结果 + 真实注入反例」
 * 的只读组合与判定，供原调用链 require 后接线（接线由主代理完成）。
 *
 * 无写盘、无联网、无实际通知发送、无真实计时器：需要时间/定时器的原模块一律
 * 接收注入的虚拟时钟与虚拟定时器；governor 强制 stateFile:null / sharedStarts:false，
 * DTL 执行强制 journalDir:null，故不触碰任何私有状态文件。
 *
 * 原模块清单（真实调用，非重算/仿制）：
 *  refresh-cadence.countdownState / nextBaseDelay / baseCollectionSlot
 *  panel-refresh-policy.createPanelRefreshPolicy
 *  market-request-governor.createMarketRequestGovernor（run/checkResponse/state/measure）
 *  investment-assistant-preferences.assistantSchedule / readAssistantPreferences
 *  a-share-calendar / market-snapshot-quote-time（交易时段、收盘最终性、源报价时点）
 *  data-source-lineage.sourceLineage / resolveUpstream / resolveEvidenceUpstream
 *  stock-observation-queue.cleanStockPoolPublication + research-workspace-store.digest
 *  dtl-data-receipt-readiness.planDtlIncrementalRerun / executeDtlIncrementalRerun /
 *    dtlRerunConsumerMap
 *  dtl-rerun-schedule.dtlSummary / dtlRerunRegistryReport
 *  factor-shadow-runtime-health.assessShadowRuntimeHealth（心跳只读诊断）
 *  server/feishu-transport-scheduler.createFeishuTransportScheduler（原有界优先级队列）
 *  notification-dedup-audit.auditNotificationDedup / dedupKeyOf
 */
const {countdownState, nextBaseDelay, baseCollectionSlot} = require('./refresh-cadence');
const {createPanelRefreshPolicy} = require('./panel-refresh-policy');
const {createMarketRequestGovernor} = require('./market-request-governor');
const {assistantSchedule, readAssistantPreferences} = require('./investment-assistant-preferences');
const {aShareCalendarDate, assessDailyBarFinality} = require('./a-share-calendar');
const {chinaMarketWindowHint, classifyQuoteTime, sourceQuoteTimeSeconds} = require('./market-snapshot-quote-time');
const {sourceLineage, resolveUpstream, resolveEvidenceUpstream} = require('./data-source-lineage');
const {cleanStockPoolPublication} = require('./stock-observation-queue');
const {digest} = require('./research-workspace-store');
const {planDtlIncrementalRerun, executeDtlIncrementalRerun, dtlRerunConsumerMap} = require('./dtl-data-receipt-readiness');
const {dtlSummary, dtlRerunRegistryReport} = require('./dtl-rerun-schedule');
const {assessShadowRuntimeHealth} = require('./factor-shadow-runtime-health');
const {createFeishuTransportScheduler} = require('../server/feishu-transport-scheduler');
const {auditNotificationDedup, dedupKeyOf} = require('./notification-dedup-audit');

const MODE = 'fayo-wb129-scheduler-fault-recovery-v1';
const stamp = value => Number.isSafeInteger(value) && value > 0;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * ③ 后台独立调度：真实 refresh nextAt / lastSuccessfulAt / 重试，
 * 节假日与盘后自动复盘。nextAt 只允许由原 countdownState 的真实拉取时点推导，
 * 且不得早于原限流/冷却/面板预算的真实恢复时点（重试不绕限流，A5）。
 * @param {object} o
 * @param {string} o.layer refresh-cadence 的真实层名
 * @param {number|null} o.lastStartedAt 真实 producer 拉取开始
 * @param {number|null} o.lastFinishedAt 真实 producer 拉取完成
 * @param {boolean|null} o.lastOk 真实拉取结果
 * @param {number} o.now 注入时钟
 * @param {object|null} o.panelPolicy 原 createPanelRefreshPolicy 实例（携带真实预算状态）
 * @param {string|null} o.panelName 原面板名
 * @param {object|null} o.cadenceHealth 原 createMarketSourceCadence(...).read.health(key)
 * @param {object|null} o.restriction 原 createMarketRequestGovernor(...).state(target)
 * @param {object|null} o.preferences 原投资助手偏好
 * @param {object|null} o.session 原交易日历判定 {day, minute, calendarKnown, openDay}
 * @param {string|null} o.barDate 盘后复盘所用日线日期
 * @param {number|null} o.observedAt 该日线真实采集时点
 */
function assessRefreshSchedule(o = {}) {
  const {
    layer = 'allMarket', lastStartedAt = null, lastFinishedAt = null, lastOk = null,
    now, panelPolicy = null, panelName = null, cadenceHealth = null,
    restriction = null, preferences = undefined, session = null,
    barDate = null, observedAt = null, reviewLease = null
  } = o;
  if (!stamp(now)) throw TypeError('刷新调度时钟无效');
  const countdown = countdownState(layer, {lastStartedAt, lastFinishedAt, lastOk, now});
  const blockers = [];
  const block = (at, reason, source) => {
    if (stamp(at) && at > now) blockers.push({at, reason, source});
  };
  const panel = panelName !== null && panelPolicy !== null && typeof panelPolicy.admit === 'function'
    ? panelPolicy.admit(panelName) : null;
  if (panel) block(panel.nextAllowedAt, panel.reason ?? 'panel-budget', 'createPanelRefreshPolicy');
  if (record(cadenceHealth)) {
    block(cadenceHealth.nextEligibleAt, 'source-cadence-cooldown', 'createMarketSourceCadence.read.health');
  }
  if (record(restriction)) {
    if (restriction.stateUnavailable === true) {
      blockers.push({at: Number.MAX_SAFE_INTEGER, reason: 'market-state-unavailable', source: 'createMarketRequestGovernor.state'});
    } else block(restriction.cooldownUntil, 'supplier-' + String(restriction.restrictionStatus ?? 'restriction'), 'createMarketRequestGovernor.state');
  }
  const retryAt = blockers.length ? Math.max(...blockers.map(b => b.at)) : null;
  const countdownNextAt = countdown.nextDueAt;
  const nextAt = countdownNextAt === null ? null
    : Math.max(countdownNextAt, ...blockers.map(b => b.at));
  // 只有真实 succeeded + 真实完成时点（不早于真实开始时点）才是 lastSuccessfulAt。
  const lastSuccessfulAt = countdown.lastOk === true && stamp(countdown.lastFinishedAt) &&
    (countdown.lastStartedAt === null || countdown.lastFinishedAt >= countdown.lastStartedAt)
    ? countdown.lastFinishedAt : null;
  const schedule = assistantSchedule(readAssistantPreferences(preferences), {now, session});
  const reviews = schedule.reports.map(r => ({
    key: r.key, day: r.day, dueAt: r.dueAt, expiresAt: r.expiresAt,
    publicationId: r.dedupeKey, due: now >= r.dueAt && now < r.expiresAt,
    expired: now >= r.expiresAt, researchOnly: r.researchOnly, canTrade: r.canTrade
  }));
  // 过期撤权：复盘报告窗口消失后，仍以该次真实 expiresAt 判定授权是否过期。
  const leaseSource = record(reviewLease) ? reviewLease
    : reviews[0] ? {publicationId: reviews[0].publicationId, expiresAt: reviews[0].expiresAt} : null;
  const lease = leaseSource === null ? null : Object.freeze({
    publicationId: leaseSource.publicationId ?? null,
    expiresAt: leaseSource.expiresAt,
    revoked: stamp(leaseSource.expiresAt) && now >= leaseSource.expiresAt
  });
  const finality = typeof barDate === 'string' ? assessDailyBarFinality(barDate, {observedAt, now}) : null;
  const windowHint = chinaMarketWindowHint(now);
  const openDay = session?.calendarKnown === true && session.openDay === true;
  return Object.freeze({
    mode: MODE, kind: 'refresh-schedule',
    schemaVersion: 1, readOnly: true, canTrade: false, canNotify: false,
    calendarDay: aShareCalendarDate(now), marketWindowHint: windowHint.window,
    continuousTradingWindowHint: windowHint.continuousTradingWindowHint,
    // 原 countdownState 原值保留，禁止用状态字段/计数替代真实计算
    countdown, nextAt, countdownNextAt, retryAt, blockers: Object.freeze(blockers),
    due: nextAt !== null && now >= nextAt && blockers.every(b => now >= b.at),
    overdue: countdown.overdue, lastSuccessfulAt,
    nextBaseDelayMs: nextBaseDelay(now),
    baseCollectionSlot: baseCollectionSlot(now, openDay),
    panel, cadenceHealth, restriction,
    schedule, reviews: Object.freeze(reviews), publicationIds: Object.freeze(reviews.map(r => r.publicationId)),
    lease, leaseRevoked: lease?.revoked ?? null,
    closeReviewReady: finality?.usable === true && reviews.some(r => r.key === 'close' && r.due) && lease?.revoked !== true,
    dailyBarFinality: finality
  });
}

/**
 * A5 源能力路由/权限/首次可知时间/主备独立性与旧值撤权。
 * available 默认 false：缺权限、未登记能力、凭据型源未授权都不得默认 available。
 * formalStrategyEligible 必须同时满足真实源报价时点、原 classifyQuoteTime 状态
 * 与原 assessDailyBarFinality 完成度；缺始知时间一律拒绝进入正式策略。
 */
function assessSourceAdmission(o = {}) {
  const {
    id, permissionGranted = false, capability = false,
    rawQuoteTime = null, quoteAt = null, requestDate = null,
    retrievedAt = null, originalRetrievedAt = undefined, maxAgeMs = 90000,
    now, barDate = null, observedAt = null, backupId = null
  } = o;
  if (typeof id !== 'string' || !stamp(now)) throw TypeError('源准入参数无效');
  const lineage = sourceLineage(id);
  const upstream = resolveUpstream(id);
  const evidenceUpstream = resolveEvidenceUpstream(id);
  const backup = typeof backupId === 'string' ? {
    id: backupId, upstream: resolveUpstream(backupId),
    evidence: resolveEvidenceUpstream(backupId)
  } : null;
  // 原谱系给出同源包装器身份：换包装器不能算独立备源恢复/回切。
  const independentBackup = !!backup && backup.evidence.ok === true && backup.upstream.known === true &&
    upstream.group !== null && backup.upstream.group !== upstream.group;
  const firstKnownAt = sourceQuoteTimeSeconds(rawQuoteTime);
  const quoteTime = typeof quoteAt === 'number'
    ? classifyQuoteTime({vendorQuoteAt: quoteAt}, {
      requestDate, retrievedAt, originalRetrievedAt, maxAgeMs
    }) : null;
  const finality = typeof barDate === 'string' ? assessDailyBarFinality(barDate, {observedAt, now}) : null;
  const reasons = [];
  if (permissionGranted !== true) reasons.push('permission-not-granted');
  if (capability !== true) reasons.push('capability-not-declared');
  if (!lineage.known) reasons.push('source-unregistered');
  if (lineage.access === 'credentials-required') reasons.push('credentials-required-not-authorized');
  if (evidenceUpstream.ok !== true) reasons.push('upstream-unresolved');
  const available = reasons.length === 0;
  const badQuoteStatuses = new Set([null, 'unknown', 'future', 'historical-snapshot',
    'stale-source-time', 'invalid-capture-window', 'invalid-capture-window',
    'receipt-time-unknown', 'snapshot-not-yet-observed', 'request-date-invalid']);
  if (!available) reasons.push('source-unavailable');
  if (firstKnownAt === null) reasons.push('missing-source-first-known-time');
  if (quoteTime === null || badQuoteStatuses.has(quoteTime.quoteTimeStatus))
    reasons.push('quote-time-not-admissible');
  if (finality === null || finality.usable !== true) reasons.push('daily-bar-not-final');
  const formalStrategyEligible = reasons.length === 0;
  const withdrawn = quoteTime !== null && ['stale-source-time', 'historical-snapshot',
    'future', 'snapshot-not-yet-observed', 'invalid-capture-window'].includes(quoteTime.quoteTimeStatus);
  return Object.freeze({
    mode: MODE, kind: 'source-admission', schemaVersion: 1,
    readOnly: true, canTrade: false, verifiedLive: false,
    id, lineage, upstream, evidenceUpstream, backup, independentBackup,
    firstKnownAt, quoteTime, dailyBarFinality: finality,
    available, formalStrategyEligible, reasons: Object.freeze(reasons),
    staleValueWithdrawn: withdrawn || (finality !== null && finality.usable !== true),
    failoverAllowed: available && independentBackup && firstKnownAt !== null,
    fallbackToPrimaryAllowed: available && independentBackup
  });
}

/** 虚拟时钟 + 虚拟定时器：只喂给原模块，不自建实际调度器。 */
function virtualTimers(start) {
  let clock = start, seq = 0;
  const timers = new Map();
  return {
    now: () => clock,
    setTimeout: (fn, ms) => {
      const key = ++seq;
      timers.set(key, {fn, at: clock + Math.max(0, Number(ms) || 0)});
      return key;
    },
    clearTimeout: key => timers.delete(key),
    advance(ms) { clock += ms; },
    setClock(at) { clock = at; },
    getClock: () => clock,
    drainDue() {
      let fired = 0;
      for (let round = 0; round < 200 && fired < 2000; round++) {
        let any = false;
        for (const [key, timer] of [...timers]) {
          if (timer.at <= clock) {
            timers.delete(key); timer.fn(); any = true; fired++;
          }
        }
        if (!any) break;
      }
      return fired;
    },
    pending: () => timers.size
  };
}
const settlePromise = promise => promise.then(
  value => ({status: 'fulfilled', value}),
  error => ({status: 'rejected', code: error?.code ?? null,
    name: error?.name ?? null, message: String(error?.message ?? error),
    resumeAt: error?.resumeAt ?? null, restrictionOrigin: error?.restrictionOrigin ?? null,
    restrictionStatus: error?.status ?? null,
    rejectedBeforeStart: error?.rejectedBeforeStart === true})
);

/**
 * A5 逐源故障注入：一个源超时/429/熔断/取消/缺页/并发不得拖垮其它合法源。
 * 所有排队、冷却、半开探针、取消、队列容量判定均由原 governor 真实执行；
 * steps 是真实注入的反例序列，返回的是原模块的真实计算结果而非自报状态。
 */
async function runSupplierFaultScenario({now = 1000000, governorOptions = {}, steps = []} = {}) {
  if (!Array.isArray(steps)) throw TypeError('故障注入序列必须是数组');
  const timers = virtualTimers(now);
  const governor = createMarketRequestGovernor({
    ...governorOptions,
    now: timers.now, setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout,
    stateFile: null, sharedStarts: false
  });
  const signals = new Map(), pending = [], rows = [];
  const drain = async () => {
    for (let i = 0; i < 60; i++) {
      await Promise.resolve();
      const fired = timers.drainDue();
      if (fired === 0 && timers.pending() === 0) break;
    }
    for (let i = pending.length - 1; i >= 0; i--) {
      const p = pending[i];
      if (p.done) {
        const settled = await settlePromise(p.promise);
        rows.push({id: p.id, kind: 'run', target: p.target, ...settled});
        pending.splice(i, 1);
      }
    }
  };
  for (const step of steps) {
    if (!record(step)) throw TypeError('故障注入步骤无效');
    switch (step.kind) {
      case 'run': {
        const task = receipt => {
          if (step.task?.mode === 'response') {
            receipt.start('node-https');
            receipt.response(step.task.status);
            receipt.endWire();
          } else if (step.task?.startWire === true) {
            // 真实缺页/断连：传输已开始但正文未收到，原 governor 才计入熔断。
            receipt.start('node-https');
            receipt.endWire();
          }
          if (step.task?.mode === 'throw') throw Error(step.task.error ?? 'injected-transport-fault');
          return step.task?.value ?? null;
        };
        const controller = step.signal ? signals.get(step.signal) : null;
        const promise = governor.run(step.target, task,
          {signal: controller?.signal, focus: step.focus === true});
        const p = {id: step.id, target: step.target, promise, done: false};
        promise.then(() => { p.done = true; }, () => { p.done = true; });
        pending.push(p);
        break;
      }
      case 'checkResponse': {
        try {
          governor.checkResponse(step.target, step.status, step.headers);
          rows.push({id: step.id, kind: 'checkResponse', status: 'accepted', target: step.target});
        } catch (error) {
          rows.push({id: step.id, kind: 'checkResponse', status: 'threw', target: step.target,
            code: error?.code ?? null, statusCode: error?.status ?? null,
            resumeAt: error?.resumeAt ?? null, restrictionOrigin: error?.restrictionOrigin ?? null});
        }
        break;
      }
      case 'signal': signals.set(step.signal, new AbortController()); break;
      case 'abort': {
        const controller = signals.get(step.signal);
        if (!controller) throw Error('取消信号未登记');
        controller.abort();
        break;
      }
      case 'advance': timers.advance(step.ms ?? 0); break;
      case 'clockBackwards': timers.setClock(timers.getClock() - (step.ms ?? 1)); break;
      case 'state':
        rows.push({id: step.id, kind: 'state', target: step.target,
          snapshot: governor.state(step.target)});
        break;
      case 'circuit':
        rows.push({id: step.id, kind: 'circuit', target: step.target,
          snapshot: governor.measure(step.target).circuit});
        break;
      default: throw TypeError('未知故障注入步骤: ' + String(step.kind));
    }
    await drain();
  }
  // 尾部多轮微任务结算，保证最后一步注入的 run 不以「未结算」丢失。
  await drain();
  await drain();
  return Object.freeze({
    mode: MODE, kind: 'supplier-fault-isolation', schemaVersion: 1,
    readOnly: true, canTrade: false, canNotify: false,
    clock: timers.getClock(), rows: Object.freeze(rows)
  });
}

/** 原有界优先级通知队列（虚拟时钟），用于 A6 队列已满/优先级/时钟故障注入。 */
function runBoundedQueueScenario({now = 1000, options = {}, jobs = [], advance = 0} = {}) {
  const timers = virtualTimers(now);
  const sent = [], rejected = [];
  const scheduler = createFeishuTransportScheduler({
    ...options,
    now: timers.now, setTimer: timers.setTimeout, clearTimer: timers.clearTimeout
  });
  for (const job of jobs) {
    scheduler.schedule({key: job.key ?? 'lane', priority: job.priority ?? 'P2',
      run: () => sent.push(job.id), reject: message => rejected.push({id: job.id, message})});
  }
  if (advance > 0) timers.advance(advance);
  timers.drainDue();
  return Object.freeze({
    mode: MODE, kind: 'bounded-queue', schemaVersion: 1,
    sent: Object.freeze(sent), rejected: Object.freeze(rejected),
    stats: scheduler.stats(), clock: timers.getClock()
  });
}

/** 每消费者心跳：复用原 assessShadowRuntimeHealth 的心跳只读诊断，不新建心跳系统。 */
function assessConsumerHeartbeats({now, pulses = {}} = {}) {
  if (!stamp(now)) throw TypeError('心跳诊断时钟无效');
  const lanes = {};
  for (const [lane, input] of Object.entries(pulses)) {
    const health = assessShadowRuntimeHealth({
      now, signalDays: input.signalDays, reportFilesPresent: input.reportFilesPresent,
      pulse: input.pulse
    });
    lanes[lane] = Object.freeze({status: health.heartbeat.status,
      ageMs: health.heartbeat.ageMs, watchPeriodMs: health.heartbeat.watchPeriodMs,
      runtimeStatus: health.status, issues: Object.freeze(health.issues)});
  }
  return Object.freeze(lanes);
}

/**
 * A6 统一发布号 + 采集/策略/通知/复盘消费者隔离 + 过期撤权 + 幂等消费回执。
 * 发布号由原 cleanStockPoolPublication 与原 digest 生成；消费者隔离、幂等、
 * 重放、回执分别由原 dtl 模块与原 notification-dedup-audit 真实计算。
 */
async function assessPublicationConsumers(o = {}) {
  const {
    publication, decisionAt, now, preferences = undefined, session = null,
    previous = null, current, consumers = {},
    admission = {authorized: true, researchOnly: true, canTrade: false},
    alreadyExecutedPlanFingerprint = null, consumerTimeoutMs = 120000,
    queue = null, heartbeats = null, notificationEvents = [], reservedKeys = [],
    reviewLease = null
  } = o;
  if (!stamp(now) || !record(current)) throw TypeError('发布消费者评估参数无效');
  const clean = cleanStockPoolPublication(publication, decisionAt);
  const publicationId = digest(['fayo-wb129-publication-v1', clean.tradeDate, clean.pool]);
  const schedule = assistantSchedule(readAssistantPreferences(preferences), {now, session});
  const closeReport = schedule.reports.find(r => r.key === 'close') ?? null;
  const leaseSource = record(reviewLease) ? reviewLease
    : closeReport ? {publicationId: closeReport.dedupeKey, expiresAt: closeReport.expiresAt} : null;
  const lease = leaseSource === null ? null : Object.freeze({
    publicationId: leaseSource.publicationId ?? null,
    expiresAt: leaseSource.expiresAt,
    revoked: stamp(leaseSource.expiresAt) && now >= leaseSource.expiresAt
  });
  // 过期撤权：该发布的消费授权失效时，原消费者注册表必须撤空，
  // 原执行器只能逐键给出 missing-consumer，不得发生任何真实派发。
  const effectiveConsumers = lease?.revoked === true ? {} : consumers;
  const registry = dtlRerunConsumerMap(effectiveConsumers);
  const plan = planDtlIncrementalRerun(previous, current);
  const execution = await executeDtlIncrementalRerun({
    previous, current, consumers: effectiveConsumers, admission, alreadyExecutedPlanFingerprint,
    now, consumerTimeoutMs, journalDir: null
  });
  const replay = await executeDtlIncrementalRerun({
    previous, current, consumers: {}, admission,
    alreadyExecutedPlanFingerprint: plan.planFingerprint,
    now: now + 1, journalDir: null
  });
  const receipt = dtlSummary(execution.status, {
    actualDispatch: execution.actualDispatch, planFingerprint: plan.planFingerprint,
    stateAdvanced: execution.status === 'completed', reverified: execution.status === 'completed'
  });
  const dedup = auditNotificationDedup({events: notificationEvents, reservedKeys, now});
  const lanes = execution.results.map(r => Object.freeze({
    key: r.key, action: r.action, status: r.status,
    error: r.error ?? null, sideEffectsUnknown: r.sideEffectsUnknown === true,
    publicationId, leaseRevoked: lease?.revoked ?? null
  }));
  const queueResult = queue ? runBoundedQueueScenario(queue) : null;
  const heartbeatLanes = heartbeats ? assessConsumerHeartbeats(heartbeats) : null;
  return Object.freeze({
    mode: MODE, kind: 'publication-consumers', schemaVersion: 1,
    readOnly: true, canTrade: false, canNotify: false, verifiedLive: false,
    publication: clean, publicationId, lease, schedule,
    registry, plan, execution, replay, receipt,
    lanes: Object.freeze(lanes), queue: queueResult, heartbeats: heartbeatLanes,
    notification: Object.freeze({
      rows: Object.freeze(dedup.rows), summary: dedup.summary,
      duplicateKeys: Object.freeze(dedup.rows.filter(r => r.hypotheticalVerdict === 'duplicate').map(r => r.key)),
      reservationObservedKeys: Object.freeze(dedup.rows.filter(r => r.verdict === 'reservation-observed').map(r => r.key ?? null))
    }),
    registryReport: dtlRerunRegistryReport(effectiveConsumers)
  });
}

/**
 * ③ 真实恢复接续与重放可追溯：由原 planDtlIncrementalRerun 给出「仅未完成/已变更键」
 * 的续跑集合；原 executeDtlIncrementalRerun 给出真实逐消费者结果；原 dtlSummary
 * 给出持久化回执投影（失败/未知副作用不得推进状态）。
 */
async function assessRecoveryContinuation({previous = null, current, consumers = {},
  admission = {authorized: true, researchOnly: true, canTrade: false},
  alreadyExecutedPlanFingerprint = null, now = 1000000, consumerTimeoutMs = 120000} = {}) {
  if (!record(current)) throw TypeError('恢复接续需要真实当前回执');
  const plan = planDtlIncrementalRerun(previous, current);
  const execution = await executeDtlIncrementalRerun({
    previous, current, consumers, admission, alreadyExecutedPlanFingerprint,
    now, consumerTimeoutMs, journalDir: null
  });
  const retry = await executeDtlIncrementalRerun({
    previous, current, consumers: {}, admission,
    alreadyExecutedPlanFingerprint: plan.planFingerprint,
    now: now + 1, journalDir: null
  });
  const before = previous?.rows ?? [], after = current.rows;
  const unchangedReady = after.filter(row => row.status === 'ready-to-consume' &&
    before.some(b => b.key === row.key && b.status === 'ready-to-consume' &&
      (b.contentFingerprint ?? null) === (row.contentFingerprint ?? null))).map(r => r.key);
  const continuationKeys = [...plan.rerunOriginalConsumers, ...plan.withdrawPriorProjection];
  return Object.freeze({
    mode: MODE, kind: 'recovery-continuation', schemaVersion: 1,
    readOnly: true, canTrade: false, canNotify: false,
    plan, execution, retry,
    continuationKeys: Object.freeze(continuationKeys),
    unchangedReadyKeys: Object.freeze(unchangedReady),
    repeatedKeys: Object.freeze(unchangedReady.filter(k => continuationKeys.includes(k))),
    receipt: dtlSummary(execution.status, {
      actualDispatch: execution.actualDispatch, planFingerprint: plan.planFingerprint,
      stateAdvanced: execution.status === 'completed', reverified: execution.status === 'completed'
    })
  });
}

module.exports = Object.freeze({
  MODE,
  assessRefreshSchedule,
  assessSourceAdmission,
  runSupplierFaultScenario,
  runBoundedQueueScenario,
  assessConsumerHeartbeats,
  assessPublicationConsumers,
  assessRecoveryContinuation,
  // 便于原调用链直接复用原模块的真实身份/去重语义
  dedupKeyOf
});
