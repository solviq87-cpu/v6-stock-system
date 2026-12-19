// P3-A77 写链可自主项补强：隔离写闭环 / 回读绑定 / 幂等（2026-12-19）。
// 在 muse-p3a-write-closeout 四档隔离证据之上，补它未覆盖的三件事：
// (1) lock4 经真实 executeWrite 走「POST→GET 回读→后置条件」，且回读
//     绑定独立复核（目标缺席/prunedIds 缺席+remainingCount 对行数）；
// (2) 幂等：同键重放不重复 apply、同键异载荷 conflict、POST 落库后
//     断链（error-unknown）与回读失败后同键重试恢复且 apply 仍为 1、
//     并发同写 duplicate-in-flight；
// (3) query15 重复查询结果一致且不冒充写、pool35 以隔离契约仓模拟
//     「同键重放/异载荷冲突/回读校验」（POST 定性仍待主工程，不冒充
//     真实契约已定）、sensitive23 带幂等键重试仍 fail-closed 零调用。
// 全部内存 mock，零真实 POST、零真实通知/账户写，proof:'isolated'、
// countsAsReal:false，不扩白名单、不计签收（正式签收仍 453/1229）。
import { payloadRejection } from './muse-wiring-state.mjs';
// ack 碰撞窄判定（FD064 ack.state/stats.pending、FD086 ack.revoked）：
// 碰撞叶字段在场时只剔精确叶后余部全扫，形态匹配也只报
// pending-backend-contract，不自行放宽报 ok（契约待主工程确认）。
import { sanitizeAckCollision } from './muse-ack-collision.mjs';
import { planWrite, executeWrite, WRITE_READBACK_ROUTES }
  from './muse-wiring-write.mjs';
import { createSessionTrustAuthority, isValidIdempotencyKey,
  idempotencyScope } from './muse-wiring-envelope.mjs';
import { P3A77_GROUPS, p3a77Tier, QUERY_CASES, POOL_CASES,
  SENSITIVE_ROUTES, runQueryIsolated, validatePoolPayload, extractPath }
  from './muse-p3a-write-closeout.mjs';
import { p3aRoleGate, checkP3aClaims } from './muse-p3a-role-gate.mjs';

const copy = (v) => JSON.parse(JSON.stringify(v));
const base = (id) => ({ id, tier: p3a77Tier(id),
  proof: 'isolated', countsAsReal: false });
let seq = 0;
const uniq = (p) => `${p}-${++seq}`;

