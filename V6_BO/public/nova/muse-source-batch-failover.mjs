// 开发14/15：全市场批量调度与主备切换（纯逻辑，不发真实请求）。
// 职责：腾讯/新浪 200 只分片、全市场 10 分钟一轮、重点股 5–10 秒插队、
// 决策 15 秒新鲜度、限频/退避/熔断、主备切换与来源标注、旧结果不覆盖新结果。
// 本模块不做 fetch、不开定时器、不读系统时钟：时间一律由调用方注入 now（毫秒），
// nextTask() 只产出"该派发的任务描述"，真实请求由接线层执行后回 reportResult()。
// 数据诚实原则：来源如实标注（主源/备源不冒充），旧行情不冒充新鲜，
// 备源接管不冒充主源正常，双源全挂如实报 all-down，不填假数据。

import { payloadRejection } from './muse-wiring-state.mjs'; // 判定真源

export const FULL_MARKET_CYCLE_MS = 10 * 60 * 1000; // 全市场一轮 10 分钟
export const FOCUS_INTERVAL_MIN_MS = 5 * 1000; // 重点股最快 5 秒
export const FOCUS_INTERVAL_MAX_MS = 10 * 1000; // 重点股最慢 10 秒
export const DECISION_FRESH_MS = 15 * 1000; // 决策（策略/信号）新鲜度上限 15 秒
export const FUTURE_SKEW_MS = 2 * 1000; // 允许的时钟偏差，超过视为未来数据不可信

// 两源均为免费链：单次批量上限 200 只；minIntervalMs 为自律限频间隔
// （防触发源站限流，非源站官方承诺，调用方可覆盖）。
export const SOURCE_LIMITS = Object.freeze({
  tencent: Object.freeze({ batchSize: 200, minIntervalMs: 1000, label: 'tencent-free' }),
  sina: Object.freeze({ batchSize: 200, minIntervalMs: 1000, label: 'sina-free' })
});

const CODE_RE = /^(?:(sh|sz|bj))?(\d{6})$/i;

// 代码归一化：去空白、小写市场前缀、去重保序；畸形代码单独收集不静默丢弃。
export function normalizeCodes(codes) {
  const seen = new Set(), valid = [], invalid = [];
  for (const raw of codes ?? []) {
    const s = String(raw ?? '').trim();
    const m = CODE_RE.exec(s);
    if (!m) { if (s) invalid.push(s); continue; }
    const code = (m[1] ? m[1].toLowerCase() : '') + m[2];
    if (!seen.has(code)) { seen.add(code); valid.push(code); }
  }
  return { valid, invalid };
}

// 按源批量上限分片（腾讯/新浪均 200）。未知源抛错，不猜上限。
export function chunkCodes(codes, source, limits = SOURCE_LIMITS) {
  const lim = limits[source];
  if (!lim) throw new Error(`unknown-source:${source}`);
  const { valid, invalid } = normalizeCodes(codes);
  const shards = [];
  for (let i = 0; i < valid.length; i += lim.batchSize)
    shards.push(valid.slice(i, i + lim.batchSize));
  return { shards, invalid, total: valid.length, batchSize: lim.batchSize };
}

// 全市场一轮规划：分片在周期内均匀排开（避免集中打源），
// 若均匀间隔小于该源限频间隔则如实标 feasible=false 并给出所需周期，
// 不靠超频硬塞进 10 分钟。
export function planFullMarket(codes, { source = 'tencent', startAt = 0,
  cycleMs = FULL_MARKET_CYCLE_MS, limits = SOURCE_LIMITS } = {}) {
  const { shards, invalid, total } = chunkCodes(codes, source, limits);
  const lim = limits[source];
  const n = shards.length;
  const intervalMs = n > 0 ? Math.floor(cycleMs / n) : cycleMs;
  const feasible = n === 0 || intervalMs >= lim.minIntervalMs;
  return {
    source, sourceLabel: lim.label, total, invalid,
    shardCount: n, batchSize: lim.batchSize,
    cycleMs, startAt, deadlineAt: startAt + cycleMs,
    intervalMs, feasible,
    requiredCycleMs: n * lim.minIntervalMs,
    shards: shards.map((shardCodes, i) => ({
      index: i, codes: shardCodes, size: shardCodes.length,
      scheduledAt: startAt + i * intervalMs
    }))
  };
}

