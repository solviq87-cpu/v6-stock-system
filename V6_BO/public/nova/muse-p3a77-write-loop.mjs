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
import { planWrite, executeWrite, WRITE_READBACK_ROUTES }
  from './muse-wiring-write.mjs';
import { createSessionTrustAuthority, isValidIdempotencyKey }
  from './muse-wiring-envelope.mjs';
import { P3A77_GROUPS, p3a77Tier, QUERY_CASES, POOL_CASES,
  SENSITIVE_ROUTES, runQueryIsolated, validatePoolPayload, extractPath }
  from './muse-p3a-write-closeout.mjs';

const copy = (v) => JSON.parse(JSON.stringify(v));
const base = (id) => ({ id, tier: p3a77Tier(id),
  proof: 'isolated', countsAsReal: false });
let seq = 0;
const uniq = (p) => `${p}-${++seq}`;

// 载荷指纹：键序无关，幂等键本身不入指纹（同键异载荷判定口径）。
const canon = (v) => Array.isArray(v) ? v.map(canon)
  : v && typeof v === 'object'
    ? Object.fromEntries(Object.keys(v).sort()
        .filter((k) => k !== 'idempotencyKey').map((k) => [k, canon(v[k])]))
    : v;
export const payloadFingerprint = (route, body) =>
  JSON.stringify([route, canon(body ?? {})]);

/**
 * 隔离幂等仓：模拟服务端去重契约（非真实后端）。
 * apply(route, body) -> { ack, readback }，首次同键才执行；
 * 同键同载荷重放原 ack（replayed:true）不重复 apply；
 * 同键异载荷返回 conflict 终态。GET 按回读路由返回已落状态，
 * 无落状态返回 null（调用方须判 readback 缺失，不冒充空集合）。
 */
export function createIsolatedIdempotentStore(apply) {
  const byKey = new Map();       // key -> { fingerprint, ack }
  const readbackByRoute = new Map();
  const stats = { applyCount: 0, postCount: 0, getCount: 0, replayCount: 0 };
  return {
    stats,
    post(route, body, key) {
      stats.postCount++;
      if (!isValidIdempotencyKey(key))
        return { ok: false, state: 'invalid', reason: '幂等键缺失/格式非法' };
      const fp = payloadFingerprint(route, body);
      const hit = byKey.get(key);
      if (hit) {
        if (hit.fingerprint !== fp)
          return { ok: false, state: 'conflict',
            reason: '同幂等键载荷冲突，停手核对，禁止换键绕过去重' };
        stats.replayCount++;
        return { ...copy(hit.ack), replayed: true };
      }
      const { ack, readback, readRoute } = apply(route, copy(body));
      stats.applyCount++;
      byKey.set(key, { fingerprint: fp, ack: copy(ack) });
      if (readRoute && readback) readbackByRoute.set(readRoute, copy(readback));
      return copy(ack);
    },
    get(route) {
      stats.getCount++;
      const back = readbackByRoute.get(route);
      return back ? copy(back) : null;
    },
  };
}

// ---- lock4 隔离写闭环 ----
function lockCase(id, tag) {
  const req = `r-${tag}`, dev = `d-${tag}`, old = `d-old-${tag}`;
  const cases = {
    FD064: { route: '/api/lock/pending-approve', body: { req, allow: true },
      ack: { ok: true, req, allow: true, name: 'dev-a' },
      readback: { ok: true, list: [], recent: [{ req: 'r0' }] },
      altBody: { req, allow: false } },
    FD065: { route: '/api/lock/pending-approve', body: { req, allow: true },
      ack: { ok: true, req, allow: true, name: 'dev-a' },
      readback: { ok: true, list: [], recent: [{ req: 'r0' }] },
      altBody: { req, allow: false } },
    FD085: { route: '/api/lock/devices', body: { action: 'prune' },
      ack: { ok: true, prunedIds: [old], prunedCount: 1,
        remainingCount: 1, removed: true },
      readback: { ok: true, items: [{ id: dev }] },
      altBody: null }, // prune 正文固定，异载荷冲突走仓直测
    FD086: { route: '/api/lock/revoke', body: { id: dev },
      ack: { ok: true, id: dev, removed: true },
      readback: { ok: true, items: [{ id: `d-keep-${tag}` }] },
      altBody: { id: `d-other-${tag}` } },
  };
  return cases[id] ?? null;
}

// 回读绑定独立复核（不只信 executeWrite 的 done）：ack 绑定目标且
// 回读中目标缺席；prune 另核 remainingCount 与回读行数一致。
export function verifyLockReadback(id, body, ack, back) {
  if (!ack || ack.ok !== true || !back || back.ok !== true)
    return { ok: false, reason: 'ack/回读无正向 ok' };
  if (id === 'FD064' || id === 'FD065') {
    if (ack.req !== body.req || ack.allow !== body.allow)
      return { ok: false, reason: 'ack 未绑定 req/allow' };
    if (!Array.isArray(back.list)
        || back.list.some((x) => x?.req === body.req))
      return { ok: false, reason: '回读待审批仍含已处理 req' };
    return { ok: true, checked: 'req 已处理且回读缺席' };
  }
  if (id === 'FD086') {
    if (ack.id !== body.id || ack.removed !== true)
      return { ok: false, reason: 'ack 未绑定 id/removed' };
    if (!Array.isArray(back.items)
        || back.items.some((x) => x?.id === body.id))
      return { ok: false, reason: '回读设备仍含已撤销 id' };
    return { ok: true, checked: '设备已撤销且回读缺席' };
  }
  if (id === 'FD085') {
    if (!Array.isArray(ack.prunedIds) || ack.prunedCount !== ack.prunedIds.length)
      return { ok: false, reason: 'ack prunedIds/prunedCount 不绑定' };
    if (!Array.isArray(back.items)
        || ack.prunedIds.some((p) => back.items.some((x) => x?.id === p)))
      return { ok: false, reason: '回读仍含已清理设备' };
    if (ack.remainingCount !== back.items.length)
      return { ok: false, reason: 'remainingCount 与回读行数不一致' };
    return { ok: true, checked: 'prunedIds 回读缺席且剩余数对齐' };
  }
  return { ok: false, reason: '非 lock4' };
}

