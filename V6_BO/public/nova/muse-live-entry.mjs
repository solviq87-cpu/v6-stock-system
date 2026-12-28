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
import { normalizeHubResult, summarizeHubShapes }
  from './muse-hub-shape.mjs';
// 根因 A 批：backend10 真实调用链。mount 持有单实例（宿主给
// backend10 实例或 backend10Config 由 mount 建一份，状态跨
// dispatchLive 保留：扫描队列/证据/R13 run 供 R16），派发经
// dispatchByTruth→hub 执行；无供给时 hub 只贴契约明示缺供数。
import { createP1bBackend10HubBackend, P1B_BACKEND10_IDS,
  runPaperReplayIsolated, PAPER_REPLAY_WIRING,
  createFeishuNotifyHubChain, isFeishuNotifyHubChain,
  FEISHU_NOTIFY_WIRING }
  from './muse-integration-hub.mjs';
// 08下一波：账本26 持久化实例正式入口挂载。宿主注入 storage
// 适配器（正式页 localStorage）即跨重启日志重放；未注入明示
// memory-only/未供给，不冒充持久。写面只认服务端会话 edit
// 角色（view/未知拒绝落账），读面/派发回读不提权；countsAsReal
// 恒 false，本地账本不证明服务端账本/真实全集。
import { createPersistentLedger26, LEDGER26_IDS,
  LEDGER26_MUTATORS } from './muse-p1a-p1b-ledger26-supply.mjs';
// 08闭环机制：账本26 中 11 条未登记路由宿主直供正式入口接线。
// 宿主经 mount 选项 ledger26Direct11（初始直供 map）或
// getLedger26Direct11（宿主 provider，每次供给时取最新）供数，
// 或调用 supplyLedger26Direct11(host) 显式供给；落账只走
// ledger26Supply() 的 edit 门控 c1 面，view/未知零落账。
// 缺供逐项 missing 不造数，ready≠真实供数/转完整/签收。
import { DIRECT11_IDS, direct11Shapes, direct11FromHost,
  supplyDirect11 } from './muse-ledger26-direct11-08.mjs';
// 116攻坚：内部账本策略22条正式入口宿主接线。组装层
// （muse-p1a-internal22-assembly）此前生产零消费，宿主
// 直供无入口、116审计/dispatchLive 恒 missing。宿主经
// mount 选项 internal22（初始直供）或 getInternal22
// （provider）供数，或 supplyInternal22(host) 显式供给；
// 供给记录只认服务端 edit 会话（内部账本敏感，view/未知
// 零记录），记录后 dispatchLive 同编号经 supplyById 回读、
// 116审计经 internal22Supply 合并。fetched 口径只认宿主
// 包装声明+edit 会话双条件，手动/自报不升级候选完整；
// 缺供逐号 external-blocked 列解除条件，不自产账本真值。
import { assembleInternal22, INTERNAL22_IDS,
  INTERNAL22_GROUPS } from './muse-p1a-internal22-assembly.mjs';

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

