// P3-A pool35 POST 契约隔离仓完善（2026-12-19，#1149 独立分支素材）。
// 背景：pool35（四池 POST /api/quant-picks、/api/auction-resonance、
// /api/intraday-strong、/api/wash-trend，共 35 字段条目）POST 定性/
// 幂等/冲突/回读契约仍待主工程裁决。既有 muse-p3a77-write-loop 的
// runPoolContractLoop 只做单快照重放/冲突/旧日/无回读浅校验；本文件
// 在其之上补一份可被主工程直接对照实现的「提议契约」隔离仓：
// (1) 幂等（红队 P3-A H5）：仓键含 actor+route+key，actor 必填
//     （无共享匿名桶）；同 actor 同键跨路由亦冲突（不串池重放），
//     异 actor 同键各自 apply 互不拿对方 ack；同键同载荷重放原
//     ack 不重复 apply、指纹键序无关且幂等键本身不入指纹；
// (2) 冲突/非法：同键异载荷 conflict 且不覆盖已落回读；非法键/非法
//     正文（未知字段、tradeDay 非真实日期、正文键与头键不一致、非
//     pool 路由）在 apply 前拒绝且不消耗幂等键，修正后同键可重试；
// (3) 断链：apply 前故障不落库、apply 后断链 error-unknown，两种情况
//     都只能同键重试查终态，apply 总数恒为 1；并发同键 duplicate；
// (4) 回读：回读按 actor+key 绑定存取且核 route+tradeDay 对齐
//     （异 actor/异键/异日/异池不串读），ack 与
//     回读逐项绑定（snapshotDay/count/代码集/quote 价/四布尔/note），
//     无回读判 readback-missing 不冒充零命中，旧日/冻结降级、zeroHit
//     须 ran&&judged、未跑 not-run、结构坏 invalid 均不报 response-ok；
// (5) wash quote 不对称（G6）：wash-trend 8 条无 quote 字段，其 items
//     缺 quote 不判 invalid；其余三池缺 quote 仍 invalid。真实形态
//     待主工程确认，此处只把不对称显式登记，不擅自统一口径。
// 全部内存模拟，零真实 POST（本文件无 fetch/client）、零真实通知/
// 账户写，proof:'isolated'、countsAsReal:false、writeState 恒
// 'pending-backend-contract'，永不报写 done、不计签收（453/1229 不变）。
import { isValidIdempotencyKey } from './muse-wiring-envelope.mjs';
import { P3A77_GROUPS, POOL_CASES, validatePoolPayload, extractPath }
  from './muse-p3a-write-closeout.mjs';
import { payloadFingerprint } from './muse-p3a77-write-loop.mjs';
import { p3aRoleGate, checkP3aClaims } from './muse-p3a-role-gate.mjs';

export const POOL35_IDS = [...P3A77_GROUPS.poolResponse];
export const POOL35_ROUTES = [...new Set(
  POOL35_IDS.map((id) => POOL_CASES[id].route))];
// 提议契约（待主工程裁决，非已生效后端契约）：正文仅 tradeDay，
// 幂等键走头 x-idempotency-key（正文带键时须与头键一致）。
export const POOL35_CONTRACT = Object.freeze({
  method: 'POST', routes: POOL35_ROUTES,
  bodyFields: ['tradeDay'], keyHeader: 'x-idempotency-key',
  keyScope: 'actor+route+key', readbackScope: 'actor+key+route+tradeDay',
  terminalStates: ['response-ok', 'degraded', 'zeroHit', 'not-run',
    'invalid', 'conflict', 'error-unknown', 'readback-missing',
    'duplicate-in-flight'],
  status: 'proposed-isolated', countsAsReal: false,
});

const copy = (v) => JSON.parse(JSON.stringify(v));
const base = (id) => ({ id, tier: 'poolResponse', proof: 'isolated',
  countsAsReal: false, writeState: 'pending-backend-contract' });
let seq = 0;

export function isValidTradeDay(v) {
  if (!/^\d{8}$/.test(String(v ?? ''))) return false;
  const s = String(v);
  const y = +s.slice(0, 4), m = +s.slice(4, 6), d = +s.slice(6, 8);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1
    && t.getUTCDate() === d;
}

