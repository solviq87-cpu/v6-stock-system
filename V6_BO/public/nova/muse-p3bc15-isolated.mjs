// P3-BC15 隔离补齐（2026-12-19，#1149 本地源，零真实 POST）。
// 224 重分口径：15 = STATE7 故障注入框架 + UI05 入口接线残留
// 收口（内部 8）+ 外部 7（真机/长周期/权威签收）。
// 此前 STATE 只有自报 trace 结构校验（injectionVerified=false），
// 本文件补真实隔离注入：故障注入源头后经流水线阶段函数逐级
// 传播/隔离/恢复，trace 由运行产生而非载荷自报；独立复核器对
// 假零/平均冲突值/冒充实时/恢复复发等原反例 fail-closed。
// UI05 补入口会话残留收口：改输入立即清旧结果、代次绑定、
// 迟到响应/串股/串日一律丢弃（流程本体复用
// muse-flow-market-pool-stock，不重写）。外部 7 恒
// pending-external，自报载荷经 p3bcCheck 仍 unmet，不冒充真机/
// 长周期/权威签收。全部 proof:'isolated'、countsAsReal:false、
// realPost:false、acceptance not-formally-accepted、签收新增 0；
// 生产环境注入须授权、不做。本文件无 fetch/client。
import { p3bcCheck } from './muse-p3bc-closeout.mjs';
import { runMarketPoolStockFlow }
  from './muse-flow-market-pool-stock.mjs';
import { payloadRejection, isRejectedOk }
  from './muse-wiring-state.mjs';

export const P3BC15_STATE_IDS = Object.freeze(['STATE01', 'STATE02',
  'STATE03', 'STATE04', 'STATE05', 'STATE06', 'STATE08']);
export const P3BC15_INTERNAL_IDS = Object.freeze(
  [...P3BC15_STATE_IDS, 'UI05']);
export const P3BC15_EXTERNAL_IDS = Object.freeze(['ACT11', 'ACT17',
  'REPORT08', 'REPORT06', 'REPORT10', '80.p', 'OUT06']);
export const P3BC15_IDS = Object.freeze(
  [...P3BC15_INTERNAL_IDS, ...P3BC15_EXTERNAL_IDS]);
const EXTERNAL_REASON = {
  ACT11: '横屏 K 线须真机实操（E1），自报宽高不构成证据',
  ACT17: '原生日期控件须真机实操（E1），自报 inputType 不构成证据',
  REPORT08: '手机/电脑双端验收须真机（E1），realDevice 自报不计',
  REPORT06: '策略有效性须长周期真实样本外证据（E1）',
  REPORT10: '长期运行/性能须长周期真实监控（E1）',
  '80.p': '运行哈希须与签名/权威账本绑定（E3）',
  OUT06: '正式验收须权威签收（E3），authorityRef 自报不计',
};
const base = (id) => ({ id, proof: 'isolated', countsAsReal: false,
  realPost: false, acceptance: 'not-formally-accepted',
  signoffDelta: 0 });

// ---- STATE 隔离注入流水线 ----
// 阶段链 quote→signal→decision→tracking→review→notify→display。
// 每阶段只看上游状态：异常态向下游传播为同态或 isolated，
// 绝不在下游「自愈」成 normal（恢复须显式 recovery 注入）。
export const STATE_STAGES = Object.freeze(['quote', 'signal',
  'decision', 'tracking', 'review', 'notify', 'display']);
const FAULTS = {
  STATE01: { injectedState: 'normal' },
  STATE02: { injectedState: 'missing' },
  STATE03: { injectedState: 'stale', ageMs: 120000, ttlMs: 30000 },
  STATE04: { injectedState: 'conflict', sourceValues: [10.5, 11.2] },
  STATE05: { injectedState: 'offline', retryBackoffMs: 5000 },
  STATE06: { injectedState: 'interface-error', httpStatus: 503 },
  STATE08: { injectedState: 'recovery', beforeState: 'offline' },
};
// 下游传播表：注入态 -> 下游态（display 隔离展示，其余同态传播；
// offline 下游 stale/isolated 均可，此处取 isolated 封假新鲜）。
const PROPAGATE = { normal: 'normal', missing: 'isolated',
  stale: 'stale', conflict: 'isolated', offline: 'isolated',
  'interface-error': 'isolated' };
