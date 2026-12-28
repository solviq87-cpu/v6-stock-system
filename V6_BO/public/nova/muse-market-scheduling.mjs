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
//     切备源；低覆盖只重排缺失代码；高覆盖缺码（如 49/50 缺 1 只）
//     整批仍计成功不整轮失败，只把缺码入队有界补缺并逐码登记原因，
//     补缺耗尽进 deadLetter 如实暴露；慢响应/低覆盖连续达阈值主动
//     熔断主源切备源，冷却后半开探活成功自动切回（复用基类健康机）；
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
import { runSupplyScan } from './muse-distill13-supply-scan.mjs';
import { ColumnarHistoryStore, MaterializedCache,
  isPersistentHistoryStore } from './muse-storage-snapshot.mjs';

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
    slowMs, maxConsecutivePriority = 10, maxMissingFillRounds = 2,
    ...rest } = {}) {
    super(rest);
    const posInt = (v, d) => Number.isSafeInteger(v) && v > 0 ? v : d;
    this.degradedThreshold = posInt(degradedThreshold, 2);
    this.minCoverageRatio = Number.isFinite(minCoverageRatio) &&
      minCoverageRatio > 0 && minCoverageRatio <= 1 ? minCoverageRatio : 0.5;
    this.slowMs = Number.isFinite(slowMs) && slowMs > 0 ? slowMs : DECISION_FRESH_MS;
    this.fullSlowMs = Number.isFinite(slowMs) && slowMs > 0 ? slowMs : this.fullCycleMs;
    this.maxConsecutivePriority = posInt(maxConsecutivePriority, 10);
    // 高覆盖缺码补缺轮次上限（运维参数）：至少补 1 轮，耗尽登记不无限打源。
    this.maxMissingFillRounds = posInt(maxMissingFillRounds, 2);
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
  // missingReasons: 调用方逐码缺因（Map 或普通对象，值可为字符串或
  // {reason,sourceAt,ageMs}，如执行器登记的 stale-quote/duplicate-conflict）；
  // 未给原因的缺码默认 missing-in-shard，补缺轮次继承首轮原因不洗白。
  reportOutcome(taskId, { ok, rows = null, latencyMs = null,
    kind = null, retryAfterMs = null, missingReasons = null } = {}, now) {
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
    const reasonOf = code => {
      const raw = missingReasons instanceof Map ? missingReasons.get(code)
        : missingReasons && typeof missingReasons === 'object' &&
          Object.hasOwn(missingReasons, code) ? missingReasons[code] : null;
      const prev = task.missingDetailsByCode?.[code] ?? null;
      if (typeof raw === 'string' && raw.trim())
        return { code, reason: raw.trim(),
          sourceAt: prev?.sourceAt ?? null, ageMs: prev?.ageMs ?? null };
      if (raw && typeof raw === 'object' &&
          typeof raw.reason === 'string' && raw.reason.trim())
        return { code, reason: raw.reason.trim(),
          sourceAt: Number.isFinite(raw.sourceAt) ? raw.sourceAt : null,
          ageMs: Number.isFinite(raw.ageMs) ? raw.ageMs : null };
      return prev ? { ...prev } : { code, reason: 'missing-in-shard',
        sourceAt: null, ageMs: null };
    };
    const missingDetails = missing.map(reasonOf);
    if (task.kind === 'full' && task.cycleId != null) {
      // 本轮当前缺码集：补回的码移除、新缺的码加入，不重复堆积。
      const cur = (this.missingByCycle.get(task.cycleId) ?? [])
        .filter(c => !received.has(c));
      for (const c of missing) if (!cur.includes(c)) cur.push(c);
      this.missingByCycle.set(task.cycleId, cur);
    }

    // 空行 / 低覆盖：不计成功。只把缺失代码重排（已收到的不重复打源），
    // 基类失败路径负责退避/熔断，重排任务由 pickSource 自动切备源。
    if (received.size === 0 || coverage < this.minCoverageRatio) {
      const failKind = received.size === 0 ? 'empty-rows' : 'low-coverage';
      this.degradedStreak[source]++;
      task.codes = missing.length ? missing : task.codes;
      task.missingDetailsByCode = Object.fromEntries(
        missingDetails.map(d => [d.code, d]));
      const r = this.reportResult(taskId,
        { ok: false, kind: failKind, retryAfterMs }, now);
      const switched = this.#forceOpenIfDegraded(source, now);
      return { ...r, degraded: true, failKind, coverage,
        received: received.size, missing, missingDetails, staleRows, slow,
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
    // 高覆盖缺码（如 49/50 缺 1 只）：整批已计成功、不整轮失败、不计
    // 降级；只把缺码入队补缺（已收 49 只不重复打源），逐码原因随任务
    // 登记。补缺同 kind/cycle/shard、立即到期（仍受源限频与优先级），
    // 最多 maxMissingFillRounds 轮；耗尽进 deadLetter 并标 exhausted，
    // 缺码仍如实列名，不冒充 complete。补缺在队期间该分片不算 done。
    const fillRound = (task.missingFillRound ?? 0) + 1;
    let missingFill = null;
    if (missing.length) {
      const detailsByCode = Object.fromEntries(
        missingDetails.map(d => [d.code, d]));
      if ((task.missingFillRound ?? 0) < this.maxMissingFillRounds) {
        const fillTask = { ...task,
          id: `fill-${task.seq}-${fillRound}-${++this.seq}`,
          seq: this.seq, codes: [...missing], scheduledAt: now,
          source: null, sourceRole: null, sourceLabel: null,
          isBackup: false, pickReason: null,
          missingFillRound: fillRound, missingFillOf: task.id,
          missingDetailsByCode: detailsByCode };
        this.queue.push(fillTask);
        if (task.kind === 'full' && this.cycle?.id === task.cycleId)
          this.cycle.doneShards.delete(task.shardIndex);
        missingFill = { requeued: true, taskId: fillTask.id,
          codes: [...missing], round: fillRound,
          maxRounds: this.maxMissingFillRounds, exhausted: false,
          details: missingDetails };
      } else {
        this.deadLetter.push({ ...task, codes: [...missing],
          failedAt: now, kind: 'partial-missing-exhausted',
          missingDetails });
        missingFill = { requeued: false, taskId: null,
          codes: [...missing], round: task.missingFillRound,
          maxRounds: this.maxMissingFillRounds, exhausted: true,
          details: missingDetails };
      }
    }
    return { ...r, degraded,
      failKind: allStale ? 'stale-rows' : slow ? 'slow-response' : null,
      coverage, received: received.size, missing, missingDetails,
      missingFill, missingRequeued: missingFill?.requeued === true,
      staleRows, slow,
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
  // 01供数:决策门须有真实正价,无 price 字段的新鲜行同样未判定
  // (此前仅校验 price 存在时域值,缺价行可 eligible 产信号)。
  const priceBad = !('price' in (row ?? {})) || invalidPrice(row);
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
  // 16下一波：日K闭合根落列式历史库（storage-snapshot），计划
  // 结果走物化缓存（数据版本失效）。默认自建，正式入口单例
  // coreKlineCache 跨调用保留；可注入以便恢复/测试隔离。
  constructor({ maxBars = 1023, historyStore = null, planCache = null } = {}) {
    this.map = new Map();
    this.maxBars = Number.isSafeInteger(maxBars) && maxBars > 0 ? maxBars : 1023;
    // 16再下一波：宿主可注入持久化历史库（storage 适配器，
    // 刷新恢复+校验和）；品牌核验防伪造形状冒充持久化。
    // 未注入自建内存库，historyStatus 明示 memory-only。
    this.historyStore = historyStore instanceof ColumnarHistoryStore ||
      isPersistentHistoryStore(historyStore)
      ? historyStore : new ColumnarHistoryStore();
    this.planCache = planCache instanceof MaterializedCache
      ? planCache : new MaterializedCache({maxEntries: 128});
    this.dataVersion = 0;
    this.historyPending = Promise.resolve(null);
    this.historyLast = null;
  }
  flushHistory() { return this.historyPending; }
  historyVersion() { return this.historyStore.version(); }
  historyPartitions() { return this.historyStore.partitions(); }
  historyStatus() {
    return isPersistentHistoryStore(this.historyStore)
      ? this.historyStore.status()
      : {persistence: 'memory-only', durable: false, state: 'ready',
        partitions: this.historyStore.partitions().length};
  }
  // 历史日K读回为正式 bar 形状（仅入库存的 sina-kline/
  // sina-unverified 闭合根，来源标注属实）；缺失如实 missing。
  historyBars(code, from, to) {
    const c = canon(code);
    if (!c) return {status: 'invalid', bars: []};
    const q = this.historyStore.query({code: c, from, to});
    return {status: q.status, bars: q.rows.map(r => ({
      code: c, scale: 240, time: r.date, barEnd: `${r.date} 15:00:00`,
      open: r.open, high: r.high, low: r.low, close: r.close,
      volumeShares: r.volume, volumeHands: r.volume / 100,
      barState: 'closed', source: 'sina-kline', kind: 'native',
      adjust: 'sina-unverified'}))};
  }
  #key(code, scale) { return `${canon(code)}:${scale}`; }
  get(code, scale) { return this.map.get(this.#key(code, scale)) ?? null; }

  plan(codes, { focus = new Set(), now = '' } = {}) {
    const { valid, invalid } = normalizeCodes(codes);
    const canonCodes = [...new Set(valid.map(canon).filter(Boolean))];
    const focusCanon = new Set([...(focus instanceof Set ||
      Array.isArray(focus) ? focus : [])].map(canon).filter(Boolean));
    // 物化计划缓存：键含数据版本，任一 merge 后旧计划永不命中；
    // now 进参数指纹，串时点不借旧计划。命中返回克隆保可变契约。
    const planNowMs = typeof now === 'string' && now
      ? Date.parse(now.replace(' ', 'T')) : NaN;
    const planParams = {codes: canonCodes,
      focus: [...focusCanon].sort(), now: String(now ?? '')};
    if (Number.isFinite(planNowMs)) {
      const hit = this.planCache.get('kline-plan',
        String(this.dataVersion), planParams, {nowMs: planNowMs});
      if (hit.status === 'ok')
        return {...structuredClone(hit.value), cacheHit: true};
    }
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
    const result = { plan, invalid };
    if (Number.isFinite(planNowMs))
      this.planCache.put('kline-plan', String(this.dataVersion),
        planParams, result, planNowMs, {trusted: true});
    return result;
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
    const ingest = []; // 16: 日K新闭合根候选入历史库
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
      if (!old) { byTime.set(bar.time, bar); accepted++;
        if (bar.barState === 'closed') ingest.push(bar); continue; }
      const same = old.open === bar.open && old.high === bar.high &&
        old.low === bar.low && old.close === bar.close &&
        old.volumeShares === bar.volumeShares;
      if (same) {
        // forming->closed 同值转闭合：此前未入库，现补入历史库
        if (old.barState === 'forming' && bar.barState === 'closed') {
          byTime.set(bar.time, bar); ingest.push(bar);
        }
        continue;
      }
      if (old.barState === 'forming' || bar.barState === 'forming') {
        byTime.set(bar.time, bar); updatedForming++;
        if (bar.barState === 'closed') ingest.push(bar);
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
    this.dataVersion++; // 数据版本变，物化计划旧值失效
    let history = {queued: 0, skippedSource: 0};
    if (scale === 240 && ingest.length) {
      const rows = [];
      for (const b of ingest) {
        // 只存来源/复权口径明确的闭合根，读回标注才属实；
        // 量缺失不填零入库。其他来源如实计数跳过。
        if (b.source === 'sina-kline' && b.kind === 'native' &&
            b.adjust === 'sina-unverified' &&
            Number.isFinite(b.volumeShares) && b.volumeShares >= 0)
          rows.push({code: c, date: b.time.slice(0, 10), open: b.open,
            high: b.high, low: b.low, close: b.close,
            volume: b.volumeShares});
        else history.skippedSource++;
      }
      if (rows.length) {
        history.queued = rows.length;
        this.historyPending = this.historyPending
          .then(() => this.historyStore.appendBars(rows))
          .then(r => { this.historyLast = r; return r; })
          .catch(e => { this.historyLast =
            {status: 'error', error: String(e?.message ?? e)};
            return this.historyLast; });
      }
    }
    return { status: entry.needsFullRefetch ? 'conflict' : 'ok',
      accepted, updatedForming, conflicts, totalBars: bars.length,
      needsFullRefetch: entry.needsFullRefetch, entry, history };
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

// ── 扫描执行器（03号）：纯逻辑调度之上补真实执行闭环 ──────────────
// 此前 MarketScheduler 只产任务描述、核心链只单股派发已取行，无人真正
// 按轮拉全市场。执行器注入 fetchBatch/时钟/睡眠（浏览器与 Node 同构），
// 逐分片回来即增量发布（不等凑齐）、缺批只补缺码（reportOutcome 重排）、
// 每轮记录开始/发布时间/应扫/实扫/缺失原因；异动/重点记录源时点与
// 收到时点，同时间戳旧价不算刷新成功。fetchBatch({source,codes,kind,
// task}) 返回 rows 数组或 {rows}；抛错如实计失败切备源，不吞错不填零。
export class ScanExecutor {
  constructor({ scheduler = new MarketScheduler(), fetchBatch,
    nowFn = () => Date.now(),
    sleepFn = ms => new Promise(r => setTimeout(r, ms)),
    onShard = null, screenProfile = null, screenStages = [],
    industryMapping = null,
    scanCache = null, scanWatermark = null } = {}) {
    if (typeof fetchBatch !== 'function')
      throw new Error('fetchBatch-required');
    this.scheduler = scheduler; this.fetchBatch = fetchBatch;
    this.nowFn = nowFn; this.sleepFn = sleepFn; this.onShard = onShard;
    // 13号蒸馏接入:每轮结束跑统一快照+cascadeScreen级联漏斗
    // (+可选声明式profile筛选)。重叠裁决3:扫描缓存统一16号
    // MaterializedCache,默认自建(原默认 null=不缓存,每轮重算);
    // 注入非 MaterializedCache 实例不采信、改自建,不冒充已缓存。
    // 水位 ManifestWatermark 与缓存不同职责,仍由调用方注入。
    this.screenProfile = screenProfile; this.screenStages = screenStages;
    // 13闭环:授权门控行业映射(桥 setIndustryMapping 经
    // buildIndustryMapping 校验后注入);null=未注入行业恒未判定。
    this.industryMapping = industryMapping;
    this.scanCache = scanCache instanceof MaterializedCache
      ? scanCache : new MaterializedCache({maxEntries: 128});
    this.scanWatermark = scanWatermark;
    this.lastSourceAt = new Map(); // code -> 已见最新源时点
    this.lastAccepted = new Map(); // code -> {sourceAt, price} 已接受行
    this.rounds = [];
  }

  // N3(17红队):同批重复冲突行隔离、陈旧报价不计完整。逐码分组:
  // 最新源时点多行异价=duplicate-conflict 整码隔离(后行不得覆盖);
  // 同价重复只留一行、旧时点行被新时点行 supersede;无正价/无时点/
  // 时点冲突/未来/超场景年龄(全市场10分钟、重点10秒、异动15秒)
  // 一律不计实扫,逐码登记 sourceAt/ageMs/reason。跨批同时点异价、
  // 源时点倒退同样隔离,不覆盖已接受行。
  #classifyRows(rows, task, receivedAt) {
    const maxAgeMs = task.kind === 'full' ? this.scheduler.fullCycleMs
      : task.kind === 'anomaly' ? DECISION_FRESH_MS : 10000;
    const wanted = new Set(task.codes.map(canon).filter(Boolean));
    const groups = new Map(), rejectedRows = [];
    for (const r of Array.isArray(rows) ? rows : []) {
      const c = canon(r?.code);
      if (!c || !wanted.has(c)) {
        rejectedRows.push({ code: c ?? r?.code ?? null,
          reason: 'unexpected-code', sourceAt: null, ageMs: null,
          receivedAt, source: task.source });
        continue;
      }
      const rejection = payloadRejection(r);
      if (rejection || simulatedMarker(r)) {
        rejectedRows.push({ code: c,
          reason: rejection ? `rejected:${rejection}` : 'simulated',
          sourceAt: null, ageMs: null, receivedAt, source: task.source });
        continue;
      }
      if (!(Number.isFinite(r.price) && r.price > 0)) {
        rejectedRows.push({ code: c, reason: 'price-missing-or-invalid',
          sourceAt: null, ageMs: null, receivedAt, source: task.source });
        continue;
      }
      if (!groups.has(c)) groups.set(c, []);
      groups.get(c).push(r);
    }
    const validRows = [];
    for (const [c, group] of groups) {
      const tsOf = r => (r.quoteAt != null && r.at != null &&
        r.quoteAt !== r.at) ? null
        : Number.isFinite(r.quoteAt ?? r.at) ? (r.quoteAt ?? r.at) : null;
      const timed = group.map(r => ({ r, sourceAt: tsOf(r) }))
        .filter(x => x.sourceAt !== null);
      if (!timed.length) {
        rejectedRows.push({ code: c,
          reason: group.some(r => r.quoteAt != null && r.at != null &&
            r.quoteAt !== r.at) ? 'conflicting-timestamps' : 'no-timestamp',
          sourceAt: null, ageMs: null, receivedAt, source: task.source,
          duplicateCount: group.length });
        continue;
      }
      const newestAt = Math.max(...timed.map(x => x.sourceAt));
      const newest = timed.filter(x => x.sourceAt === newestAt);
      const prices = [...new Set(newest.map(x => x.r.price))];
      const ageMs = receivedAt - newestAt;
      if (prices.length > 1) {
        rejectedRows.push({ code: c, reason: 'duplicate-conflict',
          sourceAt: newestAt, ageMs, receivedAt, source: task.source,
          prices, duplicateCount: group.length });
        continue;
      }
      const winner = newest[0].r;
      const f = freshness(newestAt, receivedAt, maxAgeMs);
      if (!f.fresh) {
        rejectedRows.push({ code: c,
          reason: f.reason === 'stale' ? 'stale-quote' : f.reason,
          sourceAt: newestAt, ageMs: f.ageMs, maxAgeMs, receivedAt,
          source: task.source, duplicateCount: group.length });
        continue;
      }
      const prev = this.lastAccepted.get(c) ?? null;
      if (prev && newestAt < prev.sourceAt) {
        rejectedRows.push({ code: c, reason: 'source-at-regressed',
          sourceAt: newestAt, ageMs: f.ageMs, receivedAt,
          source: task.source, duplicateCount: group.length });
        continue;
      }
      if (prev && newestAt === prev.sourceAt && winner.price !== prev.price) {
        rejectedRows.push({ code: c, reason: 'duplicate-conflict',
          sourceAt: newestAt, ageMs: f.ageMs, receivedAt,
          source: task.source, prices: [prev.price, winner.price],
          duplicateCount: group.length });
        continue;
      }
      const refreshed = prev === null || newestAt > prev.sourceAt;
      validRows.push({ ...winner, code: c, sourceAt: newestAt,
        receivedAt, ageMs: f.ageMs, maxAgeMs,
        source: winner.source ?? task.source,
        refreshed, staleRepeat: prev !== null && newestAt <= prev.sourceAt,
        ...(group.length > 1 ? { duplicateCount: group.length } : {}) });
    }
    return { validRows, rejectedRows, maxAgeMs };
  }

  async #drain({ until, hardDeadlineAt = Infinity, collect }) {
    const records = [];
    for (let step = 0; step < 100000; step++) {
      if (until()) return { records, stopReason: 'done' };
      const now = this.nowFn();
      if (now > hardDeadlineAt) return { records, stopReason: 'timeout' };
      const { task, reason, retryAt } = this.scheduler.nextTask(now);
      if (!task) {
        if (Number.isFinite(retryAt) && retryAt > now) {
          await this.sleepFn(Math.min(retryAt - now,
            Math.max(0, hardDeadlineAt - now) || retryAt - now));
          continue;
        }
        return { records, stopReason: reason ?? 'no-task' };
      }
      const dispatchedAt = now;
      let rows = null, error = null;
      try {
        const out = await this.fetchBatch({ source: task.source,
          codes: [...task.codes], kind: task.kind, task });
        rows = Array.isArray(out) ? out : out?.rows ?? null;
        if (!Array.isArray(rows)) error = 'rows-missing';
      } catch (e) { error = e?.kind ?? e?.message ?? 'fetch-error'; }
      const receivedAt = this.nowFn();
      // 只把冲突隔离+时效合格行报给调度器计覆盖:陈旧/冲突码进
      // missing,空批/低覆盖时按既有路径只补缺码切备源,不假完整。
      const { validRows: acceptedRows, rejectedRows } = error
        ? { validRows: [], rejectedRows: [] }
        : this.#classifyRows(rows, task, receivedAt);
      const outcome = this.scheduler.reportOutcome(task.id,
        // staleRepeat 键含 stale 会被判定真源误读为过期标志,报覆盖时剥离
        { ok: !error, rows: error ? rows
            : acceptedRows.map(({ staleRepeat, ...r }) => r),
          latencyMs: receivedAt - dispatchedAt,
          // 逐码缺因登记:被拒行原因(stale-quote/冲突等)随补缺任务走,
          // 未返回码由调度层默认 missing-in-shard 并在补缺轮继承。
          missingReasons: Object.fromEntries(rejectedRows
            .filter(x => x.code)
            .map(x => [x.code, { reason: x.reason,
              sourceAt: x.sourceAt, ageMs: x.ageMs }])),
          kind: error ? String(error) : null }, receivedAt);
      for (const r of acceptedRows) {
        if (r.refreshed) this.lastSourceAt.set(r.code, r.sourceAt);
        this.lastAccepted.set(r.code,
          { sourceAt: r.sourceAt, price: r.price });
      }
      const rec = { taskId: task.id, kind: task.kind,
        cycleId: task.cycleId ?? null, shardIndex: task.shardIndex ?? null,
        source: task.source, isBackup: task.isBackup === true,
        attempts: task.attempts, dispatchedAt, receivedAt,
        latencyMs: receivedAt - dispatchedAt, error,
        outcomeStatus: outcome.status, failKind: outcome.failKind ?? null,
        coverage: outcome.coverage ?? null,
        requestedCodes: [...task.codes],
        missingFillRound: task.missingFillRound ?? 0,
        missing: outcome.missing ?? [],
        missingDetails: outcome.missingDetails ?? [],
        missingFill: outcome.missingFill ?? null,
        rows: acceptedRows,
        rejectedRows,
        conflictCodes: rejectedRows
          .filter(x => x.reason === 'duplicate-conflict').map(x => x.code),
        staleCodes: rejectedRows
          .filter(x => x.reason === 'stale-quote').map(x => x.code) };
      records.push(rec); collect?.(rec);
      // 增量发布：哪批先回来先处理，不等全市场凑齐
      if (this.onShard) await this.onShard(rec);
    }
    return { records, stopReason: 'step-limit' };
  }

  // 全市场一轮：10 分钟周期内分片均匀派发（基类计划），逐片增量发布，
  // 低覆盖/空行只重排缺码切备源；轮次记录供连续两轮按时核验。
  async runFullRound(codes) {
    const startedAt = this.nowFn();
    const { cycleId, plan } = this.scheduler.enqueueFullMarket(codes, startedAt);
    const expected = [...new Set((Array.isArray(codes) ? codes : [])
      .map(canon).filter(Boolean))];
    const got = new Map(), missingReason = new Map(), publishes = [];
    const rejectedByCode = new Map(); // code -> 最新拒绝登记(逐码年龄)
    // 高覆盖补缺登记:曾缺码/补缺派发次数/耗尽码,补回与仍缺分开报。
    const everMissing = new Set(), fillAttempts = new Map(),
      fillExhausted = new Set(); let fillDispatches = 0;
    const pending = () => [...this.scheduler.queue,
      ...this.scheduler.dispatched.values()]
      .some(t => t.cycleId === cycleId);
    const { records, stopReason } = await this.#drain({
      until: () => !pending(),
      hardDeadlineAt: plan.deadlineAt + this.scheduler.fullCycleMs,
      collect: rec => {
        if (rec.cycleId !== cycleId) return;
        for (const r of rec.rows) {
          const old = got.get(r.code);
          // 同轮跨分片同时点异价:隔离整码,不许后行覆盖先行
          if (old && r.sourceAt === old.sourceAt && r.price !== old.price) {
            got.delete(r.code);
            rejectedByCode.set(r.code, { code: r.code,
              reason: 'duplicate-conflict', sourceAt: r.sourceAt,
              ageMs: r.ageMs, receivedAt: r.receivedAt,
              prices: [old.price, r.price] });
            missingReason.set(r.code, 'duplicate-conflict');
            continue;
          }
          if (!old || r.sourceAt > old.sourceAt) got.set(r.code, r);
          if (got.has(r.code)) {
            missingReason.delete(r.code);
            rejectedByCode.delete(r.code);
          }
        }
        for (const x of rec.rejectedRows ?? [])
          if (expected.includes(x.code) && !got.has(x.code)) {
            rejectedByCode.set(x.code, x);
            missingReason.set(x.code, x.reason);
          }
        for (const d of rec.missingDetails ?? []) {
          everMissing.add(d.code);
          if (!got.has(d.code)) missingReason.set(d.code, d.reason);
        }
        for (const c of rec.missing)
          if (!got.has(c) && !missingReason.has(c)) missingReason.set(c,
            rec.failKind ?? rec.error ?? 'missing-in-shard');
        if (rec.missingFillRound > 0) {
          fillDispatches++;
          for (const c of rec.requestedCodes.map(canon).filter(Boolean))
            fillAttempts.set(c, (fillAttempts.get(c) ?? 0) + 1);
        }
        if (rec.missingFill?.exhausted)
          for (const c of rec.missingFill.codes) fillExhausted.add(c);
        if (rec.rows.length) publishes.push(
          { at: rec.receivedAt, scannedSoFar: got.size });
      } });
    const publishedAt = this.nowFn();
    const missing = expected.filter(c => !got.has(c)).map(code => {
      const rej = rejectedByCode.get(code);
      return { code, reason: missingReason.get(code) ??
        (this.scheduler.deadLetter.some(t => t.cycleId === cycleId &&
          t.codes.map(canon).includes(code))
          ? 'dead-letter' : stopReason),
        ...(rej ? { sourceAt: rej.sourceAt, ageMs: rej.ageMs,
          ...(rej.prices ? { prices: rej.prices } : {}) } : {}),
        ...(everMissing.has(code) ? {
          fillAttempts: fillAttempts.get(code) ?? 0,
          fillExhausted: fillExhausted.has(code) ||
            this.scheduler.deadLetter.some(t => t.cycleId === cycleId &&
              t.codes.map(canon).includes(code)) } : {}) };
    });
    // 逐码年龄登记:实扫行年龄(收到时)与拒绝行年龄分开,不混报
    const ages = expected.map(code => {
      const r = got.get(code), rej = rejectedByCode.get(code);
      return r ? { code, state: 'scanned', sourceAt: r.sourceAt,
          receivedAt: r.receivedAt, ageMs: r.ageMs }
        : { code, state: rej?.reason ?? 'missing',
          sourceAt: rej?.sourceAt ?? null,
          receivedAt: rej?.receivedAt ?? null,
          ageMs: rej?.ageMs ?? null };
    });
    const rejectedRows = [...rejectedByCode.values()]
      .filter(x => !got.has(x.code));
    const round = { cycleId, startedAt, publishedAt,
      deadlineAt: plan.deadlineAt, expected: expected.length,
      // scanned 只计冲突隔离且时效合格行;received 含被拒码,不冒充实扫
      scanned: got.size,
      received: got.size + rejectedRows.length,
      rejectedRows, ages,
      conflictCodes: rejectedRows
        .filter(x => x.reason === 'duplicate-conflict').map(x => x.code),
      staleCodes: rejectedRows
        .filter(x => x.reason === 'stale-quote').map(x => x.code),
      missing,
      missingFill: { fillDispatches,
        attemptedCodes: [...fillAttempts.keys()],
        filledCodes: [...everMissing].filter(c => got.has(c)),
        exhaustedCodes: missing.filter(m => m.fillExhausted)
          .map(m => m.code) },
      complete: missing.length === 0 &&
        expected.length > 0, overdue: publishedAt > plan.deadlineAt,
      stopReason, publishes, shards: records.filter(
        r => r.cycleId === cycleId).map(({ rows, ...r }) => r),
      rows: [...got.values()] };
    round.scan = runSupplyScan({
      batch: { rows: round.rows, requested: expected.length },
      profile: this.screenProfile, stages: this.screenStages,
      industryMapping: this.industryMapping,
      scenario: 'full-market-10m', nowMs: publishedAt,
      cache: this.scanCache, watermark: this.scanWatermark });
    this.rounds.push(round);
    return round;
  }

  // 连续多轮：下一轮不早于上一轮开始+周期（10 分钟开一轮），
  // 单轮快不等于连续按时——轮次间隔与发布时间逐轮留痕。
  async runFullRounds(codes, rounds = 2) {
    const out = [];
    for (let i = 0; i < rounds; i++) {
      if (i > 0) {
        const wait = out[i - 1].startedAt +
          this.scheduler.fullCycleMs - this.nowFn();
        if (wait > 0) await this.sleepFn(wait);
      }
      out.push(await this.runFullRound(codes));
    }
    return out;
  }

  // 重点/异动一轮：异动插队（reason 必填留痕）或重点 5–10 秒节流；
  // 逐码记录源时点/收到时点/是否真刷新（同戳旧价 staleRepeat）。
  async runFocusRound(codes, { anomalyReason = null } = {}) {
    const startedAt = this.nowFn();
    const seqBefore = this.scheduler.seq;
    const enq = anomalyReason
      ? this.scheduler.enqueueAnomaly(codes, startedAt,
          { reason: anomalyReason })
      : this.scheduler.enqueueFocus(codes, startedAt);
    const kind = anomalyReason ? 'anomaly' : 'focus';
    const rows = [], rejectedRows = [];
    const { records, stopReason } = await this.#drain({
      until: () => ![...this.scheduler.queue,
        ...this.scheduler.dispatched.values()]
        .some(t => t.kind === kind && t.seq > seqBefore),
      hardDeadlineAt: startedAt + 120000,
      collect: rec => { if (rec.kind === kind) {
        rows.push(...rec.rows);
        rejectedRows.push(...(rec.rejectedRows ?? [])); } } });
    const finishedAt = this.nowFn();
    const scan = runSupplyScan({
      batch: { rows, requested: rows.length },
      profile: this.screenProfile, stages: this.screenStages,
      industryMapping: this.industryMapping,
      scenario: 'focus-5-10s', nowMs: finishedAt,
      dataset: 'focus-batch',
      cache: this.scanCache, watermark: this.scanWatermark });
    // 高覆盖补缺后仍缺的码逐码登记原因/补缺次数,不静默丢弃。
    const gotCodes = new Set(rows.map(r => r.code));
    const detailByCode = new Map(), fillAttempts = new Map();
    for (const rec of records.filter(r => r.kind === kind)) {
      for (const d of rec.missingDetails ?? []) detailByCode.set(d.code, d);
      if (rec.missingFillRound > 0)
        for (const c of rec.requestedCodes.map(canon).filter(Boolean))
          fillAttempts.set(c, (fillAttempts.get(c) ?? 0) + 1);
    }
    const missing = [...new Set((Array.isArray(codes) ? codes : [])
      .map(canon).filter(Boolean))].filter(c => !gotCodes.has(c))
      .map(code => ({ code,
        reason: detailByCode.get(code)?.reason ?? 'missing-in-shard',
        fillAttempts: fillAttempts.get(code) ?? 0 }));
    return { kind, startedAt, finishedAt, enqueue: enq,
      stopReason, rows, rejectedRows, missing, scan,
      refreshedCodes: rows.filter(r => r.refreshed).map(r => r.code),
      staleRepeatCodes: rows.filter(r => r.staleRepeat).map(r => r.code),
      records: records.map(({ rows: _r, ...r }) => r) };
  }
}
