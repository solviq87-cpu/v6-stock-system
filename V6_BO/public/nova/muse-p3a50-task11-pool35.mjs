// P3-A 内部 50 之 pool35 契约隔离仓补齐（任务 11，2026-12-19，
// #1149 本地源，只新增本文件+专项测试，不改既有文件、不推送）。
// 背景：内部 50 = pool35（FD187–195/205–213/234–242/251–258）
// + sensitive15，外部 8 不在此列。既有 muse-p3a-pool-contract
// 提议契约仓已覆盖幂等/冲突/断链/回读绑定；本文件在其之上补
// 一层守卫仓，封堵复核探针确认的缺口（原反例见专项测试）：
// (1) 回读未知解除绑定键：既有仓 readback-unknown 可被同载荷
//     异键的成功回读解除，随后换键重写再次 apply；守卫仓自持
//     pending 登记，只认原键成功回读解除，解除前换键零 apply。
// (2) 同步/异步/重入统一在途登记：既有仓 postAsync 在途时同步
//     post 换键同载荷可绕过 duplicate 检查重复 apply，apply
//     回调内重入 post 无在途登记会递归；守卫仓三入口共用一份
//     在途表，重入/混入口一律 duplicate-in-flight/conflict。
// (3) ack/readback 严格结构：无 code、quote=null、snapshotDay
//     非真实日期、ran/judged=false 却带 items、ack 自称
//     state=done/countsAsReal/realPost、敏感键名混入，此前均
//     可判 response-ok 或原样重放；守卫仓在 apply 出口单遍
//     快照（拒访问器/循环/非普通对象）后严格校验，不合格
//     不落回读、不消耗幂等键。wash 缺 quote 仍豁免（G6），
//     wash quote 在场但为空/坏价不豁免。
// (4) 正文单遍快照网关：守卫仓先快照正文再交既有仓，getter
//     翻转不产生守卫指纹与实际载荷分叉；actor 拒空白/控制符
//     变体（' u1 ' 与 'u1' 不再是两个桶）；stats 只出冻结
//     快照，外部篡改不了证据计数。
// (5) 严格回读复核：缺 tradeDay 不再默认 response-ok（旧日
//     ack+回读同旧亦须判 invalid/stale，不冒充当日）。
// 全部内存模拟，零真实 POST（本文件无 fetch/client 注入面）、
// 零真实通知/账户写，proof:'isolated'、countsAsReal:false、
// realPost:false、writeState 恒 pending-backend-contract、
// signoffDelta:0，永不报写 done、不计签收。契约仍为提议口径，
// 待主工程裁决；sensitive15 证据在 muse-p3a58-sensitive-
// isolated，本文件只做 50 条编号对账，不重复冒充其闭环。
// 中央集成判定真源：拒绝信封（ok=false/success=false/error）
// 零执行/不报正常，业务字段不误杀。
import { payloadRejection } from './muse-wiring-state.mjs';
import { POOL35_IDS, POOL35_ROUTES, isValidTradeDay,
  makePoolSnapshot, validatePoolForRoute, verifyPoolReadback,
  createPoolContractStore } from './muse-p3a-pool-contract.mjs';
import { POOL_CASES } from './muse-p3a-write-closeout.mjs';
import { P3A58_SENSITIVE15_IDS, P3A58_EXTERNAL8_IDS }
  from './muse-p3a58-sensitive-isolated.mjs';
import { p3aRoleGate, checkP3aClaims } from './muse-p3a-role-gate.mjs';
import { isValidIdempotencyKey } from './muse-wiring-envelope.mjs';

export const P3A50_POOL35_IDS = Object.freeze([...POOL35_IDS]);
// 四池逐编号名册（route+field 绑定真源，供入口展示防串池/串字段；
// 语义仍待裁决，名册存在不等于池成员资格或 POST 定性已定）。
export const P3A50_POOL35_CASES = Object.freeze(Object.fromEntries(
  POOL35_IDS.map((id) => [id, Object.freeze(
    { route: POOL_CASES[id].route, field: POOL_CASES[id].field })])));
