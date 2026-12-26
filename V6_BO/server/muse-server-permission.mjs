// P2-B51 后端权限真值契约 / 白名单定版接口 / step-up 账本隔离实现
// （候选，未接生产；主工程注入真实会话与定版白名单后集成）。
//
// 口径（fail-closed，不放 RT095）：
// 1. 真值上限来自 P2B51_TRUTH_SPECS（51 条逐条路由/方法/字母/
//    角色上限/step-up 必需）。后端白名单是主工程定版注入的表，
//    本模块只校验与执行：只能收窄（roles 子集、roles:[] 定版
//    拒绝、stepUp 只能升级），不能扩权——E 期望给 view、未知
//    角色、错路由/方法、step-up 降级、未知键/访问器条目，任一
//    出现整表无效，构造期抛错，不带病上线。
// 2. 阻断 18（T 字母 3 + 预认证 7 + 复杂 8）不在 51 真值表内：
//    定版表出现这些编号（含 RT095）整表无效；authorize 对
//    RT095 恒拒绝（pending rt095-ruling），不依赖表内容。
// 3. 未注入白名单 -> 501 whitelist-not-finalized 恒拒绝；注入
//    不完整表默认构造期抛错（requireComplete），显式
//    requireComplete:false 时未覆盖条目拒绝且 finalized:false
//    如实标注，不冒充定版。whitelistTemplate() 给出全拒绝骨架
//    （63 条 roles:[]），主工程逐条填 roles 才放行，本模块不
//    自动生成放行表、不扩前端白名单（permissionFor 不变）。
// 4. 身份只认 createServerAuth.authenticate（Bearer 验签+服务端
//    会话角色真源）；x-role/body.role/自报 session 对象不参与。
//    前端白名单未收的路由（如 POST /api/config）后端表定版后
//    可由本层放行——这正是后端真值与前端预览守卫的分工。
// 5. step-up 账本：票据随机 32 字节，账本只存 SHA-256 哈希+
//    绑定（sub/sid/用途/编号/路由/方法）+过期+消费时刻，记录
//    带 HMAC MAC；单次消费、重放/过期/跨主体/跨会话/跨用途/
//    跨路由恒拒绝且不烧票（绑定不符不消费，合法持有者仍可用）。
//    注入持久化 store 必须同时注入固定 recordSecret（跨进程/
//    重启互验），否则构造期抛错；缺省内存账本仅单进程隔离，
//    重启后旧票据查无记录恒拒绝（fail-closed，不复活）。
//    issueStepUp 是可信服务端调用：主工程须在 OTP/确认校验
//    通过后才调用，本模块不验 OTP、不冒充已验。
// 6. 结果 acceptance 恒 not-formally-accepted：隔离实现通过不
//    等于生产权限生效/签收，真实身份真源与写闭环另行验收。
// 7. 品牌校验（326 wave03）：身份真源/白名单真值/step-up 账本/
//    权限门面只认对应构造器产物（WeakSet 品牌），鸭子类型伪造
//    对象（authenticate 自报 edit、lookup 恒放行 view、consume
//    恒 ok）构造期拒绝；承接报告对未品牌门面不采信 describe
//    自报。跨模块副本构造的对象亦拒绝（fail-closed），集成须
//    同模块实例。

import { createHash, createHmac, randomBytes, timingSafeEqual }
  from 'node:crypto';
import {
  P2B51_TRUTH_SPECS, P2B51_TRUTH_SPEC_BY_ID, P2B_BLOCKED_IDS,
} from '../public/nova/muse-p2b-permission-guard.mjs';
import { isServerAuthInstance } from './muse-server-auth.mjs';
import { isPreauthGateInstance } from './muse-server-preauth.mjs';

export const BACKEND_PERMISSION_IDS = Object.freeze(
  P2B51_TRUTH_SPECS.map(s => s.id));
export const BACKEND_PERMISSION_SPECS = P2B51_TRUTH_SPECS;
const ACCEPTANCE = 'not-formally-accepted';
const ENTRY_KEYS = new Set(['id', 'route', 'method', 'roles', 'stepUp']);
const ROLE_ORDER = ['edit'];
const TRUTH_BRAND = new WeakSet();
const LEDGER_BRAND = new WeakSet();
const GATE_BRAND = new WeakSet();
/** 07后台权限：承接入口只认本模块构造的权限门面，鸭子类型伪造拒绝。 */
export function isBackendPermissionInstance(value) {
  return !!value && (typeof value === 'object' || typeof value === 'function') && GATE_BRAND.has(value);
}

const entryKey = (id, route, method) =>
  `${id}|${route ?? ''}|${method ?? ''}`;
