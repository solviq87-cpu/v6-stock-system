// P3-A 子集：simple12 写幂等 + 回读（2026-12-19，#1149；中央集成5 已接
// muse-integration-hub 汇总层 dispatchP3aWriteIsolated/runP3aWriteSummary）。
// 既有分工：muse-p3a-write-classify 只做 simple12 单次干跑，
// muse-p3a77-write-loop 覆盖 lock4/query15/pool35/sensitive23 的幂等回读；
// 本文件补 simple12（watch4/receiver4/holdings3/backtest1）此前缺失的
// 「同键重放不重复落库 / 断链与回读失败同键重试 / 同键异载荷冲突 /
// 并发去重 / 回读绑定复核」。全部内存 mock 经真实 executeWrite 走
// POST→GET 回读，零真实 POST、零真实通知/账户写，proof:'isolated'、
// countsAsReal:false，不扩白名单、不计签收（正式签收仍 453/1229）。
import { payloadRejection } from './muse-wiring-state.mjs';
import { planWrite, executeWrite, WRITE_READBACK_ROUTES }
  from './muse-wiring-write.mjs';
import { createSessionTrustAuthority } from './muse-wiring-envelope.mjs';
import { P3A_GROUPS, P3A_SIMPLE_CASES } from './muse-p3a-write-classify.mjs';
import { createIsolatedIdempotentStore } from './muse-p3a77-write-loop.mjs';
import { p3aRoleGate, checkP3aClaims } from './muse-p3a-role-gate.mjs';

export const P3A_IDEM_IDS = [...P3A_GROUPS.simple];

// 子模块场景白名单（红队 P3-A H4）：与 hub P3A_SCENARIOS.simple
// 同口径，直调未知场景 unsupported-scenario 零调用零 apply。
export const P3A_IDEM_SCENARIOS = Object.freeze(['ok', 'replay',
  'unknown-retry', 'readback-retry', 'conflict', 'duplicate',
  'mismatch', 'missing-readback', 'view', 'disabled', 'bad-key']);

const copy = (v) => JSON.parse(JSON.stringify(v));
const base = (id) => ({ id, tier: 'simple', proof: 'isolated',
  countsAsReal: false });
let seq = 0;

// 同键异载荷反例正文（均须先过 planWrite 白名单规格）；backtest 要求
// 空正文，异载荷冲突只能在隔离仓层直测，不伪造可发正文。
const ALT_BODY = {
  '/api/fast-stock-moves/watch': { code: '600000', enabled: false },
  '/api/opportunity-radar/receiver':
    { action: 'preferences', prefs: { minimumPriority: 99 } },
  '/api/holdings': { action: 'add', code: '600000', qty: 999, accountId: 'a1' },
  '/api/backtest': null,
};

const extract = (value, field) =>
  field.replace(/\[\]/g, '.0').split('.')
    .reduce((cur, key) => (cur == null ? undefined : cur[key]), value);

/**
 * 回读绑定独立复核（不只信 executeWrite 的 done）：本条字段须与期望
 * 一致，且重放不得产生重复副作用——watch/holdings 目标行恰一行、
 * receiver revision 不得因重放递增、backtest runId 不得漂移。
 */