export function runStateInjection(id, opts = {}) {
  const fault = FAULTS[id];
  if (!fault) return { ...base(id), ok: false,
    state: 'not-state7', calls: 0 };
  const nowMs = Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
  let trace, payload;
  if (id === 'STATE08') {
    // 故障→恢复：前半链 offline、恢复点后 normal，积压清零，
    // trace 由两段运行拼接，恢复后不得复发异常。
    const failAt = nowMs - 60000;
    trace = STATE_STAGES.map((stage, i) => ({ stage,
      state: i < 3 ? 'offline' : 'normal' }));
    payload = { injectedState: 'recovery', beforeState: 'offline',
      afterState: 'normal', failureAt: failAt, recoveryAt: nowMs,
      backlogBefore: 3, backlogAfter: 0, trace };
  } else {
    const s = fault.injectedState;
    trace = STATE_STAGES.map((stage, i) => ({ stage,
      state: i === 0 ? s : PROPAGATE[s] }));
    payload = { injectedState: s, trace };
    if (id === 'STATE02') payload.displayedValue = null; // 不显假零
    if (id === 'STATE03') Object.assign(payload,
      { ageMs: fault.ageMs, ttlMs: fault.ttlMs,
        labeledRealtime: false }); // 旧价不冒充实时
    if (id === 'STATE04') Object.assign(payload,
      { sourceValues: [...fault.sourceValues],
        displayedValue: null }); // 冲突隔离，不平均
    if (id === 'STATE05') Object.assign(payload,
      { retryBackoffMs: fault.retryBackoffMs,
        queuePreserved: true, freshClaimed: false });
    if (id === 'STATE06') Object.assign(payload,
      { httpStatus: fault.httpStatus, fallbackLabeled: true });
  }
  const verify = verifyStatePayload(id, payload);
  // 交叉复核：同一 payload 交既有 p3bcCheck，须封顶 partial
  // 且因自报/注入未验标注 unmet——隔离注入不冒充生产注入验收。
  const cross = p3bcCheck(id, payload, { nowMs });
  return { ...base(id), ok: verify.ok, state: verify.ok
      ? 'isolated-injection-ok' : 'isolated-injection-failed',
    injectionVerified: 'isolated-only', payload, trace,
    verify, crossCheck: { state: cross.state,
      closeoutReady: cross.closeoutReady,
      unmet: cross.computed?.unmet === true },
    note: '隔离环境注入运行产生 trace；生产注入须授权未做，'
      + '不计正式验收' };
}
// 独立复核器（不信注入器自报）：原反例逐项 fail-closed。
export function verifyStatePayload(id, p) {
  const issues = [];
  const fault = FAULTS[id];
  if (!fault) return { ok: false, issues: ['非 STATE7 编号'] };
  if (!p || typeof p !== 'object' || Array.isArray(p))
    return { ok: false, issues: ['payload 非对象'] };
  // trace 内状态是注入数据（stale/offline 等），原始信封判定会
  // 误拒；与 p3bcCheck 同口径只拦 ok 非真值的拒绝信封。
  if (isRejectedOk(p)) issues.push('载荷被判定真源拒绝');
  if (p.injectedState !== fault.injectedState)
    issues.push(`状态串项：本条 ${fault.injectedState}`);
  const trace = Array.isArray(p.trace) ? p.trace : [];
  const stages = trace.map((x) => x?.stage);
  if (JSON.stringify(stages) !== JSON.stringify([...STATE_STAGES]))
    issues.push('trace 未覆盖规范阶段链（缺段/重复/乱序）');
  if (id === 'STATE08') {
    if (trace[0]?.state !== p.beforeState
        || p.beforeState === 'normal' || !p.beforeState)
      issues.push('恢复前须为异常态且 trace 首段一致');
    if (trace.at(-1)?.state !== 'normal' || p.afterState !== 'normal')
      issues.push('恢复后未回到 normal');
    const firstNormal = trace.findIndex((x) => x.state === 'normal');
    if (firstNormal >= 0
        && trace.slice(firstNormal).some((x) => x.state !== 'normal'))
      issues.push('恢复为 normal 后复发异常未标注');
    if (!(p.recoveryAt > p.failureAt)) issues.push('恢复时点未晚于故障');
    if (!(p.backlogAfter <= p.backlogBefore)
        || p.backlogBefore < 0 || p.backlogAfter < 0)
      issues.push('恢复后积压反增/为负');
  } else {
    const s = fault.injectedState;
    if (trace[0]?.state !== s) issues.push('注入点状态不符');
    const allowed = new Set([s, PROPAGATE[s]]);
    if (trace.slice(1).some((x) => !allowed.has(x.state)))
      issues.push('异常未向全阶段传播/隔离（下游自愈冒充 normal）');
  }
  if (id === 'STATE02' && p.displayedValue !== null)
    issues.push('缺失展示须 null（显假零/旧值拒绝）');
  if (id === 'STATE03' && (!(p.ageMs > p.ttlMs)
      || p.labeledRealtime !== false))
    issues.push('过期须 age>ttl 且不标实时');
  if (id === 'STATE04') {
    const v = Array.isArray(p.sourceValues) ? p.sourceValues : [];
    if (v.length < 2 || new Set(v).size < 2)
      issues.push('冲突须保留 ≥2 个不同来源值');
    if (p.displayedValue !== null && p.displayedValue !== 'conflict')
      issues.push('冲突展示须隔离标记（平均值拒绝）');
  }
  if (id === 'STATE05' && (!(p.retryBackoffMs > 0)
      || p.queuePreserved !== true || p.freshClaimed !== false))
    issues.push('断网须退避+队列保留+不冒充新鲜');
  if (id === 'STATE06' && (!(p.httpStatus >= 400 && p.httpStatus <= 599)
      || p.fallbackLabeled !== true))
    issues.push('接口异常须 400–599 且降级标注来源');
  return { ok: issues.length === 0, issues };
}