// 载荷指纹（红队 P3-A H6）：复用 envelope 类型标签 canon
// （idempotencyScope），NaN/Infinity/null/undefined/缺失/-0/0、
// Date/Map/Set 与普通对象互不碰撞；仅顶层 idempotencyKey 不入
// 指纹（同键异载荷判定口径），嵌套同名字段是业务载荷、照常入
// 指纹。canon 本身分不清的形态先经 tagPayload 打模块私有 Symbol
// 标签再入 canon：__proto__ 自有键（普通赋值会吞键碰撞）、
// null/undefined/{} 顶层归一、TypedArray/ArrayBuffer/DataView 与
// 普通对象、类实例与普通对象、null 原型与普通对象、
// Date/Map/Set/RegExp/Error 的自有属性。Promise/WeakMap/WeakSet/
// WeakRef 内容不可指纹化，抛受控错误；节点/深度超预算同样抛错。
// 调用方（仓 post）须转 invalid 终态 fail-closed，不得崩溃放行
// 或截断碰撞。每个属性只读一次（getter 翻转不产生双读分叉）。
const FP_TAG = Symbol('p3a-fingerprint-tag');
const tagPayload = (body) => {
  let budget = 20000;
  const seen = new WeakMap();
  const ownProps = (v, depth, skipKey = null) => {
    const out = Object.create(null);
    for (const k of Reflect.ownKeys(v)) {
      if (k === skipKey) continue;
      out[k] = walk(v[k], depth + 1);
    }
    return out;
  };
  const walk = (v, depth, top = false) => {
    if (--budget < 0 || depth > 64)
      throw new Error('payload-fingerprint: 载荷过大/过深，fail-closed');
    if (v === null || typeof v !== 'object') return v;
    if (seen.has(v)) return seen.get(v);
    let out;
    const tagged = (kind, extra) => {
      out = Object.create(null);
      out[FP_TAG] = kind;
      Object.assign(out, extra);
      seen.set(v, out);
      return out;
    };
    if (v instanceof Promise || v instanceof WeakMap
        || v instanceof WeakSet || v instanceof WeakRef)
      throw new Error('payload-fingerprint: 不可指纹化载荷，fail-closed');
    if (ArrayBuffer.isView(v)) {
      const bytes = v instanceof DataView
        ? [...new Uint8Array(v.buffer, v.byteOffset, v.byteLength)]
        : [...new Uint8Array(v.buffer, v.byteOffset, v.byteLength)];
      tagged('view:' + v.constructor.name, { bytes });
      out.props = ownProps(v, depth);
      return out;
    }
    if (v instanceof ArrayBuffer) {
      tagged('arraybuffer', { bytes: [...new Uint8Array(v)] });
      out.props = ownProps(v, depth);
      return out;
    }
    if (v instanceof Date || v instanceof RegExp || v instanceof Error) {
      tagged('builtin:' + v.constructor.name, { value: v });
      out.props = ownProps(v, depth);
      return out;
    }
    if (v instanceof Map) {
      tagged('map', { entries: [], props: null });
      for (const [k, val] of v.entries())
        out.entries.push([walk(k, depth + 1), walk(val, depth + 1)]);
      // Map/Set 插入序无关（与 canon 原口径一致）：按条目指纹排序
      const sortKey = (x) => idempotencyScope(null, null, x);
      out.entries.sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
      out.props = ownProps(v, depth);
      return out;
    }
    if (v instanceof Set) {
      tagged('set', { items: [], props: null });
      for (const item of v) out.items.push(walk(item, depth + 1));
      const sortKey = (x) => idempotencyScope(null, null, x);
      out.items.sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
      out.props = ownProps(v, depth);
      return out;
    }
    if (Array.isArray(v)) {
      out = [];
      seen.set(v, out);
      out.length = v.length;
      for (const k of Reflect.ownKeys(v)) {
        if (k === 'length') continue;
        // defineProperty 防 __proto__ 命名属性被赋值吞键
        Object.defineProperty(out, k, { value: walk(v[k], depth + 1),
          enumerable: true, writable: true, configurable: true });
      }
      return out;
    }
    const proto = Object.getPrototypeOf(v);
    const plain = proto === Object.prototype || proto === null;
    tagged(plain ? (proto === null ? 'null-proto' : 'plain')
      : 'instance:' + (proto?.constructor?.name ?? 'unknown'), {});
    out.props = ownProps(v, depth, top ? 'idempotencyKey' : null);
    return out;
  };
  return walk(body, 0, true);
};
export const payloadFingerprint = (route, body) =>
  // 数组包装防 idempotencyScope 把顶层 null/undefined 归一成 {}：
  // null/undefined/{} 三者指纹互不相同。
  idempotencyScope(null, route ?? null, ['p3a-body', tagPayload(body)]);

// 子模块场景白名单（红队 P3-A H4）：与 hub P3A_SCENARIOS 同口径，
// 直调未知/跨档/大小写变体场景一律 unsupported-scenario 零调用，
// 不留 hub 白名单之外的旁路假 ok。
export const LOCK_SCENARIOS = Object.freeze(['ok', 'replay',
  'unknown-retry', 'readback-retry', 'conflict', 'duplicate',
  'mismatch', 'view', 'disabled', 'bad-key']);
export const POOL_SCENARIOS = Object.freeze(['ok', 'conflict',
  'stale', 'missing-readback']);
const unsupported = (id, scenario, extra = {}) => ({ ...base(id),
  scenario: typeof scenario === 'string' ? scenario : typeof scenario,
  ok: false, state: 'unsupported-scenario', ...extra,
  reason: '不支持场景，零调用' });
// 隔离环 role 入口门（直调同 hub 口径）：缺失/view/串项零调用拒绝，
// 不再内部自建 edit 会话替无角色调用方出 done/ok 证据。
const gateReject = (id, scenario, gate, extra = {}) => ({ ...base(id),
  scenario, ok: false, state: 'rejected', role: gate.role,
  reason: gate.reason, ...extra });