// 期望条目全集：路由条目逐 (route,method) 一条，非路由条目一条。
const EXPECTED = [];
for (const spec of P2B51_TRUTH_SPECS) {
  if (spec.pairs.length)
    for (const pair of spec.pairs)
      EXPECTED.push({ spec, pair, route: pair.route, method: pair.method,
        maxRoles: pair.maxRoles, key: entryKey(spec.id, pair.route, pair.method) });
  else
    EXPECTED.push({ spec, pair: null, route: null, method: null,
      maxRoles: spec.maxRoles, key: entryKey(spec.id, null, null) });
}
const EXPECTED_BY_KEY = new Map(EXPECTED.map(e => [e.key, e]));
export const P2B51_EXPECTED_ENTRY_COUNT = EXPECTED.length; // 63

/** 全拒绝定版骨架：63 条 roles:[]，主工程逐条填 roles 才放行。 */
export function whitelistTemplate() {
  return EXPECTED.map(e => ({
    id: e.spec.id, route: e.route, method: e.method, roles: [],
    stepUp: e.spec.stepUpRequired,
  }));
}

// 条目快照：只取自有可枚举数据属性，访问器/继承字段拒绝，
// 构造后篡改原表不影响已定版真值。
function snapshotEntry(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry))
    return null;
  let descriptors;
  try { descriptors = Object.getOwnPropertyDescriptors(entry); }
  catch { return null; }
  const copy = {};
  for (const [k, d] of Object.entries(descriptors)) {
    if (!d.enumerable) continue;
    if (!('value' in d)) return null;
    copy[k] = d.value;
  }
  return copy;
}

/** 校验定版表（不抛错版）：valid/complete/missing/errors/fingerprint。 */
export function validateWhitelistEntries(entries) {
  const errors = [];
  const err = (code, e = {}) => errors.push({ code, ...e });
  if (!Array.isArray(entries)) {
    return { valid: false, complete: false, entryCount: 0,
      expectedCount: EXPECTED.length, missing: EXPECTED.map(e => e.key),
      errors: [{ code: 'entries-not-array' }], fingerprint: null };
  }
  if (entries.length > EXPECTED.length)
    err('too-many-entries', { entryCount: entries.length });
  const seen = new Map();
  for (const raw of entries) {
    const e = snapshotEntry(raw);
    if (!e) { err('entry-not-plain-object'); continue; }
    for (const k of Object.keys(e))
      if (!ENTRY_KEYS.has(k)) err('unknown-entry-key', { id: e.id, key: k });
    if (typeof e.id !== 'string' || !e.id) { err('entry-id-invalid'); continue; }
    if (e.id === 'RT095') { err('rt095-pending-ruling', { id: e.id }); continue; }
    if (P2B_BLOCKED_IDS.includes(e.id)) {
      err('blocked-id', { id: e.id }); continue;
    }
    if (!Object.hasOwn(P2B51_TRUTH_SPEC_BY_ID, e.id)) {
      err('unknown-id', { id: e.id }); continue;
    }
    const key = entryKey(e.id,
      typeof e.route === 'string' ? e.route : null,
      typeof e.method === 'string' ? e.method : null);
    const expected = EXPECTED_BY_KEY.get(key);
    if (!expected || e.route !== expected.route ||
        e.method !== expected.method) {
      err('route-method-mismatch', { id: e.id, route: e.route ?? null,
        method: e.method ?? null });
      continue;
    }
    if (seen.has(key)) { err('duplicate-entry', { id: e.id, key }); continue; }
    // roles 单次快照后全部判定只用副本，防数组 getter 翻转
    // 在扩权校验后换入 view/admin。
    let roles = null;
    try {
      if (Array.isArray(e.roles) && e.roles.length <= ROLE_ORDER.length)
        roles = [...e.roles];
    } catch { roles = null; }
    if (!roles || roles.some(r => typeof r !== 'string') ||
        new Set(roles).size !== roles.length) {
      err('roles-invalid', { id: e.id, key }); continue;
    }
    const widened = roles.filter(r => !expected.maxRoles.includes(r));
    if (widened.length) {
      err('roles-widen-beyond-truth', { id: e.id, key, roles: widened });
      continue;
    }
    if (e.stepUp !== undefined && typeof e.stepUp !== 'boolean') {
      err('stepup-not-boolean', { id: e.id, key }); continue;
    }
    if (expected.spec.stepUpRequired && e.stepUp !== true) {
      err('stepup-downgrade', { id: e.id, key }); continue;
    }
    seen.set(key, Object.freeze({
      id: e.id, route: e.route, method: e.method,
      roles: Object.freeze(ROLE_ORDER.filter(r => roles.includes(r))),
      stepUp: e.stepUp === true,
    }));
  }
  const missing = EXPECTED.filter(e => !seen.has(e.key)).map(e => e.key);
  const valid = errors.length === 0;
  const complete = valid && missing.length === 0;
  let fingerprint = null;
  if (valid) {
    const canonical = [...seen.values()]
      .sort((a, b) => entryKey(a.id, a.route, a.method)
        .localeCompare(entryKey(b.id, b.route, b.method)))
      .map(e => [e.id, e.route, e.method, e.roles, e.stepUp]);
    fingerprint = createHash('sha256')
      .update(JSON.stringify(canonical)).digest('hex');
  }
  return { valid, complete, entryCount: seen.size,
    expectedCount: EXPECTED.length, missing, errors, fingerprint,
    entriesByKey: seen };
}