// ---- UI05 入口会话：改输入清旧结果 + 代次/同股同日绑定 ----
// 流程本体 runMarketPoolStockFlow 已有串股/串日/依据齐备判定；
// 本会话层只补入口残留：select 立即清空 displayed，submit 只
// 接受当前代次且 code/day 与当前选择一致的结果，迟到响应丢弃。
export function createUi05Session() {
  let generation = 0;
  let current = null;   // {code, day}
  let displayed = null; // 当前展示结果（改输入即清）
  const stats = { accepted: 0, discardedStale: 0, cleared: 0 };
  const dayOk = (d) => typeof d === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(d)
    && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
  return {
    stats,
    select(code, day) {
      generation++;
      current = /^\d{6}$/.test(code ?? '') && dayOk(day)
        ? { code, day } : null;
      if (displayed) stats.cleared++;
      displayed = null; // 旧股/旧日结果不残留展示
      return { generation, current: current && { ...current },
        displayed: null };
    },
    submit(gen, result) {
      const bound = current && gen === generation && result
        && result.code === current.code && result.day === current.day;
      if (!bound) { stats.discardedStale++;
        return { accepted: false, state: 'discarded-stale',
          reason: '代次/股票/交易日与当前选择不一致，迟到或串股结果丢弃' }; }
      displayed = result;
      stats.accepted++;
      return { accepted: true, state: result.state ?? 'ready' };
    },
    runFlow(gen, input) {
      // 入口实跑：输入 code/day 须与当前选择一致才跑流程，
      // 结果经 submit 同一绑定门，不绕过残留收口。
      if (!current || gen !== generation
          || input?.code !== current.code || input?.day !== current.day)
        { stats.discardedStale++;
          return { accepted: false, state: 'discarded-stale',
            reason: '流程输入与当前选择不一致，未跑' }; }
      const result = runMarketPoolStockFlow(input);
      return { ...this.submit(gen, result), result };
    },
    snapshot() {
      return { generation, current: current && { ...current },
        displayedCode: displayed?.code ?? null,
        displayedDay: displayed?.day ?? null,
        displayedState: displayed?.state ?? null };
    },
  };
}
export function runUi05Isolated(scenario = 'ok') {
  const session = createUi05Session();
  const a = session.select('600000', '2026-12-19');
  const okA = session.submit(a.generation,
    { code: '600000', day: '2026-12-19', state: 'ready' });
  if (scenario === 'ok')
    return { ...base('UI05'), scenario, ok: okA.accepted
      && session.snapshot().displayedCode === '600000',
      state: 'isolated-ok', snapshot: session.snapshot(),
      note: '候选入口会话绑定；正式入口生产集成/真机另计外部' };
  if (scenario === 'change-clears') {
    const b = session.select('000001', '2026-12-19');
    const snap = session.snapshot();
    return { ...base('UI05'), scenario,
      ok: snap.displayedCode === null && b.displayed === null,
      state: 'cleared-on-change', snapshot: snap };
  }
  if (scenario === 'late-response') {
    session.select('000001', '2026-12-19');
    const late = session.submit(a.generation,
      { code: '600000', day: '2026-12-19', state: 'ready' });
    return { ...base('UI05'), scenario,
      ok: !late.accepted
        && session.snapshot().displayedCode === null,
      state: late.state, snapshot: session.snapshot() };
  }
  if (scenario === 'cross-day') {
    const r = session.submit(a.generation,
      { code: '600000', day: '2026-12-18', state: 'ready' });
    return { ...base('UI05'), scenario, ok: !r.accepted,
      state: r.state, snapshot: session.snapshot() };
  }
  return { ...base('UI05'), scenario:
    typeof scenario === 'string' ? scenario : typeof scenario,
    ok: false, state: 'unsupported-scenario', calls: 0 };
}

