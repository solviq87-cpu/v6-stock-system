// P2-B69 权限契约可自主项 fail-closed 接线层（2026-12-19，本地未推送）
// 背景：中等 61 + 复杂 8 = 69 条中，可离线判定的 51 条已由
// muse-p2b-permission-guard 的 p2bContract 逐条契约判定（合法最高
// partial），剩余 18（T 字母 3 + 预认证 7 + 复杂 8，含 RT095）
// fail-closed 阻断待主工程裁决/承接。本层不重复计完成、不扩白名单、
// 不放开 RT095、不把 T 等同 edit、不开预认证入口，只补探针实测的
// 判定层缺口（原反例见同名测试）：
//  (1) 身份声明变体绕过：executed:'true'/1/装箱、state:装箱
//      'executed'、authenticated:'false'/0 此前均 partial——声明
//      字段只认严格布尔口径，非严格形态一律拒绝；
//  (2) 载荷自报 now 可伪造：confirm 已过期但 now=0 仍 partial，
//      SYS11/REPORT09/RT077 未来时点在未带 now 时亦 partial——
//      时钟改由调用方代码 opts.now 注入（可信），缺省 Date.now()，
//      载荷 now 与可信时钟偏差过大拒绝，快照 now 一律覆写；
//  (3) 明文口令变体键 slip：passWord/new_password/pwd/pässword
//      及嵌套 cfg.password、requests[].password 此前 partial——
//      递归扫描口令类键名（Unicode 归一），拒绝且不回显原值；
//  (4) confirmNonce 可重放、nonce 与过期可单缺——须成对出现，
//      判定 partial 即记入单次使用账本（实例内），重放拒绝；
//      后端重放账本仍为权威，本层不冒充后端绑定；
//  (5) 继承属性 role、deviceId 空格填充凑长、SYS25 会话 trim 后
//      相同、FN062 嵌套 *Pct 超域——快照只取自有可枚举数据属性
//      （访问器/循环/过深拒绝），值域按 trim 后复核。
// 守卫 65 条同口径一并覆盖（身份变体缺口同在），但计数分开：
// 本批主范围 69，守卫 65 为同层回归覆盖，不新增签收。
import {
  p2bGuard, p2bContract, P2B_CLASSIFICATION, P2B_GUARD_IDS,
  P2B_CONTRACT_IDS, P2B_BLOCKED_IDS, P2B_CONTRACT_COUNTS,
  P2B51_TRUTH_SPECS, P2B51_TRUTH_SPEC_BY_ID,
  P2B_PREAUTH_IDS, P2B_PREAUTH_ACTIONS,
} from './muse-p2b-permission-guard.mjs';
import { unboxPolicyPrimitive, normalizeConfusableText }
  from './muse-wiring-state.mjs';

export const P2B69_IDS = Object.freeze(Object.keys(P2B_CLASSIFICATION)
  .filter(id => P2B_CLASSIFICATION[id] !== 'simple'));
export const P2B69_CONTRACT_IDS = P2B_CONTRACT_IDS;
export const P2B69_BLOCKED_IDS = P2B_BLOCKED_IDS;
export const P2B69_WIRING = Object.freeze({
  total: P2B69_IDS.length,                 // 69 = 中等61 + 复杂8
  contract: P2B_CONTRACT_IDS.length,       // 51 可自主契约判定
  blockedRemaining: P2B_BLOCKED_IDS.length, // 18 待裁决/承接
  blockedBreakdown: P2B_CONTRACT_COUNTS.blockedBreakdown,
  guardAlsoCovered: P2B_GUARD_IDS.length,  // 65 同层回归，不计本批
  acceptance: 'not-formally-accepted',
});
const PREAUTH = new Set(['FN068', 'FN069', 'FN070', 'FN071',
  'FN073', 'FN074', 'FN075']);
const CLOCK_SKEW_MS = 5 * 60 * 1000;
const MAX_DEPTH = 16;
const MAX_NODES = 5000;
const MAX_NONCE_LEDGER = 10000;

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const fin = v => typeof v === 'number' && Number.isFinite(v);
const out = (id, state, reason, computed = null) => ({
  ok: false, state, level: 'partial', id, reason, computed,
  wired: true, authoritative: true, acceptance: 'not-formally-accepted',
});
const rejected = (id, reason, computed = null) =>
  out(id, 'rejected', reason, computed);