/** 定版白名单真值：无效/（默认）不完整构造期抛错，不带病上线。 */
export function createWhitelistTruth(rawOpts = {}) {
  const { entries, version, requireComplete = true } = rawOpts ?? {};
  if (typeof version !== 'string' || !version ||
      version.length > 64 || /[\s\x00-\x1f\x7f]/.test(version))
    throw new Error('server-permission: version 须为 1..64 无空白字符串（定版表版本标识）');
  const v = validateWhitelistEntries(entries);
  if (!v.valid)
    throw new Error('server-permission: 白名单定版表无效，拒绝构造：' +
      v.errors.map(e => `${e.code}${e.id ? ':' + e.id : ''}`).join(','));
  if (requireComplete && !v.complete)
    throw new Error('server-permission: 白名单定版表不完整（缺 ' +
      `${v.missing.length}/${v.expectedCount}），拒绝构造；` +
      '部分表须显式 requireComplete:false 且 finalized 如实为 false');
  const byKey = new Map(v.entriesByKey);
  const truth = Object.freeze({
    version, fingerprint: v.fingerprint, complete: v.complete,
    finalized: v.complete, entryCount: v.entryCount,
    expectedCount: v.expectedCount,
    missing: Object.freeze([...v.missing]),
    lookup: (id, route, method) =>
      byKey.get(entryKey(id, route, method)) ?? null,
  });
  TRUTH_BRAND.add(truth);
  return truth;
}

// ---- step-up 账本（隔离实现）----
const validId = v => typeof v === 'string' && v.length >= 1 &&
  v.length <= 128 && !/[\s\x00-\x1f\x7f]/.test(v);
const TICKET_RE = /^[A-Za-z0-9_-]{43}$/; // 32 字节 base64url

export function createMemoryStepUpStore() {
  const map = new Map();
  return {
    get: k => map.get(k) ?? null,
    set: (k, r) => { map.set(k, r); },
    delete: k => { map.delete(k); },
    entries: () => [...map.entries()],
    size: () => map.size,
    // 同步 compare-and-set：mac 仍为期望值才写入（单进程原子）。
    compareAndSet: (k, expectedMac, r) => {
      const cur = map.get(k);
      if (!cur || cur.mac !== expectedMac) return false;
      map.set(k, r);
      return true;
    },
  };
}

// 绑定校验：编号须在 51 内（RT095/阻断项不可签票），用途须为
// 该条 stepUpPurpose 或白名单升级用途 confirm:<id>，路由/方法
// 须与真值 pair 精确一致（非路由条目两者皆 null）。
// 绑定单次快照：字段只读一次，校验与落账/比对用同一副本，
// getter 翻转（校验 FN057、落账 RT095）不产生未校验记录。
function snapshotBinding(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return null;
  try {
    return { sub: b.sub, sid: b.sid, purpose: b.purpose, id: b.id,
      route: b.route ?? null, method: b.method ?? null };
  } catch { return null; }
}
function bindingError(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return 'invalid-binding';
  if (!validId(b.sub) || !validId(b.sid)) return 'invalid-binding';
  if (typeof b.id !== 'string' ||
      !Object.hasOwn(P2B51_TRUTH_SPEC_BY_ID, b.id)) return 'invalid-binding';
  const spec = P2B51_TRUTH_SPEC_BY_ID[b.id];
  if (b.purpose !== spec.stepUpPurpose && b.purpose !== `confirm:${b.id}`)
    return 'invalid-binding';
  if (spec.pairs.length) {
    if (!spec.pairs.some(p => p.route === b.route && p.method === b.method))
      return 'invalid-binding';
  } else if (b.route != null || b.method != null) return 'invalid-binding';
  return null;
}
const normBinding = b => ({ ...b }); // 入参须为 snapshotBinding 副本