/**
 * 隔离幂等仓：模拟服务端去重契约（非真实后端）。
 * 作用域（红队 P3-A H5）：仓键含 actor+route+key，actor 必填
 * （缺失/非法 invalid 零 apply，不设共享匿名桶）；同 actor 同键
 * 跨路由仍 conflict（不串池重放），异 actor 同键同载荷各自
 * apply、互不拿对方 ack。回读按 actor+key 绑定存取且须与落库
 * readRoute 对齐：get(readRoute, key, actor)，无绑定/串路由
 * 返回 null，不按路由串读他人回读。
 * apply(route, body) -> { ack, readback, readRoute }，首次同键
 * 才执行；同键同载荷重放原 ack（replayed:true）不重复 apply；
 * 同键异载荷 conflict。指纹/快照异常（超预算、不可克隆等）
 * 转 invalid 终态 fail-closed（H6），不抛错、不消耗键。
 */
export function createIsolatedIdempotentStore(apply) {
  const byKey = new Map(); // actor\0route\0key -> {fingerprint,ack,readRoute,readback}
  const routeByActorKey = new Map(); // actor\0key -> route（跨路由冲突判定）
  // 未知结果换键强制：调用方在落库后断链/回读失败时经 markUnknown
  // 登记 actor+route+载荷指纹 -> 原键；登记解除前同载荷换新键
  // POST 在 apply 前拦截（error-unknown，零 apply），只有原键
  // 重放/落库查终态才解除。此前仓只认键去重，换键即重复 apply。
  const pendingUnknown = new Map();
  const stats = { applyCount: 0, postCount: 0, getCount: 0, replayCount: 0 };
  const clone = (v) => structuredClone(v);
  return {
    stats,
    post(route, body, key, actor) {
      stats.postCount++;
      if (!isValidIdempotencyKey(key))
        return { ok: false, state: 'invalid', reason: '幂等键缺失/格式非法' };
      if (typeof actor !== 'string' || !actor.trim()
          || actor.includes('\0'))
        return { ok: false, state: 'invalid',
          reason: 'actor 作用域缺失/非法，fail-closed 不入共享桶' };
      if (typeof route !== 'string' || !route || route.includes('\0'))
        return { ok: false, state: 'invalid', reason: 'route 缺失/非法' };
      let snapshot, fp;
      try {
        // 正文 null/undefined/{} 不归一（指纹互不相同，H6）；
        // apply 仍收到对象形快照。
        snapshot = clone(body);
        fp = payloadFingerprint(route, snapshot);
      } catch {
        return { ok: false, state: 'invalid',
          reason: '载荷不可快照/指纹超预算，fail-closed 未落库' };
      }
      const pendingKey = pendingUnknown.get(`${actor}\0${route}\0${fp}`);
      if (pendingKey !== undefined && pendingKey !== key)
        return { ok: false, state: 'error-unknown',
          blockedByPendingUnknown: true, idempotencyKey: pendingKey,
          reason: '同载荷上一写结果未知，换键重试已拦截；只能原键重试查终态' };
      const actorKey = `${actor}\0${key}`;
      const seenRoute = routeByActorKey.get(actorKey);
      if (seenRoute !== undefined && seenRoute !== route)
        return { ok: false, state: 'conflict',
          reason: '同 actor 同幂等键跨路由冲突，禁止串路由重放' };
      const hit = byKey.get(`${actorKey}\0${route}`);
      if (hit) {
        if (hit.fingerprint !== fp)
          return { ok: false, state: 'conflict',
            reason: '同幂等键载荷冲突，停手核对，禁止换键绕过去重' };
        stats.replayCount++;
        pendingUnknown.delete(`${actor}\0${route}\0${fp}`);
        return { ...clone(hit.ack), replayed: true };
      }
      let ack, readback, readRoute;
      try {
        ({ ack, readback, readRoute } = apply(route, clone(snapshot ?? {})));
        ack = clone(ack);
        readback = readback ? clone(readback) : readback;
      } catch {
        return { ok: false, state: 'invalid',
          reason: 'ack/回读不可快照，fail-closed 不记键不冒充落库' };
      }
      stats.applyCount++;
      pendingUnknown.delete(`${actor}\0${route}\0${fp}`);
      byKey.set(`${actorKey}\0${route}`,
        { fingerprint: fp, ack: clone(ack), readRoute, readback });
      routeByActorKey.set(actorKey, route);
      return ack;
    },
    markUnknown(route, body, key, actor) {
      if (!isValidIdempotencyKey(key)
          || typeof actor !== 'string' || !actor.trim()
          || typeof route !== 'string' || !route)
        return { ok: false, state: 'invalid',
          reason: 'markUnknown 须合法 route/key/actor' };
      let fp;
      try { fp = payloadFingerprint(route, clone(body ?? {})); }
      catch { return { ok: false, state: 'invalid',
        reason: '载荷不可快照/指纹超预算，未登记' }; }
      pendingUnknown.set(`${actor}\0${route}\0${fp}`, key);
      return { ok: true, state: 'pending-unknown', idempotencyKey: key };
    },
    get(route, key, actor) {
      stats.getCount++;
      if (typeof actor !== 'string' || !actor.trim()
          || actor.includes('\0')
          || !isValidIdempotencyKey(key)) return null;
      // 按 actor+key 找落库记录，再核回读路由对齐；异 actor/
      // 异键/异路由一律 null，不串读。
      const seenRoute = routeByActorKey.get(`${actor}\0${key}`);
      if (seenRoute === undefined) return null;
      const hit = byKey.get(`${actor}\0${key}\0${seenRoute}`);
      if (!hit || !hit.readRoute || hit.readRoute !== route
          || !hit.readback) return null;
      return clone(hit.readback);
    },
  };
}

