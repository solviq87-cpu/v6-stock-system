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

import { createHash } from 'node:crypto';
import { permissionFor } from '../public/nova/muse-wiring-permissions.mjs';
import { planWrite } from '../public/nova/muse-wiring-write.mjs';
import { businessRejection, strictReadbackMatch } from '../public/nova/muse-wiring-runtime.mjs';
import { redactText, stripSensitive } from '../public/nova/muse-wiring-sensitive.mjs';
import { validateEnvelope, writePostcondition } from '../public/nova/muse-wiring-envelope.mjs';
import { isTruthyFlag } from '../public/nova/muse-wiring-state.mjs';

const IDEM_KEY_RE = /^[A-Za-z0-9._-]{8,128}$/;
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_MAX_ENTRIES = 10000;

const sha256Hex = (s) => createHash('sha256').update(String(s)).digest('hex');

/** 稳定序列化（键排序递归），用于载荷摘要；同载荷不同键序摘要一致。 */
export function canonicalJson(value, seen = new WeakSet()) {
  if (typeof value === 'bigint') return JSON.stringify(String(value) + 'n');
  if (value === undefined) return '"__undef"';
  if (typeof value === 'number' && !Number.isFinite(value))
    return JSON.stringify('__num:' + String(value)); // NaN/Infinity 不与 null 碰撞
  if (typeof value === 'number' && Object.is(value, -0)) return '"__num:-0"';
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (seen.has(value)) return '"[circular]"';
  seen.add(value);
  try {
    if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v, seen)).join(',')}]`;
    if (value instanceof Date) return JSON.stringify('__date:' + value.getTime());
    if (value instanceof Map) {
      const parts = [...value.entries()].map(([k, v]) =>
        `[${canonicalJson(k, seen)},${canonicalJson(v, seen)}]`).sort();
      return `{"__map":[${parts.join(',')}]}`;
    }
    if (value instanceof Set)
      return `{"__set":[${[...value].map((v) => canonicalJson(v, seen)).sort().join(',')}]}`;
    const keys = Object.keys(value).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k], seen)}`).join(',')}}`;
  } finally { seen.delete(value); }
}

export const payloadDigest = (route, body) => sha256Hex(canonicalJson({ route, body }));

/** 内存幂等存储（隔离/测试用）。生产由主工程注入持久化实现，接口相同：
 *  get(scopeKey)->record|null, set(scopeKey,record), delete(scopeKey), entries() 可选。
 *  record 只含摘要与脱敏结果，不含正文原值中的敏感字段。 */
export function createMemoryIdempotencyStore() {
  const map = new Map();
  return {
    get: (k) => map.get(k) ?? null,
    set: (k, v) => { map.set(k, v); },
    delete: (k) => { map.delete(k); },
    entries: () => [...map.entries()],
    size: () => map.size,
  };
}

const INFLIGHT_BY_STORE = new WeakMap();
function sharedInFlight(store) {
  if (!store || (typeof store !== 'object' && typeof store !== 'function'))
    return new Map();
  let m = INFLIGHT_BY_STORE.get(store);
  if (!m) { m = new Map(); INFLIGHT_BY_STORE.set(store, m); }
  return m;
}

export function createWriteExecutor({
  store = createMemoryIdempotencyStore(),
  sessionAuthority: factoryAuthority = null,
  logger = null,
  now = () => Date.now(),
  ttlMs = DEFAULT_TTL_MS,
  maxEntries = DEFAULT_MAX_ENTRIES,
  applyTimeoutMs = 30000,
  claimStore = null,
  claimWaitMs = null,
  accountAuthority = null,
  requireAccountOwnership = false,
} = {}) {
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) ttlMs = DEFAULT_TTL_MS;
  if (!Number.isFinite(maxEntries) || maxEntries < 1) maxEntries = DEFAULT_MAX_ENTRIES;
  if (!Number.isFinite(applyTimeoutMs) || applyTimeoutMs <= 0) applyTimeoutMs = 30000;
  if (!Number.isFinite(claimWaitMs) || claimWaitMs <= 0)
    claimWaitMs = applyTimeoutMs + 10000;
  maxEntries = Math.floor(maxEntries);
  const clone = (v) => { try { return JSON.parse(JSON.stringify(v)); } catch { return v; } };
  const memFallback = new Map(); // store.set 失败时内存兜底，防重放重执行
  let storedCount = 0; // store 无 entries/size 时的容量计数（本实例写入数）
  const isThenable = (v) => !!v && (typeof v === 'object' || typeof v === 'function') &&
    typeof v.then === 'function';
  // apply/readback 超时按「结果未知」处理：记录终态防重放重写，不无限占键。
  // 第五轮：超时错误携带 latePromise，迟到落库后更新幂等记录（见 trackLate），
  // 重放能看到「已迟到完成/失败」而非永远只有 timeout；外部信号（占键丢失）
  // 同样中止并按结果未知处理。
  const withTimeout = (fn, label, externalSignal = null) => {
    const ctrl = new AbortController();
    const promise = Promise.resolve().then(() => fn(ctrl.signal));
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
  // 架构收敛：inFlight 按 store 共享（WeakMap），多 executor 实例同 store
  // 并发同键只执行一次；跨进程仍须 store 原子占键（接口预留 claim）。
  const inFlight = sharedInFlight(store);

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
  function validateRecord(rec) {
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return false;
    if (typeof rec.digest !== 'string' || !/^[0-9a-f]{64}$/.test(rec.digest)) return false;
    if (!Number.isFinite(rec.createdAt) || !Number.isFinite(rec.expiresAt)) return false;
    if (rec.createdAt > now() + 60000) return false;
    if (rec.expiresAt <= rec.createdAt) return false;
    if (rec.expiresAt - rec.createdAt > 7 * 24 * 3600_000) return false;
    const o = rec.outcome;
    if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
    if (typeof o.ok !== 'boolean' || !OUTCOME_STATES.has(o.state)) return false;
    if (!Number.isSafeInteger(o.status) || o.status < 100 || o.status > 599) return false;
    if (o.ok !== (o.state === 'verified' && o.status === 200)) return false;
    if (!o.ok && o.status < 400) return false;
    return true;
  }

  function prune() {
    const t = now();
    for (const [k, rec] of memFallback)
      if (rec && t >= rec.expiresAt + DEFAULT_TTL_MS) memFallback.delete(k);
    if (typeof store.entries !== 'function') return true;
    let entries;
    try { entries = store.entries(); } catch { return false; }
    if (isThenable(entries) || !entries || typeof entries[Symbol.iterator] !== 'function')
      return false;
    for (const pair of entries) {
      if (!Array.isArray(pair)) continue;
      const [k, rec] = pair;
      if (!rec || !Number.isFinite(rec.expiresAt) || t >= rec.expiresAt) {
        try { const r = store.delete(k); if (isThenable(r)) r.catch?.(() => {}); }
        catch { /* 单条删除失败不穿透，记录留待下轮/容量口径 */ }
      }
    }
    // 未过期记录不淘汰：淘汰=同键重放重复落库。满额时新写拒绝（见 execute）。
    return true;
  }

  /**
   * execute({ session, route, body, idempotencyKey, apply, readback, verify })
   * - session: 服务端会话（来自 muse-server-auth），角色真源。
   * - apply(body, { session, route, idempotencyKey }): 主工程真实落库函数。
   * - readback({ session, route }): 写后回读；缺省则无法核对 -> 不报成功。
   * - verify(readbackValue, applyResult): 可选自定义核对，返回 true 才算核对通过。
   * 返回 { ok, state, status, replayed?, result?, readback?, reason? }，全部脱敏。
   */
  async function execute({ session, sessionAuthority, route, body, idempotencyKey, apply, readback, verify } = {}) {
    const actorHash = session?.sub ? sha256Hex(session.sub).slice(0, 12) : null;
    const deny = (status, state, reason) => {
      log('write.denied', { route: String(route ?? ''), state, actorHash });
      return { ok: false, state, status, reason };
    };

    if (!session || typeof session.sub !== 'string' || !session.sub ||
        typeof session.sid !== 'string' || !session.sid ||
        !['edit', 'view'].includes(session.role) ||
        !Number.isFinite(session.expiresAt) || now() >= session.expiresAt ||
        isTruthyFlag(session.revoked)) {
      return deny(401, 'unauthenticated', 'unauthenticated');
    }
    // fail-closed：无服务端权威核验的自报会话一律不执行（直调 executor 同口径）
    {
      const authority = sessionAuthority ?? factoryAuthority;
      const g = authority && typeof authority.gate === 'function'
        ? authority.gate({ session, now: now() }) : { ok: false };
      if (!g.ok) return deny(401, 'unauthenticated', 'unauthenticated');
      session = { ...session, role: g.role, sub: g.sub,
        accountIds: 'accountIds' in g ? g.accountIds : null };
    }
    const perm = permissionFor(session.role, 'POST', route);
    if (!perm.allow) return deny(403, 'forbidden', perm.reason);
    if (typeof idempotencyKey !== 'string' || !IDEM_KEY_RE.test(idempotencyKey)) {
      return deny(400, 'invalid', 'idempotency-key-required');
    }
    if (typeof apply !== 'function') return deny(501, 'not-registered', 'apply-not-registered');

    // idempotencyKey 不进写规格正文（planWrite 多余字段口径）；body 内同名字段剥离后校验。
    const rawBody = body == null ? {} : body;
    if (typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      return deny(400, 'invalid', 'body-must-be-object');
    }
    const { idempotencyKey: _ignored, ...cleanBody } = rawBody;
    const plan = planWrite({ route, role: session.role, body: cleanBody });
    if (!plan.ok) return deny(400, 'invalid', redactText(plan.reason));
    // 深拷贝冻结口径：调用方/apply 事后篡改 body 不得影响摘要与回读核对基准。
    const frozenBody = JSON.parse(JSON.stringify(plan.body));

    const scopeKey = sha256Hex(`${session.sub}\n${route}\n${idempotencyKey}`);
    const digest = payloadDigest(route, frozenBody);
    if (!prune())
      return deny(503, 'store-unavailable', 'idempotency-store-unavailable');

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
      if (!validateRecord(rec)) {
        log('write.store-corrupt', { route, actorHash });
        return deny(503, 'store-corrupt', 'idempotency-record-corrupt');
      }
      if (!shadow && now() >= rec.expiresAt) return null; // 已过期，可重新执行
      if (rec.digest !== digest) {
        log('write.conflict', { route, actorHash, keyHash: sha256Hex(idempotencyKey).slice(0, 12) });
        return { ok: false, state: 'conflict', status: 409, reason: 'idempotency-key-reused-with-different-payload' };
      }
      log('write.replayed', { route, state: rec.outcome.state, actorHash });
      return { ...clone(rec.outcome), replayed: true };
    };
    // 跨账户归属（第五轮）：会话 accountIds 清单优先；否则注入的
    // accountAuthority 对每次写核定（覆盖 accountId 与 id 类资源）；
    // requireAccountOwnership 时无核定来源一律拒绝。无清单/无权威且
    // 未强制时属集成义务，日志留痕不冒充已核。
    if (Array.isArray(session.accountIds) && frozenBody.accountId != null &&
        !session.accountIds.includes(frozenBody.accountId))
      return deny(403, 'forbidden', 'account-not-owned');
    if (typeof accountAuthority === 'function') {
      let verdict;
      try {
        verdict = await accountAuthority({ sub: session.sub, session, route,
          body: clone(frozenBody) });
      } catch { return deny(503, 'ownership-unavailable', 'account-ownership-unavailable'); }
      if (!(verdict === true || verdict?.ok === true))
        return deny(403, 'forbidden', 'account-not-owned');
    } else if (requireAccountOwnership && frozenBody.accountId != null &&
        !Array.isArray(session.accountIds)) {
      return deny(403, 'forbidden', 'account-ownership-unverified');
    } else if (frozenBody.accountId != null && !Array.isArray(session.accountIds)) {
      log('write.ownership-unverified', { route, actorHash });
    }
    const prior = existingOutcome();
    if (prior) return prior;

    if (inFlight.has(scopeKey)) {
      const pending = inFlight.get(scopeKey);
      if (pending.digest !== digest) {
        return { ok: false, state: 'conflict', status: 409, reason: 'idempotency-key-reused-with-different-payload' };
      }
      const outcome = await pending.promise;
      return { ...clone(outcome), replayed: true };
    }

    const claimState = { claim: null, abort: null, renewTimer: null,
      late: null, rec: null, released: false };
    const run = (async () => {
      // 容量故障面：entries 抛错已在 prune fail-closed；无 entries 时用
      // size()/本实例计数，影子记录一并计入，不再无界增长。
      {
        let alive;
        if (typeof store.entries === 'function') {
          try {
            alive = [...store.entries()].filter((p) => Array.isArray(p) &&
              validateRecord(p[1]) && now() < p[1].expiresAt).length;
          } catch { return deny(503, 'store-unavailable', 'idempotency-store-unavailable'); }
        } else if (typeof store.size === 'function') {
          try { alive = store.size(); } catch {
            return deny(503, 'store-unavailable', 'idempotency-store-unavailable');
          }
          if (!Number.isFinite(alive) || alive < 0)
            return deny(503, 'store-unavailable', 'idempotency-store-unavailable');
        } else alive = storedCount;
        if (alive + memFallback.size >= maxEntries)
          return deny(503, 'capacity', 'idempotency-store-full');
      }
      // 跨进程原子占键接线（第五轮）：注入 claimStore 后，apply 前必须
      // 原子占键；被占则轮询共享幂等记录等终态回放/冲突，超时 409
      // in-progress 不执行；占键故障 503 fail-closed。续租失败中止 apply。
      if (claimStore != null) {
        if (typeof claimStore.claim !== 'function')
          return deny(503, 'claim-unavailable', 'atomic-claim-unavailable');
        const deadline = Date.now() + claimWaitMs;
        for (;;) {
          let claim;
          try { claim = await claimStore.claim(scopeKey); }
          catch { return deny(503, 'claim-unavailable', 'atomic-claim-unavailable'); }
          if (claim?.ok === true) {
            claimState.claim = claim;
            // 双重检查：等待期间对方已落终态并释放占键时，回放不重执行
            const settled = existingOutcome();
            if (settled) {
              claimState.released = true;
              try { await claim.release?.(); } catch { /* TTL 回收 */ }
              return settled;
            }
            break;
          }
          const settled = existingOutcome();
          if (settled) return settled;
          if (Date.now() >= deadline)
            return { ok: false, state: 'in-progress', status: 409,
              reason: 'same-idempotency-key-in-progress-other-process' };
          await new Promise((r) => setTimeout(r, 25));
        }
        claimState.abort = new AbortController();
        const scheduleRenew = () => {
          const claim = claimState.claim;
          if (!claim || typeof claim.renew !== 'function' || claimState.released) return;
          const exp = claim.expiresAt;
          const delay = Number.isFinite(exp)
            ? Math.max(50, Math.min(10000, (exp - Date.now()) / 3)) : 10000;
          claimState.renewTimer = setTimeout(async () => {
            try {
              const r = await claim.renew();
              if (!r?.ok) throw new Error('renew-failed');
              scheduleRenew();
            } catch { claimState.abort?.abort(); }
          }, delay);
          claimState.renewTimer?.unref?.();
        };
        scheduleRenew();
      }
      let outcome;
      let result;
      try {
        result = await withTimeout((signal) => apply(
          JSON.parse(JSON.stringify(frozenBody)),
          { session, route, idempotencyKey, signal,
            fencingToken: claimState.claim?.fencingToken ??
              claimState.claim?.gen ?? null,
            deadlineAt: now() + applyTimeoutMs }),
          'apply', claimState.abort?.signal ?? null);
      } catch (err) {
        outcome = {
          ok: false, state: 'error-unknown', status: 500,
          reason: redactText((err && err.message) || err),
          lateSettlement: err?.latePromise ? 'pending' : undefined,
          note: 'apply 抛错/超时，结果未知；已记录终态，重放不重执行，须先核对是否已落库再决定重试（禁止直接换键重写）',
        };
        const done = finish(outcome);
        if (err?.latePromise) trackLate(err.latePromise);
        return done;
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
      if (typeof readback !== 'function') {
        outcome = {
          ok: false, state: 'readback-failed', status: 502,
          result: stripSensitive(result), reason: 'readback-not-registered',
          note: '无回读核对不报成功',
        };
        return finish(outcome);
      }
      let back;
      try {
        back = await withTimeout((signal) => readback({ session, route, signal }),
          'readback', claimState.abort?.signal ?? null);
      } catch (err) {
        outcome = {
          ok: false, state: 'readback-failed', status: 502,
          result: stripSensitive(result),
          reason: redactText((err && err.message) || err),
        };
        return finish(outcome);
      }
      if (businessRejection(back) ||
          !validateEnvelope(Array.isArray(back) ? { items: back } : back).ok) {
        outcome = {
          ok: false, state: 'readback-failed', status: 502,
          result: stripSensitive(result), readback: stripSensitive(back),
          reason: 'readback-envelope-rejected',
        };
        return finish(outcome);
      }
      const post = writePostcondition(route, frozenBody, back, { ack: result });
      let verified;
      try {
        // verify 不能覆盖后置条件失败/空回读（echo 不 verified）
        verified = post.ok && (typeof verify === 'function'
          ? verify(back, result) === true
          : (strictReadbackMatch(frozenBody, back) || post.sufficient === true));
      } catch { verified = false; }
      outcome = verified
        ? { ok: true, state: 'verified', status: 200, result: stripSensitive(result), readback: stripSensitive(back) }
        : {
            ok: false, state: 'readback-mismatch', status: 502,
            result: stripSensitive(result), readback: stripSensitive(back),
            reason: post.ok ? 'readback-mismatch' : `postcondition-failed: ${post.reason}`,
          };
      return finish(outcome);

      function persist(rec, countNew = false) {
        try {
          const r = store.set(scopeKey, rec);
          if (isThenable(r)) { r.catch?.(() => {}); throw new Error('async-store'); }
          // 写后验读：set 静默无-op/写坏时落影子，防重放重执行
          const backRec = store.get(scopeKey);
          if (isThenable(backRec) || !validateRecord(backRec) ||
              backRec.digest !== digest) throw new Error('store-verify-failed');
          memFallback.delete(scopeKey);
          if (countNew) storedCount++;
        } catch { memFallback.set(scopeKey, rec); }
      }
      function finish(o) {
        const t = now();
        const rec = { digest, createdAt: t, expiresAt: t + ttlMs,
          outcome: clone(stripSensitive(o)) };
        claimState.rec = rec;
        persist(rec, true);
        o = clone(o);
        log('write.done', { route, state: o.state, actorHash, keyHash: sha256Hex(idempotencyKey).slice(0, 12) });
        return o;
      }
      // 迟到落库追踪：apply 超时/占键丢失后实际 settle 时更新记录，
      // 重放可见 lateSettlement=completed-unverified/failed，不再误判
      // 「没落库」而换键重写；占键续租保持到迟到 settle（上限 claimWaitMs）。
      function trackLate(latePromise) {
        claimState.late = Promise.resolve(latePromise).then(
          () => 'completed-unverified', () => 'failed').then((settlement) => {
          const rec = claimState.rec;
          if (rec) {
            rec.outcome = { ...rec.outcome, lateSettlement: settlement,
              lateAt: now(),
              note: settlement === 'completed-unverified'
                ? 'apply 已迟到完成但未经回读核对；禁止换键重写，须核对落库状态'
                : 'apply 迟到失败；禁止直接换键重写，须核对是否部分落库' };
            persist(rec);
          }
          log('write.late-settled', { route, state: settlement, actorHash });
        }).catch(() => {});
      }
    })();

    inFlight.set(scopeKey, { digest, promise: run });
    const releaseClaim = async () => {
      if (claimState.released) return;
      claimState.released = true;
      if (claimState.renewTimer) clearTimeout(claimState.renewTimer);
      try {
        await Promise.race([
          Promise.resolve().then(() => claimState.claim?.release?.()),
          new Promise((r) => { const t = setTimeout(r, 2000); t?.unref?.(); }),
        ]);
      } catch { /* 释放失败靠占键 TTL 过期回收 */ }
    };
    try {
      return clone(await run);
    } finally {
      inFlight.delete(scopeKey);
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

  return { execute, prune };
}