export function createStepUpLedger(rawOpts = {}) {
  let { store, recordSecret,
  allowNonAtomicStore = false,
  now = () => Date.now(), maxEntries = 10000,
  defaultTtlMs = 5 * 60 * 1000, maxTtlMs = 15 * 60 * 1000 } = rawOpts ?? {};
  // batch93：ttl/容量配置域上限（与 preauth 同口径 1 小时/百万），
  // 此前 maxTtlMs=1e15 使 step-up 票据近乎永不过期。
  if (typeof now !== 'function')
    throw new Error('server-permission: now 必须为函数');
  const storeInjected = store != null;
  if (!storeInjected) store = createMemoryStepUpStore();
  if (!store || typeof store.get !== 'function' ||
      typeof store.set !== 'function' || typeof store.delete !== 'function' ||
      (typeof store.size !== 'function' &&
       typeof store.entries !== 'function'))
    throw new Error('server-permission: stepUp store 须实现同步 get/set/delete 且 size 或 entries（容量不可核即拒绝）');
  // 跨进程共享账本并发消费竞态：无原子 compareAndSet 时两进程
  // 可同时读到未消费并双双放行。注入 store 默认强制 CAS，
  // 单写者部署须显式 allowNonAtomicStore:true 自担串行化。
  if (storeInjected && typeof store.compareAndSet !== 'function' &&
      allowNonAtomicStore !== true)
    throw new Error('server-permission: 注入 stepUp store 须实现同步原子 compareAndSet(key,expectedMac,record)，或显式 allowNonAtomicStore:true（单写者串行化自担）');
  if (!Number.isSafeInteger(maxEntries) || maxEntries < 1 ||
      maxEntries > 1000000)
    throw new Error('server-permission: maxEntries 须 1..1000000 整数');
  if (!Number.isFinite(defaultTtlMs) || defaultTtlMs <= 0 ||
      !Number.isFinite(maxTtlMs) || maxTtlMs < defaultTtlMs ||
      maxTtlMs > 60 * 60 * 1000)
    throw new Error('server-permission: ttl 配置无效（maxTtlMs 上限 1 小时）');
  let secretBuf = null;
  if (recordSecret != null) {
    secretBuf = typeof recordSecret === 'string'
      ? Buffer.from(recordSecret, 'utf8')
      : Buffer.isBuffer(recordSecret) ? Buffer.from(recordSecret) : null;
    if (!secretBuf || secretBuf.length < 32 ||
        new Set(secretBuf).size < 16)
      throw new Error('server-permission: recordSecret 须由集成方注入且不少于 32 字节（无默认密钥）');
  } else if (storeInjected) {
    throw new Error('server-permission: 注入持久化 stepUp store 必须同时注入固定 recordSecret（跨进程/重启互验，不静默降级）');
  } else {
    secretBuf = randomBytes(32); // 内存隔离临时密钥，重启旧票恒拒
  }
  const macOf = rec => createHmac('sha256', secretBuf)
    .update('stepup-record-v1\n' + JSON.stringify({
      ticketHash: rec.ticketHash, sub: rec.sub, sid: rec.sid,
      purpose: rec.purpose, id: rec.id, route: rec.route,
      method: rec.method, issuedAt: rec.issuedAt,
      expiresAt: rec.expiresAt, consumedAt: rec.consumedAt ?? null,
    })).digest('hex');
  const storeSize = () => {
    try {
      const n = typeof store.size === 'function'
        ? store.size() : store.entries().length;
      return Number.isSafeInteger(n) && n >= 0 ? n : null;
    } catch { return null; }
  };
  // 单次快照+MAC 验真：毒化 getter/篡改/异步 store 一律 null。
  function readRecord(key) {
    let raw;
    try { raw = store.get(key); } catch { return null; }
    try {
      if (raw == null || typeof raw !== 'object' || Array.isArray(raw) ||
          typeof raw.then === 'function') return null;
    } catch { return null; } // then 访问器抛错亦恒拒绝不外抛
    let snap;
    try {
      snap = { ticketHash: raw.ticketHash, sub: raw.sub, sid: raw.sid,
        purpose: raw.purpose, id: raw.id, route: raw.route,
        method: raw.method, issuedAt: raw.issuedAt,
        expiresAt: raw.expiresAt, consumedAt: raw.consumedAt ?? null,
        mac: raw.mac };
    } catch { return null; }
    if (typeof snap.mac !== 'string' || !/^[0-9a-f]{64}$/.test(snap.mac) ||
        !Number.isFinite(snap.issuedAt) || !Number.isFinite(snap.expiresAt) ||
        (snap.consumedAt !== null && !Number.isFinite(snap.consumedAt)))
      return null;
    const expected = Buffer.from(macOf(snap), 'utf8');
    const given = Buffer.from(snap.mac, 'utf8');
    if (given.length !== expected.length ||
        !timingSafeEqual(given, expected)) return null;
    return snap;
  }
  function prune() {
    if (typeof store.entries !== 'function') return 0;
    const tNow = now();
    if (!Number.isFinite(tNow)) return 0; // 时钟故障不清账
    const cutoff = tNow - maxTtlMs; // 过期+保留期后才清，防时钟回拨复活
    let removed = 0, entries;
    try { entries = store.entries(); } catch { return 0; }
    if (!entries || typeof entries[Symbol.iterator] !== 'function') return 0;
    try {
      for (const [key] of entries) {
        const rec = readRecord(key);
        // MAC 不符的记录不删（防借清理抹除篡改证据），但占容量恒拒
        if (rec && rec.expiresAt < cutoff) {
          try { store.delete(key); removed++; } catch { /* 保留 */ }
        }
      }
    } catch { /* 迭代中途抛错降级 */ }
    return removed;
  }

  function issue(rawBinding, rawOpts = {}) {
    let ttlMs;
    try { ({ ttlMs } = rawOpts ?? {}); } catch {
      return { ok: false, reason: 'invalid-ttl' };
    }
    const binding = snapshotBinding(rawBinding);
    if (!binding || bindingError(binding))
      return { ok: false, reason: 'invalid-binding' };
    const ttl = ttlMs ?? defaultTtlMs;
    if (!Number.isFinite(ttl) || ttl <= 0 || ttl > maxTtlMs)
      return { ok: false, reason: 'invalid-ttl' };
    let size = storeSize();
    if (size === null) return { ok: false, reason: 'store-unavailable' };
    if (size >= maxEntries) { prune(); size = storeSize(); }
    if (size === null || size >= maxEntries)
      return { ok: false, reason: 'step-up-capacity' }; // 满不淘汰未过期/已消费记录
    const ticket = randomBytes(32).toString('base64url');
    const ticketHash = createHash('sha256').update(ticket).digest('hex');
    const t = now();
    if (!Number.isFinite(t)) return { ok: false, reason: 'clock-unavailable' };
    const rec = { ...normBinding(binding), ticketHash,
      issuedAt: t, expiresAt: t + ttl, consumedAt: null };
    rec.mac = macOf(rec);
    const key = `stepup:${ticketHash}`;
    try { store.set(key, rec); }
    catch { return { ok: false, reason: 'store-unavailable' }; }
    const back = readRecord(key);
    if (!back || back.ticketHash !== ticketHash || back.consumedAt !== null ||
        back.expiresAt !== rec.expiresAt) {
      try { store.delete(key); } catch { /* 已 fail-closed */ }
      return { ok: false, reason: 'store-unavailable' };
    }
    return { ok: true, ticket, expiresAt: rec.expiresAt,
      purpose: rec.purpose, id: rec.id };
  }

  function consume(rawArgs = {}) {
    let ticket, binding;
    try {
      ticket = rawArgs?.ticket;
      binding = snapshotBinding(rawArgs);
    } catch { return { ok: false, reason: 'step-up-denied' }; }
    if (typeof ticket !== 'string' || !TICKET_RE.test(ticket))
      return { ok: false, reason: 'step-up-denied' };
    if (!binding || bindingError(binding))
      return { ok: false, reason: 'step-up-denied' };
    const ticketHash = createHash('sha256').update(ticket).digest('hex');
    const key = `stepup:${ticketHash}`;
    const rec = readRecord(key);
    if (!rec || rec.ticketHash !== ticketHash)
      return { ok: false, reason: 'step-up-denied' };
    const t = now();
    if (!Number.isFinite(t))
      return { ok: false, reason: 'step-up-denied' }; // 时钟故障不烧票
    if (rec.consumedAt !== null)
      return { ok: false, reason: 'step-up-replayed' };
    if (t >= rec.expiresAt || t < rec.issuedAt)
      return { ok: false, reason: 'step-up-expired' };
    const b = normBinding(binding);
    if (rec.sub !== b.sub || rec.sid !== b.sid ||
        rec.purpose !== b.purpose || rec.id !== b.id ||
        rec.route !== b.route || rec.method !== b.method)
      return { ok: false, reason: 'step-up-binding-mismatch' }; // 不烧票
    const consumed = { ...rec, consumedAt: t };
    consumed.mac = macOf(consumed);
    try {
      if (typeof store.compareAndSet === 'function') {
        // 原子占消费：并发另一进程已消费（mac 已变）即拒绝，
        // 不以写后读到 consumedAt 冒充自己消费成功。
        if (store.compareAndSet(key, rec.mac, consumed) !== true)
          return { ok: false, reason: 'step-up-replayed' };
      } else {
        store.set(key, consumed);
      }
    } catch { return { ok: false, reason: 'store-unavailable' }; }
    const back = readRecord(key);
    if (!back || back.consumedAt !== t)
      return { ok: false, reason: 'store-unavailable' }; // 写后验读不过不放行
    return { ok: true, consumedAt: t, expiresAt: rec.expiresAt };
  }

  const ledger = Object.freeze({
    issue, consume, prune,
    size: () => storeSize(),
    mode: storeInjected
      ? (typeof store.compareAndSet === 'function'
          ? 'persistent-store-atomic' : 'persistent-store-nonatomic')
      : 'memory-isolated',
  });
  LEDGER_BRAND.add(ledger);
  return ledger;
}