// 确定性隔离快照（非真实行情）：两行便于代码集/quote 绑定复核。
export function makePoolSnapshot(route, tradeDay, overrides = {}) {
  const wash = route === '/api/wash-trend';
  const item = (code, price) => wash
    ? { code, currentCardObservation: {} }
    : { code, currentCardObservation: { quote: { price } } };
  return { ok: true, count: 2, boardFallback: false, note: '',
    marketFrozen: false, freezeUnavailable: false,
    snapshotRetained: false, snapshotDay: tradeDay,
    ran: true, judged: true,
    items: [item('600000', 10.5), item('000001', 12.25)],
    ...copy(overrides) };
}

// 路由感知校验：wash 缺 quote 豁免（G6 不对称登记），其余同既有校验。
// 模块16补盲区：非空 items 但 ran/judged 非 true（未跑/未判定却带
// 旧行）此前仍 response-ok，属假成功；一律 invalid 不落仓。
export function validatePoolForRoute(route, payload, tradeDay) {
  const v = validatePoolPayload(payload, tradeDay);
  if (Array.isArray(payload?.items) && payload.items.length
      && (payload.ran !== true || payload.judged !== true))
    return { state: 'invalid',
      issues: [...v.issues, 'ran-judged:not-both-true-with-items'] };
  if (route !== '/api/wash-trend') return v;
  const issues = v.issues.filter((i) => !/\.quote:missing$/.test(i));
  if (v.state !== 'invalid' || issues.length === v.issues.length)
    return { state: v.state, issues };
  // 仅剩 quote 缺失类问题被豁免后，按剩余问题重判终态。
  const bad = issues.filter((i) => !['locked', 'freezeUnavailable',
    'marketFrozen', 'stale', 'boardFallback',
    'snapshotRetained-stale'].includes(i));
  if (bad.length) return { state: 'invalid', issues };
  if (!payload.items?.length)
    return { state: issues.length ? 'degraded'
      : (payload.ran === true && payload.judged === true
        ? 'zeroHit' : 'not-run'), issues };
  return { state: issues.length ? 'degraded' : 'response-ok', issues };
}

const BIND_FIELDS = ['snapshotDay', 'count', 'boardFallback', 'note',
  'marketFrozen', 'freezeUnavailable', 'snapshotRetained',
  'ran', 'judged'];
/**
 * ack↔回读绑定独立复核：不只信 ack 自报。back 为 null 判
 * readback-missing（不冒充空池/零命中）；绑定不一致逐项列 mismatches。
 * ok 仅当终态 response-ok 且绑定全对且本条字段在回读中存在。
 */
export function verifyPoolReadback(id, body, ack, back) {
  const c = POOL_CASES[id];
  if (!c) return { ok: false, state: 'not-pool', mismatches: [] };
  if (back == null)
    return { ok: false, state: 'readback-missing', field: c.field,
      mismatches: ['readback:missing'],
      reason: '无回读不冒充零命中/空池' };
  const mismatches = [];
  if (!ack || ack.ok !== true) mismatches.push('ack:not-ok');
  if (back.ok !== true) mismatches.push('readback:not-ok');
  for (const f of BIND_FIELDS)
    if (JSON.stringify(ack?.[f]) !== JSON.stringify(back[f]))
      mismatches.push(`${f}:ack≠readback`);
  const codes = (p) => (p?.items ?? []).map((x) => x?.code);
  if (JSON.stringify(codes(ack)) !== JSON.stringify(codes(back)))
    mismatches.push('items[].code:ack≠readback');
  const prices = (p) => (p?.items ?? [])
    .map((x) => x?.currentCardObservation?.quote?.price ?? null);
  if (JSON.stringify(prices(ack)) !== JSON.stringify(prices(back)))
    mismatches.push('items[].quote.price:ack≠readback');
  const v = validatePoolForRoute(c.route, back, body?.tradeDay);
  const fieldValue = extractPath(back, c.field);
  const present = c.field === 'items' ? Array.isArray(back.items)
    : fieldValue !== undefined;
  if (!present) mismatches.push(`${c.field}:absent-in-readback`);
  const state = mismatches.length && v.state === 'response-ok'
    ? 'readback-mismatch' : v.state;
  return { ok: state === 'response-ok' && mismatches.length === 0,
    state, issues: v.issues, mismatches, field: c.field,
    fieldValue: copy(fieldValue ?? null), present };
}

