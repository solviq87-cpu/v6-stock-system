// 正式入口隔离接线（muse-live 候选挂载）：三派发唯一真源定版 +
// 真实回包注入接口。隔离边界：本模块不接正式入口、不发请求、
// 不写存储、不执行真实写；正式入口/宿主只能经 injectRealPayloads
// 注入已取到的真实回包表（路由→回包），候选页经 dispatchLive 判定。
// acceptance 恒 not-formally-accepted，signoffDelta 恒 0。
//
// 派发定版：编号归属/计数只认 muse-dispatch-truth（owner 唯一），
// owner 结果为唯一计数判定（countingVerdict）。shadowed 影子成员
// 如实列示不重复计数；仅 dualRunRecommended 时补跑影子作补充证据
// （supplementary，counts=false）：补充拒绝不被 owner 通过掩盖
// （displayState 降级），补充通过也不升级 owner 判定。P2-B 权威
// 守卫影子化 423 时 dualRunRecommended=false，基础语义不并列假通过。
//
// 注入定版：真实回包只收 /api/ 路由表、值须为普通对象；注入时
// 深克隆冻结副本，宿主事后改原对象不影响已注入判定（防 TOCTOU）；
// 快照只报路由名/来源/时点，不回显回包值。role 只认宿主会话
// provider，注入/手动载荷自报 role 一律覆盖（纯路由表不注入
// role，防 hub 入参歧义守卫误拒，沿 D2 口径）。注入回包标注
// tradeDay 与判定 ctx 交易日不一致时标 stale 降级，不借旧回包
// 冒充当日；来源分 manual/injected/fetched/empty 如实分列，
// 手动粘贴不冒充真实回包。
import {
  dispatchTruthFor, dispatchByTruth, summarizeDispatchTruth,
  verifyDispatchTruth, DISPATCH_TRUTH_ACCEPTANCE,
} from './muse-dispatch-truth.mjs';
import { dispatch423 } from './muse-semantics-423.mjs';
import { dispatchBatch72 } from './muse-batch72-dispatch.mjs';
// 判定真源（架构门禁）：拒绝信封（ok=false/status=error/嵌套
// meta.ok=false 等）不得经正式入口挂载报正常。单载荷拒绝直接
// 把计数判定降为 rejected（owner 原结果保留备查）；路由表中
// 拒绝路由逐条登记并降级展示，不因其余路由正常而掩盖。
import { payloadRejection } from './muse-wiring-state.mjs';
import { normalizeHubResult } from './muse-hub-shape.mjs';
// 根因 A 批：backend10 真实调用链。mount 持有单实例（宿主给
// backend10 实例或 backend10Config 由 mount 建一份，状态跨
// dispatchLive 保留：扫描队列/证据/R13 run 供 R16），派发经
// dispatchByTruth→hub 执行；无供给时 hub 只贴契约明示缺供数。
import { createP1bBackend10HubBackend, P1B_BACKEND10_IDS }
  from './muse-integration-hub.mjs';

export const LIVE_ENTRY_ACCEPTANCE = DISPATCH_TRUTH_ACCEPTANCE;
export const LIVE_ENTRY_MAX_ROUTES = 64;

const isPlainObject = (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};
const day10 = (v) => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const time = Date.parse(v + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === v ? v : null;
};

// 深克隆+深冻结：克隆失败（函数/循环/恶意 getter）整路拒绝，
// 不留半注入状态。structuredClone 在浏览器/Node 均可用。
function cloneFrozen(value) {
  const cloned = structuredClone(value);
  const seen = new Set();
  const freeze = (v) => {
    if (!v || typeof v !== 'object' || seen.has(v)) return v;
    seen.add(v);
    for (const k of Object.keys(v)) freeze(v[k]);
    return Object.freeze(v);
  };
  return freeze(cloned);
}

