// 行情调度统一层（纯逻辑，不发请求、不开定时器，now 一律注入毫秒）。
// 复用已有调度分批：BatchFailoverScheduler（200 分片/全市场 10 分钟均匀/
// 重点 5–10 秒钳制/熔断退避/429/主备标注）、freshness（决策 15 秒）、
// mergeQuotes（旧不覆新）、planKlineFetch + SINA_SCALES（K 线七档）。
// 本层只补已有调度缺的六件事，不重写分批与健康机：
//  1) 异动插队：anomaly > focus > full，且有防饿死（连续优先派发上限后
//     必须派一全市场分片，异动洪水不能把 10 分钟全市场轮次拖过期）；
//  2) 15 秒即时未判定：过期/无时点/未来时点一律 verdict='未判定'，
//     绝不产出否定信号，过期代码自动排重点复核（不丢弃、不冒充）；
//  3) 主备动态切换：空行（东财全程 0 行教训）永不计成功、立即失败重排
//     切备源；低覆盖只重排缺失代码；慢响应/低覆盖连续达阈值主动熔断
//     主源切备源，冷却后半开探活成功自动切回（复用基类健康机）；
//  4) 全市场覆盖核验：分片派完 != 覆盖齐，须逐码对账名册，缺码单列；
//  5) K 线缓存增量：命中只拉增量根数（含重叠校对）、forming 根可更新、
//     已闭合根冲突不静默覆盖并标 needsFullRefetch、周/月 K 当日不重拉；
//  6) 来源与新鲜度随行标注沿用基类，备源不冒充主源、旧价不冒充实时。
// 阈值均为调度运维参数（可注入），不是策略阈值，不改正式策略口径。
import {
  BatchFailoverScheduler, freshness, mergeQuotes, normalizeCodes,
  FULL_MARKET_CYCLE_MS, DECISION_FRESH_MS
} from './muse-source-batch-failover.mjs';
import { planKlineFetch, SINA_SCALES } from './muse-multitimeframe-kline.mjs';
import { payloadRejection, simulatedMarker } from './muse-wiring-state.mjs';

export { FULL_MARKET_CYCLE_MS, DECISION_FRESH_MS };
const PRIORITY = { anomaly: 0, focus: 1, full: 2 };
const canon = c => {
  const m = typeof c === 'string' ? /^(?:sh|sz|bj)?(\d{6})$/i.exec(c.trim()) : null;
  return m ? m[1] : null;
};

// 分片回执和轮次对账共用同一套有效行判断。覆盖与信号资格分开。
const invalidPrice = row => row && typeof row === 'object' && 'price' in row &&
  !(Number.isFinite(row.price) && row.price > 0);
const accepted = row => !payloadRejection(row) && !simulatedMarker(row) && !invalidPrice(row);
function quoteFreshness(row, now, maxAgeMs) {
  if (row.quoteAt != null && row.at != null && row.quoteAt !== row.at)
    return {fresh:false,ageMs:null,reason:'conflicting-timestamps'};
  const at = row.quoteAt ?? row.at;
  if (Number.isFinite(at) && Number.isFinite(now) && at > now)
    return {fresh:false,ageMs:now-at,reason:'future-timestamp'};
  return freshness(at, now, maxAgeMs);
}

export class MarketScheduler extends BatchFailoverScheduler {
  constructor({ degradedThreshold = 2, minCoverageRatio = 0.5,
    slowMs, maxConsecutivePriority = 10, ...rest } = {}) {
    super(rest);
    const posInt = (v, d) => Number.isSafeInteger(v) && v > 0 ? v : d;
    this.degradedThreshold = posInt(degradedThreshold, 2);
    this.minCoverageRatio = Number.isFinite(minCoverageRatio) &&
      minCoverageRatio > 0 && minCoverageRatio <= 1 ? minCoverageRatio : 0.5;
    this.slowMs = Number.isFinite(slowMs) && slowMs > 0 ? slowMs : DECISION_FRESH_MS;
    this.fullSlowMs = Number.isFinite(slowMs) && slowMs > 0 ? slowMs : this.fullCycleMs;
    this.maxConsecutivePriority = posInt(maxConsecutivePriority, 10);
    this.degradedStreak = { [this.primary]: 0, [this.backup]: 0 };
    this.consecutivePriority = 0;
    this.missingByCycle = new Map();
  }