// ---- lock4 隔离写闭环 ----
function lockCase(id, tag) {
  const req = `r-${tag}`, dev = `d-${tag}`, old = `d-old-${tag}`;
  const cases = {
    FD064: { route: '/api/lock/pending-approve', body: { req, allow: true },
      ack: { ok: true, caseId: id, req, allow: true, name: 'dev-a' },
      readback: { ok: true, list: [], recent: [{ req: 'r0' }] },
      altBody: { req, allow: false } },
    FD065: { route: '/api/lock/pending-approve', body: { req, allow: true },
      ack: { ok: true, caseId: id, req, allow: true, name: 'dev-a' },
      readback: { ok: true, list: [], recent: [{ req: 'r0' }] },
      altBody: { req, allow: false } },
    FD085: { route: '/api/lock/devices', body: { action: 'prune' },
      ack: { ok: true, caseId: id, prunedIds: [old], prunedCount: 1,
        remainingCount: 1, removed: true },
      readback: { ok: true, items: [{ id: dev }] },
      altBody: null }, // prune 正文固定，异载荷冲突走仓直测
    FD086: { route: '/api/lock/revoke', body: { id: dev },
      ack: { ok: true, caseId: id, id: dev, removed: true },
      readback: { ok: true, items: [{ id: `d-keep-${tag}` }] },
      altBody: { id: `d-other-${tag}` } },
  };
  return cases[id] ?? null;
}

// 回读绑定独立复核（不只信 executeWrite 的 done）：ack 绑定目标且
// 回读中目标缺席；prune 另核 remainingCount 与回读行数一致。
// 架构门禁整改：ack/回读先过判定真源（嵌套 meta.ok:false、
// status:'error' 不因顶层 ok:true 放行）；FD064/FD086 碰撞叶字段
// 在场时走 sanitizeAckCollision 窄剔除+余部全扫，绑定亦成立时
// 只报 pending-backend-contract（ok:false），不误杀为 rejected、
// 也不在契约未确认前报 ok。碰撞字段不在场的隔离形态照常绑定复核。
export function verifyLockReadback(id, body, ack, back) {
  if (!ack || ack.ok !== true || !back || back.ok !== true)
    return { ok: false, reason: 'ack/回读无正向 ok' };
  if (ack.caseId !== id)
    return { ok: false, reason: 'ack 未绑定本条编号（串项 ack 不验）' };
  if (!body || typeof body !== 'object' || Array.isArray(body))
    return { ok: false, reason: 'body 缺失/非对象，绑定无从核对' };
  const collision = [];
  const gate = (phase, p, hasCollisionLeaf) => {
    if (hasCollisionLeaf) {
      const clean = sanitizeAckCollision(id, phase, p);
      if (!clean.payload) return clean.invalid.join(',');
      collision.push(...clean.stripped);
      return null;
    }
    return payloadRejection(p);
  };
  const ackRej = gate('ack', ack,
    (id === 'FD064' && 'state' in ack)
    || (id === 'FD086' && 'revoked' in ack));
  if (ackRej) return { ok: false, state: 'rejected',
    reason: `ack 被判定真源拒绝:${ackRej}` };
  const backRej = gate('readback', back,
    id === 'FD064' && back.stats != null
    && typeof back.stats === 'object' && 'pending' in back.stats);
  if (backRej) return { ok: false, state: 'rejected',
    reason: `回读被判定真源拒绝:${backRej}` };
  const finish = (checked) => collision.length
    ? { ok: false, state: 'pending-backend-contract', collision,
        contractShape: 'match', checked,
        reason: 'ack/回读碰撞形态匹配但契约待主工程确认，不报 ok' }
    : { ok: true, checked };
  if (id === 'FD064' || id === 'FD065') {
    if (ack.req !== body.req || ack.allow !== body.allow)
      return { ok: false, reason: 'ack 未绑定 req/allow' };
    if (!Array.isArray(back.list)
        || back.list.some((x) => x?.req === body.req))
      return { ok: false, reason: '回读待审批仍含已处理 req' };
    return finish('req 已处理且回读缺席');
  }
  if (id === 'FD086') {
    if (ack.id !== body.id || ack.removed !== true)
      return { ok: false, reason: 'ack 未绑定 id/removed' };
    if (!Array.isArray(back.items)
        || back.items.some((x) => x?.id === body.id))
      return { ok: false, reason: '回读设备仍含已撤销 id' };
    return finish('设备已撤销且回读缺席');
  }
  if (id === 'FD085') {
    if (!Array.isArray(ack.prunedIds) || ack.prunedCount !== ack.prunedIds.length)
      return { ok: false, reason: 'ack prunedIds/prunedCount 不绑定' };
    if (!Array.isArray(back.items)
        || ack.prunedIds.some((p) => back.items.some((x) => x?.id === p)))
      return { ok: false, reason: '回读仍含已清理设备' };
    if (ack.remainingCount !== back.items.length)
      return { ok: false, reason: 'remainingCount 与回读行数不一致' };
    return finish('prunedIds 回读缺席且剩余数对齐');
  }
  return { ok: false, reason: '非 lock4' };
}