// 路由表校验：键须 /api/ 开头，值须普通对象（回包信封）。
// 返回 {table, rejectedRoutes}；整表形态非法返回 null。
function validateRouteTable(input) {
  if (!isPlainObject(input)) return null;
  let entries;
  try { entries = Object.entries(input); } catch { return null; }
  if (entries.length > LIVE_ENTRY_MAX_ROUTES) return null;
  const table = {};
  const rejectedRoutes = [];
  const envelopeRejectedRoutes = [];
  for (const [route, body] of entries) {
    if (!route.startsWith('/api/') || !isPlainObject(body)) {
      rejectedRoutes.push(route);
      continue;
    }
    try { table[route] = cloneFrozen(body); }
    catch { rejectedRoutes.push(route); continue; }
    // 拒绝信封路由保留在表中供 owner 逐字段判定（missing/invalid
    // 如实），同时登记 envelopeRejectedRoutes 供展示降级。
    if (payloadRejection(table[route])) envelopeRejectedRoutes.push(route);
  }
  return { table: Object.freeze(table), rejectedRoutes,
    envelopeRejectedRoutes };
}

const isRouteTablePayload = (payload) => {
  if (!isPlainObject(payload)) return false;
  const keys = Object.keys(payload);
  return keys.length > 0 && keys.every((k) => k.startsWith('/api/'));
};

const stateOf = (result) =>
  result?.state ?? result?.status ?? 'rejected';

// 补充证据拒绝判定：明确拒绝/无效/缺失才降级展示；partial/
// consumed 等通过态不升级 owner，仅如实并列。
const SUPPLEMENTARY_REJECT = new Set(
  ['rejected', 'invalid', 'missing', 'stale', 'undetermined',
    'undecided', 'error', 'conflict', 'identity_mismatch']);