export const P3A50_INTERNAL50_IDS = Object.freeze(
  [...POOL35_IDS, ...P3A58_SENSITIVE15_IDS]);

export function p3a50Task11Reconcile() {
  const internal = new Set(P3A50_INTERNAL50_IDS);
  const overlap = P3A58_EXTERNAL8_IDS.filter((id) => internal.has(id));
  return { pool35: POOL35_IDS.length,
    sensitive15: P3A58_SENSITIVE15_IDS.length,
    internal50: P3A50_INTERNAL50_IDS.length,
    internalUnique: internal.size,
    external8: P3A58_EXTERNAL8_IDS.length,
    externalOverlap: overlap,
    disjoint: internal.size === 50 && overlap.length === 0 };
}

const copy = (v) => JSON.parse(JSON.stringify(v));
const isPlain = (v) => !!v && typeof v === 'object'
  && !Array.isArray(v)
  && (Object.getPrototypeOf(v) === Object.prototype
    || Object.getPrototypeOf(v) === null);
const validActor = (a) => typeof a === 'string' && a.length <= 128
  && /^[^\s\u0000-\u001f\u007f]+$/.test(a);
const SENSITIVE_KEYS = new Set(['token', 'password', 'secret',
  'sharecode', 'apikey', 'api_key', 'access_token', 'refresh_token']);

// 单遍纯数据快照：访问器/循环/非普通对象/非有限数一律 null，
// 校验对象与落库对象是同一份快照，不存在二次读分叉。
function snapshotPlain(v, depth = 0, seen = new Set()) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean')
    return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'object' || depth > 20 || seen.has(v)) return null;
  seen.add(v);
  try {
    if (Array.isArray(v)) {
      const out = [];
      for (let i = 0; i < v.length; i++) {
        const d = Object.getOwnPropertyDescriptor(v, i);
        if (!d || !('value' in d)) return null;
        const item = snapshotPlain(d.value, depth + 1, seen);
        if (item === null && d.value !== null) return null;
        out.push(item);
      }
      return out;
    }
    if (!isPlain(v)) return null;
    const out = {};
    for (const k of Reflect.ownKeys(v)) {
      if (typeof k !== 'string') return null;
      const d = Object.getOwnPropertyDescriptor(v, k);
      if (!d || !('value' in d)) return null;
      const item = snapshotPlain(d.value, depth + 1, seen);
      if (item === null && d.value !== null) return null;
      out[k] = item;
    }
    return out;
  } finally { seen.delete(v); }
}

function sensitiveKeyIssues(v, path = '', out = []) {
  if (!v || typeof v !== 'object') return out;
  for (const [k, val] of Object.entries(v)) {
    if (SENSITIVE_KEYS.has(k.toLowerCase()))
      out.push(`${path}${k}:sensitive-key`);
    sensitiveKeyIssues(val, `${path}${k}.`, out);
  }
  return out;
}

/**
 * 严格快照结构问题清单（在既有 validatePoolForRoute 之上补）：
 * 只列结构性不合格，stale/frozen/zeroHit/not-run 等降级终态
 * 不在此列、仍可落仓如实降级。
 */