export function createLiveEntryMount(opts = {}) {
  // batch92:null/非对象 opts 此前解构抛错，挂载面应降为空配置
  // （无会话角色/无 ctx 时 dispatchLive 本就 fail-closed）。
  const { getSessionRole, getSessionAuthenticated, getCtx, onPayloadsChanged,
    backend10, backend10Config, getBackend10Ctx,
    executionSupply, ledger26, ledger26Storage,
    ledger26StorageKey, ledger26MaxEntries, ledger26Config,
    ledger26Direct11, getLedger26Direct11,
    internal22, getInternal22,
    feishuNotify, feishuNotifyStorage, feishuNotifyStorageKey,
    feishuNotifyMaxEntries, feishuNotifyPreferences,
    feishuNotifyConfig } =
    isPlainObject(opts) ? opts : {};
  // 14再下一波:飞书通知链正式入口挂载。宿主注入 storage
  // 适配器(正式页 localStorage)即队列+去重跨重启持久化;
  // 未注入明示 memory-only/未供给。恒 not_sent:真实通道待
  // 本人服务端配置,本挂载不发真实通知、不冒充已实发。
  const feishuNotifyRequested = isPlainObject(opts)
    && (feishuNotify !== undefined
      || feishuNotifyConfig !== undefined
      || 'feishuNotifyStorage' in opts);
  const ledger26Requested = isPlainObject(opts)
    && (ledger26 !== undefined || ledger26Config !== undefined
      || 'ledger26Storage' in opts);
  // ledger26 单实例：宿主实例优先（须 c1/recon/status 三面，
  // 形状不符不采信）；否则 mount 以注入 storage 自建持久化
  // 实例（storage=null 明示 memory-only）。构造异常（适配器
  // 非法）不崩入口，登记 error 并如实未供给。
  let ledger26Instance = null;
  let ledger26Error = null;
  if (ledger26 !== undefined) {
    if (ledger26 && typeof ledger26 === 'object'
        && ledger26.c1 && ledger26.recon
        && typeof ledger26.status === 'function')
      ledger26Instance = ledger26;
    else ledger26Error = 'ledger26-host-instance-shape-invalid';
  } else if (ledger26Requested) {
    try {
      ledger26Instance = createPersistentLedger26({
        ...(isPlainObject(ledger26Config) ? ledger26Config : {}),
        ...(ledger26Storage !== undefined
          ? { storage: ledger26Storage } : {}),
        ...(ledger26StorageKey !== undefined
          ? { storageKey: ledger26StorageKey } : {}),
        ...(ledger26MaxEntries !== undefined
          ? { maxEntries: ledger26MaxEntries } : {}),
      });
    } catch (e) {
      ledger26Error = String(e?.message || e).slice(0, 120);
    }
  }
  const sessionRoleOf = () => {
    try { return getSessionRole?.() === 'edit' ? 'edit' : 'unknown'; }
    catch { return 'unknown'; }
  };
  // 写面角色门：落账方法只认服务端会话 edit；view/未知/异常
  // 一律拒绝且不执行不落盘。读方法原样透传（内部 corrupt/
  // poisoned 守卫仍生效）。
  const gateLedger26Writes = (target, src) => {
    if (!src || typeof src !== 'object') return src;
    const out = {};
    for (const [k, v] of Object.entries(src)) {
      out[k] = typeof v !== 'function' ? v
        : LEDGER26_MUTATORS[target].includes(k)
          ? (...args) => sessionRoleOf() === 'edit'
              ? v(...args)
              : Object.freeze({ id: null, state: 'rejected',
                  ok: false, persisted: false,
                  error: 'ledger26-write-requires-edit-session',
                  reason: '账本落账只认服务端会话 edit 角色，'
                    + 'view/未知不执行不落盘',
                  isolated: true, countsAsReal: false,
                  formallyAcceptedNew: 0 })
          : (...args) => v(...args);
    }
    return Object.freeze(out);
  };
  const ledger26Gated = ledger26Instance
    ? Object.freeze({
        c1: gateLedger26Writes('c1', ledger26Instance.c1),
        recon: gateLedger26Writes('recon', ledger26Instance.recon),
        status: () => ledger26Instance.status(),
      })
    : null;
  // direct11 宿主直供初始 map（mount 选项供给，身份清除时
  // 一并清，防旧身份直供串新会话落账）；provider 为宿主
  // 所有，mount 无法清，如实标注 hostOwned。
  let ledger26Direct11Initial =
    isPlainObject(ledger26Direct11) ? ledger26Direct11 : null;
  // direct11 已落账直供载荷（冻结副本）：供 dispatchLive 同
  // 编号回读（ledger7 身份键 + supplyById 直供视图），宿主
  // 供给一次即可闭环，不必手动重粘贴标识。身份清除同步清，
  // 已落账日志 retained 口径不变。
  let ledger26Direct11Recorded = {};
  const resolveDirect11Host = (host) => {
    if (host !== undefined)
      return { host, source: 'explicit' };
    if (typeof getLedger26Direct11 === 'function') {
      try {
        return { host: getLedger26Direct11() ?? null,
          source: 'host-provider' };
      } catch {
        return { host: null, source: 'host-provider-error' };
      }
    }
    return { host: ledger26Direct11Initial,
      source: ledger26Direct11Initial ? 'mount-option' : 'none' };
  };
  const direct11At = (opts) => {
    if (Number.isFinite(opts?.at)) return opts.at;
    try {
      const now = getCtx?.()?.now;
      return Number.isFinite(now) ? now : undefined;
    } catch { return undefined; }
  };
  // internal22 宿主直供：初始 map 随身份清除（旧身份账本
  // 不串新会话）；provider 宿主所有无法清，如实标注。
  // 已供给记录（组装后冻结副本，冲突/拒绝条目不入）供
  // dispatchLive 回读与 116 审计合并，身份清除同步清。
  let internal22Initial =
    isPlainObject(internal22) ? internal22 : null;
  let internal22Recorded = {};
  let internal22RecordedKind = 'none';
  const resolveInternal22Host = (host) => {
    if (host !== undefined)
      return { host, source: 'explicit' };
    if (typeof getInternal22 === 'function') {
      try {
        return { host: getInternal22() ?? null,
          source: 'host-provider' };
      } catch {
        return { host: null, source: 'host-provider-error' };
      }
    }
    return { host: internal22Initial,
      source: internal22Initial ? 'mount-option' : 'none' };
  };
  // 宿主包装：{hostSupplyById|supplyById, sourceKind,
  // tradeDay} 或按编号直供 map。fetched 只认包装声明+
  // edit 会话双条件（内部账本敏感，view 自报 fetched
  // 降 host-declared 不候选完整）；其余口径如实透传。
  const normalizeInternal22Host = (host) => {
    if (!isPlainObject(host))
      return { supplyById: {}, declaredKind: 'none',
        tradeDay: null };
    const wrapped = isPlainObject(host.hostSupplyById)
      ? host.hostSupplyById
      : isPlainObject(host.supplyById) ? host.supplyById
      : null;
    return {
      supplyById: wrapped ?? host,
      declaredKind: typeof host.sourceKind === 'string'
        ? host.sourceKind : 'host-declared',
      tradeDay: day10(host.tradeDay),
    };
  };
  const internal22KindOf = (declaredKind) =>
    declaredKind === 'fetched' && sessionRoleOf() === 'edit'
      ? 'fetched'
      : declaredKind === 'fetched'
        ? 'host-declared-fetched-unverified' : declaredKind;
  const assembleInternal22Host = (host) => {
    const n = normalizeInternal22Host(host);
    let ctxDay = null;
    try { ctxDay = day10(getCtx?.()?.tradeDay); }
    catch { ctxDay = null; }
    const sourceKind = internal22KindOf(n.declaredKind);
    const report = assembleInternal22({
      hostSupplyById: n.supplyById, sourceKind,
      tradeDay: n.tradeDay ?? ctxDay,
      role: sessionRoleOf() });
    return { report, sourceKind,
      declaredKind: n.declaredKind };
  };
  // 飞书通知链单实例:宿主实例只认 hub 品牌化链(伪造链形状
  // 再像也不采信,防自报已发送经正式入口冒充);否则 mount 以
  // 注入 storage 经 hub 唯一消费口自建(storage=null 明示
  // memory-only)。构造异常(适配器非法/真实发送类声明)不崩
  // 入口,登记 error 并如实未供给。入队(本地持久写)与 list
  // (队列内容)只认服务端会话 edit;status/channelStatus/
  // attemptDispatch(恒 not_sent 空转)只报计数/通道状态。
  let feishuNotifyInstance = null;
  let feishuNotifyError = null;
  if (feishuNotify !== undefined) {
    if (isFeishuNotifyHubChain(feishuNotify))
      feishuNotifyInstance = feishuNotify;
    else feishuNotifyError = 'feishu-notify-host-instance-unbranded';
  } else if (feishuNotifyRequested) {
    try {
      feishuNotifyInstance = createFeishuNotifyHubChain({
        ...(isPlainObject(feishuNotifyConfig)
          ? feishuNotifyConfig : {}),
        ...(feishuNotifyStorage !== undefined
          ? { storage: feishuNotifyStorage } : {}),
        ...(feishuNotifyStorageKey !== undefined
          ? { storageKey: feishuNotifyStorageKey } : {}),
        ...(feishuNotifyMaxEntries !== undefined
          ? { maxEntries: feishuNotifyMaxEntries } : {}),
        ...(feishuNotifyPreferences !== undefined
          ? { preferences: feishuNotifyPreferences } : {}),
      });
    } catch (e) {
      feishuNotifyError = String(e?.message || e).slice(0, 120);
    }
  }
  const feishuEditGate = (fn, what) => (...args) =>
    sessionRoleOf() === 'edit' ? fn(...args)
      : Object.freeze({ ok: false, state: 'rejected',
          reason: `feishu-notify-${what}-requires-edit-session`,
          delivery: Object.freeze({ state: 'not_sent' }),
          countsAsReal: false, realPost: false, persisted: false,
          acceptance: LIVE_ENTRY_ACCEPTANCE, signoffDelta: 0 });
  const feishuNotifyGated = feishuNotifyInstance
    ? Object.freeze({
        enqueue: feishuEditGate(
          (input) => feishuNotifyInstance.enqueue(input), 'enqueue'),
        list: feishuEditGate(
          () => feishuNotifyInstance.list(), 'list'),
        attemptDispatch: (o) =>
          feishuNotifyInstance.attemptDispatch(o),
        status: () => feishuNotifyInstance.status(),
        channelStatus: (c) => feishuNotifyInstance.channelStatus(c),
      })
    : null;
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
    // direct11 mount 初始直供随身份清除（旧身份直供不串新
    // 会话）；provider 宿主所有无法清，如实标注。已落账日志
    // 同账本26 口径 retained 不清（清了即丢账）。
    const direct11InitialCleared = ledger26Direct11Initial !== null;
    ledger26Direct11Initial = null;
    ledger26Direct11Recorded = {};
    // internal22 初始直供+已供给记录随身份清除（旧身份
    // 内部账本不串新会话）；provider 宿主所有无法清标注。
    const internal22InitialCleared = internal22Initial !== null;
    internal22Initial = null;
    internal22Recorded = {};
    internal22RecordedKind = 'none';
    if (had) notify({ type: 'cleared', reason: String(reason ?? '') });
    // 账本26 日志是跨重启持久账本，身份清除不清日志（清了即
    // 丢账）；如实标注 retained，不冒充已清。串身份风险由写面
    // edit 门+本地隔离口径承担，服务端账本仍待主工程。
    return Object.freeze({ cleared: had, backend10Reset,
      backend10HostOwned: Boolean(backend10),
      ledger26Retained: Boolean(ledger26Instance),
      ledger26Direct11InitialCleared: direct11InitialCleared,
      ledger26Direct11ProviderHostOwned:
        typeof getLedger26Direct11 === 'function',
      internal22InitialCleared,
      internal22ProviderHostOwned:
        typeof getInternal22 === 'function',
      // 飞书队列日志跨重启持久(去重防重复入队),身份清除不
      // 清日志;队列内容 list 已 edit 门,恒 not_sent 不冒充已清。
      feishuNotifyRetained: Boolean(feishuNotifyInstance),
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

  // ledger26 挂载状态快照（只报计数/持久口径，不回显日志行）。
  function ledger26Summary() {
    if (!ledger26Instance)
      return Object.freeze({ supplied: false,
        ids: Object.freeze([...LEDGER26_IDS]),
        supplyMissing: Object.freeze([ledger26Error
          ?? 'ledger26 实例或 ledger26Storage（mount 选项）']),
        acceptance: LIVE_ENTRY_ACCEPTANCE, signoffDelta: 0 });
    let status = null;
    try { status = ledger26Instance.status() ?? null; }
    catch { status = null; }
    return Object.freeze({ supplied: true,
      hostOwned: ledger26 !== undefined,
      ids: Object.freeze([...LEDGER26_IDS]), status,
      writeGate: 'edit-session-only',
      acceptance: LIVE_ENTRY_ACCEPTANCE, signoffDelta: 0 });
  }

  // 账本26 供数面（写面已过 edit 角色门；未供给返回 null，
  // 调用方如实未判定，不造内存账本冒充）。
  function ledger26Supply() { return ledger26Gated; }

  // direct11 宿主直供预检汇总（只报编号集/缺字段路径，不
  // 回显直供值；不落账）。宿主未供时 11 条全 missing 逐项
  // 列缺字段，外部缺供如实不造数。
  function ledger26Direct11Summary(host, opts = {}) {
    const resolved = resolveDirect11Host(host);
    const report = direct11FromHost(resolved.host ?? {},
      { at: direct11At(opts) });
    return Object.freeze({
      ids: Object.freeze([...DIRECT11_IDS]),
      shapes: direct11Shapes(),
      hostSource: resolved.source,
      hostOwned: typeof getLedger26Direct11 === 'function',
      ledgerSupplied: Boolean(ledger26Gated),
      writeGate: 'edit-session-only',
      readyIds: Object.freeze(report.readyIds),
      missingIds: Object.freeze(report.missingIds),
      invalidIds: Object.freeze(report.invalidIds),
      items: Object.freeze(report.items.map((i) =>
        Object.freeze({ id: i.id, state: i.state,
          missing: Object.freeze(i.missing),
          invalid: Object.freeze(i.invalid),
          warnings: Object.freeze(i.warnings) }))),
      ignoredRouteKeys: Object.freeze(report.ignoredRouteKeys),
      ignoredUnknownKeys: Object.freeze(report.ignoredUnknownKeys),
      countsAsReal: false, formallyAcceptedNew: 0,
      acceptance: LIVE_ENTRY_ACCEPTANCE, signoffDelta: 0,
      note: '预检 ready 仅形状齐备；落账须 edit 会话经 '
        + 'supplyLedger26Direct11，真实供数/阈值/中央裁决未到'
        + '前 11 条不转完整、不计签收',
    });
  }

  // direct11 宿主直供落账（正式入口唯一接线口）：仅 ready
  // 条目经 edit 门控 c1 落账，view/未知写门拒绝零落盘；
  // 账本未供给时 ready 条目如实 missing 入口，不自建账本。
  // 落账后 dispatchLive 同编号经 ledger7Read 回读（见派发面）。
  function supplyLedger26Direct11(host, opts = {}) {
    const resolved = resolveDirect11Host(host);
    const result = supplyDirect11(ledger26Gated?.c1 ?? null,
      resolved.host ?? {}, { at: direct11At(opts) });
    const hostMap = isPlainObject(resolved.host?.direct11)
      ? resolved.host.direct11 : resolved.host;
    for (const id of result.recordedIds) {
      try {
        if (isPlainObject(hostMap?.[id]))
          ledger26Direct11Recorded[id] = cloneFrozen(hostMap[id]);
      } catch { /* 克隆失败不留回读副本，落账结果如实保留 */ }
    }
    return Object.freeze({
      ...result,
      hostSource: resolved.source,
      ledgerSupplied: Boolean(ledger26Gated),
      writeGate: 'edit-session-only',
      acceptance: LIVE_ENTRY_ACCEPTANCE, signoffDelta: 0,
    });
  }

  // internal22 宿主直供组装汇总（只报编号/裁决/缺什么，
  // 不回显直供值；不记录）。宿主未供时 22 条全
  // external-blocked 逐条解除条件，外部缺供如实不造数。
  function internal22Summary(host) {
    const resolved = resolveInternal22Host(host);
    const { report, sourceKind, declaredKind } =
      assembleInternal22Host(resolved.host);
    return Object.freeze({
      ids: Object.freeze([...INTERNAL22_IDS]),
      groups: INTERNAL22_GROUPS,
      hostSource: resolved.source,
      hostOwned: typeof getInternal22 === 'function',
      declaredKind, sourceKind,
      writeGate: 'edit-session-only',
      recordedIds: Object.freeze(
        Object.keys(internal22Recorded).sort()),
      recordedKind: internal22RecordedKind,
      byVerdict: Object.freeze({ ...report.byVerdict }),
      candidateCompleteIds: Object.freeze(
        report.candidateCompleteIds),
      lastStep: Object.freeze(report.lastStep.map((i) =>
        Object.freeze({ ...i }))),
      externalBlockedIds: Object.freeze(
        report.externalBlockedIds),
      conflictIds: Object.freeze(report.conflictIds),
      rejectedSupply: Object.freeze(report.rejectedSupply),
      items: Object.freeze(report.items.map((i) =>
        Object.freeze({ id: i.id, group: i.group,
          state: i.state, verdict: i.verdict,
          lacking: i.lacking,
          missing: Object.freeze([...i.missing]),
          derivedFields: Object.freeze([...i.derivedFields]),
          supplied: i.supplied }))),
      line: report.line,
      countsAsReal: false, formallyAcceptedNew: 0,
      acceptance: LIVE_ENTRY_ACCEPTANCE, signoffDelta: 0,
      note: '候选完整仅 fetched 宿主供给+edit 会话+组装'
        + '对账通过，待中央正式入口实跑销账；非正式签收，'
        + '116 与 326 交集 0，剩余不在此改',
    });
  }

  // internal22 宿主直供供给（正式入口唯一接线口）：只认
  // 服务端 edit 会话，view/未知零记录；组装后非冲突/
  // 非拒绝条目冻结记录，供 dispatchLive 回读与 116 审计
  // 合并。宿主未供如实 22 条外部阻断，不自建账本。
  function supplyInternal22(host) {
    if (sessionRoleOf() !== 'edit') {
      return Object.freeze({ ok: false, state: 'rejected',
        reason: 'internal22-supply-requires-edit-session',
        recordedIds: Object.freeze([]),
        countsAsReal: false, formallyAcceptedNew: 0,
        acceptance: LIVE_ENTRY_ACCEPTANCE, signoffDelta: 0 });
    }
    const resolved = resolveInternal22Host(host);
    const { report, sourceKind } =
      assembleInternal22Host(resolved.host);
    const next = {};
    for (const item of report.items) {
      if (!item.supplied || item.verdict === 'conflict')
        continue;
      try {
        next[item.id] =
          cloneFrozen(report.supplyById[item.id]);
      } catch { /* 克隆失败不留记录，组装裁决如实保留 */ }
    }
    internal22Recorded = next;
    internal22RecordedKind = sourceKind;
    return Object.freeze({
      ok: true, hostSource: resolved.source, sourceKind,
      recordedIds: Object.freeze(Object.keys(next).sort()),
      byVerdict: Object.freeze({ ...report.byVerdict }),
      candidateCompleteIds: Object.freeze(
        report.candidateCompleteIds),
      lastStep: Object.freeze(report.lastStep.map((i) =>
        Object.freeze({ ...i }))),
      externalBlockedIds: Object.freeze(
        report.externalBlockedIds),
      conflictIds: Object.freeze(report.conflictIds),
      line: report.line,
      countsAsReal: false, formallyAcceptedNew: 0,
      acceptance: LIVE_ENTRY_ACCEPTANCE, signoffDelta: 0,
    });
  }

  // internal22 已供给视图（116 审计合并用）：只含 edit
  // 会话已记录条目与口径标注，不含未记录宿主直供值；
  // 未供给空供如实，审计侧不混拼冒充同源。
  function internal22Supply() {
    return Object.freeze({
      supplyById: Object.freeze({ ...internal22Recorded }),
      suppliedIds: Object.freeze(
        Object.keys(internal22Recorded).sort()),
      sourceKind: internal22RecordedKind,
      countsAsReal: false, formallyAcceptedNew: 0,
      acceptance: LIVE_ENTRY_ACCEPTANCE, signoffDelta: 0,
    });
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
    // 纯路由表不注入身份。单项载荷若声明了异于宿主的身份，禁止派发。
    if (isPlainObject(payload) && !isRouteTablePayload(payload)) {
      const role = sessionRoleOf();
      if (['role','sessionRole'].some(k => Object.hasOwn(payload,k) && payload[k] !== role))
        return Object.freeze({ ok:false, state:'rejected', countingVerdict:'rejected',
          id:truth.id, canonicalId:truth.canonicalId, owner:null, truth, payloadSource:resolved,
          error:resolved.sourceLabel+' · 身份声明与所有者会话不一致，已拒绝。',
          supplementary:Object.freeze([]), acceptance:LIVE_ENTRY_ACCEPTANCE, signoffDelta:0 });
      payload = { ...payload, role };
    }
    let ctx = {};
    try { ctx = getCtx?.() ?? {}; } catch { ctx = {}; }
    const opts = { now: ctx.now, tradeDay: ctx.tradeDay,
      roster: ctx.roster };
    // 身份锚点只认宿主ctx：规格提取器code/accountId缺失时
    // 以此补供并标注(host)，载荷/supply自报不一致标conflict；
    // ctx未给则不供，missing如实不猜身份。
    if (typeof ctx.code === 'string' && ctx.code.trim())
      opts.code = ctx.code.trim();
    if (typeof ctx.accountId === 'string' && ctx.accountId.trim())
      opts.accountId = ctx.accountId.trim();
    // backend10 真执行透传：单实例+可信身份只认宿主 provider/
    // 会话 role/ctx.accountId，载荷自报不采；supplySource 区分
    // 手动粘贴（hub 不 seed 防自证）与注入/已取真实回包。
    if (backend10Instance
        && P1B_BACKEND10_IDS.includes(truth.canonicalId)) {
      let bctx = null;
      try { bctx = getBackend10Ctx?.() ?? null; } catch { bctx = null; }
      if (!bctx || typeof bctx !== 'object' || Array.isArray(bctx)) {
        const role = sessionRoleOf();
        bctx = {
          ...(typeof ctx.accountId === 'string' && ctx.accountId.trim()
            ? { accountId: ctx.accountId, role } : {}),
          ...(role === 'edit'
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
      // C2b backend10宿主结构化供数透传（R11 request/R16
      // runId+outcomeRows/R23 claimed*/SYS50 modules）：只认
      // 宿主ctx.backend10Supply，载荷自报不采。
      const bs = ctx.backend10Supply;
      if (bs && typeof bs === 'object' && !Array.isArray(bs))
        for (const k of ['outcomeRows','modules','request','runId',
          'endpoint','claimedSampleId','claimedTotal',
          'claimedPassed','claimedAllPassed'])
          if (bs[k] !== undefined) opts[k] = bs[k];
    }
    // 326攻坚D组统一入口供数：隔离执行层（p3a本地后端/p1b82
    // 执行/p3bc21归档/p1a账本7）此前只有backend10能经mount
    // 供给，其余176隔离在统一入口恒贴标。宿主经executionSupply
    // （对象或(id)=>对象）供给单实例/归档，身份ctx只认会话
    // role+宿主ctx.accountId，供给自报身份一律覆盖不采。
    try {
      // 12再下一波：供给回调带载荷来源（sourceKind/stale），
      // 宿主据此只在 fetched 时供页面已取回包派生供数，
      // manual/injected 不与 fetched 供数混拼冒充同源。
      const supply = typeof executionSupply === 'function'
        ? executionSupply(truth.canonicalId,
            { sourceKind: resolved.sourceKind,
              stale: resolved.stale }) : executionSupply;
      if (isPlainObject(supply)) {
        // 12下一波：63规格提取器供数透传（wave19中央待办）——
        // poolDenominators（逐池分母真源+day+source）与
        // supplyById（无路由25+专用无路由条目逐条直供）此前
        // 被白名单丢弃，直调dispatchP1a partial、经统一入口
        // 恒missing denominator/sourceRoute。身份字段
        // code/accountId不在白名单：只认宿主ctx（见下），
        // supply自报身份不采，防串股/串账户。
        for (const k of ['backend', 'p1b82Execution', 'p1b82Req',
          'p1b82Trusted', 'p3bc21Archive', 'p1aLedger7',
          'idempotencyKey', 'revision',
          'poolDenominators', 'supplyById'])
          if (supply[k] !== undefined) opts[k] = supply[k];
        const role = sessionRoleOf();
        const hostCtx = {
          ...(typeof ctx.accountId === 'string' && ctx.accountId.trim()
            ? { accountId: ctx.accountId } : {}),
          role,
          ...(typeof ctx.tradeDay === 'string'
            ? { tradeDay: ctx.tradeDay } : {}),
        };
        opts.ctx = hostCtx;
        opts.p1b82Ctx = hostCtx;
        opts.role = role;
      }
    } catch { /* 供给异常不冒充已供给，owner如实贴标/拒绝 */ }
    // 08下一波：账本26 挂载实例供派发回读。executionSupply
    // 已供 p1aLedger7 时不覆盖（宿主显式供给优先）；只供只读
    // 门面，派发路径无落账写面。corrupt/poisoned 时门面回读
    // fail-closed，owner 如实降级不报 produced。
    const isLedger26Id = LEDGER26_IDS.includes(truth.canonicalId);
    if (isLedger26Id && ledger26Gated
        && opts.p1aLedger7 === undefined)
      opts.p1aLedger7 = ledger26Gated.c1.ledger7Read;
    // 08闭环机制：direct11 已落账直供回读——身份键供 ledger7
    // 回读定位（poolId/day/runId/strategyId），直供载荷供
    // supplyById 提取；宿主 executionSupply 已供同编号时不
    // 覆盖。回读仍隔离口径 countsAsReal=false，不升级签收。
    const direct11Recorded =
      ledger26Direct11Recorded[truth.canonicalId];
    if (direct11Recorded) {
      for (const k of ['day', 'poolId', 'runId', 'strategyId',
        'batchId', 'archiveId'])
        if (opts[k] === undefined
            && direct11Recorded[k] !== undefined)
          opts[k] = direct11Recorded[k];
      if (opts.code === undefined
          && typeof direct11Recorded.code === 'string')
        opts.code = direct11Recorded.code;
      if (!isPlainObject(opts.supplyById?.[truth.canonicalId])) {
        // 提取器吃聚合视图（计数/分母/排行由行派生），不吃
        // 直供原始行：经 c1 read* 回读 produced payload 供数，
        // 回读未 produced 时不供原始行冒充聚合。C26 mode=
        // read-archive/impactChecked 由档案指纹派生，采集/导入
        // 写授权仍外部（externalRemaining 不消除）。
        const c1 = ledger26Gated?.c1;
        const p = direct11Recorded;
        const read = (() => {
          try {
            switch (truth.canonicalId) {
              case 'EV09': return c1?.ledger7Read?.readEV09(p.poolId, p.day);
              case 'EV10': return c1?.ledger7Read?.readEV10(p.day);
              case 'R14': return c1?.ledger7Read?.readR14(p.runId);
              case 'R15': return c1?.ledger7Read?.readR15(p.strategyId);
              case 'R18': return c1?.ledger7Read?.readR18(p.day);
              case 'REVIEW09': return c1?.readReview09?.(p.batchId);
              case 'REVIEW11':
                return c1?.readReview11?.(p.strategyId, p.day);
              case 'REVIEW13': return c1?.readReview13?.(p.archiveId);
              case 'R20': return c1?.readR20?.();
              case 'REVIEW12':
                return c1?.readReview12?.(p.day, p.planDay);
              case 'C26': return c1?.readC26?.(p.code);
              default: return null;
            }
          } catch { return null; }
        })();
        if (read?.state === 'produced' && isPlainObject(read.payload))
          opts.supplyById = { ...(isPlainObject(opts.supplyById)
            ? opts.supplyById : {}),
            [truth.canonicalId]: read.payload };
      }
    }
    // 116攻坚：internal22 已供给回读——edit 会话供给记录
    // 的组装载荷供 supplyById 提取（派生字段已标注），
    // 身份键供定位；宿主 executionSupply 已供同编号时不
    // 覆盖。回读口径随记录 sourceKind，候选完整仍待中央
    // 销账，不升级签收。
    const internal22RecordedOne =
      internal22Recorded[truth.canonicalId];
    if (internal22RecordedOne) {
      for (const k of ['day', 'batchId', 'strategyId',
        'poolId', 'runId', 'archiveId'])
        if (opts[k] === undefined
            && internal22RecordedOne[k] !== undefined)
          opts[k] = internal22RecordedOne[k];
      if (opts.code === undefined
          && typeof internal22RecordedOne.code === 'string')
        opts.code = internal22RecordedOne.code;
      if (!isPlainObject(opts.supplyById?.[truth.canonicalId]))
        opts.supplyById = { ...(isPlainObject(opts.supplyById)
          ? opts.supplyById : {}),
          [truth.canonicalId]: internal22RecordedOne };
    }
    // 05闭环：权限组（B2 51+C4 7）宿主会话供给——role 只认
    // 服务端 sessionRole，authenticated 只认宿主
    // getSessionAuthenticated 严格 true 或 ctx.authenticated
    // 严格 true，不由 role 推断、不收载荷自报；缺失时组装层
    // 如实 missing 列 session.authenticated（外部最后一步）。
    {
      const role = sessionRoleOf();
      let authenticated;
      try {
        authenticated = getSessionAuthenticated?.() === true
          || ctx.authenticated === true ? true : undefined;
      } catch { authenticated = undefined; }
      opts.p2bSession = { role,
        ...(authenticated === true ? { authenticated: true } : {}) };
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
    // 326攻坚D组：206遮蔽键全双跑（此前仅144 dualRunRecommended
    // 补跑，62影子判定从不运行、owner通过掩盖影子拒绝不可见）。
    // 影子仍counts=false不重复计数；明确拒绝取严降counting。
    if (truth.shadowed.length) {
      for (const shadow of truth.shadowed) {
        // 只补跑真源标记者：423 基础语义 / batch72 wire07 复核；
        // integrated 为 owner 时影子不含 integrated 本身。
        if (shadow !== 'dispatch423' && shadow !== 'batch72') continue;
        try {
          // 01闭环:影子补充证据须与 owner 同供数——supplyById
          // 直供视图此前只喂 owner,影子恒 missing 降级
          // (EV14/EV08 生产者已供仍 live.ok=false)。同载荷
          // 双跑取严不变,不放宽 SUPPLEMENTARY_REJECT。
          const supply = isPlainObject(
            opts.supplyById?.[truth.canonicalId])
            ? opts.supplyById[truth.canonicalId] : null;
          const shadowPayload = supply
            ? { ...(isPlainObject(payload) ? payload : {}),
                ...supply } : payload;
          const result = shadow === 'dispatch423'
            ? dispatch423(truth.canonicalId, shadowPayload)
            : dispatchBatch72(truth.canonicalId, shadowPayload,
                supply && opts.ev08 === undefined
                  ? { ...opts, ev08: supply } : opts);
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
    // 取严：影子明确拒绝（rejected/invalid/conflict/error，
    // missing只表影子缺供数不误杀owner）且owner为通过/贴标态
    // 时counting降rejected；owner已missing/rejected保留原判。
    const SHADOW_HARD_REJECT = new Set(
      ['rejected', 'invalid', 'conflict', 'error',
        'identity_mismatch']);
    const shadowHardRejected = supplementary.some(
      (s) => SHADOW_HARD_REJECT.has(s.state));
    const countingVerdictFinal = shadowHardRejected
      && !['missing', 'rejected', 'invalid', 'unknown',
        'incomplete-denominator'].includes(countingVerdict)
      ? 'rejected' : countingVerdict;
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
      truth, ownerResult, ownerVerdict,
      countingVerdict: countingVerdictFinal,
      envelopeRejected: resolved.envelopeRejected,
      envelopeRejectedRoutes: resolved.envelopeRejectedRoutes,
      envelopeRejection: resolved.envelopeRejection,
      supplementary: Object.freeze(supplementary),
      supplementaryRejected,
      // 展示态：owner 计数判定为准；补充拒绝、拒绝信封或注入
      // stale 时降级标注，不掩盖、不升级。
      displayState: singleEnvelopeRejected
        ? `${countingVerdictFinal}（判定真源拒绝信封，owner 原判定 ${ownerVerdict} 不计通过）`
        : resolved.envelopeRejectedRoutes.length
          ? `${countingVerdictFinal}（拒绝信封路由 ${resolved.envelopeRejectedRoutes.join('、')}，降级不报正常）`
          : supplementaryRejected
            ? `${countingVerdictFinal}（补充证据未通过，降级不计通过）`
            : resolved.stale
              ? `${countingVerdictFinal}（注入回包 stale 降级）`
              : resolved.sourceKind === 'injected'
                ? `${countingVerdictFinal}（外部来源待核，仅显示离线判定）`
                : countingVerdictFinal,
      payloadSource: resolved,
      ...(isLedger26Id ? { ledger26: ledger26Summary() } : {}),
      acceptance: LIVE_ENTRY_ACCEPTANCE, signoffDelta: 0,
    });
  }

  // 02下一波：summarizeHubShapes 正式链汇总消费。此前该汇总层
  // 生产零消费，40卡/326 汇总靠各页手写计数，空清单 every()
  // 真空全绿/自报 green 无复核。定版：批量汇总只走
  // summarizeHubShapes 逐行复核（自报 verdict/green 不可信、
  // 缺项/重复/多余/expectedIds 非法均不全绿），本层只做
  // dispatchLive 降级因素（注入未核/stale/影子拒绝/拒绝信封/
  // counting 拒绝）向汇总行的取严传递，永不升级、不自报全绿；
  // allGreen 仅离线判定全过，不等于转完整/正式签收。
  const SUMMARY_RANK = { ok: 0, partial: 1, undecided: 2, rejected: 3 };
  const downgradeSummaryRow = (row, verdict, issue) => {
    if (SUMMARY_RANK[verdict] <= SUMMARY_RANK[row.verdict]) return row;
    return { ...row, verdict, state: verdict, ok: false, green: false,
      shapeIssues: [...(Array.isArray(row.shapeIssues)
        ? row.shapeIssues : []), issue],
      reasons: [...(Array.isArray(row.reasons) ? row.reasons : []),
        `正式链汇总降级：${issue}`] };
  };
  const wrapSummary = (summary, extra = {}) => Object.freeze({
    ...summary, hubSummary: summary,
    ok: summary.allGreen === true,
    acceptance: LIVE_ENTRY_ACCEPTANCE, signoffDelta: 0,
    note: '汇总只认 summarizeHubShapes 逐行复核，不自报全绿；'
      + 'allGreen 仅离线判定全过，不等于转完整/正式签收',
    ...extra,
  });

  // 326 等批量编号汇总：ids 由台账调用方供给（代码内无 326
  // canonical 名册，不手抄冒充），expectedTotal 给定时条数
  // 不符（如拿子集冒充 326）强制未判定不全绿。逐编号经
  // dispatchLive 唯一真源派发，汇总行取 shape 并叠加正式链
  // 降级：counting 明确拒绝→rejected，拒绝信封路由→至少
  // undecided，live.ok 非 true 时 shape 绿降 undecided
  // （注入未核/stale/影子拒绝不被 shape 绿掩盖）。
  function dispatchLiveSummary(ids, opts = {}) {
    const { expectedTotal, ...dispatchOpts } =
      isPlainObject(opts) ? opts : {};
    if (!Array.isArray(ids) || !ids.length || ids.length > 1000) {
      return wrapSummary(summarizeHubShapes([],
        { expectedIds: 'invalid' }),
        { results: Object.freeze([]),
          reason: '编号清单须为 1–1000 条数组，空/非法清单未判定不真空全绿' });
    }
    const results = ids.map((id) => dispatchLive(id, dispatchOpts));
    const rows = results.map((live, i) => {
      let row = live.shape ?? {
        id: typeof ids[i] === 'string' && ids[i].trim()
          ? ids[i].trim() : null,
        ok: false, green: false, state: 'undecided',
        verdict: 'undecided', wired: false, route: null,
        fieldRoute: null, level: null,
        acceptance: 'not-formally-accepted', signoffDelta: 0,
        missing: [], reasons: [live.reason ?? live.error
          ?? '未知编号/输入非法，未判定'],
        shapeIssues: ['unknown-or-invalid-id'], rawState: null,
        detail: null };
      if (['rejected', 'invalid', 'conflict', 'error',
          'identity_mismatch'].includes(live.countingVerdict))
        row = downgradeSummaryRow(row, 'rejected',
          `counting-${live.countingVerdict}`);
      else if (live.envelopeRejectedRoutes?.length)
        row = downgradeSummaryRow(row, 'undecided',
          'envelope-rejected-routes');
      if (live.ok !== true)
        row = downgradeSummaryRow(row, 'undecided',
          'live-entry-not-ok');
      return row;
    });
    const expectedIds = results.map((live, i) =>
      live.canonicalId ?? ids[i]);
    let summary = summarizeHubShapes(rows, { expectedIds });
    if (expectedTotal !== undefined
        && (!Number.isSafeInteger(expectedTotal) || expectedTotal < 1
          || ids.length !== expectedTotal)) {
      summary = { ...summary, verdict: 'undecided', allGreen: false,
        ok: false,
        reason: `${summary.reason}；条数 ${ids.length} 与期望总数 `
          + `${String(expectedTotal)} 不符，未判定不全绿` };
    }
    return wrapSummary(summary,
      { results: Object.freeze(results) });
  }

  // 40卡汇总：cardGapCentral 模型逐卡映射为汇总行后走
  // summarizeHubShapes，expectedIds 固定 C01–C40（缺卡/重复/
  // 多余均不全绿）。映射恒 ok:false + responseVerified:false，
  // 契约全覆盖且无缺失/无效/拒绝字段的卡最高 partial（只差
  // 真实回包），其余 undecided——调用方自报 gapVerdict/
  // responseVerifiedCards 不采信，真实回包逐卡未验前永不全绿。
  const CARD40_IDS = Object.freeze(Array.from({ length: 40 },
    (_, i) => `C${String(i + 1).padStart(2, '0')}`));
  function card40Summary(gap) {
    const perCard = Array.isArray(gap?.perCard) ? gap.perCard : [];
    const rows = perCard.map((c) => {
      const clean = c && typeof c === 'object' && !Array.isArray(c)
        ? c : {};
      const awaiting = clean.gapVerdict === 'contract-full-routes'
        && !(clean.missingFieldCount > 0)
        && !(clean.invalidFieldCount > 0)
        && !(clean.rejectedFieldCount > 0);
      return {
        id: typeof clean.cardId === 'string' ? clean.cardId : null,
        ok: false, wired: true,
        state: awaiting ? 'partial' : 'undecided',
        missing: [clean.gapVerdict, clean.evidenceVerdict]
          .filter((x) => typeof x === 'string' && x),
        responseVerified: false,
        evidenceCounts: {
          missing: clean.missingFieldCount ?? null,
          invalid: clean.invalidFieldCount ?? null,
          rejected: clean.rejectedFieldCount ?? null },
      };
    });
    return wrapSummary(
      summarizeHubShapes(rows, { expectedIds: [...CARD40_IDS] }),
      { cards: 40, responseVerifiedCards: 0,
        formallyAcceptedNew: 0 });
  }

  // 15再下一波：模拟回放正式入口调用面。只经 hub 唯一消费口
  // runPaperReplayIsolated;入参为调用方供给的隔离假设账+
  // 历史K,不读注入真实回包、不取会话 role/accountId、不落账,
  // 真实账户类声明由 hub 口拒绝。结果恒隔离标注,不冒充真实
  // 账户/成交回执/签收;页面 UI 区未接,不冒充已展示。
  function paperReplay(input = {}) {
    const r = runPaperReplayIsolated(input);
    return Object.freeze({ ...r,
      sourceKind: 'caller-supplied-isolated',
      sourceLabel: '隔离模拟回放（假设账，非真实账户，未落账）',
      acceptance: LIVE_ENTRY_ACCEPTANCE, signoffDelta: 0 });
  }
  function paperReplaySummary() {
    return Object.freeze({ ...PAPER_REPLAY_WIRING,
      acceptance: LIVE_ENTRY_ACCEPTANCE, signoffDelta: 0 });
  }

  // 14再下一波:飞书通知链挂载状态快照(只报计数/持久口径/
  // 通道状态,不回显队列条目内容)。
  function feishuNotifySummary() {
    if (!feishuNotifyInstance)
      return Object.freeze({ ...FEISHU_NOTIFY_WIRING,
        supplied: false,
        supplyMissing: Object.freeze([feishuNotifyError
          ?? 'feishuNotify 实例或 feishuNotifyStorage（mount 选项）']),
        acceptance: LIVE_ENTRY_ACCEPTANCE, signoffDelta: 0 });
    let status = null;
    try { status = feishuNotifyInstance.status() ?? null; }
    catch { status = null; }
    return Object.freeze({ ...FEISHU_NOTIFY_WIRING,
      supplied: true, hostOwned: feishuNotify !== undefined,
      status, writeGate: 'edit-session-only',
      acceptance: LIVE_ENTRY_ACCEPTANCE, signoffDelta: 0 });
  }

  // 飞书通知链供数面(入队/list 已过 edit 角色门;未供给返回
  // null,调用方如实未判定,不造内存队列冒充)。恒 not_sent。
  function feishuNotifySupply() { return feishuNotifyGated; }

  return Object.freeze({
    injectRealPayloads, clearRealPayloads, realPayloadSnapshot,
    resolvePayload, dispatchLive, dispatchLiveSummary, card40Summary,
    backend10Summary,
    ledger26Summary, ledger26Supply,
    ledger26Direct11Summary, supplyLedger26Direct11,
    internal22Summary, supplyInternal22, internal22Supply,
    paperReplay, paperReplaySummary,
    feishuNotifySummary, feishuNotifySupply,
    // 真源自洽供宿主挂载前核对（只读，不签收）。
    dispatchTruthSummary: summarizeDispatchTruth,
    verifyDispatchTruth,
  });
}