/**
 * lock4 单场景隔离闭环。scenario:
 * ok | replay | unknown-retry | readback-retry | conflict |
 * duplicate | view | disabled | bad-key | mismatch
 * 返回含 calls 明细（route/method/键一致性）、applyCount、回读绑定。
 */
export async function runLockWriteLoop(id, scenario = 'ok', opts) {
  const gate = p3aRoleGate(opts, id);
  if (!gate.ok) return gateReject(id, scenario, gate,
    { calls: [], applyCount: 0, replayCount: 0 });
  if (!LOCK_SCENARIOS.includes(scenario))
    return unsupported(id, scenario,
      { calls: [], applyCount: 0, replayCount: 0 });
  const tag = uniq(id.toLowerCase());
  const c = lockCase(id, tag);
  if (!c) return { ...base(id), ok: false, state: 'not-lock', calls: [] };
  const readRoute = WRITE_READBACK_ROUTES[c.route];
  const store = createIsolatedIdempotentStore(() => ({
    ack: c.ack, readback: c.readback, readRoute }));
  const calls = [];
  let lastKey = null; // 回读按最近 POST 的 actor+key 绑定取仓（H5）
  let postFault = scenario === 'unknown-retry' ? 'after-apply' : null;
  let getFault = scenario === 'readback-retry';
  const client = { api: async (route, opts = {}) => {
    const method = String(opts.method || 'GET').toUpperCase();
    calls.push({ route, method,
      bodyKey: opts.body?.idempotencyKey ?? null,
      headerKey: opts.headers?.['x-idempotency-key'] ?? null,
      confirm: opts.confirm === true });
    if (method === 'POST') {
      if (scenario === 'duplicate')
        await new Promise((r) => setTimeout(r, 20));
      lastKey = opts.body?.idempotencyKey ?? null;
      const ack = store.post(route, opts.body, lastKey, 'u1');
      if (postFault === 'after-apply') { // 已落库后断链：结果未知
        postFault = null;
        store.markUnknown(route, opts.body, lastKey, 'u1');
        throw new Error('ECONNRESET');
      }
      return ack;
    }
    if (getFault) { getFault = false;
      store.markUnknown(c.route, c.body, lastKey, 'u1');
      throw new Error('ECONNRESET'); }
    if (scenario === 'mismatch')
      return { ok: true, list: [{ req: c.body.req }],
        items: [{ id: c.body.id ?? c.ack.prunedIds?.[0] }] };
    return store.get(route, lastKey, 'u1') ?? { ok: false, error: 'no-readback' };
  } };
  const authority = createSessionTrustAuthority();
  const session = authority.register({ sub: `u1-${tag}`, role: 'edit',
    sid: 's1', expiresAt: Date.now() + 1e6 });
  const exec = (body, extra = {}) => executeWrite({ client,
    route: c.route, role: 'edit', body: copy(body), confirmed: true,
    writeEnabled: true, session, sessionAuthority: authority, ...extra });
  const explicitKey = `p3a77-${tag}-key`;
  const evidence = () => ({ calls, applyCount: store.stats.applyCount,
    replayCount: store.stats.replayCount, readRoute,
    keyConsistent: calls.filter((x) => x.method === 'POST')
      .every((x) => x.bodyKey && x.bodyKey === x.headerKey && x.confirm) });
  const binding = (r) => verifyLockReadback(id, c.body, r?.result, r?.readback);

  if (scenario === 'view' || scenario === 'disabled' || scenario === 'bad-key') {
    const r = scenario === 'view'
      ? planWrite({ role: 'view', route: c.route, body: copy(c.body) })
      : await exec(scenario === 'bad-key'
          ? { ...c.body, idempotencyKey: 'bad key!' } : c.body,
          scenario === 'disabled' ? { writeEnabled: false } : {});
    return { ...base(id), scenario, ok: calls.length === 0
        && store.stats.applyCount === 0,
      state: scenario === 'view' ? 'rejected-view' : r.state, ...evidence() };
  }
  if (scenario === 'duplicate') {
    const [a, b] = await Promise.all([
      exec({ ...c.body, idempotencyKey: explicitKey }),
      exec({ ...c.body, idempotencyKey: explicitKey })]);
    const states = [a.state, b.state].sort();
    return { ...base(id), scenario, state: states.join('+'),
      ok: states.includes('done') && states.includes('duplicate-in-flight')
        && store.stats.applyCount === 1, ...evidence() };
  }
  if (scenario === 'conflict') {
    if (!c.altBody) { // prune 正文被白名单钉死（仅 action:'prune'）：
      // 合法异载荷不存在，冲突经全链不可达。补全证据分两层且不混报：
      // (a) 全链：先 executeWrite done，同键带 extra 字段再写须在
      //     POST 前 invalid 零新增调用、apply 恒 1；
      // (b) 仓层纵深：若白名单日后放宽，同键异载荷仍 conflict。
      const first = await exec({ ...c.body, idempotencyKey: explicitKey });
      const callsAfterFirst = calls.length;
      const illegal = await exec({ action: 'prune', extra: 1,
        idempotencyKey: explicitKey });
      const r = store.post(c.route, { action: 'prune', extra: 1 },
        explicitKey, 'u1');
      return { ...base(id), scenario, state: r.state,
        fullChainState: illegal.state,
        fullChainZeroExtraCalls: calls.length === callsAfterFirst,
        storeConflict: r.state === 'conflict',
        ok: first.state === 'done' && illegal.state === 'invalid'
          && calls.length === callsAfterFirst
          && r.state === 'conflict' && store.stats.applyCount === 1,
        ...evidence() };
    }
    const first = await exec({ ...c.body, idempotencyKey: explicitKey });
    const r = await exec({ ...c.altBody, idempotencyKey: explicitKey });
    return { ...base(id), scenario, state: r.state,
      ok: first.state === 'done' && r.state === 'conflict'
        && store.stats.applyCount === 1, ...evidence() };
  }
  if (scenario === 'unknown-retry' || scenario === 'readback-retry') {
    const first = await exec(c.body); // 自动键，保留待同键重试
    const retry = await exec(c.body); // 同 scope 自动沿用保留键
    const bind = binding(retry);
    return { ...base(id), scenario, state: retry.state,
      firstState: first.state,
      sameKey: !!first.idempotencyKey
        && first.idempotencyKey === retry.idempotencyKey,
      readbackBinding: bind, ...evidence(),
      ok: Object.is(first.ok, false) && retry.state === 'done' && bind.ok
        && first.idempotencyKey === retry.idempotencyKey
        && store.stats.applyCount === 1 && store.stats.replayCount === 1 };
  }
  // ok / replay / mismatch
  const first = await exec({ ...c.body, idempotencyKey: explicitKey });
  if (scenario === 'replay') {
    const again = await exec({ ...c.body, idempotencyKey: explicitKey });
    const bind = binding(again);
    return { ...base(id), scenario, state: again.state,
      replayed: again.result?.replayed === true, readbackBinding: bind,
      ...evidence(),
      ok: first.state === 'done' && again.state === 'done' && bind.ok
        && again.result?.replayed === true
        && store.stats.applyCount === 1 && store.stats.replayCount === 1 };
  }
  const bind = binding(first);
  return { ...base(id), scenario, state: first.state,
    readbackBinding: bind, ...evidence(),
    ok: scenario === 'mismatch'
      ? first.state !== 'done' && Object.is(first.ok, false)
      : first.state === 'done' && bind.ok && store.stats.applyCount === 1
        && calls.length === 2 && calls[0].method === 'POST'
        && calls[1].method === 'GET' && calls[1].route === readRoute };
}