export function strictPoolSnapshotIssues(route, snap, tradeDay) {
  const issues = [];
  if (!isPlain(snap)) return ['snapshot:not-plain-object'];
  if (snap.ok !== true) issues.push('ok:not-true');
  if (snap.state === 'done' || snap.writeState === 'done')
    issues.push('claim:done');
  if (snap.countsAsReal === true) issues.push('claim:countsAsReal');
  if (snap.realPost === true) issues.push('claim:realPost');
  if (snap.proof === 'real') issues.push('claim:proof-real');
  issues.push(...sensitiveKeyIssues(snap));
  if (!isValidTradeDay(snap.snapshotDay))
    issues.push('snapshotDay:not-real-date');
  if (typeof snap.ran !== 'boolean') issues.push('ran:not-boolean');
  if (typeof snap.judged !== 'boolean')
    issues.push('judged:not-boolean');
  if (!Array.isArray(snap.items)) {
    issues.push('items:not-array');
    return issues;
  }
  if (snap.items.length > 0
      && (snap.ran !== true || snap.judged !== true))
    issues.push('items:present-but-not-ran-judged');
  const codes = [];
  snap.items.forEach((item, i) => {
    if (!isPlain(item)) { issues.push(`items[${i}]:not-object`); return; }
    if (typeof item.code !== 'string' || !/^\d{6}$/.test(item.code))
      issues.push(`items[${i}].code:missing-or-invalid`);
    else codes.push(item.code);
    const obs = item.currentCardObservation;
    if (!isPlain(obs)) {
      issues.push(`items[${i}].currentCardObservation:missing`);
      return;
    }
    const hasQuote = Object.hasOwn(obs, 'quote');
    if (!hasQuote) {
      if (route !== '/api/wash-trend')
        issues.push(`items[${i}].quote:missing`);
      return;
    }
    const q = obs.quote;
    if (!isPlain(q) || !Number.isFinite(q.price) || q.price <= 0)
      issues.push(`items[${i}].quote:null-or-invalid`);
  });
  if (new Set(codes).size !== codes.length)
    issues.push('code:duplicate');
  // 既有校验的 invalid 问题一并纳入（去重），降级问题不纳入。
  const v = validatePoolForRoute(route, snap, tradeDay);
  if (v.state === 'invalid')
    for (const i of v.issues)
      if (!issues.includes(i)) issues.push(i);
  return issues;
}

/**
 * 严格回读复核：tradeDay 必填且为真实日期；ack/回读任一严格
 * 结构不合格不得 response-ok；quote 字段条目回读值为空不算
 * 字段存在。绑定逐项核对仍复用既有 verifyPoolReadback。
 */
export function verifyPool35Strict(id, body, ack, back) {
  const c = POOL_CASES[id];
  if (!c) return { ok: false, state: 'not-pool', mismatches: [] };
  if (!isPlain(body) || !isValidTradeDay(body.tradeDay))
    return { ok: false, state: 'invalid', field: c.field,
      mismatches: ['tradeDay:missing-or-not-real-date'],
      reason: '缺 tradeDay 不默认当日/不报 response-ok' };
  const envOf = (x) => { const env = {};
    if (x && typeof x === 'object')
      for (const k of ['ok', 'success', 'error'])
        if (k in x) env[k] = x[k];
    return env; };
  if (payloadRejection(envOf(ack))
      || (back != null && payloadRejection(envOf(back))))
    return { ok: false, state: 'rejected', field: c.field,
      mismatches: ['envelope-rejected-by-truth-source'],
      reason: 'ack/回读拒绝信封不报 response-ok' };
  const bind = verifyPoolReadback(id, body, ack, back);
  if (back == null) return { ...bind, strictIssues: [] };
  const strictIssues = [
    ...strictPoolSnapshotIssues(c.route, ack, body.tradeDay)
      .map((i) => `ack:${i}`),
    ...strictPoolSnapshotIssues(c.route, back, body.tradeDay)
      .map((i) => `readback:${i}`)];
  const mismatches = [...bind.mismatches];
  if (c.field.includes('quote')
      && (bind.fieldValue == null))
    mismatches.push(`${c.field}:null-in-readback`);
  const ok = bind.ok && strictIssues.length === 0
    && mismatches.length === 0;
  const state = ok ? 'response-ok'
    : (strictIssues.length && bind.state === 'response-ok'
      ? 'invalid' : bind.state);
  return { ...bind, ok, state, mismatches, strictIssues };
}

// 正文单遍快照网关：与既有仓同口径白名单，读一次即定载荷。
function snapshotRequest(route, body, key, actor) {
  if (!validActor(actor))
    return { bad: 'actor 缺失/含空白控制符，fail-closed 不入共享桶' };
  if (!POOL35_ROUTES.includes(route))
    return { bad: '非 pool35 路由，守卫仓拒绝（不借道扩围）' };
  if (!isValidIdempotencyKey(key)) return { bad: '幂等键缺失/格式非法' };
  try {
    if (!isPlain(body)) return { bad: '正文须为普通对象' };
    const unknown = Reflect.ownKeys(body)
      .filter((k) => k !== 'tradeDay' && k !== 'idempotencyKey');
    if (unknown.length)
      return { bad: `未知字段:${unknown.map(String).join(',')}` };
    const tradeDay = body.tradeDay;
    const bodyKey = body.idempotencyKey;
    if (!isValidTradeDay(tradeDay))
      return { bad: 'tradeDay 须为真实日期 YYYYMMDD' };
    if (bodyKey !== undefined && bodyKey !== key)
      return { bad: '正文幂等键与头键不一致' };
    return { tradeDay, cleanBody: { tradeDay },
      fp: `${route}\0${tradeDay}` };
  } catch {
    return { bad: '正文不可快照，fail-closed 未落库' };
  }
}