  // 异动插队：立即到期、不受重点 5–10 秒节流（仍受源 minInterval 限频）；
  // 与已排队/在途异动去重；reason 必填留痕（无因异动不入队）。
  enqueueAnomaly(codes, now, { reason } = {}) {
    if (!Number.isFinite(now)) throw new Error('invalid-now');
    if (typeof reason !== 'string' || !reason.trim())
      return { taskIds: [], invalid: [], rejected: 'reason-required' };
    const { valid, invalid } = normalizeCodes(codes);
    const busy = new Set();
    for (const t of [...this.queue, ...this.dispatched.values()])
      if (t.kind === 'anomaly') for (const c of t.codes) busy.add(canon(c));
    const fresh = valid.filter(c => !busy.has(canon(c)));
    const dup = valid.length - fresh.length;
    const batch = this.limits[this.primary].batchSize;
    const taskIds = [];
    for (let i = 0; i < fresh.length; i += batch) {
      const task = { id: `anomaly-${++this.seq}`, kind: 'anomaly',
        codes: fresh.slice(i, i + batch), scheduledAt: now, attempts: 0,
        seq: this.seq, reason: reason.trim(), detectedAt: now };
      this.queue.push(task); taskIds.push(task.id);
    }
    return { taskIds, invalid, deduped: dup, scheduledAt: now };
  }

  // 派发：anomaly>focus>full；防饿死——全市场分片到期等待期间连续优先
  // 派发达上限则先派最老全市场分片。源选择/限频/半开探活复用基类。
  nextTask(now) {
    if (!Number.isFinite(now))
      return { task: null, reason: 'invalid-now', retryAt: null };
    const due = this.queue.filter(t => t.scheduledAt <= now).sort((a, b) =>
      (PRIORITY[a.kind] ?? 9) - (PRIORITY[b.kind] ?? 9) ||
      a.scheduledAt - b.scheduledAt || a.seq - b.seq);
    if (!due.length) {
      const nextAt = this.queue.length
        ? Math.min(...this.queue.map(t => t.scheduledAt)) : null;
      return { task: null, reason: this.queue.length ? 'not-due' : 'queue-empty',
        retryAt: nextAt };
    }
    let task = due[0];
    const oldestFull = due.find(t => t.kind === 'full');
    if (task.kind !== 'full' && oldestFull &&
        this.consecutivePriority >= this.maxConsecutivePriority)
      task = oldestFull;
    const pick = this.pickSource(now);
    if (!pick.source) return { task: null, reason: pick.reason,
      retryAt: pick.retryAt, primaryReason: pick.primaryReason,
      backupReason: pick.backupReason };
    const last = this.lastDispatchAt[pick.source];
    const minInterval = this.limits[pick.source].minIntervalMs;
    if (last != null && now - last < minInterval)
      return { task: null, reason: 'rate-limited', source: pick.source,
        retryAt: last + minInterval };
    this.queue.splice(this.queue.indexOf(task), 1);
    task.attempts++; task.dispatchedAt = now;
    task.source = pick.source; task.sourceRole = pick.role;
    task.sourceLabel = pick.sourceLabel; task.isBackup = pick.isBackup;
    task.pickReason = pick.reason;
    this.lastDispatchAt[pick.source] = now;
    if (this.health[pick.source].state === 'half-open')
      this.health[pick.source].probeInFlight = true;
    this.dispatched.set(task.id, task);
    this.consecutivePriority = task.kind === 'full' ? 0
      : (oldestFull ? this.consecutivePriority + 1 : 0);
    return { task, reason: pick.reason };
  }