// ---- query15 重复查询幂等（只读，不冒充写）----
export async function runQueryRepeatLoop(id, opts) {
  const gate = p3aRoleGate(opts, id);
  if (!gate.ok) return gateReject(id, 'repeat', gate, { calls: 0 });
  // ok/repeat 是同一证据单元的两种入口标签，不冒充两份独立证据；
  // 未知场景零调用拒绝（此前任意 scenario 都被 hub 归一成 repeat）。
  const sc = opts && typeof opts === 'object'
    ? Object.getOwnPropertyDescriptor(opts, 'scenario') : null;
  if (sc && (!('value' in sc) || !['ok', 'repeat'].includes(sc.value)))
    return unsupported(id, sc && 'value' in sc ? sc.value : 'accessor',
      { calls: 0 });
  const c = QUERY_CASES[id];
  if (!c) return { ...base(id), ok: false, state: 'not-query', calls: 0 };
  const sent = [];
  const client = { api: async (route, opts = {}) => {
    sent.push({ route, method: opts.method, body: copy(opts.body) });
    return copy(c.resp);
  } };
  const a = await runQueryIsolated(id, { role: 'edit', client });
  const b = await runQueryIsolated(id, { role: 'edit', client });
  const drift = await runQueryIsolated(id,
    { role: 'edit', client: { api: async () => ({ ok: true }) } });
  return { ...base(id), scenario: sc?.value ?? 'repeat',
    state: a.state, calls: sent.length + 1,
    callBreakdown: { consistent: sent.length, driftProbe: 1 },
    evidenceUnits: 1,
    bodyBound: sent.every((s) => s.route === c.route
      && JSON.stringify(s.body) === JSON.stringify(c.body)),
    ok: a.ok && b.ok && a.state === 'isolated-query-ok'
      && JSON.stringify(a.fieldValue) === JSON.stringify(b.fieldValue)
      && Object.is(drift.ok, false), // 第二份回包漂移必须被发现，不吃缓存假成功
    note: '查询型 POST 两次一致+一次漂移探针=同一证据单元；落库定性仍待主工程，永不报写 done' };
}

