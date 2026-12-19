// P3-A pool35 POST 契约隔离仓完善（2026-12-19，#1149 独立分支素材）。
// 背景：pool35（四池 POST /api/quant-picks、/api/auction-resonance、
// /api/intraday-strong、/api/wash-trend，共 35 字段条目）POST 定性/
// 幂等/冲突/回读契约仍待主工程裁决。既有 muse-p3a77-write-loop 的
// runPoolContractLoop 只做单快照重放/冲突/旧日/无回读浅校验；本文件
// 在其之上补一份可被主工程直接对照实现的「提议契约」隔离仓：
// (1) 幂等：键全局唯一（同键跨路由亦冲突，不串池重放）、同键同载荷
//     重放原 ack 不重复 apply、指纹键序无关且幂等键本身不入指纹；
// (2) 冲突/非法：同键异载荷 conflict 且不覆盖已落回读；非法键/非法
//     正文（未知字段、tradeDay 非真实日期、正文键与头键不一致、非
//     pool 路由）在 apply 前拒绝且不消耗幂等键，修正后同键可重试；
// (3) 断链：apply 前故障不落库、apply 后断链 error-unknown，两种情况
//     都只能同键重试查终态，apply 总数恒为 1；并发同键 duplicate；
// (4) 回读：回读按 route+tradeDay 隔离（异日/异池不串读），ack 与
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

export const POOL35_IDS = [...P3A77_GROUPS.poolResponse];
export const POOL35_ROUTES = [...new Set(
  POOL35_IDS.map((id) => POOL_CASES[id].route))];