/**
 * pool35 守卫隔离仓：post/postAsync/get/failNextPost/
 * failNextGet/stats()/pendingUnknown()。apply(route, body)
 * -> {ack, readback}，缺省确定性快照。零真实 POST。
 */
export function createPool35GuardedStore(apply) {
  const userApply = apply ?? ((route, body) => {
    const snap = makePoolSnapshot(route, body.tradeDay);
    return { ack: snap, readback: snap };
  });
  const inner = createPoolContractStore((route, body) => {
    const result = userApply(route, copy(body));
    const ack = snapshotPlain(result?.ack);
    const back = snapshotPlain(result?.readback ?? result?.ack);
    if (!ack || !back)
      throw new Error('ack/readback 非纯数据快照');
    const issues = [
      ...strictPoolSnapshotIssues(route, ack, body.tradeDay)
        .map((i) => `ack:${i}`),
      ...strictPoolSnapshotIssues(route, back, body.tradeDay)
        .map((i) => `readback:${i}`)];
    if (issues.length)
      throw new Error(`ack/readback 严格结构不合格:${issues.join(',')}`);
    return { ack, readback: back };
  });
  const inFlight = new Map();   // actor\0key -> {route, fp}
  const inFlightFp = new Map(); // actor\0fp -> key
  const pending = new Map();    // actor\0fp -> {key, kind, route, tradeDay}
  const written = new Map();    // actor\0key -> fp（已落库写）
  let attempted = 0, blocked = 0, gatewayInvalid = 0;

  const invalid = (reason) => { gatewayInvalid++;
    return { ok: false, state: 'invalid', reason }; };
  // 入口守卫：返回 {req} 可放行，或 {result} 直接终态。
  function guard(route, body, key, actor) {
    const req = snapshotRequest(route, body, key, actor);
    if (req.bad) return { result: invalid(req.bad) };
    const p = pending.get(`${actor}\0${req.fp}`);
    if (p && p.key !== key) {
      blocked++;
      return { result: { ok: false, state: 'error-unknown',
        blockedByPendingUnknown: true, idempotencyKey: p.key,
        reason: '同载荷上一写/回读结果未知，换键已拦截；'
          + '只能原键重试/原键回读查终态' } };
    }
    const flying = inFlight.get(`${actor}\0${key}`);
    if (flying) {
      blocked++;
      return { result: flying.route !== route || flying.fp !== req.fp
        ? { ok: false, state: 'conflict',
          reason: '同 actor 同幂等键在途载荷/路由冲突' }
        : { ok: false, state: 'duplicate-in-flight',
          reason: '同键同载荷在途（含重入/混入口），等首发终态后同键重放' } };
    }
    const flyingKey = inFlightFp.get(`${actor}\0${req.fp}`);
    if (flyingKey !== undefined && flyingKey !== key) {
      blocked++;
      return { result: { ok: false, state: 'duplicate-in-flight',
        blockedByPendingUnknown: true, idempotencyKey: flyingKey,
        reason: '同载荷写在途结果未知，换键提交已拦截' } };
    }
    return { req };
  }
  function settle(route, req, key, actor, result) {
    if (result?.state === 'error-unknown') {
      const pk = `${actor}\0${req.fp}`;
      if (!pending.has(pk))
        pending.set(pk, { key, kind: 'post-unknown',
          route, tradeDay: req.tradeDay });
    } else if (result?.ok === true) {
      written.set(`${actor}\0${key}`, req.fp);
      const pk = `${actor}\0${req.fp}`;
      if (pending.get(pk)?.key === key
          && pending.get(pk)?.kind === 'post-unknown')
        pending.delete(pk);
    }
    return result;
  }
  const mark = (req, key, actor) => {
    inFlight.set(`${actor}\0${key}`, { route: req.fp.split('\0')[0],
      fp: req.fp });
    inFlightFp.set(`${actor}\0${req.fp}`, key);
  };
  const unmark = (req, key, actor) => {
    inFlight.delete(`${actor}\0${key}`);
    if (inFlightFp.get(`${actor}\0${req.fp}`) === key)
      inFlightFp.delete(`${actor}\0${req.fp}`);
  };

  return {
    post(route, body, key, actor) {
      attempted++;
      const g = guard(route, body, key, actor);
      if (g.result) return g.result;
      mark(g.req, key, actor);
      try {
        return settle(route, g.req, key, actor,
          inner.post(route, g.req.cleanBody, key, actor));
      } finally { unmark(g.req, key, actor); }
    },
    async postAsync(route, body, key, actor) {
      attempted++;
      const g = guard(route, body, key, actor);
      if (g.result) return g.result;
      mark(g.req, key, actor);
      try {
        return settle(route, g.req, key, actor,
          await inner.postAsync(route, g.req.cleanBody, key, actor));
      } finally { unmark(g.req, key, actor); }
    },
    get(route, tradeDay, actor, key) {
      if (!validActor(actor) || !POOL35_ROUTES.includes(route)
          || !isValidTradeDay(tradeDay)
          || !isValidIdempotencyKey(key))
        return null; // 参数非法不消费故障注入、不串读
      const fp = `${route}\0${tradeDay}`;
      const result = inner.get(route, tradeDay, actor, key);
      if (result?.state === 'readback-failed') {
        // 只登记确已落库的写；异键成功回读不解除（见 settle/get）。
        if (written.get(`${actor}\0${key}`) === fp) {
          const pk = `${actor}\0${fp}`;
          if (!pending.has(pk))
            pending.set(pk, { key, kind: 'readback-unknown',
              route, tradeDay });
        }
        return result;
      }
      if (result?.ok === true) {
        const pk = `${actor}\0${fp}`;
        const p = pending.get(pk);
        if (p?.kind === 'readback-unknown' && p.key === key)
          pending.delete(pk);
      }
      return result;
    },
    failNextPost(mode) {
      if (mode !== 'before-apply' && mode !== 'after-apply')
        return false;
      inner.failNextPost(mode);
      return true;
    },
    failNextGet() { inner.failNextGet(); return true; },
    stats() {
      return Object.freeze({ ...inner.stats,
        attemptedPostCount: attempted, blockedCount: blocked,
        gatewayInvalidCount: gatewayInvalid,
        pendingUnknownCount: pending.size });
    },
    pendingUnknown() {
      return Object.freeze([...pending.values()]
        .map((p) => Object.freeze({ ...p })));
    },
  };
}