  // 动态主备：回报须带 rows（实际回包行）才判覆盖；不带 rows 沿用基类
  // ok 语义但标 coverageUnverified（不冒充已核覆盖）。
  reportOutcome(taskId, { ok, rows = null, latencyMs = null,
    kind = null, retryAfterMs = null } = {}, now) {
    const task = this.dispatched.get(taskId);
    if (!task) return { status: 'unknown-task', taskId };
    if (!Number.isFinite(now)) return { status: 'invalid-now', taskId };
    const source = task.source;
    if (ok !== true || !Array.isArray(rows)) {
      const r = this.reportResult(taskId, { ok, kind, retryAfterMs }, now);
      if (ok === true) { this.degradedStreak[source] = 0;
        return { ...r, coverageUnverified: true }; }
      return r;
    }
    const expected = task.codes.map(canon).filter(Boolean);
    // 按期望代码去重，保留该股末条有效记录。全市按轮次、重点按刷新周期计。
    const byCode = new Map();
    for (const r of rows) {
      const c = canon(r?.code);
      if (c && expected.includes(c) && accepted(r)) byCode.set(c, r);
    }
    const received = new Set(byCode.keys());
    const missing = expected.filter(c => !received.has(c));
    const coverage = expected.length ? received.size / expected.length : 0;
    const full = task.kind === 'full';
    const maxAge = full ? this.fullCycleMs : this.focus.intervalMs;
    const staleRows = [...byCode.values()].filter(r =>
      !quoteFreshness(r, now, maxAge).fresh).length;
    const latencyInvalid = latencyMs != null &&
      !(Number.isFinite(latencyMs) && latencyMs >= 0);
    const slow = latencyInvalid ||
      (Number.isFinite(latencyMs) && latencyMs > (full ? this.fullSlowMs : this.slowMs));
    if (task.kind === 'full' && task.cycleId != null && missing.length)
      this.missingByCycle.set(task.cycleId,
        [...(this.missingByCycle.get(task.cycleId) ?? []), ...missing]);

    // 空行 / 低覆盖：不计成功。只把缺失代码重排（已收到的不重复打源），
    // 基类失败路径负责退避/熔断，重排任务由 pickSource 自动切备源。
    if (received.size === 0 || coverage < this.minCoverageRatio) {
      const failKind = received.size === 0 ? 'empty-rows' : 'low-coverage';
      this.degradedStreak[source]++;
      task.codes = missing.length ? missing : task.codes;
      const r = this.reportResult(taskId,
        { ok: false, kind: failKind, retryAfterMs }, now);
      const switched = this.#forceOpenIfDegraded(source, now);
      return { ...r, degraded: true, failKind, coverage,
        received: received.size, missing, staleRows, slow,
        degradedStreak: this.degradedStreak[source], switched,
        nextPick: this.pickSource(now) };
    }
    // 覆盖达标：计成功；慢响应累计降级，连续达阈值主动熔断切备源
    // （本批数据已收不丢，切换作用于后续派发；冷却探活成功切回）。
    const r = this.reportResult(taskId, { ok: true }, now);
    // 全行时点过期（源回缓存旧价）：数据可展示但不可决策，计降级；
    // 连续达阈值切备源找新鲜源，单次不误切（非交易时段由调用方停调度）。
    const allStale = received.size > 0 && staleRows >= received.size;
    const degraded = slow || allStale;
    if (degraded) this.degradedStreak[source]++;
    else this.degradedStreak[source] = 0;
    const switched = degraded ? this.#forceOpenIfDegraded(source, now) : false;
    return { ...r, degraded,
      failKind: allStale ? 'stale-rows' : slow ? 'slow-response' : null,
      coverage, received: received.size, missing, staleRows, slow,
      degradedStreak: this.degradedStreak[source], switched,
      nextPick: this.pickSource(now) };
  }