/**
 * lock4 单场景隔离闭环。scenario:
 * ok | replay | unknown-retry | readback-retry | conflict |
 * duplicate | view | disabled | bad-key | mismatch
 * 返回含 calls 明细（route/method/键一致性）、applyCount、回读绑定。
 */
export async function runLockWriteLoop(id, scenario = 'ok') {
  const tag = uniq(id.toLowerCase());
  const c = lockCase(id, tag);
  if (!c) return { ...base(id), ok: false, state: 'not-lock', calls: [] };
  const readRoute = WRITE_READBACK_ROUTES[c.route];
  const store = createIsolatedIdempotentStore(() => ({
    ack: c.ack, readback: c.readback, readRoute }));
  const calls = [];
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
      const ack = store.post(route, opts.body, opts.body?.idempotencyKey);
      if (postFault === 'after-apply') { // 已落库后断链：结果未知
        postFault = null;
        throw new Error('ECONNRESET');
      }
      return ack;
    }
    if (getFault) { getFault = false; throw new Error('ECONNRESET'); }
    if (scenario === 'mismatch')
      return { ok: true, list: [{ req: c.body.req }],
        items: [{ id: c.body.id ?? c.ack.prunedIds?.[0] }] };
    return store.get(route) ?? { ok: false, error: 'no-readback' };
  } };
  const authority = createSessionTrustAuthority();
  const session = authority.register({ sub: 'u1', role: 'edit', sid: 's1',
    expiresAt: Date.now() + 1e6 });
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
    if (!c.altBody) { // prune 正文固定：仓层同键异载荷直测
      store.post(c.route, c.body, explicitKey);
      const r = store.post(c.route, { action: 'prune', extra: 1 }, explicitKey);
      return { ...base(id), scenario, state: r.state,
        ok: r.state === 'conflict' && store.stats.applyCount === 1,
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
export async function runQueryRepeatLoop(id) {
  const c = QUERY_CASES[id];
  if (!c) return { ...base(id), ok: false, state: 'not-query', calls: 0 };
  const sent = [];
  const client = { api: async (route, opts = {}) => {
    sent.push({ route, method: opts.method, body: copy(opts.body) });
    return copy(c.resp);
  } };
  const a = await runQueryIsolated(id, { client });
  const b = await runQueryIsolated(id, { client });
  const drift = await runQueryIsolated(id,
    { client: { api: async () => ({ ok: true }) } });
  return { ...base(id), scenario: 'repeat',
    state: a.state, calls: sent.length,
    bodyBound: sent.every((s) => s.route === c.route
      && JSON.stringify(s.body) === JSON.stringify(c.body)),
    ok: a.ok && b.ok && a.state === 'isolated-query-ok'
      && JSON.stringify(a.fieldValue) === JSON.stringify(b.fieldValue)
      && Object.is(drift.ok, false), // 第二份回包漂移必须被发现，不吃缓存假成功
    note: '查询型 POST 重复一致；落库定性仍待主工程，永不报写 done' };
}

// ---- pool35 隔离契约仓：同键重放/冲突/回读校验（非真实契约）----
export function runPoolContractLoop(id, scenario = 'ok',
    tradeDay = '20261219') {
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
  const first = store.post(c.route, body, key);
  let state, ok;
  if (scenario === 'conflict') {
    const r = store.post(c.route, { tradeDay: '20261218' }, key);
    state = r.state;
    ok = r.state === 'conflict' && store.stats.applyCount === 1;
  } else if (scenario === 'missing-readback') {
    const back = store.get('/api/never-written');
    state = back === null ? 'readback-missing' : 'unexpected';
    ok = back === null; // 无回读不冒充零命中/空池
  } else {
    const replay = store.post(c.route, body, key);
    const back = store.get(c.route);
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
export async function runSensitiveRetryLoop(id, attempts = 3) {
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
export async function runP3a77WriteLoop() {
  const out = [];
  for (const id of P3A77_GROUPS.lockDryRun) {
    const okRun = await runLockWriteLoop(id, 'ok');
    const replay = await runLockWriteLoop(id, 'replay');
    const retry = await runLockWriteLoop(id, 'unknown-retry');
    out.push({ ...base(id), state: okRun.state,
      ok: okRun.ok && replay.ok && retry.ok,
      applyCount: okRun.applyCount, readRoute: okRun.readRoute,
      readbackBinding: okRun.readbackBinding,
      replayApplyOnce: replay.applyCount === 1,
      unknownRetrySameKey: retry.sameKey === true });
  }
  for (const id of P3A77_GROUPS.queryRead)
    out.push(await runQueryRepeatLoop(id));
  for (const id of P3A77_GROUPS.poolResponse)
    out.push(runPoolContractLoop(id));
  for (const id of P3A77_GROUPS.sensitiveGate)
    out.push(await runSensitiveRetryLoop(id));
  return out;
}
