// 隔离服务端写入执行器：权限（服务端会话角色）→ 写规格校验 → 幂等 → 执行 → 回读核对。
//
// 口径：
// 1. 写规格复用 planWrite 单一真源（必填/动作枚举/多余字段/敏感字段/金额数量校验），
//    角色只取服务端会话，body.role 等自报字段会被多余字段校验拒绝、且永不参与授权。
// 2. 幂等键必填（8..128 字符），按 (sub, route, key) 作用域；同键同载荷重放返回
//    首次结果且不再执行 apply；同键异载荷返回 conflict 且不执行（防键复用篡改）。
// 3. apply 抛错视为结果未知（可能已部分落库）：记录该终态，重放不重执行，
//    调用方须换新幂等键重试——宁可要求换键，不可重复落库。
// 4. 回读核对默认 strictReadbackMatch（写入标量须在回读中同键同值出现），
//    不一致/回读失败一律 ok:false，绝不报成功；该终态同样入幂等记录防重放重写。
// 5. 敏感字段不落日志/存储：结果与回读经 stripSensitive 后才返回与入幂等记录；
//    日志只记事件/路由/状态/主体哈希/幂等键哈希，不记正文、token 与原值。
// 6. 权限/规格拒绝不入幂等记录（无副作用，且不让攻击者毒化他人的键）。
// 7. 崩溃窗口（batch23b H1）：apply 前先持久化 MAC 意图记录
//    （kind:'intent'，digest+in-progress 终态形 outcome），终态落库
//    覆盖同一 scopeKey。进程在 apply 后/终态前死亡，同键重试见意图
//    未终态一律 error-unknown/409 不重执行；异 digest conflict。
//    意图与终态同 TTL：过期后 prune 回收、允许同键重新执行（与终态
//    过期口径一致，TTL 内防重放）。batch70 L10-02：意图记录未确认
//    落盘（set+验读任一失败）禁止 apply、返 503 store-unavailable，
//    不落内存影子冒充已保护（apply 未执行，可同键重试）；终态落盘
//    未确认时影子只防同进程重放、绝不报 verified（降 error-unknown）。
//    无 store（或显式注入内存 store）为显式内存模式，终态标注
//    durability:'memory-only'；有 store 且确认落盘标注 'store-confirmed'，
//    影子标注 'memory-shadow'。
// 8. 记录完整性（第六/七轮）：记录恒带 HMAC-SHA256 MAC（绑定
//    scope/digest/时间/outcome），伪造规整 verified 记录无有效 MAC 一律
//    503 store-corrupt。未注入 recordSecret 时按 store 对象共享进程内
//    临时密钥（同进程多 executor 同 store 可互验，外部预置/伪造记录
//    必拒）；跨进程/持久化重启后旧记录 MAC 不符将 fail-closed，集成方
//    须注入固定 recordSecret（≥32 字节）才能跨进程重放——
//    executor.recordMac 如实标注 hmac-sha256 / hmac-sha256-ephemeral。

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
// batch22 P6：同 store 多 executor 重入同键死锁检测（模块级共享）
const reentry = new AsyncLocalStorage();
import { permissionFor } from '../public/nova/muse-wiring-permissions.mjs';
import { planWrite, writeVerification, expandedTooLarge } from '../public/nova/muse-wiring-write.mjs';
import { businessRejection, strictReadbackMatch } from '../public/nova/muse-wiring-runtime.mjs';
import { redactText, stripSensitive } from '../public/nova/muse-wiring-sensitive.mjs';
import { validateEnvelope } from '../public/nova/muse-wiring-envelope.mjs';
import { isTruthyFlag } from '../public/nova/muse-wiring-state.mjs';

const IDEM_KEY_RE = /^[A-Za-z0-9._-]{8,128}$/;
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_TTL_MS = 7 * 24 * 3600_000;
const DEFAULT_MAX_ENTRIES = 10000;
const MAX_OUTCOME_BYTES = 64 * 1024;
// batch27b：apply 结果/回读进信封与回读核对前的迭代预扫描上限——
// 旧口径 5 万行回读在 envelope/strict/strip 多轮递归扫描耗时 46s+
// （apply 已落库、请求挂死、占键续租）。超限落终态如实拒绝核对，
// 不把超大明细塞进 outcome（存储上限另有 MAX_OUTCOME_BYTES）。
const MAX_APPLY_RESULT_NODES = 5_000;
const MAX_APPLY_RESULT_CHARS = 1024 * 1024;
const MAX_APPLY_RESULT_DEPTH = 64;
function payloadTooLarge(root) {
  // batch28b：展开计数（共享引用重复计）——旧 WeakSet 去重让 DAG
  // apply 结果/回读绕过上限后在 strip/信封展开爆炸（深度 12 实测 4s）。
  return expandedTooLarge(root, { maxNodes: MAX_APPLY_RESULT_NODES,
    maxChars: MAX_APPLY_RESULT_CHARS, maxDepth: MAX_APPLY_RESULT_DEPTH });
}
// 第十七轮：正文单次快照克隆——展开计数与克隆同一遍，每属性只读
// 一次。旧口径 expandedTooLarge 预扫描先读嵌套 getter、深克隆再读，
// getter 翻转让校验对象与 apply 对象分叉（batch24b 回归实测失败）。
function snapshotJsonBody(root, { maxNodes, maxChars, maxDepth }) {
  const OMIT = Symbol('omit');
  const ancestors = new Set();
  let nodes = 0, chars = 0;
  const tooLarge = () => { throw new RangeError('body-too-large'); };
  const addNode = (d) => { if (d > maxDepth || ++nodes > maxNodes) tooLarge(); };
  const addChars = (n) => { chars += n; if (chars > maxChars) tooLarge(); };
  function visit(value, depth) {
    if (value === undefined || typeof value === 'function' ||
        typeof value === 'symbol') return OMIT;
    if (typeof value === 'bigint' ||
        (typeof value === 'number' && !Number.isFinite(value)))
      throw new TypeError('body-non-finite');
    if (value === null || typeof value === 'number' ||
        typeof value === 'boolean') { addNode(depth); return value; }
    if (typeof value === 'string') {
      addNode(depth); addChars(value.length); return value;
    }
    if (value instanceof Map || value instanceof Set)
      throw new TypeError('body-not-serializable');
    if (value instanceof Date) {
      addNode(depth); const iso = value.toISOString();
      addChars(iso.length); return iso;
    }
    if (ancestors.has(value)) throw new TypeError('body-circular');
    addNode(depth); ancestors.add(value);
    try {
      if (Array.isArray(value)) {
        if (value.length > maxNodes) tooLarge();
        const clone = new Array(value.length);
        for (let i = 0; i < value.length; i++) {
          const copied = visit(value[i], depth + 1);
          clone[i] = copied === OMIT ? null : copied;
        }
        return clone;
      }
      const clone = {};
      for (const key of Object.keys(value)) {
        const copied = visit(value[key], depth + 1);
        if (copied !== OMIT) {
          addChars(key.length);
          Object.defineProperty(clone, key, { value: copied,
            enumerable: true, writable: true, configurable: true });
        }
      }
      return clone;
    } finally { ancestors.delete(value); }
  }
  const result = visit(root, 0);
  return result === OMIT ? undefined : result;
}
const sha256Hex = (s) => createHash('sha256').update(String(s)).digest('hex');