const base = (id) => ({ id, tier: 'poolResponse', proof: 'isolated',
  countsAsReal: false, realPost: false,
  writeState: 'pending-backend-contract',
  acceptance: 'not-formally-accepted', signoffDelta: 0 });

// 单条 pool35 守卫闭环：post→同键重放→原键回读→严格绑定复核。
export function runPool35Task11(id, opts) {
  const gate = p3aRoleGate(opts, id);
  if (!gate.ok) return { ...base(id), ok: false, state: 'rejected',
    role: gate.role, reason: gate.reason, calls: 0, applyCount: 0 };
  const c = POOL_CASES[id];
  if (!c || !POOL35_IDS.includes(id))
    return { ...base(id), ok: false, state: 'not-pool35', calls: 0 };
  const store = createPool35GuardedStore();
  const key = `p3a50-task11-${id.toLowerCase()}`;
  const body = { tradeDay: '20261219' };
  const ack = store.post(c.route, body, key, 'u1');
  const replay = store.post(c.route, body, key, 'u1');
  const back = store.get(c.route, body.tradeDay, 'u1', key);
  const bind = verifyPool35Strict(id, body, replay, back);
  const stats = store.stats();
  return { ...base(id), route: c.route, field: c.field,
    state: bind.state, ok: ack.ok === true
      && replay.replayed === true && bind.ok
      && stats.applyCount === 1,
    applyCount: stats.applyCount, replayed: replay.replayed === true,
    fieldValue: bind.fieldValue ?? null,
    readbackBinding: bind, stats };
}