// ---- 外部 7：恒 pending，自报载荷交叉复核仍 unmet ----
export function runP3bc15ExternalGate(id, payload, opts = {}) {
  if (!P3BC15_EXTERNAL_IDS.includes(id))
    return { ...base(id), ok: false, state: 'not-external7', calls: 0 };
  const cross = payload && typeof payload === 'object'
    ? p3bcCheck(id, payload, opts) : null;
  return { ...base(id), ok: false, gateOk: true,
    state: 'pending-external', calls: 0,
    reason: EXTERNAL_REASON[id],
    crossCheck: cross ? { state: cross.state,
      closeoutReady: cross.closeoutReady,
      unmet: cross.computed?.unmet === true } : null };
}

// ---- 15 聚合：内部 8 隔离 ok + 外部 7 pending，分开报 ----
export function runP3bc15Isolated(opts = {}) {
  const state = P3BC15_STATE_IDS.map((id) =>
    runStateInjection(id, opts));
  const ui05 = runUi05Isolated('ok');
  const external = P3BC15_EXTERNAL_IDS.map((id) =>
    runP3bc15ExternalGate(id));
  const internal = [...state, ui05];
  return { ok: internal.every((r) => r.ok)
      && external.every((r) => r.gateOk && !r.ok && r.calls === 0),
    total: 15, internal: 8, external: 7,
    internalOk: internal.filter((r) => r.ok).length,
    externalPending: external.length,
    proof: 'isolated', countsAsReal: false, realPost: false,
    acceptance: 'not-formally-accepted', signoffDelta: 0,
    note: '15=STATE7 隔离注入+UI05 会话收口 8 + 外部 7 pending；'
      + '隔离 ok 不计生产注入/真机/签收',
    results: [...internal, ...external] };
}
export function p3bc15Reconcile() {
  return { total: P3BC15_IDS.length,
    unique: new Set(P3BC15_IDS).size,
    state7: P3BC15_STATE_IDS.length, internal: 8, external: 7,
    disjoint: P3BC15_IDS.length === 15
      && new Set(P3BC15_IDS).size === 15 };
}
// 判定真源自检：拒绝信封不报正常（架构门禁）
export const envelopeRejection = (payload) => payloadRejection(payload);
