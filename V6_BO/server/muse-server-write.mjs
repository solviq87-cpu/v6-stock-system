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
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (seen.has(value)) return '"[circular]"';
  seen.add(value);
  if (Array.isArray(value)) { const r = `[${value.map((v) => canonicalJson(v, seen)).join(',')}]`; seen.delete(value); return r; }
  const keys = Object.keys(value).sort();
  const r = `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k], seen)}`).join(',')}}`; seen.delete(value); return r;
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
} = {}) {
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) ttlMs = DEFAULT_TTL_MS;
  if (!Number.isFinite(maxEntries) || maxEntries < 1) maxEntries = DEFAULT_MAX_ENTRIES;
  if (!Number.isFinite(applyTimeoutMs) || applyTimeoutMs <= 0) applyTimeoutMs = 30000;
  maxEntries = Math.floor(maxEntries);
  const clone = (v) => { try { return JSON.parse(JSON.stringify(v)); } catch { return v; } };
  const memFallback = new Map(); // store.set 失败时内存兜底，防重放重执行
  // apply/readback 超时按「结果未知」处理：记录终态防重放重写，不无限占键。
  const withTimeout = async (fn, label) => {
    let timer = null;
    const ctrl = new AbortController();
    try {
      return await Promise.race([
        Promise.resolve().then(() => fn(ctrl.signal)),
        new Promise((_, rej) => {
          timer = setTimeout(() => { ctrl.abort(); rej(new Error(label + '-timeout')); }, applyTimeoutMs);
          timer?.unref?.();
        }),
      ]);
    } finally { if (timer) clearTimeout(timer); }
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

  function prune() {
    const t = now();
    for (const [k, rec] of memFallback)
      if (rec && t >= rec.expiresAt + DEFAULT_TTL_MS) memFallback.delete(k);
    if (typeof store.entries !== 'function') return;
    let entries;
    try { entries = store.entries(); } catch { return; }
    for (const [k, rec] of entries) {
      if (!rec || !Number.isFinite(rec.expiresAt) || t >= rec.expiresAt) store.delete(k);
    }
    // 未过期记录不淘汰：淘汰=同键重放重复落库。满额时新写拒绝（见 execute）。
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
      session = { ...session, role: g.role, sub: g.sub };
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
    prune();

    const shadow = memFallback.get(scopeKey) ?? null;
    let existing = shadow;
    if (!existing) { try { existing = store.get(scopeKey); }
      catch { return deny(503, 'store-unavailable', 'idempotency-store-unavailable'); } }
    // 影子记录（store.set 失败兜底）过期也不重执行：它证明已执行过，
    // 过期重放只回放/冲突，防每次重放重复落库。
    if (existing && (shadow || now() < existing.expiresAt)) {
      if (existing.digest !== digest) {
        log('write.conflict', { route, actorHash, keyHash: sha256Hex(idempotencyKey).slice(0, 12) });
        return { ok: false, state: 'conflict', status: 409, reason: 'idempotency-key-reused-with-different-payload' };
      }
      log('write.replayed', { route, state: existing.outcome.state, actorHash });
      return { ...clone(existing.outcome), replayed: true };
    }

    if (inFlight.has(scopeKey)) {
      const pending = inFlight.get(scopeKey);
      if (pending.digest !== digest) {
        return { ok: false, state: 'conflict', status: 409, reason: 'idempotency-key-reused-with-different-payload' };
      }
      const outcome = await pending.promise;
      return { ...clone(outcome), replayed: true };
    }

    if (typeof store.entries === 'function') {
      let alive = 0;
      try { alive = store.entries().filter(([, r]) => r && now() < r.expiresAt).length; } catch { alive = 0; }
      if (alive + memFallback.size >= maxEntries)
        return deny(503, 'capacity', 'idempotency-store-full');
    }
    const run = (async () => {
      let outcome;
      let result;
      try {
        result = await withTimeout((signal) => apply(JSON.parse(JSON.stringify(frozenBody)), { session, route, idempotencyKey, signal }), 'apply');
      } catch (err) {
        outcome = {
          ok: false, state: 'error-unknown', status: 500,
          reason: redactText((err && err.message) || err),
          note: 'apply 抛错/超时，结果未知；已记录终态，重放不重执行，须先核对是否已落库再决定重试（禁止直接换键重写）',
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
        back = await withTimeout((signal) => readback({ session, route, signal }), 'readback');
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

      function finish(o) {
        const t = now();
        const rec = { digest, createdAt: t, expiresAt: t + ttlMs,
          outcome: clone(stripSensitive(o)) };
        try { store.set(scopeKey, rec); memFallback.delete(scopeKey); }
        catch { memFallback.set(scopeKey, rec); }
        o = clone(o);
        log('write.done', { route, state: o.state, actorHash, keyHash: sha256Hex(idempotencyKey).slice(0, 12) });
        return o;
      }
    })();

    inFlight.set(scopeKey, { digest, promise: run });
    try {
      return clone(await run);
    } finally {
      inFlight.delete(scopeKey);
    }
  }

  return { execute, prune };
}
