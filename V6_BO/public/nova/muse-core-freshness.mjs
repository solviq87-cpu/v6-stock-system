// 核心链 C5：pools/matches 新鲜度生产者（独占新文件，供中央攒批集成）。
// 背景（docs/validation/fayo-390-core-wiring-20261219.md C5）：
// deriveCoreInputs 的 poolsView/matchesPayload 来自页面旧状态，点击运行
// 核心链时无取数时点新鲜度核对，旧状态可能进链。本模块只做时点核对与
// 门控产出，不取数、不改共享文件、不接正式入口、不冒充正式签收；
// 中央集成时在点击处传 poolsFetchedAt/matchesFetchedAt（loadPools 取数
// 完成时刻）与 tradeDay（新鲜 /api/state 的 marketClock.day），以
// gated.poolsView/gated.matchesPayload 替代旧状态直传。
// 口径：复用既有时效真源——阈值 takeover-03 的 FRESH.fullMarketMs
// （全市场 10 分钟周期，pools/matches 为全市场扫描快照，非 15 秒决策
// 报价），年龄分级 takeover-02 的 moveFreshness，模拟/拒绝判定
// muse-wiring-state。缺时点/缺交易日证据一律 undecided（未判定），
// 不判 fresh、不判 stale、不填零、不以取数时刻冒充数据生成时刻。
import { FRESH } from './takeover-03.mjs';
import { moveFreshness } from './takeover-02.mjs';
import { simulatedMarker, payloadRejection, isStrictDateString }
  from './muse-wiring-state.mjs';
import { redactText } from './muse-wiring-sensitive.mjs';

export const CORE_FRESHNESS_MAX_AGE_MS = FRESH.fullMarketMs;

const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);

// 数值时点只认毫秒 epoch(>=1e12)，秒级不猜单位（与 muse-core-chain
// epochMs 同口径）；字符串只认带 T 的可解析时点，纯日期不当时点。
function epochMs(v) {
  if (fin(v)) return v >= 1e12 ? v : null;
  if (typeof v === 'string' && v.includes('T') && isStrictDateString(v)) {
    const t = Date.parse(v);
    return Number.isFinite(t) ? t : null;
  }
  return null;
}
// 字段存在但不可解析（垃圾/秒级/纯日期）与字段缺失严格区分：
// 前者是时点证据损坏（rejected），后者才是缺数据（undecided）。
const present = v => v !== undefined && v !== null && v !== '';