const isValidActor = (actor) => typeof actor === 'string'
  && !!actor.trim() && !actor.includes('\0');
// 请求单遍快照校验（H5/H6）：actor 必填；正文须普通对象、字段
// 白名单含 Symbol/不可枚举键；tradeDay/正文键各只读一次，
// getter 抛错/翻转不产生校验与指纹/apply 三读分叉；指纹异常
// 转 invalid，不抛错、不消耗键。
function readRequest(route, body, key, actor) {
  if (!isValidActor(actor))
    return { bad: 'actor 作用域缺失/非法，fail-closed 不入共享桶' };
  if (!POOL35_ROUTES.includes(route))
    return { bad: '非 pool35 路由，隔离仓拒绝（不借道扩围）' };
  if (!isValidIdempotencyKey(key)) return { bad: '幂等键缺失/格式非法' };
  try {
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return { bad: '正文须为对象' };
    const proto = Object.getPrototypeOf(body);
    if (proto !== Object.prototype && proto !== null)
      return { bad: '正文须为普通对象' };
    const unknown = Reflect.ownKeys(body)
      .filter((k) => k !== 'tradeDay' && k !== 'idempotencyKey');
    if (unknown.length)
      return { bad: `未知字段:${unknown.map(String).join(',')}` };
    const tradeDay = body.tradeDay;
    const bodyKey = body.idempotencyKey;
    if (typeof tradeDay !== 'string' || !isValidTradeDay(tradeDay))
      return { bad: 'tradeDay 须为真实日期 YYYYMMDD' };
    if (bodyKey !== undefined && bodyKey !== key)
      return { bad: '正文幂等键与头键不一致' };
    const cleanBody = { tradeDay };
    return { tradeDay, cleanBody,
      fingerprint: payloadFingerprint(route, cleanBody) };
  } catch {
    return { bad: '正文不可快照/指纹异常，fail-closed 未落库' };
  }
}

/**
 * 隔离契约仓（红队 P3-A H5/H6）。post(route, body, key, actor)、
 * get(route, tradeDay, actor, key)：actor 必填且进仓键
 * （actor+route+key），回读按 actor+key 绑定且核 route+tradeDay
 * 对齐，异 actor 同键各自 apply、串 actor/串键回读 null。
 * apply(route, body) -> { ack, readback }（缺省 ack=readback
 * =确定性快照）。非法请求/指纹异常/apply 前故障不消耗键；结构
 * invalid 或不可快照的 ack 不落回读、不消耗键（提议口径，待
 * 主工程确认）；apply 后断链已落库，同键重试重放原 ack。
 * 入参/出参深拷贝，外部篡改不污染仓内状态。
 */