// 重点股间隔钳制到 5–10 秒，并如实报告是否被钳制（不静默改口径）。
export function clampFocusInterval(requestedMs) {
  const req = Number.isFinite(requestedMs) ? requestedMs : FOCUS_INTERVAL_MIN_MS;
  const intervalMs = Math.min(FOCUS_INTERVAL_MAX_MS,
    Math.max(FOCUS_INTERVAL_MIN_MS, Math.round(req)));
  return { intervalMs, clamped: intervalMs !== req, requestedMs: req };
}

// 决策新鲜度：行情时点距今 <=15 秒且不超前于时钟偏差，才可用于决策；
// 无时点/畸形/未来数据一律不新鲜（旧价不冒充实时）。
export function freshness(quoteAt, now, maxAgeMs = DECISION_FRESH_MS) {
  if (!Number.isFinite(quoteAt) || !Number.isFinite(now))
    return { fresh: false, ageMs: null, reason: 'no-timestamp' };
  const ageMs = now - quoteAt;
  if (ageMs < -FUTURE_SKEW_MS) return { fresh: false, ageMs, reason: 'future-timestamp' };
  if (ageMs > maxAgeMs) return { fresh: false, ageMs, reason: 'stale' };
  return { fresh: true, ageMs: Math.max(0, ageMs), reason: 'ok' };
}
export const isFreshForDecision = (quoteAt, now, maxAgeMs) =>
  freshness(quoteAt, now, maxAgeMs).fresh;

// 给一条行情结果打来源标注：source/role/label/是否备源/新鲜度，
// 备源数据明确标 isBackup=true，调用方不得去掉标注冒充主源。
export function annotateResult(row, { source, role, fetchedAt, now,
  limits = SOURCE_LIMITS } = {}) {
  const lim = limits[source];
  const at = now ?? fetchedAt;
  const f = freshness(row?.quoteAt ?? row?.at, at);
  return {
    ...row,
    source, sourceLabel: lim ? lim.label : String(source ?? 'unknown'),
    sourceRole: role ?? null, isBackup: role === 'backup',
    fetchedAt: fetchedAt ?? null,
    ageMs: f.ageMs, freshForDecision: f.fresh, freshnessReason: f.reason
  };
}

// 旧结果不覆盖：逐代码只接受时点更新的结果；同时点仅当 seq 更大才接受
// （防迟到的旧批次回包盖掉新值）；无时点一律拒绝。existing 可为 Map 或普通对象，
// 不修改入参，返回新 Map 与接受/拒绝计数。
export function mergeQuotes(existing, incoming) {
  const merged = new Map(existing instanceof Map
    ? existing : Object.entries(existing ?? {}));
  let accepted = 0, rejectedOld = 0, rejectedInvalid = 0;
  for (const row of incoming ?? []) {
    const code = row?.code;
    const quoteAt = row?.quoteAt ?? row?.at;
    if (!code || !Number.isFinite(quoteAt) || payloadRejection(row)) { rejectedInvalid++; continue; }
    const cur = merged.get(code);
    const curAt = cur ? (cur.quoteAt ?? cur.at) : null;
    const newer = cur == null || quoteAt > curAt ||
      (quoteAt === curAt && Number.isFinite(row.seq) &&
        (!Number.isFinite(cur.seq) || row.seq > cur.seq));
    if (newer) { merged.set(code, row); accepted++; }
    else rejectedOld++;
  }
  return { merged, accepted, rejectedOld, rejectedInvalid };
}