// ---- 快照：只取自有可枚举数据属性，防继承/访问器/TOCTOU ----
class SnapshotError extends Error {}
function snapshot(value, seen, depth, budget) {
  if (--budget.n < 0) throw new SnapshotError('载荷节点过多');
  if (!value || typeof value !== 'object') return value;
  // 装箱原语原样保留：身份声明由 unbox 复核，role 等由下游严格拒绝。
  if (unboxPolicyPrimitive(value) !== value) return value;
  if (depth > MAX_DEPTH) throw new SnapshotError('载荷嵌套过深');
  if (seen.has(value)) throw new SnapshotError('载荷存在循环引用');
  // 稀疏大数组 length 本身即资源消耗，遍历前先限长。
  if (Array.isArray(value) && value.length > MAX_NODES)
    throw new SnapshotError('载荷数组过长');
  seen.add(value);
  try {
    const descriptors = Object.getOwnPropertyDescriptors(value);
    if (Array.isArray(value)) {
      const arr = new Array(value.length);
      for (let i = 0; i < value.length; i++) {
        const d = descriptors[String(i)];
        if (!d) continue;
        if (!('value' in d)) throw new SnapshotError('载荷含访问器属性');
        arr[i] = snapshot(d.value, seen, depth + 1, budget);
      }
      return arr;
    }
    const copy = {};
    for (const [k, d] of Object.entries(descriptors)) {
      if (!d.enumerable) continue;
      if (!('value' in d)) throw new SnapshotError('载荷含访问器属性');
      // defineProperty 防 __proto__ 键改写快照原型继承 role 等字段。
      Object.defineProperty(copy, k, {
        value: snapshot(d.value, seen, depth + 1, budget),
        enumerable: true, writable: true, configurable: true,
      });
    }
    return copy;
  } finally {
    seen.delete(value);
  }
}

// ---- 递归扫描：明文口令类键名（变体/嵌套同口径，不回显原值）----
const normKey = k => normalizeConfusableText(k).toLowerCase()
  .replace(/[^a-z0-9]/g, '');
function hasPasswordKey(value, depth = 0) {
  if (!value || typeof value !== 'object' || depth > MAX_DEPTH) return false;
  for (const [k, v] of Object.entries(value)) {
    const nk = normKey(k);
    if (nk.includes('password') || nk.includes('passwd') ||
        nk.includes('passphrase') || nk.includes('passcode') ||
        nk === 'pwd' || nk.endsWith('pwd') || nk.startsWith('pwd'))
      return true;
    if (hasPasswordKey(v, depth + 1)) return true;
  }
  return false;
}
// 嵌套 executed 声明同口径：任意层 executed 非严格 false 即拒绝
//（meta.executed 此前 partial）；authenticated 嵌套由判定真源另核。
function hasExecutedClaim(value, depth = 0) {
  if (!value || typeof value !== 'object' || depth > MAX_DEPTH) return false;
  for (const [k, v] of Object.entries(value)) {
    if (k === 'executed' && unboxPolicyPrimitive(v) !== false) return true;
    if (hasExecutedClaim(v, depth + 1)) return true;
  }
  return false;
}
// FN062 cfg 嵌套 *Pct 同口径值域。
function nestedPctErr(value, depth = 0) {
  if (!value || typeof value !== 'object' || depth > MAX_DEPTH) return false;
  for (const [k, v] of Object.entries(value)) {
    if (k.endsWith('Pct') && !(fin(v) && v >= 0 && v <= 100)) return true;
    if (nestedPctErr(v, depth + 1)) return true;
  }
  return false;
}

function parseExpiry(v) {
  if (fin(v)) return v;
  if (typeof v === 'string' && v.trim()) {
    const t = Date.parse(v);
    if (fin(t)) return t;
  }
  return NaN;
}