  #forceOpenIfDegraded(source, now) {
    if (this.degradedStreak[source] < this.degradedThreshold) return false;
    const h = this.health[source];
    if (h.state === 'open') return true;
    h.state = 'open';
    h.openUntil = Math.max(h.openUntil ?? 0, now + this.breakerCooldownMs);
    h.lastErrorKind = h.lastErrorKind ?? 'degraded';
    return true;
  }

  // 全市场覆盖核验：逐码对账名册，分片全派完但缺码仍 complete=false。
  verifyCoverage(expectedCodes, received, now) {
    const exp = [...new Set((Array.isArray(expectedCodes) ? expectedCodes : [])
      .map(canon).filter(Boolean))];
    const got = new Set();
    const rows = received instanceof Map ? [...received.values()]
      : Array.isArray(received) ? received : [];
    // batch91: 判定真源拒绝/锁定的行不计覆盖(拒绝回包不洗成到齐);
    // 名册为空覆盖率未判定(null),不报 100%。
    let rejectedRows = 0;
    for (const r of rows) { const c = canon(r?.code); if (!c) continue;
      if (!accepted(r)) {
        rejectedRows++; continue; }
      got.add(c); }
    const missing = exp.filter(c => !got.has(c));
    const cycle = this.cycleStatus(now);
    return { expected: exp.length, received: exp.length - missing.length,
      missing, rejectedRows, coveragePct: exp.length
        ? Math.round((exp.length - missing.length) / exp.length * 1000) / 10 : null,
      complete: missing.length === 0 && exp.length > 0,
      shardsComplete: cycle.complete === true, overdue: cycle.overdue === true,
      deadlineAt: cycle.deadlineAt ?? null };
  }

  snapshot(now) {
    const s = super.snapshot(now);
    s.queue.anomaly = this.queue.filter(t => t.kind === 'anomaly').length;
    s.degradedStreak = { ...this.degradedStreak };
    s.consecutivePriority = this.consecutivePriority;
    return s;
  }
}

// 15 秒即时未判定门：新鲜才 eligible（可进策略判定）；过期/无时点/未来
// 一律未判定——不是看空、不是信号失效结论，只是此刻不能判定。
export function decisionGate(row, now, maxAgeMs = DECISION_FRESH_MS) {
  // 判定真源先行：拒绝/锁定/错误信封的新鲜行也不得 eligible。
  const rejection = row && typeof row === 'object'
    ? payloadRejection(row) : null;
  if (rejection) return { state: 'undetermined', verdict: '未判定',
    canSignal: false, ageMs: null, reason: `rejected:${rejection}`,
    code: canon(row?.code),
    note: '回包被判定真源拒绝/锁定,此刻未判定,不产出信号也不作否定结论' };
  // batch91: 无代码/价格域外(字段存在时须正有限)的新鲜行不产信号;
  // maxAgeMs 钳制在决策窗内,调用方放大不得把旧价洗成新鲜。
  const code = canon(row?.code);
  if (simulatedMarker(row)) return { state: 'undetermined', verdict: '未判定',
    canSignal: false, ageMs: null, reason: 'simulated', code };
  const priceBad = invalidPrice(row);
  if (!code || priceBad) return { state: 'undetermined',
    verdict: '未判定', canSignal: false, ageMs: null,
    reason: !code ? 'code-missing-or-invalid' : 'price-domain-invalid',
    code, note: '代码或价格不可信,此刻未判定,不产出信号也不作否定结论' };
  const effMaxAge = Number.isFinite(maxAgeMs) && maxAgeMs >= 0
    ? Math.min(maxAgeMs, DECISION_FRESH_MS) : DECISION_FRESH_MS;
  const f = quoteFreshness(row, now, effMaxAge);
  if (f.fresh) return { state: 'eligible', verdict: null, canSignal: true,
    ageMs: f.ageMs, reason: 'ok', code: canon(row?.code) };
  return { state: 'undetermined', verdict: '未判定', canSignal: false,
    ageMs: f.ageMs, reason: f.reason, code: canon(row?.code),
    note: '行情超过15秒或时点不可信,此刻未判定,不产出信号也不作否定结论' };
}