export function createPoolContractStore(apply) {
  const doApply = apply ?? ((route, body) => {
    const snap = makePoolSnapshot(route, body.tradeDay);
    return { ack: snap, readback: snap };
  });
  const byKey = new Map();    // actor\0route\0key -> {fingerprint,route,ack}
  const routeByActorKey = new Map(); // actor\0key -> route（跨路由冲突）
  const readbacks = new Map(); // actor\0key -> {route,tradeDay,snapshot}
  const inFlight = new Map();  // actor\0key -> {route,fingerprint}
  const inFlightByFp = new Map(); // actor\0fingerprint -> key
  // 未知结果换键强制：error-unknown（apply 前/后断链）与回读失败
  // 登记 actor\0fingerprint -> {key,kind}；解除前同 actor 同载荷
  // 换新键 POST 在 apply 前拦截零 apply。post-unknown 由原键重放/
  // 落库解除，readback-unknown 只由成功回读解除。
  const pendingUnknown = new Map();
  const stats = { applyCount: 0, postCount: 0, getCount: 0,
    replayCount: 0, conflictCount: 0, invalidCount: 0 };
  let postFault = null, getFault = false;
  const invalid = (reason, extra = {}) => { stats.invalidCount++;
    return { ok: false, state: 'invalid', reason, ...extra }; };
  const store = {
    stats,
    failNextPost(mode) { postFault = mode; }, // before-apply|after-apply
    failNextGet() { getFault = true; },
    post(route, body, key, actor) {
      stats.postCount++;
      const req = readRequest(route, body, key, actor);
      if (req.bad) return invalid(req.bad);
      const pending = pendingUnknown.get(`${actor}\0${req.fingerprint}`);
      if (pending && pending.key !== key)
        return { ok: false, state: 'error-unknown',
          blockedByPendingUnknown: true, idempotencyKey: pending.key,
          reason: '同载荷上一写结果未知，换键重试已拦截；只能原键重试查终态' };
      const actorKey = `${actor}\0${key}`;
      const seenRoute = routeByActorKey.get(actorKey);
      if (seenRoute !== undefined && seenRoute !== route) {
        stats.conflictCount++;
        return { ok: false, state: 'conflict',
          reason: '同 actor 同幂等键跨路由冲突，禁止串池重放' };
      }
      const hit = byKey.get(`${actorKey}\0${route}`);
      if (hit) {
        if (hit.fingerprint !== req.fingerprint) {
          stats.conflictCount++;
          return { ok: false, state: 'conflict',
            reason: '同幂等键载荷冲突，停手核对，禁止换键绕过去重' };
        }
        stats.replayCount++;
        if (pending?.kind === 'post-unknown')
          pendingUnknown.delete(`${actor}\0${req.fingerprint}`);
        return { ...copy(hit.ack), replayed: true };
      }
      if (postFault === 'before-apply') { postFault = null;
        pendingUnknown.set(`${actor}\0${req.fingerprint}`,
          { key, kind: 'post-unknown' });
        return { ok: false, state: 'error-unknown',
          reason: 'apply 前断链（未落库）；同键重试查终态，禁止换键' }; }
      let ackCopy, backCopy, issues;
      try {
        const { ack, readback } = doApply(route, copy(req.cleanBody));
        const v = validatePoolForRoute(route, ack, req.tradeDay);
        issues = v.issues;
        if (!ack || ack.ok !== true || v.state === 'invalid')
          return invalid('ack 结构 invalid，不落回读、不消耗幂等键',
            { issues });
        ackCopy = copy(ack);
        backCopy = copy(readback ?? ack);
      } catch {
        return invalid('ack/回读不可快照，fail-closed 不记键不冒充落库',
          { issues });
      }
      stats.applyCount++;
      if (pending?.kind === 'post-unknown')
        pendingUnknown.delete(`${actor}\0${req.fingerprint}`);
      byKey.set(`${actorKey}\0${route}`,
        { fingerprint: req.fingerprint, route, ack: copy(ackCopy) });
      routeByActorKey.set(actorKey, route);
      readbacks.set(actorKey,
        { route, tradeDay: req.tradeDay, snapshot: backCopy });
      if (postFault === 'after-apply') { postFault = null;
        pendingUnknown.set(`${actor}\0${req.fingerprint}`,
          { key, kind: 'post-unknown' });
        return { ok: false, state: 'error-unknown',
          reason: '已落库后断链；同键重试重放原 ack，禁止换键' }; }
      return ackCopy;
    },
    // 并发入口：先单遍快照校验（指纹异常转 invalid 不抛错），
    // 同 actor 同键在途时同载荷 duplicate-in-flight、异载荷/异
    // 路由 conflict，均不重复 apply；首发完成后同键走正常重放。
    async postAsync(route, body, key, actor) {
      const req = readRequest(route, body, key, actor);
      if (req.bad) { stats.postCount++; return invalid(req.bad); }
      const actorKey = `${actor}\0${key}`;
      const flyingKey = inFlightByFp.get(`${actor}\0${req.fingerprint}`);
      if (flyingKey !== undefined && flyingKey !== key)
        return { ok: false, state: 'duplicate-in-flight',
          blockedByPendingUnknown: true, idempotencyKey: flyingKey,
          reason: '同载荷写在途结果未知，换键并发提交已拦截；等终态后原键重试' };
      const flying = inFlight.get(actorKey);
      if (flying) {
        if (flying.route !== route
            || flying.fingerprint !== req.fingerprint) {
          stats.conflictCount++;
          return { ok: false, state: 'conflict',
            reason: '同 actor 同幂等键在途载荷/路由冲突' };
        }
        return { ok: false, state: 'duplicate-in-flight',
          reason: '同键同载荷在途，等待首发终态后同键重放' };
      }
      inFlight.set(actorKey,
        { route, fingerprint: req.fingerprint });
      inFlightByFp.set(`${actor}\0${req.fingerprint}`, key);
      try {
        await new Promise((r) => setTimeout(r, 5));
        // 传快照正文：getter 翻转不改变已登记指纹对应的载荷
        return store.post(route, req.cleanBody, key, actor);
      } finally { inFlight.delete(actorKey);
        inFlightByFp.delete(`${actor}\0${req.fingerprint}`); }
    },
    get(route, tradeDay, actor, key) {
      stats.getCount++;
      const back0 = isValidActor(actor) && isValidIdempotencyKey(key)
        ? readbacks.get(`${actor}\0${key}`) : null;
      const bound = back0 && back0.route === route
        && back0.tradeDay === tradeDay;
      if (getFault) { getFault = false;
        if (bound) pendingUnknown.set(
          `${actor}\0${payloadFingerprint(route, { tradeDay })}`,
          { key, kind: 'readback-unknown' });
        return { ok: false, state: 'readback-failed',
          reason: '回读断链；只重试回读，禁止换键重写' }; }
      if (!bound) return null;
      const fpKey = `${actor}\0${payloadFingerprint(route, { tradeDay })}`;
      if (pendingUnknown.get(fpKey)?.kind === 'readback-unknown')
        pendingUnknown.delete(fpKey);
      return copy(back0.snapshot);
    },
  };
  return store;
}