function normDay(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  // batch86: '2026-12-18GARBAGE' 此前截前10位冒充合法数据日;
  // 只认纯日期或带 T 的完整时点(取其日期段须经严格校验)。
  const d = /^\d{8}$/.test(s)
    ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`
    : /^\d{4}-\d{2}-\d{2}$/.test(s) ? s
    : /^\d{4}-\d{2}-\d{2}T/.test(s) && isStrictDateString(s)
      ? s.slice(0, 10) : null;
  return d && isStrictDateString(d) ? d : null;
}
const shanghaiDay = ms => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date(ms));

// 单路新鲜度判定。generatedAt=数据生成时点（回包自带），fetchedAt=
// 调用方取数完成时点；两者都有时取较旧者为有效时点（新鲜取到旧快照、
// 或旧页面状态里躺着当时新鲜的回包，都不得判 fresh）。
// status: fresh | stale | undecided（缺证据未判定）| rejected（证据损坏/
// 未来时点/模拟/拒绝回包）。ageMs/at 无证据时为 null，不填零。
export function classifyFreshness(input = {}) {
  // batch94: null/非对象入参此前解构 TypeError,降空如实 undecided。
  const { generatedAt, fetchedAt, dataDay, expectDay, now, maxAgeMs } =
    input && typeof input === 'object' && !Array.isArray(input)
      ? input : {};
  const reasons = [];
  const limit = fin(maxAgeMs) && maxAgeMs > 0
    ? Math.min(maxAgeMs, FRESH.fullMarketMs) : FRESH.fullMarketMs;
  if (maxAgeMs !== undefined && (!fin(maxAgeMs) || maxAgeMs <= 0))
    reasons.push('maxAgeMs 非法，已回退全市场 10 分钟阈值');
  else if (fin(maxAgeMs) && maxAgeMs > FRESH.fullMarketMs)
    reasons.push('maxAgeMs 超全市场周期，已封顶 10 分钟');
  const out = (status, extra = {}) => ({ status, ageMs: null, at: null,
    basis: null, dataDay: normDay(dataDay), expectDay: normDay(expectDay),
    maxAgeMs: limit, reasons, ...extra });

  if (!fin(now) || now < 1e12)
    return out('undecided', { reasons: [...reasons, 'now 缺失或非毫秒时点，未判定'] });
  // batch86: 期望交易日存在但非法此前被 normDay 吞掉后仍判
  // fresh,跨日核对被笔误悄悄关闭;与数据日非法同口径拒绝。
  if (present(expectDay) && normDay(expectDay) === null)
    return out('rejected', { reasons: [...reasons,
      '期望交易日存在但非法，不放行'] });
  for (const [name, v] of [['generatedAt', generatedAt], ['fetchedAt', fetchedAt]])
    if (present(v) && epochMs(v) === null)
      return out('rejected', { reasons: [...reasons,
        `${name} 存在但不可解析（垃圾/秒级/纯日期不猜单位）`] });
  const gen = epochMs(generatedAt), fet = epochMs(fetchedAt);
  if (gen === null && fet === null)
    return out('undecided', { reasons: [...reasons,
      '无生成/取数时点证据，未判定（不以页面停留时长推断）'] });
  const at = gen !== null && fet !== null ? Math.min(gen, fet) : (gen ?? fet);
  const basis = gen !== null && fet !== null ? 'generated+fetched'
    : gen !== null ? 'generated' : 'fetched-only';
  // 年龄分级复用 moveFreshness（其入参按日期字符串解析，故转 ISO）。
  const grade = moveFreshness(new Date(at).toISOString(),
    new Date(now).toISOString(), limit);
  const ageMs = now - at;
  if (grade === 'future')
    return out('rejected', { at, basis, ageMs,
      reasons: [...reasons, '时点在未来（时钟偏移或伪造），不判 fresh'] });
  if (grade === 'stale')
    return out('stale', { at, basis, ageMs,
      reasons: [...reasons, `时点年龄 ${ageMs}ms 超阈值 ${limit}ms`] });
  if (grade !== 'fresh')
    return out('undecided', { at, basis, reasons: [...reasons, '年龄分级未判定'] });

  // 年龄新鲜仍须交易日交叉核对：刚取到的昨日快照（snapshotRetained）
  // 年龄可新鲜、数据日却已跨日，不得进链。
  const day = normDay(dataDay), expect = normDay(expectDay);
  if (present(dataDay) && day === null)
    return out('rejected', { at, basis, ageMs,
      reasons: [...reasons, '数据日存在但非法，不放行'] });
  if (day && expect)
    return day === expect
      ? out('fresh', { at, basis, ageMs })
      : out('stale', { at, basis, ageMs,
          reasons: [...reasons, `数据日 ${day} 与期望交易日 ${expect} 不一致（跨日旧状态）`] });
  if (day && gen !== null)
    return shanghaiDay(gen) === day
      ? out('fresh', { at, basis, ageMs })
      : out('undecided', { at, basis, ageMs, reasons: [...reasons,
          '生成日与数据日不一致且期望交易日缺失，未判定（不猜休市/快照）'] });
  if (!day && gen !== null && expect)
    return shanghaiDay(gen) === expect
      ? out('fresh', { at, basis, ageMs })
      : out('stale', { at, basis, ageMs, reasons: [...reasons,
          '无数据日且生成上海日与期望交易日不一致（跨日旧状态）'] });
  if (!day && gen !== null)
    return out('fresh', { at, basis, ageMs,
      reasons: [...reasons, '仅生成时点证据，数据日未核对'] });
  // 只剩 fetched-only 且数据日/期望日证据不全：副本新不等于数据新。
  return out('undecided', { at, basis, ageMs, reasons: [...reasons,
    '仅取数时点且交易日证据不全，未判定（取数新不冒充数据新）'] });
}

// pools/matches 新鲜度生产者：逐池判定 + matches 判定 + 门控产出。
// gated 只放行 fresh 的池与 matches；stale/undecided/rejected 一律
// 不进链并在 perPool/matches.reasons 登记，调用方据此明示或重取，
// 不得把 undecided 当空池/无命中。输入不被修改（gated 引用原对象）。
export function produceCoreFreshness(input = {}) {
  const { poolsView, poolsFetchedAt, matchesPayload, matchesFetchedAt,
    now, tradeDay, today, maxAgeMs } =
    input && typeof input === 'object' && !Array.isArray(input)
      ? input : {};
  const expectDay = normDay(tradeDay) ?? normDay(today);
  const common = { expectDay, now, maxAgeMs };
  const limit = fin(maxAgeMs) && maxAgeMs > 0
    ? Math.min(maxAgeMs, FRESH.fullMarketMs) : FRESH.fullMarketMs;
  const perPool = [];
  const gatedPools = [];
  const seen = new Set();
  if (Array.isArray(poolsView)) {
    for (const item of poolsView) {
      const pool = isObj(item) && typeof item.pool === 'string' && item.pool.trim()
        ? item.pool : null;
      const label = pool ? redactText(pool) : null;
      if (!pool) {
        perPool.push({ pool: null, state: item?.state ?? null,
          status: 'undecided', ageMs: null, at: null, basis: null,
          reasons: ['池无名，未判定'] });
        continue;
      }
      if (seen.has(pool)) {
        perPool.push({ pool: label, state: item.state ?? null,
          status: 'rejected', ageMs: null, at: null, basis: null,
          reasons: ['池名重复，重复项不进链'] });
        continue;
      }
      seen.add(pool);
      // 非 ready/empty 池本就不进 deriveCoreInputs，新鲜度未判定，
      // 不因时点新鲜升级为可用，也不计 stale。
      if (item.state !== 'ready' && item.state !== 'empty') {
        perPool.push({ pool: label, state: item.state ?? null,
          status: 'undecided', ageMs: null, at: null, basis: null,
          reasons: [`池状态 ${item.state ?? 'unknown'} 非 ready/empty，未判定`] });
        continue;
      }
      if (simulatedMarker(item)) {
        perPool.push({ pool: label, state: item.state, status: 'rejected',
          ageMs: null, at: null, basis: null, reasons: ['模拟载荷不进链'] });
        continue;
      }
      const meta = isObj(item.meta) ? item.meta : {};
      const verdict = classifyFreshness({
        generatedAt: meta.generatedAt ?? item.generatedAt ?? item.updatedAt,
        fetchedAt: item.fetchedAt ?? poolsFetchedAt,
        dataDay: item.tradeDate ?? meta.snapshotDay ?? item.day,
        ...common });
      perPool.push({ pool: label, state: item.state, ...verdict });
      if (verdict.status === 'fresh') gatedPools.push(item);
    }
  }
  const poolsMissing = !Array.isArray(poolsView);

  let matches;
  if (!isObj(matchesPayload) && !Array.isArray(matchesPayload)) {
    matches = { status: 'undecided', ageMs: null, at: null, basis: null,
      dataDay: null, expectDay, maxAgeMs: limit,
      reasons: ['matches 未取数，未判定（不冒充无命中）'] };
  } else if (simulatedMarker(matchesPayload) || payloadRejection(matchesPayload)) {
    matches = { status: 'rejected', ageMs: null, at: null, basis: null,
      dataDay: null, expectDay, maxAgeMs: limit,
      reasons: ['matches 模拟/拒绝回包不进链'] };
  } else {
    matches = classifyFreshness({
      generatedAt: matchesPayload.generatedAt ?? matchesPayload.updatedAt,
      fetchedAt: matchesFetchedAt,
      dataDay: matchesPayload.tradeDate ?? matchesPayload.day ??
        matchesPayload.snapshotDay,
      ...common });
  }

  const readyPools = perPool.filter(p => p.state === 'ready' || p.state === 'empty');
  const counts = { pools: perPool.length,
    fresh: readyPools.filter(p => p.status === 'fresh').length,
    stale: readyPools.filter(p => p.status === 'stale').length,
    undecided: readyPools.filter(p => p.status === 'undecided').length,
    rejected: readyPools.filter(p => p.status === 'rejected').length,
    notReady: perPool.length - readyPools.length };
  const anyFresh = counts.fresh > 0 || matches.status === 'fresh';
  const anyBad = counts.stale + counts.rejected > 0 ||
    matches.status === 'stale' || matches.status === 'rejected';
  const anyUndecided = poolsMissing || counts.undecided > 0 ||
    matches.status === 'undecided' || readyPools.length === 0;
  const status = anyFresh && (anyBad || anyUndecided) ? 'partial'
    : anyFresh ? 'fresh'
    : anyBad ? 'stale' : 'undecided';
  return { status, counts, perPool, matches,
    gated: { poolsView: gatedPools,
      matchesPayload: matches.status === 'fresh' ? matchesPayload : null },
    expectDay, now: fin(now) ? now : null,
    maxAgeMs: limit,
    acceptance: 'not-formally-accepted' };
}