// 批量门 + 过期自动复核：未判定代码排重点（5–10 秒节流内），不丢弃。
export function gateAndRequeue(scheduler, rows, now) {
  const eligible = [], undetermined = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const g = decisionGate(row, now);
    (g.canSignal ? eligible : undetermined).push({ row, gate: g });
  }
  const codes = [...new Set(undetermined.map(u => u.gate.code)
    .filter(Boolean))]; // batch91: 同股多行只排一次复核
  const requeue = codes.length && scheduler
    ? scheduler.enqueueFocus(codes, now) : null;
  return { eligible, undetermined, requeuedCodes: codes, requeue };
}

// K 线缓存增量：复用 planKlineFetch 选档/优先级，外层修正其三处实测缺陷
// （重复码重复计划、畸形码入计划、周/月 K 以 bar 日期判当日永不命中），
// 并给增量计划算 datalen（自上次 bar 起估根数 + 2 根重叠校对，封顶 240）。
export class KlineCache {
  constructor({ maxBars = 1023 } = {}) {
    this.map = new Map();
    this.maxBars = Number.isSafeInteger(maxBars) && maxBars > 0 ? maxBars : 1023;
  }
  #key(code, scale) { return `${canon(code)}:${scale}`; }
  get(code, scale) { return this.map.get(this.#key(code, scale)) ?? null; }

  plan(codes, { focus = new Set(), now = '' } = {}) {
    const { valid, invalid } = normalizeCodes(codes);
    const canonCodes = [...new Set(valid.map(canon).filter(Boolean))];
    const focusCanon = new Set([...(focus instanceof Set ||
      Array.isArray(focus) ? focus : [])].map(canon).filter(Boolean));
    // planKlineFetch 以原码为键：用六位码统一建 adapter
    const adapter = new Map();
    for (const [k, v] of this.map)
      adapter.set(k, { fetchedAt: v.fetchedAt, date: v.date, barEnd: v.barEnd });
    let plan = planKlineFetch(canonCodes,
      { focus: focusCanon, cache: adapter, now });
    const today = typeof now === 'string' ? now.slice(0, 10) : '';
    plan = plan.filter(p => {
      // 周/月 K：当日已拉过即命中（bar 日期是周一/月初，非当日）
      if ((p.scale === 1200 || p.scale === 7200) && today) {
        const hit = this.get(p.code, p.scale);
        if (hit?.fetchedDate === today) return false;
      }
      return true;
    }).map(p => {
      const hit = this.get(p.code, p.scale);
      if (!hit?.bars?.length) return { ...p, mode: 'full', datalen: 240,
        since: null };
      const last = hit.bars[hit.bars.length - 1];
      const est = estimateIncrementalBars(p.scale, last.barEnd ?? last.time, now);
      return { ...p, mode: 'incremental', since: last.time,
        datalen: Math.min(240, Math.max(3, est + 2)), overlapBars: 2 };
    });
    return { plan, invalid };
  }

  // 增量合并：同 time 的 forming 根可更新；已闭合根数值冲突不覆盖、
  // 标 needsFullRefetch（疑复权/源修订，须全量重拉对账）；串股/串档拒绝。
  merge(code, scale, incoming, { fetchedAt = null, now = '',
    fullRefetch = false } = {}) {
    const c = canon(code);
    if (!c || !SINA_SCALES.includes(scale) || !Array.isArray(incoming))
      return { status: 'invalid', accepted: 0, conflicts: [] };
    const cur = this.get(c, scale);
    const byTime = new Map((cur?.bars ?? []).map(b => [b.time, b]));
    let accepted = 0, updatedForming = 0;
    const conflicts = [];
    // batch91: bar 时点须为真实日期/时刻,OHLC 域与量域逐项验,
    // 畸形根不入缓存(此前 time='zzz'/负开盘/高低倒挂照常 accepted)。
    const barTimeOk = t => typeof t === 'string' &&
      (/^\d{4}-\d{2}-\d{2}$/.test(t) ||
       /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(t)) &&
      Number.isFinite(Date.parse(t.replace(' ', 'T') +
        (t.length === 10 ? 'T00:00:00' : ''))) &&
      new Date(Date.parse(t.slice(0, 10) + 'T00:00:00Z'))
        .toISOString().slice(0, 10) === t.slice(0, 10) &&
      (t.length === 10 || (+t.slice(11, 13) <= 23 &&
        +t.slice(14, 16) <= 59));
    const ohlcOk = b => ['open', 'high', 'low', 'close'].every(k =>
        Number.isFinite(b[k]) && b[k] > 0) &&
      b.high >= Math.max(b.open, b.close) &&
      b.low <= Math.min(b.open, b.close) &&
      (b.volumeShares == null || (Number.isFinite(b.volumeShares) &&
        b.volumeShares >= 0)) &&
      (b.barState == null || ['closed', 'forming'].includes(b.barState));
    for (const bar of incoming) {
      if (!bar || canon(bar.code) !== c || bar.scale !== scale ||
          !barTimeOk(bar.time) || !ohlcOk(bar)) {
        conflicts.push({ time: bar?.time ?? null, reason: 'invalid-or-cross' });
        continue;
      }
      const old = byTime.get(bar.time);
      if (!old) { byTime.set(bar.time, bar); accepted++; continue; }
      const same = old.open === bar.open && old.high === bar.high &&
        old.low === bar.low && old.close === bar.close &&
        old.volumeShares === bar.volumeShares;
      if (same) continue;
      if (old.barState === 'forming' || bar.barState === 'forming') {
        byTime.set(bar.time, bar); updatedForming++;
      } else conflicts.push({ time: bar.time, reason: 'closed-bar-conflict',
        cachedClose: old.close, incomingClose: bar.close });
    }
    const bars = [...byTime.values()].sort((a, b) =>
      a.time < b.time ? -1 : a.time > b.time ? 1 : 0).slice(-this.maxBars);
    const last = bars[bars.length - 1] ?? null;
    const entry = { code: c, scale, bars, fetchedAt,
      fetchedDate: typeof now === 'string' && now ? now.slice(0, 10) : null,
      date: last ? last.time.slice(0, 10) : null,
      barEnd: last?.barEnd ?? null,
      // batch91: 冲突标记不被后续干净增量静默清掉,须显式
      // fullRefetch 全量对账且本轮无新冲突才解除。
      needsFullRefetch: conflicts.some(
        x => x.reason === 'closed-bar-conflict') ||
        (cur?.needsFullRefetch === true && fullRefetch !== true) };
    this.map.set(this.#key(c, scale), entry);
    return { status: entry.needsFullRefetch ? 'conflict' : 'ok',
      accepted, updatedForming, conflicts, totalBars: bars.length,
      needsFullRefetch: entry.needsFullRefetch, entry };
  }
}

function estimateIncrementalBars(scale, lastEnd, now) {
  if (typeof lastEnd !== 'string' || typeof now !== 'string' || !now) return 240;
  const a = Date.parse(lastEnd.replace(' ', 'T')), b = Date.parse(now.replace(' ', 'T'));
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 1;
  const mins = (b - a) / 60000;
  if (scale < 240) return Math.ceil(mins / scale);
  if (scale === 240) return Math.ceil(mins / 1440);
  if (scale === 1200) return Math.ceil(mins / (1440 * 7));
  return Math.ceil(mins / (1440 * 30));
}

export { mergeQuotes };