/**
 * pool35 单条隔离契约场景。scenario: ok|replay|conflict|
 * cross-route-conflict|unknown-retry|before-apply-retry|readback-retry|
 * missing-readback|mismatch|stale|frozen|zero-hit|not-run|
 * invalid-payload|duplicate|bad-key|invalid-body|mutation
 * ok 表示「该场景的契约预期成立」，不表示真实写成功。
 */
// 子模块场景白名单（红队 P3-A H4）：直调未知/跨档/大小写变体
// 场景一律 unsupported-scenario，零 apply 零 post/get，不假
// response-ok。
export const POOL35_SCENARIOS = Object.freeze(['ok', 'replay',
  'conflict', 'cross-route-conflict', 'unknown-retry',
  'before-apply-retry', 'readback-retry', 'missing-readback',
  'mismatch', 'stale', 'frozen', 'zero-hit', 'not-run',
  'invalid-payload', 'duplicate', 'bad-key', 'invalid-body',
  'mutation']);
export async function runPoolContract(id, scenario = 'ok',
    tradeDay = '20261219', opts) {
  // 隔离环 role 入口门：直调须显式 edit，缺失/view/串项零调用拒绝。
  const gate = p3aRoleGate(opts, id);
  if (!gate.ok) return { ...base(id), scenario, ok: false,
    state: 'rejected', role: gate.role, reason: gate.reason,
    calls: 0, applyCount: 0, replayCount: 0 };
  if (!POOL35_SCENARIOS.includes(scenario))
    return { ...base(id),
      scenario: typeof scenario === 'string' ? scenario : typeof scenario,
      ok: false, state: 'unsupported-scenario', calls: 0,
      applyCount: 0, replayCount: 0, conflictCount: 0,
      stats: { applyCount: 0, postCount: 0, getCount: 0,
        replayCount: 0, conflictCount: 0, invalidCount: 0 },
      reason: '不支持场景，零调用' };
  const c = POOL_CASES[id];
  if (!c) return { ...base(id), ok: false, state: 'not-pool', calls: 0 };
  const key = `p3a-pool-${id.toLowerCase()}-${++seq}`;
  const body = { tradeDay };
  const snapFor = (overrides) => (route, b) => {
    const snap = makePoolSnapshot(route, b.tradeDay, overrides);
    return { ack: snap, readback: snap };
  };
  const overrides = {
    stale: { snapshotDay: '20261218', snapshotRetained: true },
    frozen: { marketFrozen: true },
    'zero-hit': { count: 0, items: [] },
    'not-run': { count: 0, items: [], ran: false, judged: false },
    'invalid-payload': { count: 99 },
  }[scenario];
  let store = createPoolContractStore(
    overrides ? snapFor(overrides) : undefined);
  if (scenario === 'mismatch') {
    store = createPoolContractStore((route, b) => {
      const ack = makePoolSnapshot(route, b.tradeDay);
      const back = copy(ack);
      back.items = back.items.slice(0, 1); back.count = 1;
      return { ack, readback: back };
    });
  }
  const evidence = () => ({ route: c.route, field: c.field,
    applyCount: store.stats.applyCount,
    replayCount: store.stats.replayCount,
    conflictCount: store.stats.conflictCount, stats: { ...store.stats } });
  const finish = (state, ok, extra = {}) =>
    ({ ...base(id), scenario, state, ok, ...evidence(), ...extra });

  if (scenario === 'bad-key' || scenario === 'invalid-body') {
    const badBody = scenario === 'bad-key' ? body
      : { tradeDay: '20260230', extra: 1 };
    const bad = store.post(c.route, badBody,
      scenario === 'bad-key' ? 'bad key!' : key, 'u1');
    const fixed = store.post(c.route, body, key, 'u1'); // 未消耗键，修正可重试
    const bind = verifyPoolReadback(id, body, fixed,
      store.get(c.route, tradeDay, 'u1', key));
    return finish(bad.state,
      bad.state === 'invalid' && bind.ok
        && store.stats.applyCount === 1,
      { reason: bad.reason, readbackBinding: bind });
  }
  if (scenario === 'duplicate') {
    const [a, b] = await Promise.all([
      store.postAsync(c.route, body, key, 'u1'),
      store.postAsync(c.route, body, key, 'u1')]);
    const states = [a, b].map((r) => r.state ?? 'ack').sort();
    const ack = a.ok ? a : b;
    const bind = verifyPoolReadback(id, body, ack,
      store.get(c.route, tradeDay, 'u1', key));
    return finish(states.join('+'),
      states.includes('duplicate-in-flight') && bind.ok
        && store.stats.applyCount === 1, { readbackBinding: bind });
  }
  if (scenario === 'unknown-retry' || scenario === 'before-apply-retry')
    store.failNextPost(scenario === 'unknown-retry'
      ? 'after-apply' : 'before-apply');
  const first = store.post(c.route, body, key, 'u1');

  if (scenario === 'conflict' || scenario === 'cross-route-conflict') {
    const other = POOL35_ROUTES.find((r) => r !== c.route);
    const r = scenario === 'conflict'
      ? store.post(c.route, { tradeDay: '20261218' }, key, 'u1')
      : store.post(other, body, key, 'u1');
    const bind = verifyPoolReadback(id, body, first,
      store.get(c.route, tradeDay, 'u1', key)); // 冲突不得覆盖已落回读
    return finish(r.state, r.state === 'conflict' && bind.ok
      && store.stats.applyCount === 1,
      { reason: r.reason, readbackBinding: bind });
  }
  if (scenario === 'unknown-retry' || scenario === 'before-apply-retry') {
    const retry = store.post(c.route, body, key, 'u1');
    const bind = verifyPoolReadback(id, body, retry,
      store.get(c.route, tradeDay, 'u1', key));
    return finish(bind.state,
      first.state === 'error-unknown' && bind.ok
        && store.stats.applyCount === 1
        && (scenario === 'before-apply-retry'
          || retry.replayed === true),
      { firstState: first.state, replayed: retry.replayed === true,
        readbackBinding: bind });
  }
  if (scenario === 'readback-retry') {
    store.failNextGet();
    const failed = store.get(c.route, tradeDay, 'u1', key);
    const bind = verifyPoolReadback(id, body, first,
      store.get(c.route, tradeDay, 'u1', key)); // 只重试回读，不重发 POST
    return finish(bind.state,
      failed.state === 'readback-failed' && bind.ok
        && store.stats.postCount === 1 && store.stats.applyCount === 1,
      { firstState: failed.state, readbackBinding: bind });
  }
  if (scenario === 'missing-readback') {
    const bind = verifyPoolReadback(id, body, first,
      store.get(c.route, '20261218', 'u1', key)); // 异日回读隔离：不得串读当日
    return finish(bind.state, bind.state === 'readback-missing'
      && Object.is(bind.ok, false), { readbackBinding: bind });
  }
  if (scenario === 'mutation') {
    first.items[0].code = '999999'; first.count = 99; // 篡改出参
    const replay = store.post(c.route, body, key, 'u1');
    const bind = verifyPoolReadback(id, body, replay,
      store.get(c.route, tradeDay, 'u1', key));
    return finish(bind.state, bind.ok && replay.replayed === true
      && replay.items[0].code === '600000'
      && store.stats.applyCount === 1, { readbackBinding: bind });
  }
  // ok / replay / mismatch / stale / frozen / zero-hit / not-run /
  // invalid-payload
  let ack = first;
  if (scenario === 'replay') ack = store.post(c.route, body, key, 'u1');
  const bind = scenario === 'invalid-payload'
    ? { ok: false, state: first.state, issues: first.issues ?? [] }
    : verifyPoolReadback(id, body, ack, store.get(c.route, tradeDay, 'u1', key));
  const expect = { ok: 'response-ok', replay: 'response-ok',
    mismatch: 'readback-mismatch', stale: 'degraded',
    frozen: 'degraded', 'zero-hit': 'zeroHit', 'not-run': 'not-run',
    'invalid-payload': 'invalid' }[scenario];
  return finish(bind.state, bind.state === expect
    && (scenario !== 'replay' || ack.replayed === true)
    && store.stats.applyCount === (scenario === 'invalid-payload' ? 0 : 1),
    { replayed: ack.replayed === true, readbackBinding: bind });
}