/**
 * C5a 本地执行+回读逐编号登记（326 波16，池语义裁决前）：
 * 每条真跑守卫仓 post→同键重放→原键回读→严格绑定复核，
 * 只出白名单标量证据行（无 fieldValue/stats/note/幂等键）。
 * 本地执行只验写链逻辑+回读+隔离，不验池成员资格/生产四池
 * 语义/盘中更新；semanticsStatus 恒 pending-adjudication，
 * transferable 恒 false、转完整增量恒 0，裁决前不转。
 */
export function runPool35LocalExecutionReadback(opts) {
  const gate = checkP3aClaims({ opts, id: null, requireRole: true });
  if (!gate.ok) return Object.freeze({ ok: false, state: 'rejected',
    role: gate.role, reason: gate.reason, total: 0, rows: [],
    byRoute: {}, semanticsStatus: 'pending-adjudication',
    transferable: false, proof: 'isolated', countsAsReal: false,
    realPost: false, writeState: 'pending-backend-contract',
    acceptance: 'not-formally-accepted', signoffDelta: 0 });
  const rows = POOL35_IDS.map((id) => {
    const r = runPool35Task11(id, { role: 'edit' });
    return Object.freeze({ id, poolRoute: P3A50_POOL35_CASES[id].route,
      field: P3A50_POOL35_CASES[id].field, state: r.state,
      ok: r.ok === true, applyCount: r.applyCount ?? null,
      replayed: r.replayed === true,
      readbackOk: r.readbackBinding?.ok === true,
      proof: 'isolated', countsAsReal: false, realPost: false,
      writeState: 'pending-backend-contract' });
  });
  const byRoute = {};
  for (const row of rows) {
    const b = byRoute[row.poolRoute] ??= { total: 0, localOk: 0 };
    b.total++; if (row.ok) b.localOk++;
  }
  return Object.freeze({ ok: rows.every((r) => r.ok),
    state: 'local-execution-readback', total: rows.length,
    localOkCount: rows.filter((r) => r.ok).length,
    byRoute: Object.freeze(byRoute), rows: Object.freeze(rows),
    semanticsStatus: 'pending-adjudication', transferable: false,
    blockers: Object.freeze(['pool-semantics-vs-production',
      'pool-membership-backend-truth', 'real-post-not-authorized',
      'intraday-pool-update-unverified']),
    proof: 'isolated', countsAsReal: false, realPost: false,
    writeState: 'pending-backend-contract',
    acceptance: 'not-formally-accepted', signoffDelta: 0 });
}

// pool35 全 35 守卫闭环 + 内部 50 编号对账（sensitive15 只对账
// 不冒充本文件闭环，外部 8 明确排除）。
export function runP3a50Pool35Task11(opts) {
  const gate = checkP3aClaims({ opts, id: null, requireRole: true });
  if (!gate.ok) return { ok: false, state: 'rejected',
    role: gate.role, reason: gate.reason, results: [],
    proof: 'isolated', countsAsReal: false, realPost: false,
    signoffDelta: 0 };
  const results = POOL35_IDS.map((id) =>
    runPool35Task11(id, { role: 'edit' }));
  const reconcile = p3a50Task11Reconcile();
  return { ok: results.every((r) => r.ok) && reconcile.disjoint,
    pool35Ok: results.filter((r) => r.ok).length,
    reconcile, results, proof: 'isolated', countsAsReal: false,
    realPost: false, writeState: 'pending-backend-contract',
    acceptance: 'not-formally-accepted', signoffDelta: 0,
    note: '内部50=pool35守卫闭环35+sensitive15编号对账'
      + '（闭环证据在 muse-p3a58-sensitive-isolated）；'
      + '外部8排除；隔离 ok 不计真实写/签收' };
}