// 令牌桶限频（纯函数式）：tryAcquire 不修改入参，返回新状态与等待时长。
export function createRateLimiter({ capacity = 1, refillMs = 1000 } = {}) {
  return { capacity, refillMs, tokens: capacity, updatedAt: null };
}
export function tryAcquire(limiter, now, cost = 1) {
  const elapsed = limiter.updatedAt == null ? 0 : Math.max(0, now - limiter.updatedAt);
  const tokens = Math.min(limiter.capacity,
    limiter.tokens + elapsed / limiter.refillMs);
  if (tokens >= cost)
    return { allowed: true, retryAfterMs: 0,
      limiter: { ...limiter, tokens: tokens - cost, updatedAt: now } };
  const retryAfterMs = Math.ceil((cost - tokens) * limiter.refillMs);
  return { allowed: false, retryAfterMs,
    limiter: { ...limiter, tokens, updatedAt: now } };
}

// 指数退避：base * 2^(连续失败-1)，封顶 max；源站给了 Retry-After 则取较大者。
export function backoffMs(consecutiveFailures, { baseMs = 1000, maxMs = 60000,
  retryAfterMs = null } = {}) {
  const exp = Math.min(maxMs, baseMs * 2 ** Math.max(0, consecutiveFailures - 1));
  return Number.isFinite(retryAfterMs) ? Math.max(exp, retryAfterMs) : exp;
}

const newHealth = () => ({
  state: 'closed', // closed=正常 open=熔断 half-open=冷却后探活中
  consecutiveFailures: 0, totalOk: 0, totalFail: 0,
  openUntil: null, backoffUntil: null, probeInFlight: false,
  lastSuccessAt: null, lastFailureAt: null, lastErrorKind: null
});

// 调度器：队列 + 双源健康 + 熔断/退避 + 主备选择。全部时间注入，无副作用外发。
export class BatchFailoverScheduler {
  constructor({ primary = 'tencent', backup = 'sina', limits = SOURCE_LIMITS,
    fullCycleMs = FULL_MARKET_CYCLE_MS, focusIntervalMs = 7000,
    breakerThreshold = 3, breakerCooldownMs = 30000,
    backoffBaseMs = 1000, backoffMaxMs = 60000, maxAttempts = 3 } = {}) {
    if (!limits[primary] || !limits[backup] || primary === backup)
      throw new Error('primary/backup must be two known distinct sources');
    this.primary = primary; this.backup = backup; this.limits = limits;
    this.fullCycleMs = fullCycleMs;
    this.focus = clampFocusInterval(focusIntervalMs);
    this.breakerThreshold = breakerThreshold;
    this.breakerCooldownMs = breakerCooldownMs;
    this.backoffBaseMs = backoffBaseMs; this.backoffMaxMs = backoffMaxMs;
    this.maxAttempts = maxAttempts;
    this.health = { [primary]: newHealth(), [backup]: newHealth() };
    this.lastDispatchAt = { [primary]: null, [backup]: null };
    this.queue = []; this.dispatched = new Map(); this.deadLetter = [];
    this.seq = 0; this.cycleSeq = 0; this.cycle = null;
    this.nextFocusAt = null;
  }

