// P2-B 内部 7 预认证窄入口后端承接面（候选，未接生产）。
// FN068 unlock / FN069 trust / FN070 setup / FN071 redeem /
// FN073 forgot / FN074 verifyCode / FN075 resetPassword。
//
// 口径（fail-closed，窄入口不扩面）：
// 1. 只开上述 7 条精确 (id,route,method,action,purpose) 组合，
//    路由真源复用 P2B_PREAUTH_ACTIONS 不另抄。RT095、T 字母、
//    A 类、P2-B51 编号、未知编号一律拒绝；handlers 注入表出现
//    7 条外编号构造期抛错（防借窄入口扩匿名面）。前端守卫
//    p2bContract 对预认证仍 fail-closed，本模块不扩前端白名单、
//    不改 permissionFor；未注入某条 handler -> 501 恒拒绝。
// 2. 身份不自报：body 严格键白名单+单次快照（访问器/继承/
//    未知键/role 等自报字段全拒）；credential 只透传给注入的
//    handler 做服务端校验（口令/验证码/授权码真源、恒定时间
//    比较、真实短信通道均归主工程），本模块不存、不回显、
//    不进审计。handler 回包严格键白名单：role 只许 edit/view、
//    subject 须合法 id，token/session/executed 等自报结论
//    出现即整包无效；本模块不签会话，成功只回经校验的
//    subject/role 供主工程 createSession（sessionIssued:false）。
// 3. 限速：每条 per-client + per-id 全局双固定窗计数（clientKey
//    由框架层可信供给如出口 IP/设备指纹，不取 body；只存
//    HMAC 哈希不存原文）。超限 429 不调 handler；计数记录带
//    MAC，篡改/异步 store fail-closed 不重置计数。限额有硬
//    上限不可配置关闭。固定窗边界可出现至多 2 倍突发，如实
//    标注；分布式/跨进程须注入共享 store（见 5）。
// 4. 一次性票据（FN074/FN075 必需）：随机 32 字节，账本只存
//    SHA-256 哈希+绑定(id/purpose/route/method/subject/
//    clientHash)+过期+尝试数+状态，记录带 HMAC MAC。FN073
//    成功/无此账号回包同形（202+票据，无账号发 decoy 票据，
//    防枚举；时序侧信道不在本层消除，如实标注）；FN074
//    purpose=forgot 成功自动签 FN075 reset-password 票据
//    （继承 subject/client 绑定）。issueTicket 为可信服务端
//    调用（短信派发后/已认证流程发起 bind-phone、
//    change-password 验码时），本模块不验通道、不冒充已发。
//    消费先原子 claim 再调 handler：并发同票只一进 handler；
//    handler 明确拒绝计尝试数、达上限烧票，未达上限释放
//    claim；handler 抛错/回包无效/落账失败票据留 claimed
//    不复活（结果未知 fail-closed，用户重走 forgot）。
//    绑定不符/过期/重放/烧票对外统一 ticket-denied，不给
//    区分预言机，且绑定不符不烧票、不计尝试。
// 5. 账本隔离：与 P2-B51 step-up 账本键前缀/MAC 域/用途空间
//    全分离，预认证票据不能当 step-up 票、反之亦然（回归
//    覆盖）。注入持久化 store 必须同时注入固定 recordSecret
//    且实现同步原子 compareAndSet（单写者须显式
//    allowNonAtomicStore:true 自担串行化）；缺省内存账本仅
//    单进程隔离，重启后旧票查无记录恒拒绝、限速计数清零
//    （生产须共享 store，如实标注不冒充）。
// 6. 审计留痕：auditTrail 有界环 + 可选 logger，只记
//    id/结果码/clientHash/subjectHash/ticketHash 前缀/时点，
//    绝不记 credential/ticket 原文/masked/deviceId/subject。
//    结果 acceptance 恒 not-formally-accepted：隔离实现通过
//    不等于真实验证码通道/生产登录生效/签收。