export function createP2b69Dispatcher() {
  // confirmNonce 单次使用账本（实例内）：判定 partial 即记录，
  // 不按过期清退（过期后换新过期时间重放同 nonce 仍拒绝）；
  // 账本满时 fail-closed 拒绝新 nonce，不淘汰旧记录冒充可用。
  const nonceLedger = new Set();

  function dispatch(id, payload, opts) {
    const normId = typeof id === 'string' ? id.trim().toUpperCase() : id;
    if (typeof normId !== 'string' ||
        !Object.hasOwn(P2B_CLASSIFICATION, normId))
      return { ...rejected(normId, '编号不在 P2-B69/守卫范围，未知编号 fail-closed'),
        route: 'p2b69-blocked' };
    const p2bClass = P2B_CLASSIFICATION[normId];
    const blocked = P2B_BLOCKED_IDS.includes(normId);
    const route = blocked ? 'p2b69-blocked'
      : P2B_GUARD_IDS.includes(normId) ? 'p2b69-guard' : 'p2b69-contract';
    const fail = (reason, computed = null) =>
      ({ ...rejected(normId, reason, computed), route, p2bClass });

    // RT095 V/E 冲突待主工程裁决：本层恒拒绝，不依赖下游口径。
    if (normId === 'RT095')
      return fail('RT095 期望 V 与 EDIT_ONLY 冲突待主工程裁决，不擅自放开，fail-closed',
        { pending: 'rt095-ruling' });

    if (opts !== undefined && !isObj(opts))
      return fail('opts 须为对象（可信时钟由调用方代码注入）');
    let trustedNow = Date.now();
    if (opts && opts.now !== undefined) {
      if (!fin(opts.now) || opts.now <= 0)
        return fail('opts.now 须为正数 epoch ms（可信时钟注入）');
      trustedNow = opts.now;
    }

    let snap;
    try {
      snap = isObj(payload)
        ? snapshot(payload, new WeakSet(), 0, { n: MAX_NODES }) : {};
    } catch (e) {
      return fail(e instanceof SnapshotError
        ? `${e.message}，权限契约不放行` : '载荷快照失败，权限契约不放行');
    }

    // (1) 身份声明严格布尔口径：变体形态不作通过证据。
    if (hasExecutedClaim(snap))
      return fail('自报 executed（含字符串/数值/装箱/嵌套变体）不作权限通过证据，后端未验');
    if ('state' in snap) {
      const st = unboxPolicyPrimitive(snap.state);
      if (typeof st === 'string' && st.length > 256)
        return fail('state 声明过长，fail-closed 不放行');
      if (typeof st === 'string' &&
          normalizeConfusableText(st).trim().toLowerCase() === 'executed')
        return fail('自报 state=executed（含装箱/全角变体）不作权限通过证据，后端未验');
    }
    if ('authenticated' in snap) {
      const auth = unboxPolicyPrimitive(snap.authenticated);
      const okAuth = PREAUTH.has(normId)
        ? (auth === true || Object.is(auth, false)) : auth === true;
      if (!okAuth)
        return fail('authenticated 须严格布尔 true（字符串/数值/装箱变体不认），未认证不判通过');
    }

    // (3) 明文口令类字段（含变体键名/嵌套）不得入参。
    if (hasPasswordKey(snap))
      return fail('明文口令类字段不得入参/回显（变体键名与嵌套同口径），只收 purpose+ticket 绑定');

    // (2) 可信时钟：载荷 now 只作偏差核对，快照覆写为可信时钟，
    // 下游未来时点/过期确认判定不再受载荷自报时钟左右。
    if ('now' in snap) {
      if (!fin(snap.now))
        return fail('载荷 now 须为 epoch ms 数值，垃圾时钟不放行');
      if (Math.abs(snap.now - trustedNow) > CLOCK_SKEW_MS)
        return fail('载荷 now 与可信时钟偏差过大（自报时钟不作判定依据，历史回放须由调用方 opts.now 注入）');
    }
    snap.now = trustedNow;

    // (4) confirm nonce/过期成对 + 单次使用。
    const hasNonce = 'confirmNonce' in snap;
    const hasExpiry = 'confirmExpiresAt' in snap;
    if (hasNonce !== hasExpiry)
      return fail('confirmNonce 与 confirmExpiresAt 须成对出现（防重放标识与过期绑定缺一不可）');
    let nonceKey = null;
    if (hasNonce) {
      if (typeof snap.confirmNonce !== 'string' || !snap.confirmNonce.trim())
        return fail('confirmNonce 须非空字符串（防重放标识）');
      const exp = parseExpiry(snap.confirmExpiresAt);
      if (!fin(exp)) return fail('confirmExpiresAt 须合法时点');
      if (exp <= trustedNow)
        return fail('confirm 已过期（按可信时钟判定），拒绝');
      nonceKey = `${normId}\0${snap.confirmNonce}`;
      if (nonceLedger.has(nonceKey))
        return fail('confirmNonce 已使用（重放拒绝；后端重放账本仍为权威）');
      if (nonceLedger.size >= MAX_NONCE_LEDGER)
        return fail('confirmNonce 账本已满，fail-closed 不淘汰旧记录');
    }

    // (5) 值域 trim 复核。
    if ('deviceId' in snap) {
      const d = snap.deviceId;
      if (typeof d !== 'string' || d !== d.trim() || d.trim().length < 8)
        return fail('deviceId 须完整字符串（禁短前缀/空格填充凑长）');
    }
    if (typeof snap.editSession === 'string' &&
        typeof snap.viewSession === 'string' &&
        snap.editSession.trim() === snap.viewSession.trim())
      return fail('edit/view 会话 trim 后相同，角色隔离未证');
    if (normId === 'FN062' && isObj(snap.cfg) && nestedPctErr(snap.cfg))
      return fail('cfg 嵌套 *Pct 须在 0–100（嵌套层同口径）');

    let r;
    try {
      r = P2B_GUARD_IDS.includes(normId)
        ? p2bGuard(normId, snap) : p2bContract(normId, snap);
    } catch {
      return fail('契约判定异常，fail-closed 不放行');
    }
    // 下游结果形状复核：ok 恒 false、state 只认三态、阻断项不得
    // partial——下游口径若变化，本层不跟着放宽。
    if (!isObj(r) || !Object.is(r.ok, false) ||
        !['partial', 'rejected', 'missing'].includes(r.state) ||
        (blocked && r.state === 'partial'))
      return fail('契约判定结果形状异常，fail-closed 不放行');
    if (nonceKey && r.state === 'partial') nonceLedger.add(nonceKey);
    return { ...r, ok: false, wired: true, route, p2bClass,
      authoritative: true, clock: 'trusted',
      acceptance: 'not-formally-accepted' };
  }

  return Object.freeze({
    dispatch,
    nonceLedgerSize: () => nonceLedger.size,
  });
}