// ---- pool35 隔离契约仓：同键重放/冲突/回读校验（非真实契约）----
export function runPoolContractLoop(id, scenario = 'ok',
    tradeDay = '20261219', opts) {
  const gate = p3aRoleGate(opts, id);
  if (!gate.ok) return gateReject(id, scenario, gate,
    { calls: 0, applyCount: 0, replayCount: 0,
      writeState: 'pending-backend-contract' });
  if (!POOL_SCENARIOS.includes(scenario))
    return unsupported(id, scenario, { calls: 0, applyCount: 0,
      replayCount: 0, writeState: 'pending-backend-contract' });
  const c = POOL_CASES[id];
  if (!c) return { ...base(id), ok: false, state: 'not-pool', calls: 0 };
  const snapshot = { ok: true, count: 1, boardFallback: false, note: '',
    marketFrozen: false, freezeUnavailable: false, snapshotRetained: false,
    snapshotDay: scenario === 'stale' ? '20261218' : tradeDay,
    ran: true, judged: true,
    items: [{ code: '600000',
      currentCardObservation: { quote: { price: 10.5 } } }] };
  const store = createIsolatedIdempotentStore(() => ({
    ack: snapshot, readback: snapshot, readRoute: c.route }));
  const key = `p3a77-pool-${id.toLowerCase()}-${uniq('k')}`;
  const body = { tradeDay };
  const first = store.post(c.route, body, key, 'u1');
  let state, ok;
  if (scenario === 'conflict') {
    const r = store.post(c.route, { tradeDay: '20261218' }, key, 'u1');
    state = r.state;
    ok = r.state === 'conflict' && store.stats.applyCount === 1;
  } else if (scenario === 'missing-readback') {
    const back = store.get('/api/never-written', key, 'u1');
    state = back === null ? 'readback-missing' : 'unexpected';
    ok = back === null; // 无回读不冒充零命中/空池
  } else {
    const replay = store.post(c.route, body, key, 'u1');
    const back = store.get(c.route, key, 'u1');
    const v = validatePoolPayload(back, tradeDay);
    const present = extractPath(back, c.field) !== undefined
      || c.field === 'items';
    state = v.state;
    ok = scenario === 'stale'
      ? v.state === 'degraded' && v.issues.includes('stale')
      : v.state === 'response-ok' && present
        && replay.replayed === true && store.stats.applyCount === 1
        && JSON.stringify(first.items) === JSON.stringify(back.items);
  }
  return { ...base(id), scenario, state, ok, field: c.field,
    applyCount: store.stats.applyCount, replayCount: store.stats.replayCount,
    writeState: 'pending-backend-contract',
    note: '隔离契约模拟；pool POST 定性/真实幂等与回读契约待主工程' };
}