import { createHash, createHmac, randomBytes, timingSafeEqual }
  from 'node:crypto';
import {
  P2B_PREAUTH_IDS, P2B_PREAUTH_ACTIONS,
} from '../public/nova/muse-p2b-permission-guard.mjs';

const ACCEPTANCE = 'not-formally-accepted';
// 每条用途与 body 域：purpose 精确绑定，credential 语义随条目
// （口令/授权码/验证码/新口令），只透传 handler。
const SPEC_EXTRA = {
  FN068: { purposes: ['unlock'], credential: true },
  FN069: { purposes: ['trust'], credential: false, deviceId: true },
  FN070: { purposes: ['setup'], credential: true, confirm: true },
  FN071: { purposes: ['redeem'], credential: true },
  FN073: { purposes: ['forgot'], credential: false, masked: true },
  FN074: { purposes: ['forgot', 'bind-phone', 'change-password'],
    credential: true, ticket: true },
  FN075: { purposes: ['reset-password'], credential: true, ticket: true },
};
export const PREAUTH_SPECS = Object.freeze(P2B_PREAUTH_IDS.map(id =>
  Object.freeze({ id, ...P2B_PREAUTH_ACTIONS[id],
    purposes: Object.freeze([...SPEC_EXTRA[id].purposes]),
    credentialRequired: SPEC_EXTRA[id].credential,
    ticketRequired: SPEC_EXTRA[id].ticket === true })));
export const PREAUTH_SPEC_BY_ID = Object.freeze(
  Object.fromEntries(PREAUTH_SPECS.map(s => [s.id, s])));

const validId = v => typeof v === 'string' && v.length >= 1 &&
  v.length <= 128 && !/[\s\x00-\x1f\x7f]/.test(v);
const TICKET_RE = /^[A-Za-z0-9_-]{43}$/; // 32 字节 base64url

const PREAUTH_GATE_BRAND = new WeakSet();
/** 07后台权限：承接入口只认本模块构造的预认证门，伪造 attempt 拒绝。 */
export function isPreauthGateInstance(value) {
  return !!value && (typeof value === 'object' || typeof value === 'function') && PREAUTH_GATE_BRAND.has(value);
}

export function createMemoryPreauthStore() {
  const map = new Map();
  return {
    get: k => map.get(k) ?? null,
    set: (k, r) => { map.set(k, r); },
    delete: k => { map.delete(k); },
    entries: () => [...map.entries()],
    size: () => map.size,
    // expectedMac=null 表示仅当不存在时创建（限速建桶防竞态丢计数）。
    compareAndSet: (k, expectedMac, r) => {
      const cur = map.get(k);
      if (expectedMac === null) {
        if (cur) return false;
      } else if (!cur || cur.mac !== expectedMac) return false;
      map.set(k, r);
      return true;
    },
  };
}

// 单次快照：只取自有可枚举数据属性，访问器/继承字段拒绝。
function snapshot(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  let descriptors;
  try { descriptors = Object.getOwnPropertyDescriptors(obj); }
  catch { return null; }
  const copy = {};
  for (const [k, d] of Object.entries(descriptors)) {
    if (!d.enumerable) continue;
    if (!('value' in d)) return null;
    copy[k] = d.value;
  }
  return copy;
}