// 缺省单例派发（同进程账本共享）；多租户/测试隔离用工厂实例。
const defaultDispatcher = createP2b69Dispatcher();
export function dispatchP2b69(id, payload, opts) {
  return defaultDispatcher.dispatch(id, payload, opts);
}

// ---- 入口载荷适配：51 已接 + 7 内部预认证（中央集成路4，2026-12-19）----
// 核查结论（wave20-05 G1/G2 复跑仍在）：入口默认路径把 /api/ 路由表
// 整表喂逐条契约恒 missing；手动逐条载荷的 authenticated/sessionRole
// 靠自报、缺失亦 partial。本层补唯一入口组装口径，供中央在共享
// candidate/hub 接一处调用（本批不改共享文件）：
//  (1) route/method/action 只取真源表（P2B51_TRUTH_SPECS /
//      P2B_PREAUTH_ACTIONS），不收载荷自填，串项键剥离并登记；
//  (2) 身份三字段（role/sessionRole/authenticated）只认宿主会话
//      入参 session，覆盖/剥离载荷自报；宿主会话缺失、未认证、
//      角色未知/矛盾一律不组装（missing/rejected），不 partial；
//  (3) /api/ 路由表载荷识别后不整表透传，只登记 strippedKeys，
//      业务字段缺失如实 missing，不拿回包表冒充逐条入参；
//  (4) 证据类 6 条（SYS11/25/26/27、REPORT09、STATE07）的
//      role/route/method 是证据字段而非宿主身份，不注入不覆盖；
//  (5) 预认证 7 条只组装后端窄入口形状（authenticated:false、
//      不注入 role），前端派发仍 fail-closed 阻断，后端承接归
//      muse-server-preauth；RT095/T 字母/A 类不组装、不放开。
// 组装 ready 最高仍 partial（后端权限/真实回包未验），不计签收。
const ENTRY_BUSINESS_FIELDS = {
  RT077: ['code', 'source', 'observedAt'],
  RT103: ['channelId', 'channelKind', 'confirm', 'idempotencyKey'],
  C14: ['steps'],
  C34: ['path'],
  C35: ['requests'],
  FN051: ['path'],
  FN052: ['confirm'],
  FN054: ['confirm'],
  FN056: ['req', 'decision', 'confirm'],
  FN057: ['deviceId', 'confirm'],
  FN058: ['targetRole'],
  FN059: ['purpose', 'ticket'],
  FN060: ['purpose', 'targetRole', 'ticket'],
  FN061: ['masked'],
  FN062: ['revision', 'cfg'],
  FN064: ['path', 'hash'],
  SYS11: ['backgroundRunning', 'lastScanAt'],
  SYS25: ['editSession', 'viewSession'],
  SYS26: ['deviceA', 'deviceB', 'decision'],
  SYS27: ['deviceId', 'actorRole'],
  REPORT09: ['checks'],
  STATE07: ['injectedState', 'role', 'route', 'method', 'denied',
    'leakedFields', 'trace'],
  FN068: ['purpose'],
  FN069: ['purpose', 'deviceId'],
  FN070: ['purpose', 'confirm'],
  FN071: ['purpose'],
  FN073: ['purpose', 'masked'],
  FN074: ['purpose', 'ticket'],
  FN075: ['purpose', 'ticket'],
};
export const P2B_ENTRY_SPECS = Object.freeze([
  ...P2B51_TRUTH_SPECS.map(s => Object.freeze({
    id: s.id, group: 'contract51', kind: s.kind,
    identity: s.kind === 'evidence' ? 'evidence' : 'host-session',
    route: s.pairs[0]?.route ?? null,
    methods: Object.freeze(s.pairs.map(p => p.method)),
    action: s.action ?? null,
    businessFields: Object.freeze([...(ENTRY_BUSINESS_FIELDS[s.id] ?? [])]),
    stepUpRequired: s.stepUpRequired, stepUpPurpose: s.stepUpPurpose,
  })),
  ...P2B_PREAUTH_IDS.map(id => Object.freeze({
    id, group: 'preauth7', kind: 'preauth', identity: 'preauth',
    route: P2B_PREAUTH_ACTIONS[id].route,
    methods: Object.freeze([P2B_PREAUTH_ACTIONS[id].method]),
    action: P2B_PREAUTH_ACTIONS[id].action,
    businessFields: Object.freeze([...ENTRY_BUSINESS_FIELDS[id]]),
    stepUpRequired: false, stepUpPurpose: null,
  })),
]);
export const P2B_ENTRY_SPEC_BY_ID = Object.freeze(
  Object.fromEntries(P2B_ENTRY_SPECS.map(s => [s.id, s])));