// ---- 后端权限门面：身份真源 + 定版白名单 + step-up 账本 ----
export function createBackendPermission(rawOpts = {}) {
  const { auth, whitelist, stepUpLedger } = rawOpts ?? {};
  if (!isServerAuthInstance(auth))
    throw new Error('server-permission: 必须注入 createServerAuth 实例（身份真源，伪造 authenticate 拒绝）');
  let truth = null;
  if (whitelist != null) {
    if (typeof whitelist === 'object' && 'entries' in whitelist)
      truth = createWhitelistTruth(whitelist);
    else if (typeof whitelist === 'object' && TRUTH_BRAND.has(whitelist))
      truth = whitelist;
    else
      throw new Error('server-permission: whitelist 须为本模块 createWhitelistTruth 结果或 {entries,version}（鸭子类型伪造真值拒绝）');
  }
  let ledger = null, ledgerMode = 'not-configured';
  if (stepUpLedger === undefined) {
    ledger = createStepUpLedger();
    ledgerMode = ledger.mode;
  } else if (stepUpLedger !== null) {
    if (!stepUpLedger || typeof stepUpLedger !== 'object' ||
        !LEDGER_BRAND.has(stepUpLedger))
      throw new Error('server-permission: stepUpLedger 须为本模块 createStepUpLedger 实例（或显式 null 关闭，伪造账本拒绝）');
    ledger = stepUpLedger;
    ledgerMode = stepUpLedger.mode ?? 'injected';
  }
  const whitelistInfo = () => truth
    ? { finalized: truth.finalized === true, version: truth.version,
        fingerprint: truth.fingerprint }
    : { finalized: false, version: null, fingerprint: null };
  const deny = (status, reason, extra = {}) => ({
    allow: false, allowed: false, status, reason,
    whitelist: whitelistInfo(), stepUp: { required: false, consumed: false },
    acceptance: ACCEPTANCE, ...extra,
  });

  // 前置核（身份→编号→路由→白名单→角色），不消费票据。
  function precheck({ headers, id, route, method } = {}) {
    let authResult;
    try { authResult = auth.authenticate(headers ?? {}); }
    catch { return { deny: deny(503, 'session-store-unavailable') }; }
    if (!authResult?.ok) {
      const status = authResult?.reason === 'session-store-unavailable'
        ? 503 : 401;
      return { deny: deny(status,
        status === 503 ? 'session-store-unavailable' : 'unauthenticated') };
    }
    const session = authResult.session;
    if (!session || !validId(session.sub) || !validId(session.sid) ||
        !ROLE_ORDER.includes(session.role))
      return { deny: deny(401, 'unauthenticated') };
    if (id === 'RT095')
      return { deny: deny(403, 'rt095-pending-ruling',
        { id, pending: 'rt095-ruling' }) };
    if (typeof id !== 'string' ||
        !Object.hasOwn(P2B51_TRUTH_SPEC_BY_ID, id))
      return { deny: deny(403, 'unknown-id', { id: id ?? null }) };
    const spec = P2B51_TRUTH_SPEC_BY_ID[id];
    if (spec.kind === 'retired') return { deny: deny(403, 'retired', { id }) };
    const normRoute = route ?? null, normMethod = method ?? null;
    if (spec.pairs.length) {
      if (!spec.pairs.some(p => p.route === normRoute &&
          p.method === normMethod))
        return { deny: deny(403, 'route-method-mismatch',
          { id, route: normRoute, method: normMethod }) };
    } else if (normRoute !== null || normMethod !== null)
      return { deny: deny(403, 'route-method-mismatch',
        { id, route: normRoute, method: normMethod }) };
    if (!truth)
      return { deny: deny(501, 'whitelist-not-finalized', { id }) };
    const entry = truth.lookup(id, normRoute, normMethod);
    if (!entry || !Array.isArray(entry.roles))
      return { deny: deny(403, 'whitelist-entry-missing', { id }) };
    if (!entry.roles.includes(session.role))
      return { deny: deny(403, 'forbidden',
        { id, route: normRoute, method: normMethod, role: session.role }) };
    const stepUpRequired = spec.stepUpRequired || entry.stepUp === true;
    return { session, spec, entry, route: normRoute, method: normMethod,
      stepUpRequired,
      purpose: spec.stepUpPurpose ?? `confirm:${id}` };
  }

  function authorize(rawArgs = {}) {
    let headers, id, route, method, stepUpTicket;
    try { ({ headers, id, route, method, stepUpTicket } = rawArgs ?? {}); }
    catch { return deny(403, 'invalid-request'); }
    const pre = precheck({ headers, id, route, method });
    if (pre.deny) return pre.deny;
    const base = { id, route: pre.route, method: pre.method,
      role: pre.session.role, sub: pre.session.sub, sid: pre.session.sid };
    if (!pre.stepUpRequired) {
      if (stepUpTicket !== undefined)
        return deny(403, 'step-up-not-required', base);
      return { allow: true, allowed: true, status: 200, reason: null,
        ...base, whitelist: whitelistInfo(),
        stepUp: { required: false, consumed: false },
        acceptance: ACCEPTANCE };
    }
    if (!ledger)
      return deny(501, 'step-up-ledger-not-configured',
        { ...base, stepUp: { required: true, consumed: false } });
    if (stepUpTicket === undefined)
      return deny(403, 'step-up-required',
        { ...base, stepUp: { required: true, consumed: false } });
    const consumed = ledger.consume({ ticket: stepUpTicket,
      sub: pre.session.sub, sid: pre.session.sid, purpose: pre.purpose,
      id, route: pre.route, method: pre.method });
    if (!consumed.ok) // 对外统一机器码，不给重放/过期/串绑区分预言机
      return deny(403, 'step-up-denied',
        { ...base, stepUp: { required: true, consumed: false } });
    return { allow: true, allowed: true, status: 200, reason: null,
      ...base, whitelist: whitelistInfo(),
      stepUp: { required: true, consumed: true,
        consumedAt: consumed.consumedAt },
      acceptance: ACCEPTANCE };
  }

  /** 可信服务端调用：OTP/确认校验通过后签 step-up 票据（单次）。 */
  function issueStepUp(rawArgs = {}) {
    let headers, id, route, method, ttlMs;
    try { ({ headers, id, route, method, ttlMs } = rawArgs ?? {}); }
    catch { return { ok: false, ...deny(403, 'invalid-request') }; }
    const pre = precheck({ headers, id, route, method });
    if (pre.deny) return { ok: false, ...pre.deny };
    if (!pre.stepUpRequired)
      return { ok: false, ...deny(403, 'step-up-not-required', { id }) };
    if (!ledger)
      return { ok: false,
        ...deny(501, 'step-up-ledger-not-configured', { id }) };
    const issued = ledger.issue({ sub: pre.session.sub,
      sid: pre.session.sid, purpose: pre.purpose, id,
      route: pre.route, method: pre.method }, { ttlMs });
    if (!issued.ok)
      return { ok: false, ...deny(
        ['store-unavailable', 'clock-unavailable'].includes(issued.reason)
          ? 503 : 403,
        issued.reason, { id }) };
    return { ok: true, status: 200, ticket: issued.ticket,
      expiresAt: issued.expiresAt, purpose: issued.purpose, id,
      whitelist: whitelistInfo(), acceptance: ACCEPTANCE };
  }

  function describe() {
    return { ids: BACKEND_PERMISSION_IDS.length,
      expectedEntries: P2B51_EXPECTED_ENTRY_COUNT,
      whitelist: whitelistInfo(),
      whitelistEntryCount: truth?.entryCount ?? 0,
      stepUpLedgerMode: ledgerMode,
      rt095: 'blocked-pending-ruling',
      blockedIds: [...P2B_BLOCKED_IDS],
      acceptance: ACCEPTANCE };
  }

  const gate = Object.freeze({ authorize, issueStepUp, describe });
  GATE_BRAND.add(gate);
  return gate;
}

