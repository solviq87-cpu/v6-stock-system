// batch71 线09 独立修复方案模块（未接共享代码，待中央集成）：
// 写链三项剩余——(1) 前端幂等键保留 30 分钟 vs 服务端记录 TTL
// 默认 24 小时（可配至 7 天）；(2) inFlight 在未知终态后无条件
// 释放且新显式键覆盖旧键；(3) proof 类型标注不统一。
//
// 设计口径：
// - 保留期下限对齐服务端默认 TTL（24h），服务端回传 expiresAt /
//   ttlMs 更长时跟随延长，绝不静默缩短；超 7 天上限如实标
//   aligned:false 交集成方裁决，不假装对齐。
// - inFlight 只管并发：未知终态后释放并发锁以允许「同键探查
//   终态」，但意图进入 quarantine（隔离）：同 scope 换新键
//   （含显式键）一律拒绝且不覆盖旧键，直到同键探查得到已知
//   终态或保留期（已与服务端 TTL 对齐）届满。
// - 已知未落库（POST 前拒绝，或服务端/前端显式 notApplied:true）
//   与成功终态才释放键，允许下一次有意同正文操作（如 toggle）。
//   无 notApplied 证据的 rejected 按未知处理（fail-closed），
//   集成时须给 POST 前 deny 路径补 notApplied 标记。
// - proof 由通道（channel）推导，永不采信入参自报 proof：
//   simulated / isolated / local / frontend-readback /
//   server-recorded / none。countsAsReal 仅服务端 verified 且
//   durability='store-confirmed' 时为 true；前端 done/verified、
//   隔离、模拟、本地、内存模式服务端结果均不计真实签收。
// - 持久化只存 scopeHash（调用方对 idempotencyScope 做 SHA-256
//   后传入）+ 键 + 状态 + 期限，不存正文/actor/route 明文，
//   跨刷新恢复 quarantine；storage 为注入适配器
//   {load():string|null, save(string)}，本模块不直触
//   localStorage（敏感值不进本地存储的既有口径下，键与哈希
//   的落盘位置由集成方按其存储策略决定）。

import { payloadRejection } from './muse-wiring-state.mjs';
export const WRITE_GUARD_RETENTION_MS = 24 * 60 * 60 * 1000;
export const WRITE_GUARD_MAX_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
export const WRITE_GUARD_SKEW_MS = 5 * 60 * 1000;
// 与服务端/前端既有正则同口径；中央集成时应收敛为单一真源导入，
// 本独立模块不 import 共享文件以免并行线互相覆盖。
const KEY_RE = /^[A-Za-z0-9._-]{8,128}$/;
const SCOPE_HASH_RE = /^[0-9a-f]{32,128}$/i;
export const isGuardKey = (v) => typeof v === 'string' && KEY_RE.test(v);

export const WRITE_PROOF = Object.freeze({
  SIMULATED: 'simulated',
  ISOLATED: 'isolated',
  LOCAL: 'local',
  FRONTEND_READBACK: 'frontend-readback',
  SERVER_RECORDED: 'server-recorded',
  NONE: 'none',
});

const SUCCESS_STATES = new Set(['done', 'verified', 'verified-isolated']);
const UNKNOWN_STATES = new Set(['error-unknown', 'unknown', 'invalid-ack',
  'readback-failed', 'readback-mismatch', 'postcondition-failed',
  'done-unverified']);
const PRE_POST_STATES = new Set(['needs-confirm', 'disabled', 'invalid',
  'unauthorized', 'read-not-write', 'duplicate-in-flight', 'capacity']);

/** 保留期对齐判定：前端保留短于服务端 TTL 即不对齐（缺口毫秒）。 */
export function alignRetention({ frontendMs, serverTtlMs } = {}) {
  const f = Number.isFinite(frontendMs) ? frontendMs : null;
  const s = Number.isFinite(serverTtlMs) ? serverTtlMs
    : WRITE_GUARD_RETENTION_MS;
  if (f == null) return { aligned: false, gapMs: s, serverTtlMs: s,
    reason: '前端保留期未知，按不对齐处理' };
  return { aligned: f >= s, gapMs: Math.max(0, s - f), serverTtlMs: s,
    frontendMs: f };
}