// 提议契约（待主工程裁决，非已生效后端契约）：正文仅 tradeDay，
// 幂等键走头 x-idempotency-key（正文带键时须与头键一致）。
export const POOL35_CONTRACT = Object.freeze({
  method: 'POST', routes: POOL35_ROUTES,
  bodyFields: ['tradeDay'], keyHeader: 'x-idempotency-key',
  keyScope: 'global', readbackScope: 'route+tradeDay',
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
export function validatePoolForRoute(route, payload, tradeDay) {
  const v = validatePoolPayload(payload, tradeDay);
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
  'marketFrozen', 'freezeUnavailable', 'snapshotRetained'];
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

function validateRequest(route, body, key) {
  if (!POOL35_ROUTES.includes(route))
    return '非 pool35 路由，隔离仓拒绝（不借道扩围）';
  if (!isValidIdempotencyKey(key)) return '幂等键缺失/格式非法';
  if (!body || typeof body !== 'object' || Array.isArray(body))
    return '正文须为对象';
  const unknown = Object.keys(body)
    .filter((k) => !['tradeDay', 'idempotencyKey'].includes(k));
  if (unknown.length) return `未知字段:${unknown.join(',')}`;
  if (!isValidTradeDay(body.tradeDay))
    return 'tradeDay 须为真实日期 YYYYMMDD';
  if (body.idempotencyKey !== undefined && body.idempotencyKey !== key)
    return '正文幂等键与头键不一致';
  return null;
}

/**
 * 隔离契约仓。apply(route, body) -> { ack, readback }（缺省 ack=readback
 * =确定性快照）。非法请求/apply 前故障不消耗键；结构 invalid 的 ack
 * 不落回读、不消耗键（提议口径，待主工程确认）；apply 后断链已落库，
 * 同键重试重放原 ack。入参/出参深拷贝，外部篡改不污染仓内状态。
 */
export function createPoolContractStore(apply) {
  const doApply = apply ?? ((route, body) => {
    const snap = makePoolSnapshot(route, body.tradeDay);
    return { ack: snap, readback: snap };
  });
  const byKey = new Map();       // key -> { fingerprint, route, ack }
  const readbacks = new Map();   // route|tradeDay -> snapshot
  const inFlight = new Map();    // key -> fingerprint
  const stats = { applyCount: 0, postCount: 0, getCount: 0,
    replayCount: 0, conflictCount: 0, invalidCount: 0 };
  let postFault = null, getFault = false;
  const store = {
    stats,
    failNextPost(mode) { postFault = mode; }, // before-apply|after-apply
    failNextGet() { getFault = true; },
    post(route, body, key) {
      stats.postCount++;
      const bad = validateRequest(route, body, key);
      if (bad) { stats.invalidCount++;
        return { ok: false, state: 'invalid', reason: bad }; }
      const fp = payloadFingerprint(route, body);
      const hit = byKey.get(key);
      if (hit) {
        if (hit.fingerprint !== fp) { stats.conflictCount++;
          return { ok: false, state: 'conflict',
            reason: hit.route !== route
              ? '同幂等键跨路由冲突，禁止串池重放'
              : '同幂等键载荷冲突，停手核对，禁止换键绕过去重' }; }
        stats.replayCount++;
        return { ...copy(hit.ack), replayed: true };
      }
      if (postFault === 'before-apply') { postFault = null;
        return { ok: false, state: 'error-unknown',
          reason: 'apply 前断链（未落库）；同键重试查终态' }; }
      const { ack, readback } = doApply(route, copy(body));
      const v = validatePoolForRoute(route, ack, body.tradeDay);
      if (!ack || ack.ok !== true || v.state === 'invalid') {
        stats.invalidCount++;
        return { ok: false, state: 'invalid',
          reason: 'ack 结构 invalid，不落回读、不消耗幂等键',
          issues: v.issues };
      }
      stats.applyCount++;
      byKey.set(key, { fingerprint: fp, route, ack: copy(ack) });
      readbacks.set(`${route}|${body.tradeDay}`,
        copy(readback ?? ack));
      if (postFault === 'after-apply') { postFault = null;
        return { ok: false, state: 'error-unknown',
          reason: '已落库后断链；同键重试重放原 ack，禁止换键' }; }
      return copy(ack);
    },
    // 并发入口：同键在途时同载荷 duplicate-in-flight、异载荷 conflict，
    // 均不重复 apply；首发完成后同键走正常重放。
    async postAsync(route, body, key) {
      const fp = payloadFingerprint(route, body ?? {});
      if (inFlight.has(key)) {
        if (inFlight.get(key) !== fp) { stats.conflictCount++;
          return { ok: false, state: 'conflict',
            reason: '同幂等键在途载荷冲突' }; }
        return { ok: false, state: 'duplicate-in-flight',
          reason: '同键同载荷在途，等待首发终态后同键重放' };
      }
      inFlight.set(key, fp);
      try {
        await new Promise((r) => setTimeout(r, 5));
        return store.post(route, body, key);
      } finally { inFlight.delete(key); }
    },
    get(route, tradeDay) {
      stats.getCount++;
      if (getFault) { getFault = false;
        return { ok: false, state: 'readback-failed',
          reason: '回读断链；只重试回读，禁止换键重写' }; }
      const back = readbacks.get(`${route}|${tradeDay}`);
      return back ? copy(back) : null;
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
export async function runPoolContract(id, scenario = 'ok',
    tradeDay = '20261219') {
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
      scenario === 'bad-key' ? 'bad key!' : key);
    const fixed = store.post(c.route, body, key); // 未消耗键，修正可重试
    const bind = verifyPoolReadback(id, body, fixed,
      store.get(c.route, tradeDay));
    return finish(bad.state,
      bad.state === 'invalid' && bind.ok
        && store.stats.applyCount === 1,
      { reason: bad.reason, readbackBinding: bind });
  }
  if (scenario === 'duplicate') {
    const [a, b] = await Promise.all([
      store.postAsync(c.route, body, key),
      store.postAsync(c.route, body, key)]);
    const states = [a, b].map((r) => r.state ?? 'ack').sort();
    const ack = a.ok ? a : b;
    const bind = verifyPoolReadback(id, body, ack,
      store.get(c.route, tradeDay));
    return finish(states.join('+'),
      states.includes('duplicate-in-flight') && bind.ok
        && store.stats.applyCount === 1, { readbackBinding: bind });
  }
  if (scenario === 'unknown-retry' || scenario === 'before-apply-retry')
    store.failNextPost(scenario === 'unknown-retry'
      ? 'after-apply' : 'before-apply');
  const first = store.post(c.route, body, key);

  if (scenario === 'conflict' || scenario === 'cross-route-conflict') {
    const other = POOL35_ROUTES.find((r) => r !== c.route);
    const r = scenario === 'conflict'
      ? store.post(c.route, { tradeDay: '20261218' }, key)
      : store.post(other, body, key);
    const bind = verifyPoolReadback(id, body, first,
      store.get(c.route, tradeDay)); // 冲突不得覆盖已落回读
    return finish(r.state, r.state === 'conflict' && bind.ok
      && store.stats.applyCount === 1,
      { reason: r.reason, readbackBinding: bind });
  }
  if (scenario === 'unknown-retry' || scenario === 'before-apply-retry') {
    const retry = store.post(c.route, body, key);
    const bind = verifyPoolReadback(id, body, retry,
      store.get(c.route, tradeDay));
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
    const failed = store.get(c.route, tradeDay);
    const bind = verifyPoolReadback(id, body, first,
      store.get(c.route, tradeDay)); // 只重试回读，不重发 POST
    return finish(bind.state,
      failed.state === 'readback-failed' && bind.ok
        && store.stats.postCount === 1 && store.stats.applyCount === 1,
      { firstState: failed.state, readbackBinding: bind });
  }
  if (scenario === 'missing-readback') {
    const bind = verifyPoolReadback(id, body, first,
      store.get(c.route, '20261218')); // 异日回读隔离：不得串读当日
    return finish(bind.state, bind.state === 'readback-missing'
      && Object.is(bind.ok, false), { readbackBinding: bind });
  }
  if (scenario === 'mutation') {
    first.items[0].code = '999999'; first.count = 99; // 篡改出参
    const replay = store.post(c.route, body, key);
    const bind = verifyPoolReadback(id, body, replay,
      store.get(c.route, tradeDay));
    return finish(bind.state, bind.ok && replay.replayed === true
      && replay.items[0].code === '600000'
      && store.stats.applyCount === 1, { readbackBinding: bind });
  }
  // ok / replay / mismatch / stale / frozen / zero-hit / not-run /
  // invalid-payload
  let ack = first;
  if (scenario === 'replay') ack = store.post(c.route, body, key);
  const bind = scenario === 'invalid-payload'
    ? { ok: false, state: first.state, issues: first.issues ?? [] }
    : verifyPoolReadback(id, body, ack, store.get(c.route, tradeDay));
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
export async function runPool35ContractAll() {
  const out = [];
  for (const id of POOL35_IDS) {
    const [okRun, replay, conflict, unknown, missing] = [
      await runPoolContract(id, 'ok'),
      await runPoolContract(id, 'replay'),
      await runPoolContract(id, 'conflict'),
      await runPoolContract(id, 'unknown-retry'),
      await runPoolContract(id, 'missing-readback')];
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