export function createPreauthGate(rawOpts = {}) {
  let { handlers = {}, store, recordSecret,
  allowNonAtomicStore = false, now = () => Date.now(), logger,
  windowMs = 10 * 60 * 1000, perClientLimit = 5, globalLimit = 30,
  forgotPerClientLimit = 3, forgotGlobalLimit = 10,
  ticketTtlMs = 10 * 60 * 1000, maxTicketTtlMs = 15 * 60 * 1000,
  maxTicketAttempts = 5, maxEntries = 10000, auditCapacity = 1000,
  } = rawOpts ?? {};
  if (typeof now !== 'function')
    throw new Error('server-preauth: now 必须为函数');
  // ---- 配置校验（构造期 fail-closed）----
  const handlerSnap = snapshot(handlers);
  if (!handlerSnap)
    throw new Error('server-preauth: handlers 须为普通对象（访问器条目拒绝）');
  for (const [id, fn] of Object.entries(handlerSnap)) {
    if (!Object.hasOwn(PREAUTH_SPEC_BY_ID, id))
      throw new Error(`server-preauth: handlers 含窄入口外编号 ${id}（RT095/T/A/51 不得借预认证面扩开）`);
    if (typeof fn !== 'function')
      throw new Error(`server-preauth: handler ${id} 须为函数`);
  }
  const intIn = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
  if (!intIn(windowMs, 60 * 1000, 60 * 60 * 1000) ||
      !intIn(perClientLimit, 1, 20) || !intIn(globalLimit, 1, 200) ||
      !intIn(forgotPerClientLimit, 1, 20) ||
      !intIn(forgotGlobalLimit, 1, 200) ||
      !intIn(maxTicketAttempts, 1, 10) ||
      !intIn(maxEntries, 16, 1000000) ||
      !intIn(auditCapacity, 1, 100000) ||
      !Number.isFinite(ticketTtlMs) || ticketTtlMs <= 0 ||
      !Number.isFinite(maxTicketTtlMs) ||
      maxTicketTtlMs < ticketTtlMs || maxTicketTtlMs > 60 * 60 * 1000)
    throw new Error('server-preauth: 限速/票据配置越界（限额不可关闭，ttl 有上限）');
  if (logger !== undefined && typeof logger !== 'function')
    throw new Error('server-preauth: logger 须为函数');

  const storeInjected = store != null;
  if (!storeInjected) store = createMemoryPreauthStore();
  if (!store || typeof store.get !== 'function' ||
      typeof store.set !== 'function' || typeof store.delete !== 'function' ||
      (typeof store.size !== 'function' &&
       typeof store.entries !== 'function'))
    throw new Error('server-preauth: store 须实现同步 get/set/delete 且 size 或 entries');
  if (storeInjected && typeof store.compareAndSet !== 'function' &&
      allowNonAtomicStore !== true)
    throw new Error('server-preauth: 注入 store 须实现同步原子 compareAndSet(key,expectedMac,record)（expectedMac=null 为仅不存在时创建），或显式 allowNonAtomicStore:true（单写者串行化自担）');
  let secretBuf = null;
  if (recordSecret != null) {
    secretBuf = typeof recordSecret === 'string'
      ? Buffer.from(recordSecret, 'utf8')
      : Buffer.isBuffer(recordSecret) ? Buffer.from(recordSecret) : null;
    if (!secretBuf || secretBuf.length < 32 ||
        new Set(secretBuf).size < 16)
      throw new Error('server-preauth: recordSecret 须由集成方注入且不少于 32 字节（无默认密钥）');
  } else if (storeInjected) {
    throw new Error('server-preauth: 注入持久化 store 必须同时注入固定 recordSecret（跨进程/重启互验，不静默降级）');
  } else {
    secretBuf = randomBytes(32); // 内存隔离临时密钥，重启旧票恒拒
  }

  const hmac = (domain, text) => createHmac('sha256', secretBuf)
    .update(domain + '\n' + text).digest('hex');
  const clientHashOf = clientKey => hmac('preauth-client-v1', clientKey);
  const subjectHashOf = subject => hmac('preauth-subject-v1', subject);
  const macOf = rec => hmac('preauth-record-v1', JSON.stringify(
    Object.fromEntries(Object.entries(rec)
      .filter(([k]) => k !== 'mac').sort(([a], [b]) =>
        a < b ? -1 : a > b ? 1 : 0))));

  const audit = [];
  function trace(id, outcome, { clientHash, subject, ticketHash } = {}) {
    const entry = { at: now(), id: id ?? null, outcome,
      client: clientHash ? clientHash.slice(0, 16) : null,
      subject: subject ? subjectHashOf(subject).slice(0, 16) : null,
      ticket: ticketHash ? ticketHash.slice(0, 16) : null };
    audit.push(entry);
    if (audit.length > auditCapacity)
      audit.splice(0, audit.length - auditCapacity);
    if (logger) { try { logger({ ...entry }); } catch { /* 审计不影响判定 */ } }
    return entry;
  }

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
    try { raw = store.get(key); } catch { return undefined; }
    if (raw == null) return null;
    if (typeof raw !== 'object' || Array.isArray(raw) ||
        typeof raw.then === 'function') return undefined;
    const snap = snapshot(raw);
    if (!snap || typeof snap.mac !== 'string' ||
        !/^[0-9a-f]{64}$/.test(snap.mac)) return undefined;
    const expected = Buffer.from(macOf(snap), 'utf8');
    const given = Buffer.from(snap.mac, 'utf8');
    if (given.length !== expected.length ||
        !timingSafeEqual(given, expected)) return undefined;
    return snap;
  }
  function writeRecord(key, rec) {
    const withMac = { ...rec, mac: macOf(rec) };
    try { store.set(key, withMac); } catch { return false; }
    const back = readRecord(key);
    return !!back && back.mac === withMac.mac;
  }
  function casRecord(key, expectedMac, rec) {
    const withMac = { ...rec, mac: macOf(rec) };
    try {
      if (typeof store.compareAndSet === 'function') {
        if (store.compareAndSet(key, expectedMac, withMac) !== true)
          return false;
      } else store.set(key, withMac);
    } catch { return false; }
    const back = readRecord(key);
    return !!back && back.mac === withMac.mac;
  }
  function prune() {
    if (typeof store.entries !== 'function') return 0;
    const cutoff = now() - maxTicketTtlMs; // 过期+保留期后才清，防时钟回拨复活
    let removed = 0, entries;
    try { entries = store.entries(); } catch { return 0; }
    if (!entries || typeof entries[Symbol.iterator] !== 'function') return 0;
    try {
      for (const [key] of entries) {
        const rec = readRecord(key);
        if (rec && Number.isFinite(rec.expiresAt) &&
            rec.expiresAt < cutoff) {
          try { store.delete(key); removed++; } catch { /* 保留 */ }
        }
      }
    } catch { /* 迭代中途抛错降级 */ }
    return removed;
  }
  function ensureCapacity() {
    let size = storeSize();
    if (size === null) return false;
    if (size >= maxEntries) { prune(); size = storeSize(); }
    return size !== null && size < maxEntries;
  }

  // ---- 限速：固定窗双计数，两阶段（wave04 原反例修复）----
  // 先只读核两桶、任一满则拒绝且两桶都不计数，再逐桶 CAS
  // 递增。旧口径全局先递增：单 clientKey 超 per-client 后
  // 每次拒绝仍烧全局配额，一人洪泛即可锁死全体（实测 victim
  // 429）；反之 per-client 先递增则全局满时多 clientKey 撑
  // 账本。两阶段同时避开两者。并发竞态下递增阶段仍逐桶复核
  // 上限，后到者可能已计 per-client 才被全局拒（同窗同过期，
  // 无额外锁定期），但绝不超限放行 handler。
  function rateHit(id, clientHash) {
    const t = now();
    const windowStart = Math.floor(t / windowMs) * windowMs;
    const limits = id === 'FN073'
      ? { perClient: forgotPerClientLimit, global: forgotGlobalLimit }
      : { perClient: perClientLimit, global: globalLimit };
    const buckets = [
      { key: `preauth:rate:${hmac('preauth-rate-v1',
          `${id}|${clientHash}|${windowStart}`)}`, limit: limits.perClient },
      { key: `preauth:rate:${hmac('preauth-rate-v1',
          `${id}|global|${windowStart}`)}`, limit: limits.global },
    ];
    const peek = bucket => {
      const rec = readRecord(bucket.key);
      if (rec === undefined) return undefined;
      if (rec && (rec.kind !== 'rate' || rec.id !== id ||
          rec.windowStart !== windowStart ||
          !Number.isSafeInteger(rec.count) || rec.count < 0))
        return undefined;
      return rec ? rec.count : 0;
    };
    for (const bucket of buckets) {
      const count = peek(bucket);
      if (count === undefined)
        return { ok: false, reason: 'store-unavailable' };
      if (count >= bucket.limit)
        return { ok: false, reason: 'rate-limited',
          retryAfterMs: windowStart + windowMs - t };
    }
    for (const bucket of buckets) {
      for (let attempt = 0; attempt < 4; attempt++) {
        const rec = readRecord(bucket.key);
        if (rec === undefined) return { ok: false, reason: 'store-unavailable' };
        if (rec && (rec.kind !== 'rate' || rec.id !== id ||
            rec.windowStart !== windowStart ||
            !Number.isSafeInteger(rec.count) || rec.count < 0))
          return { ok: false, reason: 'store-unavailable' };
        const count = rec ? rec.count : 0;
        if (count >= bucket.limit)
          return { ok: false, reason: 'rate-limited',
            retryAfterMs: windowStart + windowMs - t };
        const next = { kind: 'rate', id, windowStart, count: count + 1,
          expiresAt: windowStart + windowMs };
        if (!rec) {
          if (!ensureCapacity())
            return { ok: false, reason: 'store-unavailable' };
          if (casRecord(bucket.key, null, next)) break;
          // 并发进程抢先建桶：重读走 CAS 路径，不重复计数放行
          if (attempt === 3)
            return { ok: false, reason: 'store-unavailable' };
          continue;
        }
        if (casRecord(bucket.key, rec.mac, next)) break;
        if (attempt === 3)
          return { ok: false, reason: 'store-unavailable' };
      }
    }
    return { ok: true };
  }

  // ---- 票据签发（内部 + 可信服务端 issueTicket）----
  function mintTicket({ id, purpose, subject, clientHash, ttlMs }) {
    if (!ensureCapacity()) return null;
    const ticket = randomBytes(32).toString('base64url');
    const ticketHash = createHash('sha256').update(ticket).digest('hex');
    const t = now();
    const rec = { kind: 'ticket', ticketHash, id, purpose,
      route: PREAUTH_SPEC_BY_ID[id].route,
      method: PREAUTH_SPEC_BY_ID[id].method,
      subject, clientHash: clientHash ?? null,
      issuedAt: t, expiresAt: t + ttlMs,
      attempts: 0, maxAttempts: maxTicketAttempts,
      state: 'active', consumedAt: null };
    const key = `preauth:ticket:${ticketHash}`;
    if (!writeRecord(key, rec)) {
      try { store.delete(key); } catch { /* 已 fail-closed */ }
      return null;
    }
    return { ticket, expiresAt: rec.expiresAt, purpose, id };
  }

  /** 可信服务端调用：通道派发/已认证发起后签 FN074/FN075 票据。 */
  function issueTicket(rawArgs = {}) {
    const { id, purpose, subject, clientKey, ttlMs } = rawArgs ?? {};
    const spec = PREAUTH_SPEC_BY_ID[id];
    if (!spec || !spec.ticketRequired ||
        !spec.purposes.includes(purpose) || !validId(subject) ||
        (clientKey !== undefined &&
         (typeof clientKey !== 'string' || !clientKey ||
          clientKey.length > 256)))
      return { ok: false, reason: 'invalid-binding' };
    const ttl = ttlMs ?? ticketTtlMs;
    if (!Number.isFinite(ttl) || ttl <= 0 || ttl > maxTicketTtlMs)
      return { ok: false, reason: 'invalid-ttl' };
    const minted = mintTicket({ id, purpose, subject,
      clientHash: clientKey === undefined
        ? null : clientHashOf(clientKey), ttlMs: ttl });
    if (!minted) return { ok: false, reason: 'store-unavailable' };
    trace(id, 'ticket-issued', { subject,
      clientHash: clientKey === undefined
        ? null : clientHashOf(clientKey) });
    return { ok: true, ...minted, acceptance: ACCEPTANCE };
  }

  // ---- body 域校验（严格键白名单）----
  function bodyError(spec, body) {
    const extra = SPEC_EXTRA[spec.id];
    const allowed = new Set(['purpose']);
    if (extra.credential) allowed.add('credential');
    if (extra.deviceId) allowed.add('deviceId');
    if (extra.confirm) allowed.add('confirm');
    if (extra.masked) allowed.add('masked');
    if (extra.ticket) allowed.add('ticket');
    for (const k of Object.keys(body))
      if (!allowed.has(k)) return 'invalid-request';
    if (!spec.purposes.includes(body.purpose)) return 'invalid-request';
    if (extra.credential &&
        (typeof body.credential !== 'string' || !body.credential ||
         body.credential.length > 256))
      return 'invalid-request';
    if (extra.deviceId && !validId(body.deviceId)) return 'invalid-request';
    if (extra.deviceId && body.deviceId.length < 8)
      return 'invalid-request';
    if (extra.confirm && body.confirm !== true) return 'invalid-request';
    if (extra.masked &&
        (typeof body.masked !== 'string' || !body.masked.includes('*') ||
         body.masked.length > 32 ||
         /[\x00-\x1f\x7f]/.test(body.masked) ||
         (body.masked.match(/\d/g) ?? []).length > 7))
      return 'invalid-request';
    if (extra.ticket &&
        (typeof body.ticket !== 'string' || !TICKET_RE.test(body.ticket)))
      return 'invalid-request';
    return null;
  }

  const deny = (status, reason, extra = {}) => ({
    ok: false, allow: false, status, reason, ...extra,
    acceptance: ACCEPTANCE,
  });

  // handler 回包严格校验：键白名单 + 值域，防自报扩权/敏感透传。
  function handlerResult(spec, raw, ticketSubject) {
    const r = snapshot(raw);
    if (!r || typeof r.ok !== 'boolean') return null;
    const allowed = new Set(['ok', 'subject', 'role']);
    for (const k of Object.keys(r)) if (!allowed.has(k)) return null;
    if (r.subject !== undefined && !validId(r.subject)) return null;
    if (r.role !== undefined && !['edit', 'view'].includes(r.role))
      return null;
    if (ticketSubject !== undefined && r.subject !== undefined &&
        r.subject !== ticketSubject)
      return null; // 票据主体串项
    if (r.ok && ['FN068', 'FN069', 'FN070', 'FN071'].includes(spec.id) &&
        (!r.subject || !r.role))
      return null; // 登录类成功必须给出经校验 subject/role
    if (r.ok && spec.id === 'FN073' && r.role !== undefined) return null;
    return r;
  }

  /**
   * 预认证尝试。clientKey 由框架层可信供给（出口 IP/设备指纹），
   * 不得取自请求 body/自报头。返回通用机器码，不回显敏感值。
   */
  async function attempt(rawArgs = {}) {
    const { id, route, method, clientKey, body } = rawArgs ?? {};
    if (id === 'RT095')
      return deny(403, 'rt095-pending-ruling',
        { id, pending: 'rt095-ruling' });
    const spec = typeof id === 'string'
      ? PREAUTH_SPEC_BY_ID[id] : undefined;
    if (!spec) return deny(403, 'unknown-id', { id: id ?? null });
    if (route !== spec.route || method !== spec.method)
      return deny(403, 'route-method-mismatch', { id });
    if (typeof clientKey !== 'string' || !clientKey ||
        clientKey.length > 256)
      return deny(400, 'invalid-request', { id });
    const clientHash = clientHashOf(clientKey);
    // 限速先于 body/handler：畸形载荷也计数，防绕限速探针。
    const rate = rateHit(id, clientHash);
    if (!rate.ok) {
      trace(id, rate.reason, { clientHash });
      return deny(rate.reason === 'rate-limited' ? 429 : 503,
        rate.reason,
        { id, ...(rate.retryAfterMs
          ? { retryAfterMs: rate.retryAfterMs } : {}) });
    }
    const snap = snapshot(body);
    if (!snap || bodyError(spec, snap)) {
      trace(id, 'invalid-request', { clientHash });
      return deny(400, 'invalid-request', { id });
    }
    const handler = handlerSnap[id];
    if (!handler) {
      trace(id, 'preauth-handler-not-configured', { clientHash });
      return deny(501, 'preauth-handler-not-configured', { id });
    }

    // 票据条目：校验绑定 -> 原子 claim -> handler -> 落账。
    let ticketKey = null, ticketRec = null, ticketHash = null;
    if (spec.ticketRequired) {
      ticketHash = createHash('sha256').update(snap.ticket).digest('hex');
      ticketKey = `preauth:ticket:${ticketHash}`;
      const rec = readRecord(ticketKey);
      const t = now();
      const bound = rec && rec.kind === 'ticket' &&
        rec.ticketHash === ticketHash && rec.id === id &&
        rec.purpose === snap.purpose && rec.route === spec.route &&
        rec.method === spec.method &&
        (rec.clientHash === null || rec.clientHash === clientHash) &&
        rec.state === 'active' && t >= rec.issuedAt && t < rec.expiresAt &&
        Number.isSafeInteger(rec.attempts) &&
        rec.attempts < rec.maxAttempts;
      if (!bound) {
        trace(id, 'ticket-denied', { clientHash, ticketHash });
        return deny(401, 'ticket-denied', { id });
      }
      const claimed = { ...rec, state: 'claimed' };
      delete claimed.mac;
      if (!casRecord(ticketKey, rec.mac, claimed)) {
        trace(id, 'ticket-denied', { clientHash, ticketHash });
        return deny(401, 'ticket-denied', { id });
      }
      ticketRec = claimed;
    }

    const ctx = Object.freeze({
      id, action: spec.action, route: spec.route, method: spec.method,
      purpose: snap.purpose,
      ...(snap.credential !== undefined
        ? { credential: snap.credential } : {}),
      ...(snap.deviceId !== undefined ? { deviceId: snap.deviceId } : {}),
      ...(snap.masked !== undefined ? { masked: snap.masked } : {}),
      ...(ticketRec ? { subject: ticketRec.subject } : {}),
      clientHash,
    });
    let raw;
    try { raw = await handler(ctx); }
    catch {
      trace(id, 'handler-unavailable',
        { clientHash, ticketHash, subject: ticketRec?.subject });
      // 票据留 claimed 不复活：handler 结果未知 fail-closed。
      return deny(503, 'handler-unavailable', { id });
    }
    const r = handlerResult(spec, raw, ticketRec?.subject);
    if (!r) {
      trace(id, 'handler-invalid-result',
        { clientHash, ticketHash, subject: ticketRec?.subject });
      return deny(503, 'handler-invalid-result', { id });
    }

    if (spec.ticketRequired) {
      if (!r.ok) {
        const attempts = ticketRec.attempts + 1;
        const next = { ...ticketRec, attempts,
          state: attempts >= ticketRec.maxAttempts ? 'burned' : 'active' };
        delete next.mac;
        // 落账失败票据留 claimed（fail-closed），对外仍通用拒绝。
        casRecord(ticketKey, macOf(ticketRec), next);
        trace(id, 'credential-rejected',
          { clientHash, ticketHash, subject: ticketRec.subject });
        return deny(401, 'credential-rejected', { id });
      }
      const consumed = { ...ticketRec, state: 'consumed',
        consumedAt: now() };
      delete consumed.mac;
      if (!casRecord(ticketKey, macOf(ticketRec), consumed)) {
        trace(id, 'store-unavailable',
          { clientHash, ticketHash, subject: ticketRec.subject });
        return deny(503, 'store-unavailable', { id });
      }
      // forgot 验码成功 -> 签 reset-password 票据（绑定继承）。
      if (id === 'FN074' && snap.purpose === 'forgot') {
        const minted = mintTicket({ id: 'FN075',
          purpose: 'reset-password', subject: ticketRec.subject,
          clientHash: ticketRec.clientHash, ttlMs: ticketTtlMs });
        if (!minted) {
          trace(id, 'next-ticket-unavailable',
            { clientHash, ticketHash, subject: ticketRec.subject });
          return deny(503, 'next-ticket-unavailable', { id });
        }
        trace(id, 'ok', { clientHash, ticketHash,
          subject: ticketRec.subject });
        return { ok: true, allow: true, status: 200, reason: null, id,
          purpose: snap.purpose, nextTicket: minted.ticket,
          nextTicketExpiresAt: minted.expiresAt,
          sessionIssued: false, acceptance: ACCEPTANCE };
      }
      trace(id, 'ok', { clientHash, ticketHash,
        subject: ticketRec.subject });
      return { ok: true, allow: true, status: 200, reason: null, id,
        purpose: snap.purpose, subject: ticketRec.subject,
        sessionIssued: false, acceptance: ACCEPTANCE };
    }

    if (id === 'FN073') {
      // 防枚举：有账号（handler ok+subject）与无账号（ok:false）
      // 回包同形；无账号发 decoy 票据，验码必被 handler 拒绝。
      const subject = r.ok && r.subject
        ? r.subject : `decoy:${randomBytes(16).toString('hex')}`;
      const minted = mintTicket({ id: 'FN074', purpose: 'forgot',
        subject, clientHash, ttlMs: ticketTtlMs });
      if (!minted) {
        trace(id, 'store-unavailable', { clientHash });
        return deny(503, 'store-unavailable', { id });
      }
      trace(id, 'accepted', { clientHash, subject });
      return { ok: true, allow: true, status: 202, reason: null, id,
        purpose: 'forgot', ticket: minted.ticket,
        expiresAt: minted.expiresAt,
        expiresInMs: minted.expiresAt - now(),
        sessionIssued: false, acceptance: ACCEPTANCE };
    }

    if (!r.ok) {
      trace(id, 'credential-rejected', { clientHash });
      return deny(401, 'credential-rejected', { id });
    }
    trace(id, 'ok', { clientHash, subject: r.subject });
    return { ok: true, allow: true, status: 200, reason: null, id,
      purpose: snap.purpose, subject: r.subject, role: r.role,
      sessionIssued: false, acceptance: ACCEPTANCE };
  }

  function describe() {
    return { ids: PREAUTH_SPECS.map(s => s.id),
      handlersConfigured: Object.keys(handlerSnap).sort(),
      mode: storeInjected
        ? (typeof store.compareAndSet === 'function'
            ? 'persistent-store-atomic' : 'persistent-store-nonatomic')
        : 'memory-isolated',
      rateLimit: { windowMs, perClientLimit, globalLimit,
        forgotPerClientLimit, forgotGlobalLimit, kind: 'fixed-window' },
      ticket: { ttlMs: ticketTtlMs, maxAttempts: maxTicketAttempts },
      rt095: 'blocked-pending-ruling',
      acceptance: ACCEPTANCE };
  }

  const gate = Object.freeze({ attempt, issueTicket, describe,
    auditTrail: () => audit.map(e => ({ ...e })) });
  PREAUTH_GATE_BRAND.add(gate);
  return gate;
}