// 全 35 聚合：每条带闭环/重放/冲突/断链同键重试/无回读证据。
export async function runPool35ContractAll(opts) {
  const gate = checkP3aClaims({ opts, id: null, requireRole: true });
  if (!gate.ok) return { ok: false, state: 'rejected', role: gate.role,
    reason: gate.reason, results: [], proof: 'isolated',
    countsAsReal: false, writeState: 'pending-backend-contract' };
  const out = [];
  for (const id of POOL35_IDS) {
    const [okRun, replay, conflict, unknown, missing] = [
      await runPoolContract(id, 'ok', undefined, { role: 'edit' }),
      await runPoolContract(id, 'replay', undefined, { role: 'edit' }),
      await runPoolContract(id, 'conflict', undefined, { role: 'edit' }),
      await runPoolContract(id, 'unknown-retry', undefined,
        { role: 'edit' }),
      await runPoolContract(id, 'missing-readback', undefined,
        { role: 'edit' })];
    out.push({ ...base(id), route: okRun.route, field: okRun.field,
      state: okRun.state,
      ok: [okRun, replay, conflict, unknown, missing].every((r) => r.ok),
      applyCount: okRun.applyCount,
      readbackBinding: okRun.readbackBinding,
      replayApplyOnce: replay.applyCount === 1,
      conflictState: conflict.state,
      unknownRetryApplyOnce: unknown.applyCount === 1,
      missingState: missing.state });
  }
  return out;
}

// 与既有分组对账：35 = 9+9+9+8，wash 无 quote 字段。
export function pool35Reconcile() {
  const byRoute = {};
  for (const id of POOL35_IDS) {
    const { route, field } = POOL_CASES[id];
    (byRoute[route] ??= []).push(field);
  }
  return { total: POOL35_IDS.length, unique: new Set(POOL35_IDS).size,
    routes: Object.fromEntries(Object.entries(byRoute)
      .map(([r, f]) => [r, f.length])),
    washHasQuoteField: (byRoute['/api/wash-trend'] ?? [])
      .some((f) => f.includes('quote')),
    matchesGroup: POOL35_IDS.length === 35
      && P3A77_GROUPS.poolResponse.every((id) => POOL35_IDS.includes(id)) };
}

import { payloadRejection } from './muse-wiring-state.mjs';
// 判定真源自检：拒绝信封不报正常（架构门禁）
export const envelopeRejection = (payload) => payloadRejection(payload);