/** 稳定序列化（键排序递归），用于载荷摘要；同载荷不同键序摘要一致。 */
export function canonicalJson(value, seen = new WeakSet()) {
  // batch25b：非 JSON 类型用 JSON 语法外裸标签，与同形字符串不碰撞；
  // JSON 安全值输出不变（既有幂等记录 digest/MAC 不失效）。
  if (typeof value === 'bigint') return '~i' + String(value);
  if (value === undefined) return '~u';
  if (typeof value === 'number' && !Number.isFinite(value))
    return '~n' + String(value); // NaN/Infinity 不与 null 碰撞
  if (typeof value === 'number' && Object.is(value, -0)) return '~n-0';
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (seen.has(value)) return '"[circular]"';
  seen.add(value);
  try {
    if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v, seen)).join(',')}]`;
    if (value instanceof Date) return '~d' + value.getTime();
    if (value instanceof Map) {
      const parts = [...value.entries()].map(([k, v]) =>
        `[${canonicalJson(k, seen)},${canonicalJson(v, seen)}]`).sort();
      return `~m[${parts.join(',')}]`;
    }
    if (value instanceof Set)
      return `~s[${[...value].map((v) => canonicalJson(v, seen)).sort().join(',')}]`;
    const keys = Object.keys(value).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k], seen)}`).join(',')}}`;
  } finally { seen.delete(value); }
}

export const payloadDigest = (route, body) => sha256Hex(canonicalJson({ route, body }));

/** 内存幂等存储（隔离/测试用）。生产由主工程注入持久化实现，接口相同：
 *  get(scopeKey)->record|null, set(scopeKey,record), delete(scopeKey), entries() 可选。
 *  record 只含摘要与脱敏结果，不含正文原值中的敏感字段。 */
const MEMORY_STORES = new WeakSet();
export function createMemoryIdempotencyStore() {
  const map = new Map();
  const store = {
    get: (k) => map.get(k) ?? null,
    set: (k, v) => { map.set(k, v); },
    delete: (k) => { map.delete(k); },
    entries: () => [...map.entries()],
    size: () => map.size,
  };
  MEMORY_STORES.add(store);
  return store;
}

// 同 store 对象共享 inFlight 与容量预留（多 executor 实例并发不同键
// 也不超 maxEntries）；不同 store 门面包装同一后端时不共享，跨进程/跨
// 门面必须注入 claimStore 原子占键（集成义务）。
const SHARED_BY_STORE = new WeakMap();
function sharedState(store) {
  if (!store || (typeof store !== 'object' && typeof store !== 'function'))
    return { inFlight: new Map(), reserved: new Set(), ephemeralRecordSecret: null, ownRecords: new Map() };
  let s = SHARED_BY_STORE.get(store);
  if (!s) { s = { inFlight: new Map(), reserved: new Set(), ephemeralRecordSecret: null, ownRecords: new Map() }; SHARED_BY_STORE.set(store, s); }
  return s;
}

export function createWriteExecutor(rawOpts = {}) {
  let {
  store = null,
  sessionAuthority: factoryAuthority = null,
  logger = null,
  now = () => Date.now(),
  ttlMs = DEFAULT_TTL_MS,
  maxEntries = DEFAULT_MAX_ENTRIES,
  applyTimeoutMs = 30000,
  claimStore = null,
  claimWaitMs = null,
  accountAuthority = null,
  accountAuthorityTimeoutMs = null,
  requireAccountOwnership = true, // 第七轮 H6：默认强制归属核定，漏配不放行跨账户写；显式 false 才降级（集成须知情）
  recordSecret = null,
  } = rawOpts ?? {};
  // batch93：注入 store 须实现 get/set/delete——此前 {}/
  // 字符串 store 照单全收且 durability 误报 'store'，
  // 假持久化冒充落盘；maxEntries 天文值使容量门失效。
  if (store != null && (typeof store !== 'object' && typeof store !== 'function' ||
      typeof store.get !== 'function' || typeof store.set !== 'function' ||
      typeof store.delete !== 'function'))
    throw new Error('write-executor: store 须实现 get/set/delete（假 store 不冒充持久化）');
  if (typeof now !== 'function')
    throw new Error('write-executor: now 必须为函数');
  // batch70：无 store = 显式内存模式（单进程，终态标注 memory-only）；
  // 有 store 则意图/终态必须 set+验读确认，失败不得靠影子报 verified。
  const memoryOnly = store == null ||
    ((typeof store === 'object' || typeof store === 'function') &&
      MEMORY_STORES.has(store));
  if (store == null) store = createMemoryIdempotencyStore();
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) ttlMs = DEFAULT_TTL_MS;
  if (ttlMs > MAX_TTL_MS) ttlMs = MAX_TTL_MS;
  if (!Number.isFinite(maxEntries) || maxEntries < 1) maxEntries = DEFAULT_MAX_ENTRIES;
  if (!Number.isFinite(applyTimeoutMs) || applyTimeoutMs <= 0) applyTimeoutMs = 30000;
  if (!Number.isFinite(claimWaitMs) || claimWaitMs <= 0)
    claimWaitMs = applyTimeoutMs + 10000;
  if (!Number.isFinite(accountAuthorityTimeoutMs) || accountAuthorityTimeoutMs <= 0)
    accountAuthorityTimeoutMs = Math.min(applyTimeoutMs, 3000);
  // batch25b：超时钳制防 setTimeout 溢出(>2^31-1 变 1ms 误超时)
  applyTimeoutMs = Math.min(applyTimeoutMs, 2147483647);
  claimWaitMs = Math.min(claimWaitMs, 2147483647);
  accountAuthorityTimeoutMs = Math.min(accountAuthorityTimeoutMs, 2147483647);
  maxEntries = Math.min(Math.floor(maxEntries), 1000000);
  let recordSecretBuf = null;
  if (recordSecret != null) {
    recordSecretBuf = typeof recordSecret === 'string'
      ? Buffer.from(recordSecret, 'utf8')
      : Buffer.isBuffer(recordSecret) ? Buffer.from(recordSecret) : null;
    if (!recordSecretBuf || recordSecretBuf.length < 32)
      throw new Error('write-executor: recordSecret 必须由集成方注入且不少于 32 字节');
  }
  const recordMac = (scopeKey, rec) => createHmac('sha256', recordSecretBuf)
    .update(canonicalJson({ scopeKey, digest: rec.digest, id: rec.id ?? null,
      ...(rec.kind != null ? { kind: rec.kind } : {}),
      createdAt: rec.createdAt, expiresAt: rec.expiresAt, outcome: rec.outcome }))
    .digest('hex');
  const clone = (v) => { try { return JSON.parse(JSON.stringify(v)); } catch { return v; } };
  const memFallback = new Map(); // store.set 失败时内存兜底，防重放重执行
  let lastClaimPruneAt = 0; // batch28b claim tombstone 节流回收
  // batch23b M3：store 无 entries/size 时按本进程自有记录到期表计数，
  // 过期即回收（旧 storedCount 只增不减致永久 capacity）。同 store
  // 对象多 executor 共享；不同门面同后端无 entries 时不可见，残余登记。
  const ownRecords = sharedState(store).ownRecords;
  const isThenable = (v) => !!v && (typeof v === 'object' || typeof v === 'function') &&
    typeof v.then === 'function';
  // apply/readback 超时按「结果未知」处理：记录终态防重放重写，不无限占键。
  // 第五轮：超时错误携带 latePromise，迟到落库后更新幂等记录（见 trackLate），
  // 重放能看到「已迟到完成/失败」而非永远只有 timeout；外部信号（占键丢失）
  // 同样中止并按结果未知处理。
  const withTimeout = (fn, label, externalSignal = null) => {
    const ctrl = new AbortController();
    // batch26b：占键已丢失/已中止时绝不调用 fn——旧实现微任务无条件
    // 调用，abort 先到仍执行 apply 副作用。
    const promise = Promise.resolve().then(() => {
      if (externalSignal?.aborted || ctrl.signal.aborted)
        throw Object.assign(new Error(label + '-aborted-claim-lost'),
          { code: 'claim-lost' });
      return fn(ctrl.signal);
    });
    promise.catch(() => {}); // 超时胜出后迟到拒绝不产生 unhandledRejection
    let timer = null;
    let onExternal = null;
    const racers = [promise, new Promise((_, rej) => {
      timer = setTimeout(() => {
        ctrl.abort();
        rej(Object.assign(new Error(label + '-timeout'),
          { code: 'timeout', latePromise: promise }));
      }, applyTimeoutMs);
      timer?.unref?.();
    })];
    if (externalSignal) {
      racers.push(new Promise((_, rej) => {
        onExternal = () => {
          ctrl.abort();
          rej(Object.assign(new Error(label + '-aborted-claim-lost'),
            { code: 'claim-lost', latePromise: promise }));
        };
        if (externalSignal.aborted) onExternal();
        else externalSignal.addEventListener('abort', onExternal, { once: true });
      }));
    }
    return Promise.race(racers).finally(() => {
      if (timer) clearTimeout(timer);
      if (externalSignal && onExternal)
        externalSignal.removeEventListener?.('abort', onExternal);
    });
  };
  const shared = sharedState(store);
  const { inFlight, reserved } = shared;
  // 第七轮清登记中风险：未注入 recordSecret 不再无 MAC 裸奔。
  // 临时密钥按 store 对象共享（同进程多实例互验），不落盘不外泄。
  const recordSecretInjected = !!recordSecretBuf;
  // 跨进程占键（claimStore）意味着多进程共享记录：临时密钥各进程不同
  // 必致 MAC 不符，构造期强制注入固定 recordSecret，不静默降级。
  if (claimStore && !recordSecretInjected)
    throw new Error('write-executor: 注入 claimStore 跨进程时必须同时注入固定 recordSecret');
  // batch21 中风险：claimStore 能力校验构造期 fail-closed
  if (claimStore != null && typeof claimStore.claim !== 'function')
    throw new Error('write-executor: claimStore 必须实现 claim(scopeKey)');
  if (accountAuthority != null && typeof accountAuthority !== 'function')
    throw new Error('write-executor: accountAuthority 必须是函数');
  if (factoryAuthority != null && typeof factoryAuthority.gate !== 'function')
    throw new Error('write-executor: sessionAuthority 必须实现 gate()');
  if (!recordSecretBuf) {
    if (!shared.ephemeralRecordSecret)
      shared.ephemeralRecordSecret = randomBytes(32);
    recordSecretBuf = shared.ephemeralRecordSecret;
  }

  const log = (event, fields) => {
    if (typeof logger !== 'function') return;
    try {
      logger(redactText(JSON.stringify({ at: now(), event, ...fields })));
    } catch { /* 日志失败不影响业务判定 */ }
  };

  // 存储记录形状校验（第五轮）：毒化/损坏记录（伪造 verified、远期过期、
  // outcome 缺失/矛盾）一律 fail-closed 503，不回放、不重执行、不抛错穿透。
  const OUTCOME_STATES = new Set(['verified', 'rejected', 'invalid-ack',
    'readback-failed', 'readback-mismatch', 'error-unknown']);
  function validateRecord(rec, scopeKey = null) {
    try { return validateRecordInner(rec, scopeKey); } catch { return false; }
  }
  function validateRecordInner(rec, scopeKey = null) {
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return false;
    if (typeof rec.digest !== 'string' || !/^[0-9a-f]{64}$/.test(rec.digest)) return false;
    if (rec.kind != null && rec.kind !== 'intent') return false;
    if (rec.id != null && (typeof rec.id !== 'string' || rec.id.length > 64)) return false;
    if (!Number.isFinite(rec.createdAt) || !Number.isFinite(rec.expiresAt)) return false;
    if (rec.createdAt > now() + 60000) return false;
    if (rec.expiresAt <= rec.createdAt) return false;
    if (rec.expiresAt - rec.createdAt > MAX_TTL_MS) return false;
    const o = rec.outcome;
    if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
    if (typeof o.ok !== 'boolean' || !OUTCOME_STATES.has(o.state)) return false;
    if (!Number.isSafeInteger(o.status) || o.status < 100 || o.status > 599) return false;
    if (o.ok !== (o.state === 'verified' && o.status === 200)) return false;
    if (!o.ok && o.status < 400) return false;
    let outcomeBytes;
    try { outcomeBytes = Buffer.byteLength(JSON.stringify(o), 'utf8'); }
    catch { return false; }
    if (outcomeBytes > MAX_OUTCOME_BYTES) return false;
    if (rec.mac != null &&
        (typeof rec.mac !== 'string' || !/^[0-9a-f]{64}$/.test(rec.mac))) return false;
    // 注入 recordSecret 时 MAC 必验：缺失/伪造规整记录一律损坏 fail-closed。
    // scopeKey 未知（容量/prune 扫描）时只验形状，命中键路径必带 scope 验 MAC。
    if (scopeKey != null) {
      if (typeof rec.mac !== 'string') return false;
      const expected = Buffer.from(recordMac(scopeKey, rec), 'utf8');
      const given = Buffer.from(rec.mac, 'utf8');
      if (given.length !== expected.length || !timingSafeEqual(given, expected))
        return false;
    }
    return true;
  }

  function prune() {
    const t = now();
    for (const [k, exp] of ownRecords) if (t >= exp) ownRecords.delete(k);
    for (const [k, rec] of memFallback)
      if (validateRecord(rec, k) && t >= rec.expiresAt + DEFAULT_TTL_MS)
        memFallback.delete(k);
    if (typeof store.entries !== 'function') return true;
    let entries;
    try { entries = store.entries(); } catch { return false; }
    if (isThenable(entries) || !entries || typeof entries[Symbol.iterator] !== 'function')
      return false;
    try {
    for (const pair of entries) {
      if (!Array.isArray(pair)) continue;
      let k, rec;
      try { [k, rec] = pair; } catch { continue; }
      // 只删规整且已过期记录；损坏记录（expiresAt 非有限/形状或 MAC 不符）
      // 保留并在命中时 503 store-corrupt，绝不删后重执行（防毒化绕过幂等）。
      // batch28b：先便宜判过期，未过期不做 validateRecord 的
      // outcome stringify+HMAC——旧口径每 execute 全表验 MAC，
      // 1500 条单写 105ms、填满二次方（实测填 1500 条 36s）。
      let exp; try { exp = rec?.expiresAt; } catch { continue; }
      if (Number.isFinite(exp) && t >= exp &&
          validateRecord(rec, typeof k === 'string' ? k : null)) {
        try { const r = store.delete(k); if (isThenable(r)) r.catch?.(() => {}); }
        catch { /* 单条删除失败不穿透，记录留待下轮/容量口径 */ }
      }
    }
    } catch { return false; } // batch25b：迭代器中途抛错如实 503，不抛穿 execute
    // 未过期记录不淘汰：淘汰=同键重放重复落库。满额时新写拒绝（见 execute）。
    return true;
  }

  /**
   * execute({ session, route, body, idempotencyKey, apply, readback, verify })
   * - session: 服务端会话（来自 muse-server-auth），角色真源。
   * - apply(body, { session, route, idempotencyKey }): 主工程真实落库函数。
   * - readback({ session, route, signal, body, ack, idempotencyKey,
   *     fencingToken }): 写后回读（batch70 增补上下文，向后兼容）；
   *     缺失在 apply 前拒绝（batch26b）。body/ack 为隔离副本。
   * - verify(readbackValue, applyResult): 可选自定义核对，返回 true 才算核对通过。
   * 返回 { ok, state, status, replayed?, result?, readback?, reason? }，全部脱敏。
   */
  async function execute(rawArgs = {}) {
    let { session, sessionAuthority, route, body, idempotencyKey, apply, readback, verify } = rawArgs ?? {};
    // batch26b：route 单次字符串快照——String 对象/毒化 toString 曾让
    // permission/plan 按 '/api/holdings' 放行、而 route=== 字符串判定
    // （账户归属/receiver-read/paper）全部落空，apply 照常落库。
    // batch28b：数组/toString 对象路由不强转（实测 ['/api/paper']
    // 曾 verified，绕 permissionFor 严格口径）；String 对象保留
    // batch26b 快照口径走归属守卫。
    route = typeof route === 'string' ? route
      : route instanceof String ? String(route) : '';
    let actorHash = null;
    try { actorHash = session?.sub ? sha256Hex(session.sub).slice(0, 12) : null; }
    catch { actorHash = null; }
    const deny = (status, state, reason) => {
      log('write.denied', { route: String(route ?? ''), state, actorHash });
      return { ok: false, state, status, reason };
    };

    // batch24b：身份字段单次捕获，spread 毒化 getter 翻转 sid 曾把
    // 他人 sid 注入 apply 上下文；后续只用捕获值+gate 真源组装。
    let sessionSane = false;
    let cap = null;
    try {
      // 身份字段为 accessor（getter 翻转）一律拒绝：合法会话是数据属性，
      // 计数型 getter 可对任意固定读序分别喂 gate 与捕获值。
      if (session && typeof session === 'object') {
        for (const k of ['sub', 'sid', 'role', 'expiresAt', 'revoked', 'accountIds']) {
          let obj = session;
          while (obj && obj !== Object.prototype) {
            const d = Object.getOwnPropertyDescriptor(obj, k);
            if (d) {
              if (d.get || d.set) throw new Error('session-accessor');
              break;
            }
            obj = Object.getPrototypeOf(obj);
          }
        }
      }
      cap = { sub: session?.sub, sid: session?.sid, role: session?.role,
        expiresAt: session?.expiresAt, revoked: session?.revoked };
      sessionSane = !!session && typeof cap.sub === 'string' && !!cap.sub &&
        typeof cap.sid === 'string' && !!cap.sid &&
        ['edit', 'view'].includes(cap.role) &&
        Number.isFinite(cap.expiresAt) && now() < cap.expiresAt &&
        !isTruthyFlag(cap.revoked);
    } catch { sessionSane = false; }
    if (!sessionSane) {
      return deny(401, 'unauthenticated', 'unauthenticated');
    }
    const originalSession = session;
    let gateAuthority = null;
    const recheckSession = () => {
      try {
        if (isTruthyFlag(originalSession.revoked) ||
            !Number.isFinite(originalSession.expiresAt) ||
            now() >= originalSession.expiresAt) return false;
        const g = gateAuthority?.gate({ session: originalSession, now: now() });
        return !!g?.ok;
      } catch { return false; }
    };
    // fail-closed：无服务端权威核验的自报会话一律不执行（直调 executor 同口径）
    {
      // 工厂 authority 钉死：单次调用不得覆盖为自建权威（batch21 中风险）
      if (factoryAuthority != null && sessionAuthority != null &&
          sessionAuthority !== factoryAuthority)
        return deny(401, 'unauthenticated', 'unauthenticated');
      const authority = factoryAuthority ?? sessionAuthority;
      gateAuthority = authority;
      const g = authority && typeof authority.gate === 'function'
        ? authority.gate({ session, now: now() }) : { ok: false };
      if (!g.ok) return deny(401, 'unauthenticated', 'unauthenticated');
      const extra = {};
      try {
        for (const [k, v] of Object.entries(originalSession))
          if (!['sub', 'sid', 'role', 'expiresAt', 'revoked', 'accountIds']
            .includes(k)) extra[k] = v;
      } catch { /* 毒化附加字段丢弃，身份字段以捕获/gate 为准 */ }
      session = { ...extra, sid: cap.sid, expiresAt: cap.expiresAt,
        revoked: cap.revoked, role: g.role, sub: g.sub,
        accountIds: 'accountIds' in g ? g.accountIds : null };
    }
    const perm = permissionFor(session.role, 'POST', route);
    if (!perm.allow) return deny(403, 'forbidden', perm.reason);
    if (typeof idempotencyKey !== 'string' || !IDEM_KEY_RE.test(idempotencyKey)) {
      return deny(400, 'invalid', 'idempotency-key-required');
    }
    if (typeof apply !== 'function') return deny(501, 'not-registered', 'apply-not-registered');
    // batch26b：readback 缺失在 apply 前拒绝——旧口径先落库再报
    // readback-failed，无回读核对的写不应产生副作用。verify 形态
    // 非法同样预检，不静默降级严格核对掩盖集成错误。
    if (typeof readback !== 'function')
      return deny(501, 'not-registered', 'readback-not-registered');
    if (verify != null && typeof verify !== 'function')
      return deny(400, 'invalid', 'verify-must-be-function');
    // batch26b：回调（accountAuthority/apply/readback）只拿会话副本，
    // apply 改写 session.sub/accountIds 不得污染后续归属复核/回读身份。
    const sessionForCallback = () => ({ ...session,
      accountIds: Array.isArray(session.accountIds)
        ? [...session.accountIds] : session.accountIds });

    // idempotencyKey 不进写规格正文（planWrite 多余字段口径）；body 内同名字段剥离后校验。
    const rawBody = body == null ? {} : body;
    if (typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      return deny(400, 'invalid', 'body-must-be-object');
    }
    const { idempotencyKey: _ignored, ...cleanBody } = rawBody;
    // 第十七轮：展开计数与深克隆单遍完成（snapshotJsonBody），
    // DAG 不爆炸且嵌套 getter 只读一次，校验/摘要/apply 同一份。
    let clonedBody;
    try {
      clonedBody = snapshotJsonBody(cleanBody,
        { maxNodes: 20000, maxChars: 256 * 1024, maxDepth: 64 });
    } catch (e) {
      return deny(400, 'invalid',
        e instanceof RangeError ? 'body-too-large' : 'body-not-serializable');
    }
    const plan = planWrite({ route, role: session.role, body: clonedBody });
    if (!plan.ok) return deny(400, 'invalid', redactText(plan.reason));
    // 深拷贝冻结口径：调用方/apply 事后篡改 body 不得影响摘要与回读核对基准。
    const frozenBody = JSON.parse(JSON.stringify(plan.body));

    const scopeKey = sha256Hex(`${session.sub}\n${route}\n${idempotencyKey}`);
    const digest = payloadDigest(route, frozenBody);
    if (!prune())
      return deny(503, 'store-unavailable', 'idempotency-store-unavailable');
    // batch28b：claim tombstone 按幂等 TTL 为 retention 节流回收
    // （记录过期后同键本就允许重执行，fencing 代次随之重置口径
    // 一致）；回收失败不影响本次写，靠下轮节流重试。
    if (claimStore && typeof claimStore.prune === 'function' &&
        now() - lastClaimPruneAt >= 60_000) {
      lastClaimPruneAt = now();
      Promise.resolve()
        .then(() => claimStore.prune({ retentionMs: ttlMs }))
        .catch(() => {});
    }
    // batch24b：executing 重入在 accountAuthority/prior 之前拦截——
    // 旧顺序内层先触发 authority，authority 再重入可递归放大且
    // 产生归属核定副作用；同 scope 的 ALS 上下文只来自外层 apply，
    // 不构成未授权主体探测面。
    {
      const entry = reentry.getStore()?.get(scopeKey);
      if (entry?.executing) {
        if (entry.digest !== digest)
          return { ok: false, state: 'conflict', status: 409, reason: 'idempotency-key-reused-with-different-payload' };
        return { ok: false, state: 'error-unknown', status: 409,
          reason: 'same-idempotency-key-reentrant-in-progress',
          note: '同键写正在执行（重入），结果未知；禁止换键重写，同键重试查终态' };
      }
    }

    const readExisting = () => {
      const shadow = memFallback.get(scopeKey) ?? null;
      if (shadow) return { rec: shadow, shadow: true };
      let rec;
      try { rec = store.get(scopeKey); } catch { return { error: true }; }
      if (isThenable(rec)) { rec.catch?.(() => {}); return { error: true }; }
      return { rec: rec ?? null, shadow: false };
    };
    // 既有记录判定：损坏/毒化 fail-closed；影子记录过期也不重执行。
    const existingOutcome = () => {
      const { rec, shadow, error } = readExisting();
      if (error) return deny(503, 'store-unavailable', 'idempotency-store-unavailable');
      if (!rec) return null;
      if (!validateRecord(rec, scopeKey)) {
        log('write.store-corrupt', { route, actorHash });
        return deny(503, 'store-corrupt', 'idempotency-record-corrupt');
      }
      if (!shadow && now() >= rec.expiresAt) return null; // 已过期，可重新执行
      if (rec.digest !== digest) {
        log('write.conflict', { route, actorHash, keyHash: sha256Hex(idempotencyKey).slice(0, 12) });
        return { ok: false, state: 'conflict', status: 409, reason: 'idempotency-key-reused-with-different-payload' };
      }
      if (rec.kind === 'intent') {
        // batch23b H1：意图未终态（崩溃窗口/在途跨进程）不重执行
        log('write.intent-unknown', { route, actorHash });
        return { ...clone(rec.outcome), replayed: true, _intent: true };
      }
      log('write.replayed', { route, state: rec.outcome.state, actorHash });
      return { ...clone(rec.outcome), replayed: true };
    };
    // receiver read 不是写：不执行 apply、不入幂等、不 verified。
    if (route === '/api/opportunity-radar/receiver' && frozenBody.action === 'read')
      return deny(400, 'invalid', 'receiver-read-not-a-write');
    // 跨账户归属（第六轮收敛省略绕过）：id 类资源（holdings remove/update
    // 的 id、alerts ack/update 等的 id、lock revoke id、pending req）与
    // 无 accountId 的账户动作（holdings 全动作、paper 全动作、lock prune）
    // 必须有核定来源——accountAuthority 传 id 资源核定，或会话 accountIds
    // 清单核 accountId。requireAccountOwnership 时无核定来源一律拒绝
    // （含省略 accountId 只传 id、以及 id 资源仅靠自报 accountId）；
    // paper 动作 accountId 必填或权威核定（非 require 亦然）。
    // 非 require 且无核定来源：日志 ownership-unverified，不冒充已核。
    const idResource =
      (route === '/api/holdings' && frozenBody.id != null) ||
      (route === '/api/risk-workbench/alerts' && frozenBody.id != null) ||
      route === '/api/lock/revoke' || route === '/api/lock/pending-approve';
    const accountScoped =
      route === '/api/holdings' || route === '/api/paper' ||
      route === '/api/lock/devices' || idResource;
    if (Array.isArray(session.accountIds) && frozenBody.accountId != null &&
        !session.accountIds.includes(frozenBody.accountId))
      return deny(403, 'forbidden', 'account-not-owned');
    const checkAccountAuthority = async () => {
      const ctrl = new AbortController();
      let timer = null;
      try {
        const verdict = await Promise.race([
          Promise.resolve().then(() => accountAuthority({
            sub: session.sub, session: sessionForCallback(), route, body: clone(frozenBody),
            signal: ctrl.signal, deadlineAt: now() + accountAuthorityTimeoutMs })),
          new Promise((_, rej) => {
            timer = setTimeout(() => {
              ctrl.abort();
              rej(new Error('account-authority-timeout'));
            }, accountAuthorityTimeoutMs);
            timer?.unref?.();
          }),
        ]);
        return verdict === true || verdict?.ok === true;
      } finally { if (timer) clearTimeout(timer); }
    };
    if (typeof accountAuthority === 'function') {
      let owned;
      try { owned = await checkAccountAuthority(); }
      catch { return deny(503, 'ownership-unavailable', 'account-ownership-unavailable'); }
      if (!owned) return deny(403, 'forbidden', 'account-not-owned');
      // batch22 P11：authority 等待期间会话吊销不执行 apply
      if (!recheckSession()) return deny(401, 'unauthenticated', 'unauthenticated');
    } else if (route === '/api/paper' && frozenBody.accountId == null) {
      return deny(403, 'forbidden', 'paper-account-ownership-unverified');
    } else if (requireAccountOwnership && accountScoped &&
        (idResource || frozenBody.accountId == null ||
         !Array.isArray(session.accountIds))) {
      return deny(403, 'forbidden', 'account-ownership-unverified');
    } else if ((frozenBody.accountId != null && !Array.isArray(session.accountIds)) ||
        (accountScoped && (idResource || frozenBody.accountId == null))) {
      log('write.ownership-unverified', { route, actorHash });
    }
    // batch23b H3：等待回放（inFlight/claim settled）返回前复核会话与
    // 账户归属，等待期吊销/归属移除不回放 verified 终态。
    const replayGate = async () => {
      if (!recheckSession())
        return deny(401, 'unauthenticated', 'unauthenticated');
      if (typeof accountAuthority === 'function') {
        let owned;
        try { owned = await checkAccountAuthority(); }
        catch { return deny(503, 'ownership-unavailable', 'account-ownership-unavailable'); }
        if (!owned) return deny(403, 'forbidden', 'account-not-owned');
        if (!recheckSession())
          return deny(401, 'unauthenticated', 'unauthenticated');
      }
      return null;
    };
    const prior = existingOutcome();
    // 意图在途且有等待通道（同进程 inFlight / 跨进程 claim）时等待
    // 终态回放，不立即 error-unknown；无通道（崩溃残留）直接返回。
    if (prior && !(prior._intent && (claimStore != null || inFlight.has(scopeKey)))) {
      const { _intent, ...rest } = prior;
      return rest;
    }

    const reentryEntry = reentry.getStore()?.get(scopeKey);
    const reentrant = reentryEntry != null;
    // batch23b H2：apply/readback 回调内重入同键——异载荷 conflict、
    // 同载荷 error-unknown，均不重执行（旧实现跳过 inFlight 与
    // digest 检查致双 apply）。claim 阶段重入（占键回调内另一
    // executor 先 settle，batch22 P6）尚未 apply，仍放行。
    if (reentrant && reentryEntry.executing) {
      if (reentryEntry.digest !== digest)
        return { ok: false, state: 'conflict', status: 409, reason: 'idempotency-key-reused-with-different-payload' };
      return { ok: false, state: 'error-unknown', status: 409,
        reason: 'same-idempotency-key-reentrant-in-progress',
        note: '同键写正在执行（重入），结果未知；禁止换键重写，同键重试查终态' };
    }
    if (inFlight.has(scopeKey) && !reentrant) {
      const pending = inFlight.get(scopeKey);
      if (pending.digest !== digest) {
        return { ok: false, state: 'conflict', status: 409, reason: 'idempotency-key-reused-with-different-payload' };
      }
      const outcome = await pending.promise;
      const gateFail = await replayGate();
      if (gateFail) return gateFail;
      return { ...clone(outcome), replayed: true };
    }
    // 容量同步预留（第六轮）：检查与预留同临界段完成（无 await 间隔），
    // 并发不同键按预留计数不超 maxEntries；损坏未过期记录计入容量
    // （expiresAt 非有限或未到期即占位，仅规整已过期不计）。
    {
      let alive;
      if (typeof store.entries === 'function') {
        // batch28b：单遍便宜计数不物化全表数组（prune 已便宜化，
        // 此处只读 expiresAt/reserved，不验 MAC 不 stringify）
        try {
          alive = 0;
          for (const pair of store.entries()) {
            if (!Array.isArray(pair)) { alive++; continue; }
            let k, rec;
            try { [k, rec] = pair; } catch { alive++; continue; }
            if (reserved.has(k)) continue;
            if (!rec || typeof rec !== 'object') { alive++; continue; }
            try {
              if (!Number.isFinite(rec.expiresAt) || now() < rec.expiresAt)
                alive++;
            } catch { alive++; }
          }
        } catch { return deny(503, 'store-unavailable', 'idempotency-store-unavailable'); }
      } else if (typeof store.size === 'function') {
        try { alive = store.size(); } catch {
          return deny(503, 'store-unavailable', 'idempotency-store-unavailable');
        }
        if (!Number.isFinite(alive) || alive < 0)
          return deny(503, 'store-unavailable', 'idempotency-store-unavailable');
      } else {
        prune();
        alive = [...ownRecords.keys()].filter((k) => !memFallback.has(k) && !reserved.has(k)).length;
      }
      if (alive + [...memFallback.keys()].filter((k) => !reserved.has(k)).length + reserved.size >= maxEntries)
        return deny(503, 'capacity', 'idempotency-store-full');
      reserved.add(scopeKey);
    }

    const claimState = { claim: null, abort: null, renewTimer: null,
      late: null, rec: null, released: false,
      fencingToken: null, releaseFn: null, renewFn: null };
    const reentryMap = new Map(reentry.getStore() ?? []);
    if (!reentrant) reentryMap.set(scopeKey, { digest, executing: false });
    const run = reentry.run(reentryMap, () => (async () => {
      // 跨进程原子占键接线（第五轮）：注入 claimStore 后，apply 前必须
      // 原子占键；被占则轮询共享幂等记录等终态回放/冲突，超时 409
      // in-progress 不执行；占键故障 503 fail-closed。续租失败中止 apply。
      if (claimStore != null) {
        if (typeof claimStore.claim !== 'function')
          return deny(503, 'claim-unavailable', 'atomic-claim-unavailable');
        const deadline = Date.now() + claimWaitMs;
        for (;;) {
          let claim;
          try {
            // claim 调用本身有截止：挂死不无限占请求；迟到占键成功立即释放
            const claimPromise = Promise.resolve()
              .then(() => claimStore.claim(scopeKey));
            let timedOut = false;
            claimPromise.then((late) => {
              if (timedOut && late?.ok === true)
                Promise.resolve().then(() => late.release?.()).catch(() => {});
            }, () => {});
            let timer = null;
            try {
              claim = await Promise.race([
                claimPromise,
                new Promise((_, rej) => {
                  timer = setTimeout(() => {
                    timedOut = true;
                    rej(new Error('claim-timeout'));
                  }, Math.max(1, deadline - Date.now()));
                  timer?.unref?.();
                }),
              ]);
            } finally { if (timer) clearTimeout(timer); }
          } catch (err) {
            if (err?.message === 'claim-timeout' ||
                /mutex timeout/i.test(String(err?.message || err)))
              return { ok: false, state: 'in-progress', status: 409,
                reason: 'atomic-claim-timeout' };
            return deny(503, 'claim-unavailable', 'atomic-claim-unavailable');
          }
          if (claim?.ok === true) {
            // batch70 L10-03：claim 形状单次捕获校验——release/renew
            // 须为函数、fencingToken 非空（字符串非空白或有限非零数，
            // 兼容原子占键 gen 形）、expiresAt 未来有限数。不合格
            // 503 fail-closed、不 apply（尽力 release 后靠 TTL 回收）。
            let shapeOk = false;
            try {
              const releaseFn = claim.release;
              const renewFn = claim.renew;
              const fencingToken = claim.fencingToken;
              const expiresAt = claim.expiresAt;
              shapeOk = typeof releaseFn === 'function' &&
                typeof renewFn === 'function' &&
                ((typeof fencingToken === 'string' &&
                    fencingToken.trim().length > 0) ||
                  (typeof fencingToken === 'number' &&
                    Number.isFinite(fencingToken) && fencingToken !== 0)) &&
                Number.isFinite(expiresAt) && expiresAt > Date.now();
              if (shapeOk) {
                claimState.fencingToken = fencingToken;
                claimState.releaseFn = releaseFn;
                claimState.renewFn = renewFn;
              } else if (typeof releaseFn === 'function') {
                claimState.releaseFn = releaseFn;
              }
            } catch { shapeOk = false; }
            claimState.claim = claim;
            if (!shapeOk) {
              claimState.released = true;
              try {
                await Promise.race([
                  Promise.resolve().then(() =>
                    claimState.releaseFn?.call(claim)),
                  new Promise((r) => { const t = setTimeout(r, 500); t?.unref?.(); }),
                ]);
              } catch { /* TTL 回收 */ }
              return deny(503, 'claim-unavailable',
                'atomic-claim-shape-invalid');
            }
            // 双重检查：等待期间对方已落终态并释放占键时，回放不重执行
            const settled = existingOutcome();
            if (settled) {
              claimState.released = true;
              // batch22 P6：release 挂死不挂请求，超时靠 TTL 回收
              try {
                await Promise.race([
                  Promise.resolve().then(() => claimState.releaseFn?.call(claim)),
                  new Promise((r) => { const t = setTimeout(r, 500); t?.unref?.(); }),
                ]);
              } catch { /* TTL 回收 */ }
              // batch23b H3：等待后复核再回放（意图残留同口径）
              const { _intent, ...settledRest } = settled;
              return (await replayGate()) ?? settledRest;
            }
            // batch22 P1：占键等待期间会话吊销，拿到占键也不执行
            if (!recheckSession()) {
              claimState.released = true;
              try {
                await Promise.race([
                  Promise.resolve().then(() => claimState.releaseFn?.call(claim)),
                  new Promise((r) => { const t = setTimeout(r, 500); t?.unref?.(); }),
                ]);
              } catch { /* TTL 回收 */ }
              return deny(401, 'unauthenticated', 'unauthenticated');
            }
            break;
          }
          const settled = existingOutcome();
          if (settled && !settled._intent)
            return (await replayGate()) ?? settled;
          if (Date.now() >= deadline) {
            if (settled?._intent) {
              const { _intent, ...intentRest } = settled;
              return (await replayGate()) ?? intentRest;
            }
            return { ok: false, state: 'in-progress', status: 409,
              reason: 'same-idempotency-key-in-progress-other-process' };
          }
          await new Promise((r) => setTimeout(r, 25));
        }
        claimState.abort = new AbortController();
        const scheduleRenew = () => {
          const claim = claimState.claim;
          if (!claim || typeof claimState.renewFn !== 'function' || claimState.released) return;
          let exp;
          try { exp = claim.expiresAt; } catch { claimState.abort?.abort(); return; }
          const delay = Number.isFinite(exp)
            ? Math.max(50, Math.min(10000, (exp - Date.now()) / 3)) : 10000;
          claimState.renewTimer = setTimeout(async () => {
            try {
              // batch23b M7：renew 慢成功不误中止——race 截止以 claim
              // expiresAt 为界（旧实现以续租间隔 delay 为界，renew
              // 耗时超 delay 但未过期即 abort apply）。
              const expAt = Number.isFinite(claim.expiresAt)
                ? claim.expiresAt : Date.now() + delay;
              let timer = null;
              const r = await Promise.race([
                Promise.resolve().then(() => claimState.renewFn.call(claim)),
                new Promise((_, rej) => {
                  timer = setTimeout(() => rej(new Error('renew-timeout')),
                    Math.max(50, expAt - Date.now()));
                  timer?.unref?.();
                }),
              ]).finally(() => { if (timer) clearTimeout(timer); });
              if (!r?.ok) throw new Error('renew-failed');
              if (!claimState.released) scheduleRenew();
            } catch { claimState.abort?.abort(); }
          }, delay);
          claimState.renewTimer?.unref?.();
        };
        scheduleRenew();
      }
      let outcome;
      let result;
      // batch22 P1：apply 前最后复核（无 claimStore 路径同样）
      if (!recheckSession())
        return deny(401, 'unauthenticated', 'unauthenticated');
      // batch23b H1/H2：apply 前持久化 MAC 意图记录并标记重入
      // executing；崩溃后同键见意图 error-unknown 不重执行。
      {
        const t = now();
        const intentConfirmed = persist(
          { kind: 'intent', digest, id: randomBytes(12).toString('hex'),
            createdAt: t, expiresAt: t + ttlMs,
            outcome: { ok: false, state: 'error-unknown', status: 409,
              durability: memoryOnly ? 'memory-only' : 'store-confirmed',
              reason: 'apply-intent-in-progress-outcome-unknown',
              note: 'apply 意图已落库但终态未确认（可能崩溃/在途），结果未知；禁止换键重写，同键重试查终态并先核对是否已落库' } },
          { shadowOnFailure: false });
        if (!intentConfirmed) {
          // batch70 L10-02：意图未确认落盘禁止 apply。apply 未执行，
          // 不留影子毒化该键；store 恢复后可同键重试（若 set 实际
          // 已写入而验读失败，重试会见意图记录 error-unknown 不重执行）。
          log('write.intent-store-unavailable', { route, actorHash });
          return { ...deny(503, 'store-unavailable',
              'idempotency-store-unavailable'),
            note: '意图记录未确认落盘（set/验读失败），apply 未执行；store 恢复后同键重试' };
        }
        const entry = reentryMap.get(scopeKey);
        if (entry) entry.executing = true;
      }
      try {
        result = await withTimeout((signal) => apply(
          JSON.parse(JSON.stringify(frozenBody)),
          { session: sessionForCallback(), route, idempotencyKey, signal,
            fencingToken: claimState.fencingToken,
            deadlineAt: now() + applyTimeoutMs }),
          'apply', claimState.abort?.signal ?? null);
      } catch (err) {
        outcome = {
          ok: false, state: 'error-unknown', status: 500,
          reason: redactText(String((err && err.message) || err).slice(0, 8192)),
          lateSettlement: err?.latePromise ? 'pending' : undefined,
          note: 'apply 抛错/超时，结果未知；已记录终态，重放不重执行，须先核对是否已落库再决定重试（禁止直接换键重写）',
        };
        const done = finish(outcome);
        if (err?.latePromise) trackLate(err.latePromise);
        return done;
      }
      if (payloadTooLarge(result)) {
        outcome = {
          ok: false, state: 'invalid-ack', status: 502, truncated: true,
          reason: 'apply-result-too-large',
          note: 'apply 结果超大小/深度上限，未做回读核对；已记录终态，禁止换键重写，须核对是否已落库',
        };
        return finish(outcome);
      }
      const ackEnv = validateEnvelope(result, { kind: 'ack' });
      if (!ackEnv.ok) {
        outcome = {
          ok: false,
          state: ackEnv.state === 'rejected' ? 'rejected' : 'invalid-ack',
          status: ackEnv.state === 'rejected' ? 422 : 502,
          result: stripSensitive(result),
          reason: redactText(ackEnv.reason),
        };
        return finish(outcome);
      }
      const READBACK_NOTE = 'apply 已执行但回读失败/未知，禁止换键重写；' +
        '同键重放查终态，先核对是否已落库再决定重试';
      if (typeof readback !== 'function') {
        outcome = {
          ok: false, state: 'readback-failed', status: 502,
          result: stripSensitive(result), reason: 'readback-not-registered',
          note: READBACK_NOTE,
        };
        return finish(outcome);
      }
      let back;
      try {
        back = await withTimeout((signal) => readback(
          { session: sessionForCallback(), route, signal,
            // batch70 L10-10：增补核对上下文（隔离副本，改写不污染
            // outcome/摘要基准），旧回调忽略新字段向后兼容。
            body: JSON.parse(JSON.stringify(frozenBody)),
            ack: (() => { try {
              return JSON.parse(JSON.stringify(result));
            } catch { return stripSensitive(result); } })(),
            idempotencyKey,
            fencingToken: claimState.fencingToken }),
          'readback', claimState.abort?.signal ?? null);
      } catch (err) {
        outcome = {
          ok: false, state: 'readback-failed', status: 502,
          result: stripSensitive(result),
          reason: redactText(String((err && err.message) || err).slice(0, 8192)),
          note: READBACK_NOTE,
        };
        return finish(outcome);
      }
      if (payloadTooLarge(back)) {
        outcome = {
          ok: false, state: 'readback-failed', status: 502, truncated: true,
          result: stripSensitive(result), reason: 'readback-too-large',
          note: READBACK_NOTE,
        };
        return finish(outcome);
      }
      if (businessRejection(back) ||
          !validateEnvelope(Array.isArray(back) ? { items: back } : back).ok) {
        outcome = {
          ok: false, state: 'readback-failed', status: 502,
          result: stripSensitive(result), readback: stripSensitive(back),
          reason: 'readback-envelope-rejected',
          note: READBACK_NOTE,
        };
        return finish(outcome);
      }
      // batch22 P4：apply/readback 期间会话吊销或账户归属移除，
      // 不 verified（apply 可能已落，终态 error-unknown 禁止换键重写）
      if (!recheckSession()) {
        outcome = {
          ok: false, state: 'error-unknown', status: 403,
          result: stripSensitive(result), readback: stripSensitive(back),
          reason: 'session-revoked-mid-write',
          note: 'apply 已执行但会话中途吊销，结果未知；已记录终态，禁止直接换键重写，须先核对是否已落库',
        };
        return finish(outcome);
      }
      if (typeof accountAuthority === 'function') {
        let ownedAfter;
        try { ownedAfter = await checkAccountAuthority(); }
        catch { ownedAfter = false; }
        if (!ownedAfter) {
          outcome = {
            ok: false, state: 'error-unknown', status: 403,
            result: stripSensitive(result), readback: stripSensitive(back),
            reason: 'account-ownership-removed-mid-write',
            note: 'apply 已执行但账户归属中途移除，结果未知；已记录终态，禁止直接换键重写，须先核对是否已落库',
          };
          return finish(outcome);
        }
      }
      // batch70 L10-05：账户复核等待窗口内会话吊销/过期或 claim
      // 中止，复核后立即再检（finish 内还有统一最后一检兜底
      // verify 回调等后续窗口）。
      if (!recheckSession() || claimState.abort?.signal.aborted) {
        outcome = {
          ok: false, state: 'error-unknown', status: 403,
          result: stripSensitive(result), readback: stripSensitive(back),
          reason: claimState.abort?.signal.aborted
            ? 'claim-lost-mid-write' : 'session-revoked-mid-write',
          note: 'apply 已执行但写后复核窗口内会话吊销/过期或占键丢失，结果未知；已记录终态，禁止直接换键重写，须先核对是否已落库',
        };
        return finish(outcome);
      }
      // batch25b：回读核对异常收敛为终态 readback-mismatch，
      // 不抛穿致只有 intent 无终态。
      let post = { ok: false, reason: 'readback-verification-error' };
      let verified = false;
      try {
        post = writeVerification(route, frozenBody, back, result);
        const strictOk = strictReadbackMatch(frozenBody, back);
        // batch26b：verify 只拿隔离副本——JSON 克隆失败（BigInt/循环）
        // 时 clone() 回退原引用，verify 改写曾污染 outcome 回读。
        const verifyClone = (v) => {
          try { return JSON.parse(JSON.stringify(v)); }
          catch { return stripSensitive(v); }
        };
        verified = post.ok && (typeof verify === 'function'
          ? verify(verifyClone(back), verifyClone(result)) === true
          : (strictOk || post.sufficient === true));
      } catch { verified = false; }
      outcome = verified
        ? { ok: true, state: 'verified', status: 200, result: stripSensitive(result), readback: stripSensitive(back) }
        : {
            ok: false, state: 'readback-mismatch', status: 502,
            result: stripSensitive(result), readback: stripSensitive(back),
            reason: post.ok ? 'readback-mismatch' : `postcondition-failed: ${post.reason}`,
            note: READBACK_NOTE,
          };
      return finish(outcome);

      // 返回 true 仅当 set+验读均确认。shadowOnFailure=false（意图
      // 记录）失败不留影子；终态失败留影子防同进程重放重执行，
      // 但影子不得支撑 verified（见 finish）。
      function persist(rec, { shadowOnFailure = true } = {}) {
        rec = { ...rec, mac: recordMac(scopeKey, rec) };
        claimState.rec = rec;
        try {
          const r = store.set(scopeKey, rec);
          if (isThenable(r)) { r.catch?.(() => {}); throw new Error('async-store'); }
          // 写后验读：set 静默无-op/写坏/仍是旧意图时落影子，防重放
          // 重执行（batch23b：验 id+kind，终态未覆盖意图不得误判落盘）
          const backRec = store.get(scopeKey);
          if (isThenable(backRec) || !validateRecord(backRec, scopeKey) ||
              backRec.digest !== digest || backRec.id !== rec.id ||
              (backRec.kind ?? null) !== (rec.kind ?? null))
            throw new Error('store-verify-failed');
          memFallback.delete(scopeKey);
          ownRecords.set(scopeKey, rec.expiresAt);
          return true;
        } catch {
          if (shadowOnFailure) memFallback.set(scopeKey, rec);
          else memFallback.delete(scopeKey);
          ownRecords.delete(scopeKey);
          return false;
        }
      }
      // outcome 大小上限：超限截断 result/readback 明细（保留状态/原因/
      // note），存储与返回同口径，防大回读撑爆幂等存储。
      function capOutcome(o) {
        const clean = clone(stripSensitive(o));
        // batch23b M6：超大 reason/note 先截断，防撑爆记录致
        // validateRecord 判 store-corrupt（重放 503 且毒化该键）
        for (const k of ['reason', 'note'])
          if (typeof clean[k] === 'string' && clean[k].length > 4096)
            clean[k] = clean[k].slice(0, 4096) + '…[truncated]';
        const bytesOf = (v) => {
          try { return Buffer.byteLength(JSON.stringify(v), 'utf8'); }
          catch { return MAX_OUTCOME_BYTES + 1; }
        };
        if (bytesOf(clean) <= MAX_OUTCOME_BYTES) return clean;
        const { result, readback, ...rest } = clean;
        const capped = { ...rest, truncated: true,
          note: [rest.note, 'outcome 超大小上限，result/readback 明细已截断']
            .filter(Boolean).join('；') };
        if (bytesOf(capped) <= MAX_OUTCOME_BYTES) return capped;
        // 仍超限（其它大字符串字段）：收敛为最小终态形，保 ok/state/status
        return { ok: capped.ok, state: capped.state, status: capped.status,
          ...(typeof capped.durability === 'string'
            ? { durability: capped.durability } : {}),
          reason: typeof capped.reason === 'string'
            ? capped.reason.slice(0, 512) : 'outcome-truncated',
          truncated: true,
          note: 'outcome 超大小上限，明细已截断；禁止换键重写，同键重试查终态' };
      }
      function finish(o) {
        // batch70 L10-03/05：finish 前统一最后一检——拟 verified 时
        // claim 已中止/租约已过期、或会话吊销/过期（覆盖账户复核
        // 后与 verify 回调窗口），一律降 error-unknown 不报成功。
        if (o?.ok === true && o?.state === 'verified') {
          let claimLost = !!claimState.abort?.signal.aborted;
          if (!claimLost && claimState.claim) {
            try {
              const exp = claimState.claim.expiresAt;
              if (!Number.isFinite(exp) || exp <= Date.now())
                claimLost = true;
            } catch { claimLost = true; }
          }
          if (claimLost || !recheckSession()) {
            o = { ...o, ok: false, state: 'error-unknown',
              status: claimLost ? 409 : 403,
              reason: claimLost
                ? 'claim-lost-mid-write' : 'session-revoked-mid-write',
              note: 'apply 已执行但 finish 前复检失败（占键丢失/会话吊销或过期），结果未知；已记录终态，禁止直接换键重写，须先核对是否已落库' };
          }
        }
        const t = now();
        let capped = capOutcome({ ...o,
          durability: memoryOnly ? 'memory-only' : 'store-confirmed' });
        const rec = { digest, id: randomBytes(12).toString('hex'),
          createdAt: t, expiresAt: t + ttlMs, outcome: capped };
        if (!persist(rec)) {
          // batch70 L10-02：终态未确认落盘，内存影子不得 verified。
          capped = capOutcome(capped.ok && capped.state === 'verified'
            ? { ...capped, ok: false, state: 'error-unknown', status: 503,
                durability: 'memory-shadow',
                reason: 'terminal-record-not-confirmed',
                note: 'apply 已执行但终态记录未确认落盘，结果未知；禁止换键重写，同键重试查终态并先核对是否已落库' }
            : { ...capped, durability: 'memory-shadow' });
          // 影子记录与返回同口径（重放不回 verified/旧标注）。
          persist({ digest, id: randomBytes(12).toString('hex'),
            createdAt: t, expiresAt: t + ttlMs, outcome: capped });
        }
        log('write.done', { route, state: capped.state, actorHash, keyHash: sha256Hex(idempotencyKey).slice(0, 12) });
        return clone(capped);
      }
      // 迟到落库追踪：apply 超时/占键丢失后实际 settle 时更新记录，
      // 重放可见 lateSettlement=completed-unverified/failed，不再误判
      // 「没落库」而换键重写；占键续租保持到迟到 settle（上限 claimWaitMs）。
      function trackLate(latePromise) {
        const recId = claimState.rec?.id ?? null;
        const recCreatedAt = claimState.rec?.createdAt ?? null;
        claimState.late = Promise.resolve(latePromise).then(
          () => 'completed-unverified', () => 'failed').then((settlement) => {
          const rec = claimState.rec;
          if (rec) {
            // 代次守卫：记录过期后同键已重新执行产生更新记录时，迟到
            // settle 不得覆盖新记录（否则新终态被旧 error-unknown 顶掉，
            // 下次重放误判过期再重执行）。
            const { rec: current, error } = readExisting();
            const superseded = !error && current &&
              ((recId && current.id && current.id !== recId) ||
               (!current.id && Number.isFinite(current.createdAt) &&
                recCreatedAt != null && current.createdAt > recCreatedAt));
            if (superseded) {
              log('write.late-settle-superseded', { route, state: settlement, actorHash });
              return;
            }
            const updated = { ...rec,
              expiresAt: Math.min(rec.createdAt + MAX_TTL_MS,
                Math.max(rec.expiresAt, now() + ttlMs)),
              outcome: { ...rec.outcome, lateSettlement: settlement,
                lateAt: now(),
                note: settlement === 'completed-unverified'
                  ? 'apply 已迟到完成但未经回读核对；禁止换键重写，须核对落库状态'
                  : 'apply 迟到失败；禁止直接换键重写，须核对是否部分落库' } };
            if (!persist(updated))
              persist({ ...updated, id: randomBytes(12).toString('hex'),
                outcome: { ...updated.outcome,
                  durability: 'memory-shadow' } });
          }
          log('write.late-settled', { route, state: settlement, actorHash });
        }).catch(() => {});
      }
    })());

    if (!reentrant) inFlight.set(scopeKey, { digest, promise: run });
    const releaseClaim = async () => {
      if (claimState.released) return;
      claimState.released = true;
      if (claimState.renewTimer) clearTimeout(claimState.renewTimer);
      try {
        await Promise.race([
          Promise.resolve().then(() => claimState.releaseFn?.call(claimState.claim)),
          new Promise((r) => { const t = setTimeout(r, 2000); t?.unref?.(); }),
        ]);
      } catch { /* 释放失败靠占键 TTL 过期回收 */ }
    };
    try {
      return clone(await run);
    } finally {
      if (!reentrant) {
        inFlight.delete(scopeKey);
        reserved.delete(scopeKey);
      }
      if (claimState.late) {
        // 迟到落库未 settle 前不释放占键（续租保持），上限 claimWaitMs
        Promise.race([claimState.late,
          new Promise((r) => { const t = setTimeout(r, claimWaitMs); t?.unref?.(); })])
          .then(releaseClaim).catch(() => {});
      } else {
        await releaseClaim();
      }
    }
  }

  return { execute, prune,
    durability: memoryOnly ? 'memory-only' : 'store',
    recordMac: recordSecretInjected ? 'hmac-sha256' : 'hmac-sha256-ephemeral' };
}