  // 源当前是否可用：熔断未到期不可用；到期转 half-open 只放一个探活；
  // 退避期内不可用。返回 {usable, reason, retryAt}。
  #usable(source, now) {
    const h = this.health[source];
    if (h.state === 'open') {
      if (now < h.openUntil) return { usable: false, reason: 'circuit-open', retryAt: h.openUntil };
      h.state = 'half-open'; h.probeInFlight = false;
    }
    if (h.state === 'half-open' && h.probeInFlight)
      return { usable: false, reason: 'probe-in-flight', retryAt: null };
    if (h.backoffUntil != null && now < h.backoffUntil)
      return { usable: false, reason: 'backoff', retryAt: h.backoffUntil };
    return { usable: true, reason: h.state === 'half-open' ? 'half-open-probe' : 'ok', retryAt: null };
  }

  // 主备选择：主源可用用主源；主源熔断/退避切备源并标 role=backup；
  // 双源不可用如实 all-down 并给最早重试时点，不假装有源。
  pickSource(now) {
    const p = this.#usable(this.primary, now);
    if (p.usable) return { source: this.primary, role: 'primary',
      sourceLabel: this.limits[this.primary].label, reason: p.reason, isBackup: false };
    const b = this.#usable(this.backup, now);
    if (b.usable) return { source: this.backup, role: 'backup',
      sourceLabel: this.limits[this.backup].label,
      reason: `primary-${p.reason}`, isBackup: true };
    const retryAt = [p.retryAt, b.retryAt].filter(Number.isFinite);
    return { source: null, role: null, sourceLabel: null, isBackup: false,
      reason: 'all-sources-down', retryAt: retryAt.length ? Math.min(...retryAt) : null,
      primaryReason: p.reason, backupReason: b.reason };
  }

  // 入队全市场一轮：按主源 200 分片均匀排入 10 分钟周期（派发时再按健康选源，
  // 两源批量上限同为 200，故切备源不需重分片；上限不同则需重规划，见接线说明）。
  enqueueFullMarket(codes, now) {
    const plan = planFullMarket(codes, { source: this.primary,
      startAt: now, cycleMs: this.fullCycleMs, limits: this.limits });
    const cycleId = ++this.cycleSeq;
    this.cycle = { id: cycleId, startedAt: now, deadlineAt: plan.deadlineAt,
      totalShards: plan.shardCount, doneShards: new Set(), total: plan.total };
    for (const s of plan.shards) this.queue.push({
      id: `full-${cycleId}-${s.index}`, kind: 'full', cycleId,
      shardIndex: s.index, shardCount: plan.shardCount, codes: s.codes,
      scheduledAt: s.scheduledAt, deadlineAt: plan.deadlineAt, attempts: 0,
      seq: ++this.seq
    });
    return { cycleId, plan };
  }

  // 入队重点股：立即到期、派发时插队到全市场分片之前；
  // 两次重点派发间隔受 5–10 秒钳制，未到间隔的请求排到 nextFocusAt（限频不丢弃）。
  enqueueFocus(codes, now, { intervalMs } = {}) {
    const { valid, invalid } = normalizeCodes(codes);
    const focus = intervalMs != null ? clampFocusInterval(intervalMs) : this.focus;
    const scheduledAt = this.nextFocusAt != null && now < this.nextFocusAt
      ? this.nextFocusAt : now;
    const throttled = scheduledAt > now;
    this.nextFocusAt = scheduledAt + focus.intervalMs;
    const batch = this.limits[this.primary].batchSize;
    const tasks = [];
    for (let i = 0; i < valid.length; i += batch) {
      const task = { id: `focus-${++this.seq}`, kind: 'focus',
        codes: valid.slice(i, i + batch), scheduledAt, attempts: 0, seq: this.seq };
      this.queue.push(task); tasks.push(task.id);
    }
    return { taskIds: tasks, invalid, scheduledAt, throttled,
      intervalMs: focus.intervalMs, intervalClamped: focus.clamped };
  }

  // 取下一个应派发任务：重点优先（插队），同类按 scheduledAt/seq；
  // 无到期任务、双源全挂、源限频未到间隔时如实返回等待原因与 retryAt。
  // 派发即占用该源限频间隔；half-open 探活派发后 probeInFlight=true。
  nextTask(now) {
    const due = this.queue.filter(t => t.scheduledAt <= now)
      .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'focus' ? -1 : 1) ||
        a.scheduledAt - b.scheduledAt || a.seq - b.seq);
    if (!due.length) {
      const nextAt = this.queue.length
        ? Math.min(...this.queue.map(t => t.scheduledAt)) : null;
      return { task: null, reason: this.queue.length ? 'not-due' : 'queue-empty',
        retryAt: nextAt };
    }
    const pick = this.pickSource(now);
    if (!pick.source) return { task: null, reason: pick.reason, retryAt: pick.retryAt,
      primaryReason: pick.primaryReason, backupReason: pick.backupReason };
    const last = this.lastDispatchAt[pick.source];
    const minInterval = this.limits[pick.source].minIntervalMs;
    if (last != null && now - last < minInterval)
      return { task: null, reason: 'rate-limited', source: pick.source,
        retryAt: last + minInterval };
    const task = due[0];
    this.queue.splice(this.queue.indexOf(task), 1);
    task.attempts++; task.dispatchedAt = now;
    task.source = pick.source; task.sourceRole = pick.role;
    task.sourceLabel = pick.sourceLabel; task.isBackup = pick.isBackup;
    task.pickReason = pick.reason;
    this.lastDispatchAt[pick.source] = now;
    if (this.health[pick.source].state === 'half-open')
      this.health[pick.source].probeInFlight = true;
    this.dispatched.set(task.id, task);
    return { task, reason: pick.reason };
  }

  // 回报派发结果：成功清零失败计数并闭合熔断；失败累计、指数退避，
  // 达阈值熔断（429 立即按退避/熔断处理）；任务未超 maxAttempts 则立即
  // 重入队——退避是源级闸门（该源退避期内 pickSource 自动切备源派发），
  // 不是让任务干等主源；双源都不可用时任务留队，nextTask 报 retryAt。
  // 超限进 deadLetter 如实暴露，不无限重试。
  reportResult(taskId, { ok, kind = null, retryAfterMs = null } = {}, now) {
    const task = this.dispatched.get(taskId);
    if (!task) return { status: 'unknown-task', taskId };
    this.dispatched.delete(taskId);
    const h = this.health[task.source];
    h.probeInFlight = false;
    if (ok) {
      h.state = 'closed'; h.consecutiveFailures = 0;
      h.openUntil = null; h.backoffUntil = null;
      h.totalOk++; h.lastSuccessAt = now; h.lastErrorKind = null;
      if (task.kind === 'full' && this.cycle?.id === task.cycleId)
        this.cycle.doneShards.add(task.shardIndex);
      return { status: 'ok', source: task.source, role: task.sourceRole };
    }
    h.consecutiveFailures++; h.totalFail++;
    h.lastFailureAt = now; h.lastErrorKind = kind ?? 'error';
    const wait = backoffMs(h.consecutiveFailures,
      { baseMs: this.backoffBaseMs, maxMs: this.backoffMaxMs, retryAfterMs });
    h.backoffUntil = now + wait;
    let circuitOpened = false;
    if (h.consecutiveFailures >= this.breakerThreshold || kind === 'rate-limited') {
      h.state = 'open';
      h.openUntil = now + Math.max(this.breakerCooldownMs, wait);
      circuitOpened = true;
    }
    let requeued = false;
    const failedSource = task.source, failedRole = task.sourceRole;
    if (task.attempts < this.maxAttempts) {
      task.scheduledAt = now; task.source = null;
      this.queue.push(task); requeued = true;
    } else this.deadLetter.push({ ...task, failedAt: now, kind: h.lastErrorKind });
    return { status: 'failed', source: failedSource, role: failedRole,
      consecutiveFailures: h.consecutiveFailures, backoffMs: wait,
      circuitOpened, openUntil: h.openUntil, requeued };
  }

  // 全市场本轮覆盖进度：完成分片/总分片、是否超 10 分钟截止仍未齐。
  cycleStatus(now) {
    if (!this.cycle) return { status: 'no-cycle' };
    const done = this.cycle.doneShards.size, total = this.cycle.totalShards;
    return { cycleId: this.cycle.id, doneShards: done, totalShards: total,
      coveragePct: total ? Math.round(done / total * 1000) / 10 : 100,
      complete: done >= total, deadlineAt: this.cycle.deadlineAt,
      overdue: now > this.cycle.deadlineAt && done < total };
  }

  snapshot(now) {
    return {
      primary: this.primary, backup: this.backup,
      queue: { focus: this.queue.filter(t => t.kind === 'focus').length,
        full: this.queue.filter(t => t.kind === 'full').length,
        inFlight: this.dispatched.size, deadLetter: this.deadLetter.length },
      health: Object.fromEntries(Object.entries(this.health)
        .map(([k, h]) => [k, { ...h }])),
      pick: this.pickSource(now), cycle: this.cycleStatus(now),
      nextFocusAt: this.nextFocusAt, focusIntervalMs: this.focus.intervalMs
    };
  }
}