export function verifyIdemReadback(id, ack, back) {
  // batch95: id='constructor' 原型链取值此前读 .field 抛错。
  const c = typeof id === 'string' &&
    Object.prototype.hasOwnProperty.call(P3A_SIMPLE_CASES, id)
    ? P3A_SIMPLE_CASES[id] : null;
  if (!c) return { ok: false, reason: '非 simple12' };
  if (!ack || ack.ok !== true || !back || back.ok !== true)
    return { ok: false, reason: 'ack/回读无正向 ok' };
  // 架构门禁整改：真源实际调用——嵌套/状态拒绝（meta.ok:false、
  // status:'error' 等）不因顶层 ok:true 放行（原反例复跑见专项测试）。
  const rej = payloadRejection(ack) || payloadRejection(back);
  if (rej) return { ok: false, state: 'rejected',
    reason: `ack/回读被判定真源拒绝:${rej}` };
  if (JSON.stringify(extract(back, c.field)) !== JSON.stringify(c.expect))
    return { ok: false, reason: `回读字段 ${c.field} 与期望不一致` };
  if (c.route === '/api/fast-stock-moves/watch') {
    const rows = (Array.isArray(back.items) ? back.items : [])
      .filter((x) => x?.code === c.body.code);
    if (rows.length !== 1 || rows[0].enabled !== true)
      return { ok: false, reason: 'watch 目标行须恰一行且 enabled' };
    return { ok: true, checked: 'watch 单行绑定，重放未重复添加' };
  }
  if (c.route === '/api/opportunity-radar/receiver') {
    const r = back.result?.receiver;
    if (r?.revision !== 2 || r?.preferences?.minimumPriority !== 50)
      return { ok: false, reason: 'receiver revision/偏好与单次落库不一致' };
    return { ok: true, checked: 'receiver revision 未因重放递增' };
  }
  if (c.route === '/api/holdings') {
    const rows = (Array.isArray(back.items) ? back.items : [])
      .filter((x) => x?.id === ack.id);
    if (rows.length !== 1 || rows[0].qty !== c.body.qty
        || rows[0].accountId !== c.body.accountId)
      return { ok: false, reason: 'holdings 目标行须恰一行且数量/账户绑定' };
    return { ok: true, checked: 'holdings 单行绑定，重放未重复入账' };
  }
  if (back.runId !== ack.runId)
    return { ok: false, reason: 'backtest 回读 runId 与 ack 漂移' };
  return { ok: true, checked: 'backtest runId 绑定，重放未新建运行' };
}

/**
 * simple12 单场景隔离幂等回读。scenario:
 * ok | replay | unknown-retry | readback-retry | conflict | duplicate |
 * mismatch | missing-readback | view | disabled | bad-key
 * 非 simple12 直接 not-simple 零调用（不借本子集扩围到 lock/敏感档）。
 */