export function createLiveEntryMount({
  getSessionRole, getCtx, onPayloadsChanged,
  backend10, backend10Config, getBackend10Ctx,
} = {}) {
  // 注入态与宿主身份同生同清：宿主须在 401/身份或交易日变化/
  // 刷新时调 clearRealPayloads，旧身份回包不得串到新会话判定。
  let injected = null; // {table, source, tradeDay, injectedAt}
  // backend10 单实例：宿主实例优先；只给 config 时 mount 自建
  // 一份并在 clearRealPayloads 时重建（旧身份队列/证据/run 不
  // 串新会话）；宿主实例的内部状态 mount 无法清，如实标注。
  const ownBackend10 = !backend10 && backend10Config !== undefined;
  let backend10Instance = backend10
    ?? (ownBackend10 ? createP1bBackend10HubBackend(backend10Config)
      : null);

  const notify = (event) => {
    try { onPayloadsChanged?.(event); } catch { /* 宿主回调异常不影响判定 */ }
  };

  function injectRealPayloads(routeTable, meta = {}) {
    const validated = validateRouteTable(routeTable);
    if (!validated || !Object.keys(validated.table).length) {
      return Object.freeze({ accepted: false, routes: Object.freeze([]),
        rejectedRoutes: Object.freeze(validated?.rejectedRoutes ?? []),
        reason: '注入须为非空 /api/ 路由表（值须为回包对象），未注入',
        acceptance: LIVE_ENTRY_ACCEPTANCE });
    }
    injected = Object.freeze({
      table: validated.table,
      envelopeRejectedRoutes:
        Object.freeze([...validated.envelopeRejectedRoutes].sort()),
      source: typeof meta?.source === 'string'
        ? meta.source.slice(0, 256).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 80) || '未申报'
        : '未申报',
      tradeDay: day10(meta?.tradeDay),
      injectedAt: Date.now(),
    });
    notify({ type: 'injected', routes: Object.keys(injected.table) });
    return Object.freeze({ accepted: true,
      routes: Object.freeze(Object.keys(injected.table).sort()),
      rejectedRoutes: Object.freeze(validated.rejectedRoutes),
      envelopeRejectedRoutes: injected.envelopeRejectedRoutes,
      source: injected.source, tradeDay: injected.tradeDay,
      injectedAt: injected.injectedAt,
      acceptance: LIVE_ENTRY_ACCEPTANCE });
  }

  function clearRealPayloads(reason) {
    const had = injected !== null;
    injected = null;
    // 身份清除同步重置 mount 自建 backend10（队列/证据/run 不
    // 串新会话）；宿主实例不在 mount 所有权内，不冒充已清。
    let backend10Reset = false;
    if (ownBackend10) {
      backend10Instance =
        createP1bBackend10HubBackend(backend10Config);
      backend10Reset = true;
    }
    if (had) notify({ type: 'cleared', reason: String(reason ?? '') });
    return Object.freeze({ cleared: had, backend10Reset,
      backend10HostOwned: Boolean(backend10),
      acceptance: LIVE_ENTRY_ACCEPTANCE });
  }

  // backend10 供数/执行状态快照（只报计数与供给面，不回显证据值）。
  function backend10Summary() {
    if (!backend10Instance)
      return Object.freeze({ supplied: false,
        ids: Object.freeze([...P1B_BACKEND10_IDS]),
        supplyMissing: Object.freeze(
          ['backend10 实例或 backend10Config（mount 选项）']),
        acceptance: LIVE_ENTRY_ACCEPTANCE, signoffDelta: 0 });
    let summary = null;
    try { summary = backend10Instance.summary?.() ?? null; }
    catch { summary = null; }
    return Object.freeze({ supplied: true,
      hostOwned: Boolean(backend10), summary,
      acceptance: LIVE_ENTRY_ACCEPTANCE, signoffDelta: 0 });
  }

  // 快照不回显回包值：只报路由名与来源时点，防敏感字段外泄。
  function realPayloadSnapshot() {
    if (!injected) return Object.freeze({ hasPayloads: false,
      routes: Object.freeze([]),
      envelopeRejectedRoutes: Object.freeze([]),
      source: null, tradeDay: null,
      injectedAt: null, acceptance: LIVE_ENTRY_ACCEPTANCE });
    return Object.freeze({ hasPayloads: true,
      routes: Object.freeze(Object.keys(injected.table).sort()),
      envelopeRejectedRoutes: injected.envelopeRejectedRoutes,
      source: injected.source, tradeDay: injected.tradeDay,
      injectedAt: injected.injectedAt,
      acceptance: LIVE_ENTRY_ACCEPTANCE });
  }

  // 判定真源信封核查：路由表逐路由登记拒绝路由；单载荷整包
  // 核查。只报拒绝种类/路由名，不回显载荷值。
  const envelopeOf = (payload) => {
    if (isRouteTablePayload(payload)) {
      const routes = Object.entries(payload)
        .filter(([, body]) => payloadRejection(body))
        .map(([route]) => route).sort();
      return { envelopeRejected: routes.length > 0,
        envelopeRejectedRoutes: Object.freeze(routes),
        envelopeRejection: routes.length ? 'rejected' : null };
    }
    const rejection = isPlainObject(payload)
      ? payloadRejection(payload) : null;
    return { envelopeRejected: !!rejection,
      envelopeRejectedRoutes: Object.freeze([]),
      envelopeRejection: rejection };
  };

  // 载荷来源解析（优先级定版）：手动粘贴 > 宿主注入真实回包 >
  // 页面已取回包 > 空。手动非空但 JSON 非法直接报错，不静默
  // 落回注入/已取回包冒充本次输入。
  function resolvePayload({ manualText, fetchedByRoute } = {}) {
    const manual = typeof manualText === 'string' ? manualText.trim() : '';
    if (manual) {
      let payload;
      try { payload = JSON.parse(manual); }
      catch {
        return Object.freeze({ error: '载荷不是合法 JSON，未校验。',
          sourceKind: 'manual', acceptance: LIVE_ENTRY_ACCEPTANCE });
      }
      return Object.freeze({ payload, sourceKind: 'manual',
        sourceLabel: '手动粘贴载荷（非真实回包，不计真实验收）',
        stale: false, ...envelopeOf(payload),
        acceptance: LIVE_ENTRY_ACCEPTANCE });
    }
    if (injected) {
      const ctxDay = day10(getCtx?.()?.tradeDay);
      const stale = !injected.tradeDay || !ctxDay ||
        injected.tradeDay !== ctxDay;
      return Object.freeze({ payload: injected.table,
        sourceKind: 'injected',
        sourceLabel: `外部载荷 ${Object.keys(injected.table).sort().join('、')}` +
          `（尚未验证是否为宿主注入真实回包 · 自报来源 ${injected.source} · 回包交易日=${injected.tradeDay ?? '未标注'}` +
          ` · 注入时刻=${new Date(injected.injectedAt).toISOString()}）` +
          (stale ? '；与判定交易日不一致或未标注，stale 降级不冒充当日' : '') +
          (injected.envelopeRejectedRoutes.length
            ? `；拒绝信封路由 ${injected.envelopeRejectedRoutes.join('、')} 降级不报正常` : ''),
        stale, envelopeRejected:
          injected.envelopeRejectedRoutes.length > 0,
        envelopeRejectedRoutes: injected.envelopeRejectedRoutes,
        envelopeRejection: injected.envelopeRejectedRoutes.length
          ? 'rejected' : null,
        acceptance: LIVE_ENTRY_ACCEPTANCE });
    }
    const fetched = validateRouteTable(fetchedByRoute);
    if (fetched && Object.keys(fetched.table).length) {
      return Object.freeze({ payload: fetched.table,
        sourceKind: 'fetched',
        sourceLabel: '页面已取回包 ' +
          Object.keys(fetched.table).sort().join('、') +
          (fetched.envelopeRejectedRoutes.length
            ? `；拒绝信封路由 ${[...fetched.envelopeRejectedRoutes].sort().join('、')} 降级不报正常` : ''),
        stale: false, ...envelopeOf(fetched.table),
        acceptance: LIVE_ENTRY_ACCEPTANCE });
    }
    return Object.freeze({ payload: {}, sourceKind: 'empty',
      sourceLabel: '无注入/已取回包，按空载荷未判定（不造数）',
      stale: false, envelopeRejected: false,
      envelopeRejectedRoutes: Object.freeze([]),
      envelopeRejection: null,
      acceptance: LIVE_ENTRY_ACCEPTANCE });
  }

  // 唯一派发入口：owner 计数判定 + dualRunRecommended 补充证据。
  // 未知编号零派发 fail-closed；异常不抛、不落回影子冒充。
  function dispatchLive(id, { manualText, fetchedByRoute } = {}) {
    const resolved = resolvePayload({ manualText, fetchedByRoute });
    if (resolved.error) {
      return Object.freeze({ ok: false, state: 'invalid-input',
        id: typeof id === 'string' ? id.trim() || null : null,
        canonicalId: null, owner: null, error: resolved.error,
        payloadSource: resolved, supplementary: Object.freeze([]),
        acceptance: LIVE_ENTRY_ACCEPTANCE, signoffDelta: 0 });
    }
    const truth = dispatchTruthFor(id);
    if (!truth.owner) {
      return Object.freeze({ ok: false, state: 'undecided',
        id: truth.id, canonicalId: null, owner: null, truth,
        reason: truth.reason, payloadSource: resolved,
        supplementary: Object.freeze([]),
        acceptance: LIVE_ENTRY_ACCEPTANCE, signoffDelta: 0 });
    }
    let payload = resolved.payload;
    // role 以服务端会话为准，忽略载荷自报 role（view 自填 edit
    // 不提权）；纯路由表不注入 role（D2 口径）。
    if (isPlainObject(payload) && !isRouteTablePayload(payload)) {
      let role = 'unknown';
      try { role = getSessionRole?.() ?? 'unknown'; } catch { /* fail-closed */ }
      payload = { ...payload, role };
    }
    let ctx = {};
    try { ctx = getCtx?.() ?? {}; } catch { ctx = {}; }
    const opts = { now: ctx.now, tradeDay: ctx.tradeDay,
      roster: ctx.roster };
    // backend10 真执行透传：单实例+可信身份只认宿主 provider/
    // 会话 role/ctx.accountId，载荷自报不采；supplySource 区分
    // 手动粘贴（hub 不 seed 防自证）与注入/已取真实回包。
    if (backend10Instance
        && P1B_BACKEND10_IDS.includes(truth.canonicalId)) {
      let bctx = null;
      try { bctx = getBackend10Ctx?.() ?? null; } catch { bctx = null; }
      if (!bctx || typeof bctx !== 'object' || Array.isArray(bctx)) {
        let role = 'unknown';
        try { role = getSessionRole?.() ?? 'unknown'; } catch { /* fail-closed */ }
        bctx = {
          ...(typeof ctx.accountId === 'string' && ctx.accountId.trim()
            ? { accountId: ctx.accountId, role } : {}),
          ...(['edit', 'view'].includes(role)
            ? { sessionRole: role, role } : {}),
        };
      }
      opts.backend10 = backend10Instance;
      opts.ctx = bctx;
      opts.supplySource = resolved.sourceKind;
      if (typeof ctx.targetCode === 'string')
        opts.targetCode = ctx.targetCode;
      if (typeof ctx.targetDay === 'string')
        opts.targetDay = ctx.targetDay;
    }
    const ownerRun = dispatchByTruth(truth.canonicalId, payload, opts);
    const ownerResult = ownerRun.result ?? null;
    const ownerVerdict = ownerResult ? stateOf(ownerResult)
      : 'rejected';
    // 判定真源门：单载荷拒绝信封直接降计数判定为 rejected
    // （owner 原判定保留在 ownerVerdict，不掩盖分歧）；路由表
    // 拒绝路由逐字段归 owner 判定，整包只降级展示不改计数。
    const singleEnvelopeRejected = resolved.envelopeRejected
      && !resolved.envelopeRejectedRoutes.length;
    const countingVerdict = singleEnvelopeRejected
      ? 'rejected' : ownerVerdict;

    const supplementary = [];
    if (truth.dualRunRecommended) {
      for (const shadow of truth.shadowed) {
        // 只补跑真源标记者：423 基础语义 / batch72 wire07 复核；
        // integrated 为 owner 时影子不含 integrated 本身。
        if (shadow !== 'dispatch423' && shadow !== 'batch72') continue;
        try {
          const result = shadow === 'dispatch423'
            ? dispatch423(truth.canonicalId, payload)
            : dispatchBatch72(truth.canonicalId, payload, opts);
          supplementary.push(Object.freeze({ dispatcher: shadow,
            state: stateOf(result), result, counts: false }));
        } catch {
          supplementary.push(Object.freeze({ dispatcher: shadow,
            state: 'rejected', result: null, counts: false,
            reason: '补充证据派发异常，未判定不冒充通过' }));
        }
      }
    }
    const supplementaryRejected = supplementary.some(
      (s) => SUPPLEMENTARY_REJECT.has(s.state));
    // wave20 红队 H1/H2：hub-shape 防假绿层接入口，ok 只在统一
    // 形状判定 green 且无降级因素时为 true，未判定/拒绝/隔离
    // 一律 ok:false，宿主按 ok 汇总不再假全绿。
    const shape = normalizeHubResult(ownerResult,
      { expectedId: truth.canonicalId });
    const ok = shape.green === true && resolved.sourceKind !== 'injected' && !singleEnvelopeRejected
      && !resolved.envelopeRejectedRoutes.length
      && !supplementaryRejected && !resolved.stale;
    return Object.freeze({
      ok, shape,
      id: truth.canonicalId, canonicalId: truth.canonicalId,
      ...(truth.normalizedFrom
        ? { normalizedFrom: truth.normalizedFrom } : {}),
      owner: truth.owner, ownerRoute: truth.ownerRoute,
      shadowed: truth.shadowed,
      dualRunRecommended: truth.dualRunRecommended,
      truth, ownerResult, ownerVerdict, countingVerdict,
      envelopeRejected: resolved.envelopeRejected,
      envelopeRejectedRoutes: resolved.envelopeRejectedRoutes,
      envelopeRejection: resolved.envelopeRejection,
      supplementary: Object.freeze(supplementary),
      supplementaryRejected,
      // 展示态：owner 计数判定为准；补充拒绝、拒绝信封或注入
      // stale 时降级标注，不掩盖、不升级。
      displayState: singleEnvelopeRejected
        ? `${countingVerdict}（判定真源拒绝信封，owner 原判定 ${ownerVerdict} 不计通过）`
        : resolved.envelopeRejectedRoutes.length
          ? `${countingVerdict}（拒绝信封路由 ${resolved.envelopeRejectedRoutes.join('、')}，降级不报正常）`
          : supplementaryRejected
            ? `${countingVerdict}（补充证据未通过，降级不计通过）`
            : resolved.stale
              ? `${countingVerdict}（注入回包 stale 降级）`
              : resolved.sourceKind === 'injected'
                ? `${countingVerdict}（外部来源待核，仅显示离线判定）`
                : countingVerdict,
      payloadSource: resolved,
      acceptance: LIVE_ENTRY_ACCEPTANCE, signoffDelta: 0,
    });
  }

  return Object.freeze({
    injectRealPayloads, clearRealPayloads, realPayloadSnapshot,
    resolvePayload, dispatchLive, backend10Summary,
    // 真源自洽供宿主挂载前核对（只读，不签收）。
    dispatchTruthSummary: summarizeDispatchTruth,
    verifyDispatchTruth,
  });
}