/** 单意图保留截止：取前端下限、服务端 expiresAt、服务端 TTL 三者
 *  最晚者（加时钟偏移余量）；超上限不缩短，只标 aligned:false。 */
export function retentionDeadline({ startedAt, serverExpiresAt,
  serverTtlMs, skewMs = WRITE_GUARD_SKEW_MS } = {}) {
  const start = Number.isFinite(startedAt) ? startedAt : Date.now();
  const skew = Number.isFinite(skewMs) && skewMs >= 0 ? skewMs : 0;
  let deadline = start + WRITE_GUARD_RETENTION_MS;
  if (Number.isFinite(serverTtlMs) && serverTtlMs > 0)
    deadline = Math.max(deadline, start + serverTtlMs + skew);
  if (Number.isFinite(serverExpiresAt))
    deadline = Math.max(deadline, serverExpiresAt + skew);
  const cap = start + WRITE_GUARD_MAX_RETENTION_MS + skew;
  return { deadline, aligned: deadline <= cap, exceedsCap: deadline > cap };
}

/** 写终态分类：决定释放键 / 隔离 / 同键探查。posted=false 或
 *  outcome.notApplied===true 才是「已知未落库」证据。 */
export function classifyWriteOutcome(outcome, { posted = true } = {}) {
  // 判定真源：拒绝/模拟回包不得判 success（state 成功词亦不放行）
  if (payloadRejection(outcome) && outcome?.ok === true)
    return { kind: 'unknown', state: typeof outcome?.state === 'string' ? outcome.state : null, releaseKey: false, quarantine: true, allowSameKeyProbe: true, allowNewKey: false, reason: '判定真源拒绝回包，按未知隔离' };
  const state = typeof outcome?.state === 'string' ? outcome.state : null;
  if (outcome?.ok === true && SUCCESS_STATES.has(state))
    return { kind: 'success', state, releaseKey: true, quarantine: false,
      allowSameKeyProbe: false, allowNewKey: true };
  if (state === 'in-progress')
    return { kind: 'in-progress', state, releaseKey: false,
      quarantine: true, allowSameKeyProbe: true, allowNewKey: false };
  if (state === 'conflict')
    return { kind: 'conflict', state, releaseKey: false, quarantine: true,
      allowSameKeyProbe: false, allowNewKey: false,
      reason: '同键载荷冲突，停手核对，禁止换键绕过去重' };
  if (Object.is(posted, false) || outcome?.notApplied === true ||
      (Object.is(posted, false) && PRE_POST_STATES.has(state)))
    return { kind: 'known-not-applied', state, releaseKey: true,
      quarantine: false, allowSameKeyProbe: false, allowNewKey: true };
  if (UNKNOWN_STATES.has(state) || (typeof state === 'string' &&
      state.startsWith('readback-')))
    return { kind: 'unknown', state, releaseKey: false, quarantine: true,
      allowSameKeyProbe: true, allowNewKey: false };
  // rejected / 未知 state / 无 state：POST 已发出且无未落库证据，
  // fail-closed 按未知隔离，不诱导换键重提。
  return { kind: 'unknown', state, releaseKey: false, quarantine: true,
    allowSameKeyProbe: true, allowNewKey: false,
    reason: '无已知未落库证据，按结果未知隔离' };
}

/** proof 统一推导：只认 channel 与服务端 durability，不采信自报
 *  proof/trusted/countsAsReal。trusted 恒 false（前端代码层无法
 *  自证服务端授权，服务端仍须验 token/会话）。 */