export async function runP3aIdem(id, scenario = 'ok', opts) {
  // 隔离环 role 入口门：直调须显式 edit，缺失/view/串项零调用拒绝。
  const gate = p3aRoleGate(opts, id);
  if (!gate.ok) return { ...base(id), scenario, ok: false,
    state: 'rejected', role: gate.role, reason: gate.reason,
    calls: [], applyCount: 0, replayCount: 0 };
  if (!P3A_IDEM_SCENARIOS.includes(scenario))
    return { ...base(id),
      scenario: typeof scenario === 'string' ? scenario : typeof scenario,
      ok: false, state: 'unsupported-scenario', calls: [], applyCount: 0,
      replayCount: 0, reason: '不支持场景，零调用' };
  const c = P3A_SIMPLE_CASES[id];
  if (!c || !P3A_IDEM_IDS.includes(id))
    return { ...base(id), tier: null, ok: false, state: 'not-simple',
      calls: [], applyCount: 0 };
  const readRoute = WRITE_READBACK_ROUTES[c.route];
  const store = createIsolatedIdempotentStore(() => ({
    ack: copy(c.ack), readback: copy(c.readback), readRoute }));
  const calls = [];
  let lastKey = null; // 回读按最近 POST 的 actor+key 绑定取仓（H5）
  let postFault = scenario === 'unknown-retry';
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
      if (postFault) { postFault = false;
        store.markUnknown(route, opts.body, lastKey, 'u1');
        throw new Error('ECONNRESET'); }
      return ack; // 已落库后断链：结果未知，须同键重试查终态
    }
    if (getFault) { getFault = false;
      store.markUnknown(c.route, c.body, lastKey, 'u1');
      throw new Error('ECONNRESET'); }
    if (scenario === 'mismatch') return copy(c.mismatchReadback);
    if (scenario === 'missing-readback')
      return { ok: false, error: 'no-readback' };
    return store.get(route, lastKey, 'u1') ?? { ok: false, error: 'no-readback' };
  } };
  const authority = createSessionTrustAuthority();
  // 每跑唯一 actor：executeWrite pending-unknown 登记按 actor 作用域，
  // 隔离场景互不串扰（上一场景未知登记不误杀下一独立场景）
  const session = authority.register({ sub: `u1-${++seq}`, role: 'edit',
    sid: 's1', expiresAt: Date.now() + 1e6 });
  const exec = (body, extra = {}) => executeWrite({ client,
    route: c.route, role: 'edit', body: copy(body), confirmed: true,
    writeEnabled: true, session, sessionAuthority: authority, ...extra });
  const explicitKey = `p3a-idem-${id.toLowerCase()}-${++seq}`;
  const evidence = () => ({ calls, applyCount: store.stats.applyCount,
    replayCount: store.stats.replayCount, readRoute,
    keyConsistent: calls.filter((x) => x.method === 'POST')
      .every((x) => x.bodyKey && x.bodyKey === x.headerKey && x.confirm) });
  const binding = (r) => verifyIdemReadback(id, r?.result, r?.readback);

  if (scenario === 'view' || scenario === 'disabled'
      || scenario === 'bad-key') {
    const r = scenario === 'view'
      ? planWrite({ role: 'view', route: c.route, body: copy(c.body) })
      : await exec(scenario === 'bad-key'
          ? { ...c.body, idempotencyKey: 'bad key!' } : c.body,
          scenario === 'disabled' ? { writeEnabled: false } : {});
    return { ...base(id), scenario,
      ok: calls.length === 0 && store.stats.applyCount === 0,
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
    const alt = ALT_BODY[c.route];
    if (!alt) { // backtest 空正文固定：仓层同键异载荷直测
      store.post(c.route, c.body, explicitKey, 'u1');
      const r = store.post(c.route, { extra: 1 }, explicitKey, 'u1');
      return { ...base(id), scenario, state: r.state,
        ok: r.state === 'conflict' && store.stats.applyCount === 1,
        ...evidence() };
    }
    const first = await exec({ ...c.body, idempotencyKey: explicitKey });
    const r = await exec({ ...alt, idempotencyKey: explicitKey });
    return { ...base(id), scenario, state: r.state,
      ok: first.state === 'done' && r.state === 'conflict'
        && store.stats.applyCount === 1, ...evidence() };
  }
  if (scenario === 'unknown-retry' || scenario === 'readback-retry') {
    const first = await exec(c.body); // 自动键保留，禁止换键重写
    const retry = await exec(c.body); // 同 scope 沿用保留键查终态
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
  // ok / replay / mismatch / missing-readback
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
    ok: scenario === 'ok'
      ? first.state === 'done' && bind.ok && store.stats.applyCount === 1
        && calls.length === 2 && calls[0].method === 'POST'
        && calls[1].method === 'GET' && calls[1].route === readRoute
      : first.state !== 'done' && Object.is(first.ok, false)
        && store.stats.applyCount === 1 };
}

// 全 12 聚合：每条带闭环/重放/断链同键重试证据，仍全隔离不计真实。
export async function runP3aIdemAll(opts) {
  const gate = checkP3aClaims({ opts, id: null, requireRole: true });
  if (!gate.ok) return { ok: false, state: 'rejected', role: gate.role,
    reason: gate.reason, results: [], proof: 'isolated',
    countsAsReal: false };
  const out = [];
  for (const id of P3A_IDEM_IDS) {
    const okRun = await runP3aIdem(id, 'ok', { role: 'edit' });
    const replay = await runP3aIdem(id, 'replay', { role: 'edit' });
    const retry = await runP3aIdem(id, 'unknown-retry', { role: 'edit' });
    out.push({ ...base(id), state: okRun.state,
      ok: okRun.ok && replay.ok && retry.ok,
      applyCount: okRun.applyCount, readRoute: okRun.readRoute,
      readbackBinding: okRun.readbackBinding,
      replayApplyOnce: replay.applyCount === 1,
      unknownRetrySameKey: retry.sameKey === true });
  }
  return out;
}