// ---- sensitive23 带键重试仍 fail-closed ----
export async function runSensitiveRetryLoop(id, attempts = 3, opts) {
  const gate = p3aRoleGate(opts, id);
  if (!gate.ok) return gateReject(id, 'retry-gate', gate,
    { attempts, calls: 0, states: [] });
  if (!Number.isInteger(attempts) || attempts < 1 || attempts > 10)
    return { ...base(id), scenario: 'retry-gate', attempts,
      ok: false, state: 'unsupported-scenario', calls: 0, states: [],
      reason: 'attempts 须为 1..10 正整数，未知零调用不真空通过' };
  const route = SENSITIVE_ROUTES[id];
  if (!route) return { ...base(id), ok: false, state: 'not-sensitive', calls: 0 };
  let calls = 0;
  const client = { api: async () => { calls++; return { ok: true }; } };
  const authority = createSessionTrustAuthority();
  const session = authority.register({ sub: 'u1', role: 'edit', sid: 's1',
    expiresAt: Date.now() + 1e6 });
  const states = [];
  for (let i = 0; i < attempts; i++) {
    const body = { idempotencyKey: `p3a77-sensitive-${id.toLowerCase()}-${i}` };
    const plan = planWrite({ role: 'edit', route, body });
    const r = await executeWrite({ client, route, role: 'edit', body,
      confirmed: true, writeEnabled: true, session,
      sessionAuthority: authority });
    states.push(plan.ok ? 'plan-ok?!' : r.state);
  }
  return { ...base(id), scenario: 'retry-gate', attempts, states, calls,
    state: 'pending-backend-contract',
    ok: calls === 0 && states.every((s) => s === 'invalid'),
    note: '幂等键不绕白名单；认证/配置/采集契约+授权待主工程' };
}

// 全 77 聚合：每条带本层闭环/幂等证据，仍全隔离不计真实。
export async function runP3a77WriteLoop(opts) {
  const gate = checkP3aClaims({ opts, id: null, requireRole: true });
  if (!gate.ok) return { ok: false, state: 'rejected', role: gate.role,
    reason: gate.reason, results: [], proof: 'isolated',
    countsAsReal: false };
  const out = [];
  for (const id of P3A77_GROUPS.lockDryRun) {
    const okRun = await runLockWriteLoop(id, 'ok', { role: 'edit' });
    const replay = await runLockWriteLoop(id, 'replay', { role: 'edit' });
    const retry = await runLockWriteLoop(id, 'unknown-retry',
      { role: 'edit' });
    out.push({ ...base(id), state: okRun.state,
      ok: okRun.ok && replay.ok && retry.ok,
      applyCount: okRun.applyCount, readRoute: okRun.readRoute,
      readbackBinding: okRun.readbackBinding,
      replayApplyOnce: replay.applyCount === 1,
      unknownRetrySameKey: retry.sameKey === true });
  }
  for (const id of P3A77_GROUPS.queryRead)
    out.push(await runQueryRepeatLoop(id, { role: 'edit' }));
  for (const id of P3A77_GROUPS.poolResponse)
    out.push(runPoolContractLoop(id, 'ok', undefined, { role: 'edit' }));
  for (const id of P3A77_GROUPS.sensitiveGate)
    out.push(await runSensitiveRetryLoop(id, undefined, { role: 'edit' }));
  return out;
}