export function normalizeWriteProof(input = {}) {
  const { channel, ok, state, durability, replayed } = input ?? {};
  let proof = WRITE_PROOF.NONE;
  if (channel === 'simulated') proof = WRITE_PROOF.SIMULATED;
  else if (channel === 'isolated') proof = WRITE_PROOF.ISOLATED;
  else if (channel === 'local') proof = WRITE_PROOF.LOCAL;
  else if (channel === 'frontend') proof = WRITE_PROOF.FRONTEND_READBACK;
  else if (channel === 'server') proof = WRITE_PROOF.SERVER_RECORDED;
  const countsAsReal = proof === WRITE_PROOF.SERVER_RECORDED &&
    ok === true && state === 'verified' &&
    durability === 'store-confirmed';
  return { proof, countsAsReal, trusted: false,
    replayed: replayed === true,
    durability: typeof durability === 'string' ? durability : null,
    forgedProofIgnored: typeof input?.proof === 'string' &&
      input.proof !== proof };
}

/** 意图守卫：并发 inFlight + 未知 quarantine + 对齐保留 + 可选
 *  持久化。scopeHash 为调用方哈希后的意图作用域（不存明文）。 */
export function createWriteIntentGuard({ now = () => Date.now(),
  retentionMs = WRITE_GUARD_RETENTION_MS, maxEntries = 1000,
  generateKey = null, storage = null } = {}) {
  const floorMs = Number.isFinite(retentionMs) && retentionMs > 0
    ? Math.max(retentionMs, WRITE_GUARD_RETENTION_MS)
    : WRITE_GUARD_RETENTION_MS;
  const cap = Number.isFinite(maxEntries) && maxEntries >= 1
    ? Math.floor(maxEntries) : 1000;
  const entries = new Map(); // scopeHash -> {key, phase, createdAt, deadline, aligned}
  let lastPersistError = null;

  const persist = () => {
    if (!storage) return true;
    try {
      storage.save(JSON.stringify({ v: 1, entries: [...entries].map(
        ([scopeHash, e]) => ({ scopeHash, ...e })) }));
      lastPersistError = null;
      return true;
    } catch (err) { lastPersistError = String(err?.message || err); return false; }
  };
  const prune = () => {
    const t = now();
    for (const [k, e] of entries)
      // 仅释放已与服务端 TTL 对齐且到期的隔离；不对齐（超上限）
      // 不自动释放，须人工核对落库后显式 clear。
      if (e.phase === 'quarantine' && e.aligned && t >= e.deadline)
        entries.delete(k);
  };
  const validScope = (s) => typeof s === 'string' && SCOPE_HASH_RE.test(s);

  function restore() {
    if (!storage) return { restored: 0, dropped: 0 };
    let raw;
    try { raw = storage.load(); } catch { return { restored: 0, dropped: 0 }; }
    if (typeof raw !== 'string' || !raw) return { restored: 0, dropped: 0 };
    let parsed;
    try { parsed = JSON.parse(raw); } catch { return { restored: 0, dropped: 1 }; }
    let restored = 0, dropped = 0;
    for (const e of Array.isArray(parsed?.entries) ? parsed.entries : []) {
      if (!validScope(e?.scopeHash) || !isGuardKey(e?.key) ||
          !['quarantine', 'in-flight'].includes(e.phase) ||
          !Number.isFinite(e.deadline) ||
          !Number.isFinite(e.createdAt)) { dropped++; continue; }
      // 刷新/崩溃后在途写结果未知：一律恢复为隔离（同键探查），
      // 不因进程重启丢失旧键而换键重写。
      entries.set(e.scopeHash, { key: e.key, phase: 'quarantine',
        createdAt: e.createdAt, deadline: e.deadline,
        aligned: e.aligned === true,
        probeAllowed: !Object.is(e.probeAllowed, false) });
      restored++;
    }
    prune();
    return { restored, dropped };
  }

  function begin({ scopeHash, explicitKey = null } = {}) {
    if (!validScope(scopeHash))
      return { ok: false, state: 'invalid-scope',
        reason: 'scopeHash 须为 32–128 位十六进制（调用方先哈希作用域，不传明文正文）' };
    if (explicitKey != null && explicitKey !== '' && !isGuardKey(explicitKey))
      return { ok: false, state: 'invalid',
        reason: '显式幂等键格式非法（8–128 字符），POST 前拒绝' };
    prune();
    const hit = entries.get(scopeHash);
    if (hit?.phase === 'in-flight')
      return { ok: false, state: 'duplicate-in-flight',
        idempotencyKey: hit.key, reason: '相同写操作在途，拒绝并发重复提交' };
    if (hit?.phase === 'quarantine') {
      if (explicitKey && explicitKey !== hit.key)
        return { ok: false, state: 'unknown-quarantine',
          idempotencyKey: hit.key, deadline: hit.deadline,
          reason: '上一写结果未知，禁止换键重写；只能同键探查终态' };
      if (Object.is(hit.probeAllowed, false))
        return { ok: false, state: 'unknown-quarantine',
          idempotencyKey: hit.key, deadline: hit.deadline,
          reason: '同键载荷冲突隔离中，停手人工核对，禁止探查/换键重提' };
      hit.phase = 'in-flight';
      const persistOk = persist();
      return { ok: true, state: 'same-key-probe',
        idempotencyKey: hit.key, deadline: hit.deadline, persistOk };
    }
    if (entries.size >= cap) {
      // 容量满：只淘汰已对齐到期的隔离（prune 已处理）；仍满则
      // fail-closed 拒新写，绝不淘汰未知隔离换取容量。
      return { ok: false, state: 'guard-capacity',
        reason: '意图守卫容量满且含未决隔离，拒绝新写（不淘汰未知终态）' };
    }
    const key = explicitKey || (typeof generateKey === 'function'
      ? generateKey()
      : 'w-' + now() + '-' + Math.random().toString(36).slice(2, 12));
    if (!isGuardKey(key))
      return { ok: false, state: 'invalid', reason: '生成幂等键格式非法' };
    const t = now();
    entries.set(scopeHash, { key, phase: 'in-flight', createdAt: t,
      deadline: t + floorMs, aligned: true });
    const persistOk = persist();
    return { ok: true, state: 'new', idempotencyKey: key, persistOk };
  }

  function settle({ scopeHash, outcome, posted = true, serverExpiresAt,
    serverTtlMs } = {}) {
    const hit = entries.get(scopeHash);
    if (!hit) return { ok: false, state: 'unknown-scope' };
    const cls = classifyWriteOutcome(outcome, { posted });
    if (cls.releaseKey) {
      entries.delete(scopeHash);
      const persistOk = persist();
      return { ok: true, ...cls, idempotencyKey: hit.key, persistOk };
    }
    const { deadline, aligned } = retentionDeadline({
      startedAt: hit.createdAt, serverExpiresAt, serverTtlMs });
    hit.phase = 'quarantine'; // 释放并发锁，保留隔离与原键
    hit.probeAllowed = cls.allowSameKeyProbe;
    hit.deadline = Math.max(hit.deadline, deadline);
    hit.aligned = aligned;
    const persistOk = persist();
    return { ok: true, ...cls, idempotencyKey: hit.key,
      deadline: hit.deadline, aligned, persistOk };
  }

  return {
    begin, settle, restore, prune,
    peek: (scopeHash) => {
      prune();
      const e = entries.get(scopeHash);
      return e ? { ...e } : null;
    },
    // 人工核对落库后显式解除（不对齐隔离的唯一出口）；调用方须
    // 先回读核对，守卫本身不证明已核对。
    clear: (scopeHash) => { const had = entries.delete(scopeHash); persist(); return had; },
    size: () => entries.size,
    get lastPersistError() { return lastPersistError; },
  };
}