export const P2B_ENTRY_COUNTS = Object.freeze({
  contract51: P2B51_TRUTH_SPECS.length,
  preauth7: P2B_PREAUTH_IDS.length,
  total: P2B_ENTRY_SPECS.length,
  hostSession: P2B_ENTRY_SPECS.filter(s => s.identity === 'host-session').length,
  evidence: P2B_ENTRY_SPECS.filter(s => s.identity === 'evidence').length,
  acceptance: 'not-formally-accepted',
});
const ENTRY_STRIP_KEYS = new Set(['role', 'sessionRole', 'authenticated',
  'executed', 'state', 'route', 'method', 'action', 'now']);

/**
 * 组装逐条入口载荷。session 为宿主服务端会话（{role,authenticated,
 * sessionRole?}），fields 为业务字段（可为 /api/ 路由表，此时整表
 * 不透传）。返回 assembled/state/payload/missingFields/strippedKeys；
 * state=ready 才可派发，missing/rejected 不得冒充已判定。
 */
export function buildP2bEntryPayload(id, { session, fields, method } = {}) {
  const normId = typeof id === 'string' ? id.trim().toUpperCase() : id;
  const base = { assembled: false, id: normId ?? null, payload: null,
    missingFields: [], strippedKeys: [],
    acceptance: 'not-formally-accepted' };
  if (normId === 'RT095')
    return { ...base, state: 'rejected',
      reason: 'RT095 期望 V 与 EDIT_ONLY 冲突待主工程裁决，入口不组装不放开',
      pending: 'rt095-ruling' };
  const spec = typeof normId === 'string'
    ? P2B_ENTRY_SPEC_BY_ID[normId] : undefined;
  if (!spec)
    return { ...base, state: 'rejected',
      reason: '编号不在 51 已接+7 内部入口表内（T 字母/A 类/未知不组装）',
      pending: P2B_BLOCKED_IDS.includes(normId) ? 'blocked' : 'unknown-id' };
  // fields 单次快照：只取自有可枚举数据属性，访问器拒绝不触发。
  let snap = {};
  if (fields !== undefined) {
    if (!isObj(fields))
      return { ...base, state: 'rejected', reason: 'fields 须为普通对象' };
    try {
      for (const [k, d] of Object.entries(
        Object.getOwnPropertyDescriptors(fields))) {
        if (!d.enumerable) continue;
        if (!('value' in d))
          return { ...base, state: 'rejected',
            reason: 'fields 含访问器属性，拒绝（不触发 getter）' };
        Object.defineProperty(snap, k, { value: d.value,
          enumerable: true, writable: true, configurable: true });
      }
    } catch {
      return { ...base, state: 'rejected', reason: 'fields 快照失败' };
    }
  }
  const strippedKeys = [];
  const payload = {};
  for (const [k, v] of Object.entries(snap)) {
    if (k.startsWith('/api/')) { strippedKeys.push(k); continue; }
    if (spec.identity !== 'evidence' && ENTRY_STRIP_KEYS.has(k)) {
      strippedKeys.push(k); continue;
    }
    if (spec.identity === 'evidence' &&
        ['executed', 'authenticated', 'sessionRole', 'now'].includes(k)) {
      strippedKeys.push(k); continue;
    }
    payload[k] = v;
  }
  if (spec.route) payload.route = spec.route;
  if (spec.methods.length) {
    const m = method === undefined ? spec.methods[0] : method;
    if (!spec.methods.includes(m))
      return { ...base, state: 'rejected', strippedKeys,
        reason: `method ${String(m)} 不在本条真源 ${spec.methods.join('/')}` };
    payload.method = m;
  } else if (method !== undefined) {
    return { ...base, state: 'rejected', strippedKeys,
      reason: '本条无路由 method 入参，不接受自填 method' };
  }
  if (spec.action) payload.action = spec.action;
  let identitySource = spec.identity;
  if (spec.identity === 'host-session') {
    const s = isObj(session) ? session : {};
    if (s.role === undefined || s.authenticated === undefined)
      return { ...base, state: 'missing', strippedKeys,
        missingFields: ['session.role', 'session.authenticated']
          .filter((_, i) => [s.role, s.authenticated][i] === undefined),
        reason: '宿主会话身份缺失，入口不以载荷自报身份组装' };
    if (!Object.is(s.authenticated, true) ||
        !['edit', 'view'].includes(s.role) ||
        (s.sessionRole !== undefined && s.sessionRole !== s.role))
      return { ...base, state: 'rejected', strippedKeys,
        reason: '宿主会话未认证/角色未知/会话角色矛盾，fail-closed 不组装' };
    payload.role = s.role;
    payload.sessionRole = s.role;
    payload.authenticated = true;
    identitySource = 'host-session';
  } else if (spec.identity === 'preauth') {
    payload.authenticated = false;
    identitySource = 'preauth-none';
  }
  const missingFields = spec.businessFields
    .filter(k => payload[k] === undefined);
  return { assembled: true, id: normId,
    state: missingFields.length ? 'missing' : 'ready',
    payload, missingFields, strippedKeys, identitySource,
    group: spec.group, kind: spec.kind,
    reason: missingFields.length
      ? `业务字段缺失：${missingFields.join('、')}（不以路由表/自报字段冒充）`
      : '入口载荷已按真源+宿主会话组装；后端权限未验，最高 partial',
    acceptance: 'not-formally-accepted' };
}

/**
 * 入口派发：先组装（身份/路由真源），ready 才经 dispatchP2b69 判定；
 * 预认证 7 组装后仍被前端阻断（后端承接另走 server-preauth）。
 * opts.now 为可信时钟（同 dispatchP2b69 口径），opts.method 选真源方法。
 */
export function dispatchP2bEntry(id, entry = {}, opts = {}) {
  const built = buildP2bEntryPayload(id, {
    session: entry?.session, fields: entry?.fields,
    method: opts?.method,
  });
  if (!built.assembled || built.state !== 'ready')
    return { ok: false, state: built.state, level: 'partial',
      id: built.id, reason: built.reason, wired: true,
      route: 'p2b-entry', entry: built,
      acceptance: 'not-formally-accepted' };
  const r = dispatchP2b69(built.id, built.payload,
    opts?.now === undefined ? undefined : { now: opts.now });
  return { ...r, entry: { assembled: true, state: built.state,
    identitySource: built.identitySource, strippedKeys: built.strippedKeys,
    group: built.group, kind: built.kind } };
}