// ---- 后端承接核查：51 已接 + 7 内部（中央集成路4，2026-12-19）----
// 核查结论（wave20-05 G4 复跑）：本模块与 muse-server-preauth 均
// 零生产消费者，handler 权限步仍只认前端 permissionFor。本函数给
// 中央/主工程一份机器可读承接清单：只核结构配置（定版白名单、
// step-up 账本模式、预认证 handler 覆盖、RT095 阻断），不以
// describe 自报冒充生产生效；structureReady=true 仍不等于签收，
// 真实会话真源/定版 roles/持久化 store/真实 handler 另行验收。
const PREAUTH7_IDS = Object.freeze(
  ['FN068', 'FN069', 'FN070', 'FN071', 'FN073', 'FN074', 'FN075']);
export function backendAcceptanceReport(rawOpts = {}) {
  const { permission, preauth } = rawOpts ?? {};
  const gaps = [];
  let contract51 = { configured: false, ids: BACKEND_PERMISSION_IDS.length,
    expectedEntries: P2B51_EXPECTED_ENTRY_COUNT,
    whitelistFinalized: false, whitelistVersion: null,
    whitelistFingerprint: null, stepUpLedgerMode: 'not-configured',
    stepUpIds: P2B51_TRUTH_SPECS.filter(s => s.stepUpRequired)
      .map(s => s.id) };
  if (!permission || typeof permission !== 'object' ||
      !GATE_BRAND.has(permission)) {
    // 未品牌门面 describe 属自报，不采信（守卫过≠后端放行）。
    gaps.push(permission
      ? 'backend-permission-unbranded' : 'backend-permission-not-configured');
  } else {
    let d = null;
    try { d = permission.describe(); } catch { d = null; }
    if (!d || d.ids !== BACKEND_PERMISSION_IDS.length ||
        d.expectedEntries !== P2B51_EXPECTED_ENTRY_COUNT ||
        d.rt095 !== 'blocked-pending-ruling') {
      gaps.push('backend-permission-describe-mismatch');
    } else {
      contract51 = { ...contract51, configured: true,
        whitelistFinalized: d.whitelist?.finalized === true,
        whitelistVersion: d.whitelist?.version ?? null,
        whitelistFingerprint: d.whitelist?.fingerprint ?? null,
        whitelistEntryCount: d.whitelistEntryCount ?? 0,
        stepUpLedgerMode: d.stepUpLedgerMode ?? 'unknown' };
      if (!contract51.whitelistFinalized)
        gaps.push('whitelist-not-finalized');
      else if (contract51.whitelistEntryCount !== P2B51_EXPECTED_ENTRY_COUNT ||
          !/^[0-9a-f]{64}$/.test(contract51.whitelistFingerprint ?? '') ||
          typeof contract51.whitelistVersion !== 'string' ||
          !contract51.whitelistVersion)
        gaps.push('whitelist-describe-inconsistent');
      if (contract51.stepUpLedgerMode === 'memory-isolated')
        gaps.push('stepup-ledger-memory-isolated');
      else if (contract51.stepUpLedgerMode === 'not-configured')
        gaps.push('stepup-ledger-not-configured');
      else if (!['persistent-store-atomic',
          'persistent-store-nonatomic'].includes(
            contract51.stepUpLedgerMode))
        gaps.push('stepup-ledger-mode-unknown');
    }
  }
  let preauth7 = { configured: false, ids: [...PREAUTH7_IDS],
    handlersConfigured: [], handlersMissing: [...PREAUTH7_IDS],
    mode: 'not-configured' };
  if (!isPreauthGateInstance(preauth)) {
    // 07后台权限：伪造 describe 自报 handlers/mode 不采信。
    gaps.push(preauth
      ? 'preauth-gate-unbranded' : 'preauth-gate-not-configured');
  } else {
    let d = null;
    try { d = preauth.describe(); } catch { d = null; }
    if (!d || JSON.stringify(d.ids) !== JSON.stringify(PREAUTH7_IDS) ||
        d.rt095 !== 'blocked-pending-ruling') {
      gaps.push('preauth-describe-mismatch');
    } else {
      const configured = Array.isArray(d.handlersConfigured)
        ? d.handlersConfigured : [];
      const missing = PREAUTH7_IDS.filter(id => !configured.includes(id));
      preauth7 = { configured: true, ids: [...PREAUTH7_IDS],
        handlersConfigured: configured.filter(id =>
          PREAUTH7_IDS.includes(id)),
        handlersMissing: missing, mode: d.mode ?? 'unknown' };
      if (missing.length)
        gaps.push('preauth-handlers-missing:' + missing.join(','));
      if (preauth7.mode === 'memory-isolated')
        gaps.push('preauth-store-memory-isolated');
      else if (!['persistent-store-atomic',
          'persistent-store-nonatomic'].includes(preauth7.mode))
        gaps.push('preauth-mode-unknown');
    }
  }
  // 定版骨架自核：63 条全拒绝且不含 RT095/阻断 18（结构证据，
  // 不依赖注入方自报）。
  const template = whitelistTemplate();
  const templateClean = template.length === P2B51_EXPECTED_ENTRY_COUNT &&
    template.every(e => !P2B_BLOCKED_IDS.includes(e.id) &&
      e.id !== 'RT095' && e.roles.length === 0);
  if (!templateClean) gaps.push('whitelist-template-polluted');
  return { structureReady: gaps.length === 0, gaps,
    contract51, preauth7, templateClean,
    rt095: 'blocked-pending-ruling',
    blockedIds: [...P2B_BLOCKED_IDS],
    signoffDelta: 0, acceptance: ACCEPTANCE };
}
