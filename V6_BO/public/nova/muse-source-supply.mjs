// muse-source-supply.mjs — A股统一供数层（2026-12-19）。
// 只做一件事：把已有六源适配器收成一个取数面，产出可直接注入
// muse-source-core-bridge 的 fetchersByField，并统一回包信封
// （来源/字段/取数时刻/数据时点/年龄/新鲜度档/口径/授权署名）。
// 不新增适配器、不重复解析：
// - 腾讯 muse-source-tencent-extra（utf8 批量，裸 qt 域本机超时不用）
// - 新浪 muse-closure-batch4 报价 + muse-fund-flow 日级主力
//   + muse-sector-board 49 行业（无时点降级）
// - 东财 muse-source-eastmoney（串行限频+熔断，失败判不可用不换镜像）
// - ashareapi muse-source-cloud 日级报价/涨跌家数 + wave9 免费额度守卫
// - EasyTick muse-source-easytick-guard（仅守卫+归一，不抓取不烧额度）
// - 连板网 muse-source-wave6 guardLianbanRow（CC BY 4.0 须署名，
//   opendata 字段范围未验，只收调用方已取得的行，不抓取）
// 红线：缺失不填零、旧价不冒充实时、无时点不编造日期、proxy 不冒充
// 主力、pending/额度耗尽如实 missing、上游未披露不计独立备份。
import { fetchQuotesBatch, normalizeCode } from './muse-source-tencent-extra.mjs';
import { fetchSinaQuotes } from './muse-closure-batch4.mjs';
import { fetchSinaFundFlow, sinaDailyEvidence, withdrawnSinaFlow } from './muse-fund-flow.mjs';
import { fromSinaFundFlow, verifiedSinaDailyRecord } from './muse-source-mainflow.mjs';
import { fetchSinaIndustryBoards } from './muse-sector-board.mjs';
import { createEastMoneyClient, codeToSecid, unavailableResult }
  from './muse-source-eastmoney.mjs';
import { fetchAshareQuote, parseAshareChangeDist } from './muse-source-cloud.mjs';
import { wave9FreeQuotaGuard } from './muse-source-wave9.mjs';
import { guardEasyTickQuota, normalizeEasyTickQuote, EASYTICK_QUOTA }
  from './muse-source-easytick-guard.mjs';
import { guardLianbanRow, wave6Source } from './muse-source-wave6.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';
import { buildSupplySnapshot } from './muse-distill13-supply-scan.mjs';
import { MaterializedCache } from './muse-storage-snapshot.mjs';

// 六源总表：授权/额度/时点/稳定性以 2026-12-19 既有核查+当日探针为准，
// 详见 docs/validation/fayo-market-integration-supply-20261219.md。
export const SUPPLY_SOURCES = Object.freeze([
  { id: 'tencent', label: '腾讯免费链', mode: 'fetch',
    adapter: 'muse-source-tencent-extra.mjs', independence: 'independent',
    authorization: '公开报价端点，无Key；无交易所授权声明，仅自用展示口径',
    quota: '无公开额度；自律分片200/请求、并发≤2、片间隔≥300ms，空响应熔断',
    timing: '行内 quoteTime 秒级；盘后时点漂移至16:14类更新戳，非末笔成交',
    stability: 'utf8镜像可达；裸qt/proxy域本机超时（环境相关，国内出口待复验）' },
  { id: 'sina', label: '新浪免费链', mode: 'fetch',
    adapter: 'muse-closure-batch4.mjs+muse-fund-flow.mjs+muse-sector-board.mjs',
    independence: 'independent',
    authorization: '公开报价端点，须带Referer；无Key、无交易所授权声明',
    quota: '无公开额度；实测单请求600只全回，自律500/片；榜单100/页',
    timing: '报价带日期+时刻（更新戳，盘后漂移16:30）；行业聚合无日期无时刻',
    stability: 'hq域稳定；sort=speed/volumeratio静默回退假榜单已设防不用' },
  { id: 'eastmoney', label: '东方财富公开接口', mode: 'fetch',
    adapter: 'muse-source-eastmoney.mjs', independence: 'independent',
    authorization: '公开页面接口（含公开ut参数，非凭据）；无授权声明',
    quota: '无公开额度；自律串行≥1200ms间隔，风控码熔断冷却10分钟不换镜像',
    timing: 'clist无行内时点(asOf=null)；异动dt/分钟主力行带时点；个股异动仅时刻无日期',
    stability: 'push2 IP风控502/404反复（2026-12-19探针502）；push2ex当日可达' },
  { id: 'ashareapi-cloud-plugin', label: 'ashareapi免费端点', mode: 'fetch',
    adapter: 'muse-source-cloud.mjs+muse-source-wave9.mjs',
    independence: 'unproven',
    authorization: '免费端点免Key；厂商条款许自有应用/研究/商用，禁原始数据转售与规模抓取再分发；上游multi未披露',
    quota: '匿名5次/分、2000条/天（文档口径）；主力/五档/L2在付费端点不调用',
    timing: '实测quote为日级序列无时刻；changedist无日期字段，约5分钟刷新档',
    stability: '2026-12-19探针200；缓存疑似（changedist曾6ms），不作盘中实时' },
  { id: 'easytick-nokey', label: 'EasyTick免Key体验档', mode: 'ingest-only',
    adapter: 'muse-source-easytick-guard.mjs', independence: 'unproven',
    authorization: '免Key体验档；上游与交易所授权未公开，商用展示授权未明',
    quota: `按IP滚动24h整篮子${EASYTICK_QUOTA.basketPer24h}次/按代码${EASYTICK_QUOTA.symbolsPer24h}次/批量≤${EASYTICK_QUOTA.batchMaxSymbols}只`,
    timing: '快照须带quoteTs，过期/无时刻一律未判定；10次/天撑不起盘中轮询',
    stability: '未实测（不烧额度）；仅收盘后全市场快照交叉校验候选' },
  { id: 'lianban-ccby', label: '连板网复盘', mode: 'ingest-only',
    adapter: 'muse-source-wave6.mjs', independence: 'unproven',
    authorization: 'CC BY 4.0免费商用须署名；二次聚合（题材标注取自开盘啦等上游）',
    quota: 'MCP/opendata额度与字段范围未验；本层不抓取，只收已取得行并强制署名',
    timing: '盘后复盘层（涨停/连板梯队/题材/龙虎榜），非盘中行情',
    stability: '未实测回包；字段口径（连板数除权/ST）未核，pending不作主源' },
]);

// 字段矩阵：primary 主源 / supplement 补充 / daily-only 仅日级 /
// crosscheck-only 仅校验 / ingest-only 只收行 / absent 无此字段 /
// locked 付费锁定不调用 / proxy-rejected 代理冒充被拒。
export const SUPPLY_FIELD_MATRIX = Object.freeze({
  quote: { tencent: 'primary', sina: 'primary', eastmoney: 'supplement-batch-only',
    'ashareapi-cloud-plugin': 'daily-only', 'easytick-nokey': 'crosscheck-only',
    'lianban-ccby': 'absent' },
  orderBook5: { tencent: 'primary', sina: 'primary', eastmoney: 'supplement',
    'ashareapi-cloud-plugin': 'locked', 'easytick-nokey': 'ingest-only',
    'lianban-ccby': 'absent' },
  mainForce: { tencent: 'proxy-rejected', sina: 'daily-only',
    eastmoney: 'primary', 'ashareapi-cloud-plugin': 'locked',
    'easytick-nokey': 'absent', 'lianban-ccby': 'absent' },
  riseSpeed: { tencent: 'calculated', sina: 'calculated',
    eastmoney: 'supplement-uncalibrated-window',
    'ashareapi-cloud-plugin': 'absent', 'easytick-nokey': 'absent',
    'lianban-ccby': 'absent' },
  stockAnomaly: { tencent: 'calculated', sina: 'calculated',
    eastmoney: 'primary', 'ashareapi-cloud-plugin': 'absent',
    'easytick-nokey': 'absent', 'lianban-ccby': 'absent' },
  boardAnomaly: { tencent: 'absent', sina: 'supplement-no-timestamp',
    eastmoney: 'primary', 'ashareapi-cloud-plugin': 'absent',
    'easytick-nokey': 'absent', 'lianban-ccby': 'absent' },
  sector: { tencent: 'supplement-pt-code-only', sina: 'primary-no-timestamp',
    eastmoney: 'primary', 'ashareapi-cloud-plugin': 'absent',
    'easytick-nokey': 'absent', 'lianban-ccby': 'daily-only' },
  batch: { tencent: 'primary', sina: 'primary', eastmoney: 'supplement',
    'ashareapi-cloud-plugin': 'absent', 'easytick-nokey': 'daily-only',
    'lianban-ccby': 'absent' },
  daily: { tencent: 'supplement', sina: 'supplement', eastmoney: 'supplement',
    'ashareapi-cloud-plugin': 'supplement', 'easytick-nokey': 'crosscheck-only',
    'lianban-ccby': 'supplement-attribution-required' },
  breadth: { tencent: 'calculated', sina: 'calculated', eastmoney: 'supplement',
    'ashareapi-cloud-plugin': 'supplement', 'easytick-nokey': 'absent',
    'lianban-ccby': 'daily-only' },
  limitLadderReview: { tencent: 'absent', sina: 'absent', eastmoney: 'supplement',
    'ashareapi-cloud-plugin': 'absent', 'easytick-nokey': 'absent',
    'lianban-ccby': 'supplement-attribution-required' },
});

const FRESH_MS = Object.freeze({
  'decision-15s': 15_000, 'focus-5-10s': 10_000,
  'full-market-10m': 10 * 60_000, 'sector-watch': 60_000,
  'daily-postclose': null, crosscheck: null,
});
export function classifyFreshness(asOfMs, nowMs, scenario = 'decision-15s') {
  // batch91: asOf<=0 为无时点哨兵不算陈旧实测;未知场景不静默套 15 秒
  if (!Number.isFinite(asOfMs) || asOfMs <= 0)
    return { ageMs: null, freshness: 'no-timestamp' };
  if (!Number.isFinite(nowMs) || nowMs <= 0 ||
      !Object.hasOwn(FRESH_MS, scenario))
    return { ageMs: null, freshness: 'undetermined' };
  const ageMs = nowMs - asOfMs;
  if (ageMs < 0) return { ageMs, freshness: 'future' };
  const limit = FRESH_MS[scenario];
  if (limit == null) return { ageMs, freshness: 'daily-or-crosscheck' };
  return { ageMs, freshness: ageMs <= limit ? 'fresh' : 'stale' };
}

const fin = v => typeof v === 'number' && Number.isFinite(v);
const keyOf = (code, market) => {
  const n = normalizeCode(market ? `${market}${code}` : code);
  return n && !n.legacyBse ? n.code : null;
};
const tencentAt = q => {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(q?.quoteTime ?? '');
  if (!m) return { date: null, time: null, at: null };
  const date = `${m[1]}-${m[2]}-${m[3]}`;
  // batch91: 20260230999999 类伪时点不供数
  if (new Date(Date.parse(date + 'T00:00:00Z')).toISOString()
        .slice(0, 10) !== date || +m[4] > 23 || +m[5] > 59 || +m[6] > 59)
    return { date: null, time: null, at: null };
  return { date, time: `${m[4]}:${m[5]}:${m[6]}`,
    at: Date.parse(`${date}T${m[4]}:${m[5]}:${m[6]}+08:00`) };
};

export function createMarketSupply({
  fetchImpl = globalThis.fetch, now = () => Date.now(),
  sleep, eastmoneyClient = null, easytickCalls = [],
  materializedCache = null,
} = {}) {
  // 16下一波供数缓存：仅日级数据走物化缓存（版本=目标日/上海日，
  // 失效键含版本，串日永不命中）；盘中实时报价绝不缓存冒充新鲜。
  const dailyCache = materializedCache instanceof MaterializedCache
    ? materializedCache : new MaterializedCache({maxEntries: 8192});
  const shanghaiDay = () => new Date(now() + 8 * 3600000)
    .toISOString().slice(0, 10);
  async function cachedDaily(dataset, version, params, maxAgeMs, producer, valid = null, revoked = null) {
    const hit = dailyCache.get(dataset, version, params,
      {nowMs: now(), maxAgeMs});
    // 已撤回的日级记录不能靠刷新同一版本复活。等待独立的新凭据替换此版本。
    if (hit.value && revoked?.(hit.value)) return null;
    if (hit.status === 'ok' && (!valid || valid(hit.value)))
      return {...structuredClone(hit.value), cached: true,
        cacheAgeMs: hit.ageMs};
    const value = await producer();
    if (value && typeof value === 'object')
      dailyCache.put(dataset, version, params, value, now(),
        {trusted: true}); // 信封已过 track 判定真源
    return value;
  }
  const health = new Map(SUPPLY_SOURCES.map(s => [s.id, {
    attempts: 0, ok: 0, fail: 0, consecutiveFailures: 0,
    lastLatencyMs: null, lastOkAt: null, lastError: null, lastFailAt: null }]));
  const em = eastmoneyClient
    ?? createEastMoneyClient({ fetchImpl, now, ...(sleep ? { sleep } : {}) });
  const ashare = { dayKey: null, usedToday: 0, minuteKey: null, usedThisMinute: 0 };
  const etCalls = { basket: [...(easytickCalls.basket ?? [])],
    symbols: [...(easytickCalls.symbols ?? [])] };

  async function track(id, fn) {
    const h = health.get(id); const t0 = now(); h.attempts++;
    try {
      const r = await fn();
      h.lastLatencyMs = now() - t0;
      if (r == null) { h.fail++; h.consecutiveFailures++;
        h.lastError = 'empty-or-missing'; h.lastFailAt = now(); return null; }
      // 判定真源：回包信封被拒绝/锁定不计成功、不报健康。
      const env = {}; if (typeof r === 'object')
        for (const k of ['ok', 'success', 'error', 'locked', 'denied',
          'status']) if (k in r) env[k] = r[k];
      const rejection = payloadRejection(env);
      if (rejection) { h.fail++; h.consecutiveFailures++;
        h.lastError = `envelope-rejected:${rejection}`; h.lastFailAt = now(); return null; }
      // batch91: 空行回包不计成功/健康(东财全程 0 行教训)
      if (typeof r === 'object' && Array.isArray(r.rows) &&
          r.rows.length === 0) { h.fail++; h.consecutiveFailures++;
        h.lastError = 'empty-rows'; h.lastFailAt = now(); return null; }
      // 02供数切换:空报价集不计健康(腾讯全空Map曾洗成healthy,
      // 熔断永不触发、切换永不发生)
      // 06接线:Map 须排除对象形判定(Object.keys(Map)恒空,批量成功
      // 曾被计失败、三批后误熔断腾讯)
      if (typeof r === 'object' && ((r.quotes instanceof Map &&
          r.quotes.size === 0) || (r.quotes && typeof r.quotes === 'object' &&
          !(r.quotes instanceof Map) && !Array.isArray(r.quotes) &&
          Object.keys(r.quotes).length === 0))) {
        h.fail++; h.consecutiveFailures++;
        h.lastError = 'empty-quotes'; h.lastFailAt = now(); return r; }
      h.ok++; h.consecutiveFailures = 0; h.lastOkAt = now(); h.lastError = null;
      return r;
    } catch (e) {
      h.fail++; h.consecutiveFailures++; h.lastLatencyMs = now() - t0;
      h.lastError = String(e?.code ?? e?.message ?? e); h.lastFailAt = now();
      throw e;
    }
  }
  // 02供数切换:连续失败>=3熔断30秒,期间分发直接跳过坏源切备源
  // (不打源、不计尝试);冷却后放行一次探活,成功清零/失败续熔断。
  // 未探针源不熔断(首探必须真打),东财自带熔断与此叠加不冲突。
  const CIRCUIT_FAILS = 3, CIRCUIT_COOLDOWN_MS = 30_000;
  const circuitOpen = id => { const h = health.get(id);
    return !!h && h.consecutiveFailures >= CIRCUIT_FAILS &&
      h.lastFailAt != null && now() - h.lastFailAt < CIRCUIT_COOLDOWN_MS; };
  const envelope = (id, field, rec, extra = {}) => {
    const fetchedAt = now();
    const asOf = fin(rec?.at) ? rec.at : null;
    return { ...rec, supply: { sourceId: id, field, fetchedAt, asOf,
      ...classifyFreshness(asOf, fetchedAt, extra.scenario),
      independence: SUPPLY_SOURCES.find(s => s.id === id)?.independence ?? null,
      ...(extra.attribution ? { attribution: extra.attribution } : {}) } };
  };

  async function quoteTencent({ code, market, scenario } = {}) {
    const key = keyOf(code, market); if (!key) return null;
    return track('tencent', async () => {
      const r = await fetchQuotesBatch([key],
        { fetchImpl, intervalMs: 0, ...(sleep ? { sleep } : {}) });
      const q = r.quotes.get(key);
      if (!q || q.stale || !(q.price > 0)) return null;
      const { date, time, at } = tencentAt(q);
      if (!date) return null;
      return envelope('tencent', 'quote', { code: q.digits, name: q.name ?? null,
        price: q.price, prevClose: q.prevClose, open: q.open, high: q.high,
        low: q.low, volumeLots: q.volumeLots, amountWan: q.amountWan,
        turnoverPct: q.turnoverPct, volumeRatio: q.volumeRatio,
        limitUp: q.limitUp, limitDown: q.limitDown,
        book: { bids: q.bids, asks: q.asks, unit: 'lots' },
        proxy: q.proxy, date, time, at, source: 'tencent', kind: 'native' },
        { scenario });
    });
  }
  async function quoteSina({ code, market, targetDay, scenario } = {}) {
    const key = keyOf(code, market); if (!key) return null;
    return track('sina', async () => {
      const r = await fetchSinaQuotes([key],
        { fetchImpl, expectedDate: targetDay });
      const q = r?.quotes?.[key];
      if (!q || q.status !== 'ok' || !(q.price > 0)) return null;
      const at = Date.parse(`${q.date}T${q.time}+08:00`);
      return envelope('sina', 'quote', { ...q, code: key.slice(2), at,
        source: 'sina', kind: 'native' }, { scenario });
    });
  }
  // 全市场批量：腾讯主分片 + 新浪同批校验，只报覆盖/缺失/价差，不合并造值。
  async function quoteBatch(codes, { crosscheck = true, failover = true,
    targetDay = null, primarySource = 'tencent' } = {}) {
    const keys = [...new Set((Array.isArray(codes) ? codes : [])
      .map(c => keyOf(c)).filter(Boolean))];
    if (!keys.length) return { status: 'missing', requested: 0, rows: [],
      missing: [], note: 'no-valid-codes' };
    const t0 = now();
    // 02供数切换:主源抛错/空回/部分缺失不再整批missing,缺哪批补哪批
    // (新浪500/片补缺,行标source=sina+failover,不冒充腾讯行);
    // 双源全挂如实missing列名不填零。补缺行须同目标日,串日不收。
    let primaryError = null;
    // 06接线:调度器已选备源(sina)时不回头重打腾讯,新浪整批供数
    const sinaPrimary = primarySource === 'sina';
    const t = sinaPrimary || circuitOpen('tencent') ? null
      : await track('tencent', () => fetchQuotesBatch(keys,
          { fetchImpl, ...(sleep ? { sleep } : {}) }))
        .catch(e => { primaryError = String(e?.message ?? e); return null; });
    if (!sinaPrimary && circuitOpen('tencent') && !t)
      primaryError = 'circuit-open';
    const wanted = new Set(keys.map(k => k.slice(2)));
    // 13号真实快照注入:批量行保留腾讯原生筛选字段(此前只留
    // code/price,漏斗因子 pe/量比/换手/涨跌幅全缺只能未判定);
    // 缺失字段如实 null 不填零,proxy 仍标 proxy 不冒充主力。
    const rows = t?.quotes instanceof Map ? [...t.quotes.values()]
      .filter(q => !q.stale && q.price > 0 && wanted.has(q.digits))
      .map(q => ({ code: q.digits, name: q.name ?? null,
        price: q.price, prevClose: q.prevClose ?? null,
        open: q.open ?? null, high: q.high ?? null, low: q.low ?? null,
        change: q.change ?? null, changePct: q.changePct ?? null,
        volumeLots: q.volumeLots ?? null,
        amountWan: q.amountWan ?? null,
        turnoverPct: q.turnoverPct ?? null, pe: q.pe ?? null,
        pb: q.pb ?? null, amplitudePct: q.amplitudePct ?? null,
        circMcapYi: q.circMcapYi ?? null,
        totalMcapYi: q.totalMcapYi ?? null,
        volumeRatio: q.volumeRatio ?? null,
        limitUp: q.limitUp ?? null, limitDown: q.limitDown ?? null,
        avgPrice: q.avgPrice ?? null, proxy: q.proxy ?? null,
        ...tencentAt(q), source: 'tencent', kind: 'native' })) : [];
    const have = new Set(rows.map(r => r.code));
    const missingKeys = keys.filter(k => !have.has(k.slice(2)));
    let sina = null, failoverInfo = null;
    if (failover && missingKeys.length && !circuitOpen('sina')) {
      const expectDay = targetDay ?? rows[0]?.date ?? null;
      let filled = 0;
      for (let i = 0; i < missingKeys.length; i += 500) {
        const chunk = missingKeys.slice(i, i + 500);
        const r = await track('sina', async () => {
          const x = await fetchSinaQuotes(chunk,
            { fetchImpl, expectedDate: expectDay ?? undefined });
          return x?.status === 'ok' ? x : null;
        }).catch(() => null);
        if (!r) continue;
        for (const q of Object.values(r.quotes ?? {})) {
          if (q.status !== 'ok' || !(q.price > 0) || have.has(q.code) ||
              !wanted.has(q.code)) continue;
          if (expectDay && q.date !== expectDay) continue;
          const at = Date.parse(`${q.date}T${q.time}+08:00`);
          if (!Number.isFinite(at)) continue;
          rows.push({ code: q.code, name: q.name ?? null,
            price: q.price, prevClose: q.prevClose ?? null,
            open: q.open ?? null, high: q.high ?? null,
            low: q.low ?? null, volume: q.volume ?? null,
            amount: q.amount ?? null, date: q.date,
            time: q.time, at, source: 'sina', kind: 'native',
            failover: true });
          have.add(q.code); filled++;
        }
      }
      failoverInfo = { source: 'sina', attempted: missingKeys.length,
        filled, primaryError,
        reason: sinaPrimary ? 'scheduler-backup-sina'
          : primaryError ? 'primary-failed'
          : rows.length - filled === 0 ? 'primary-empty'
          : 'primary-partial-missing' };
    } else if (crosscheck && rows.length && !circuitOpen('sina')) {
      const sample = keys.slice(0, 500);
      const r = await track('sina', async () => {
        const x = await fetchSinaQuotes(sample,
          { fetchImpl, expectedDate: rows[0]?.date });
        return x?.status === 'ok' ? x : null;
      }).catch(() => null);
      if (r) {
        const byCode = new Map(rows.map(x => [x.code, x.price]));
        let agree = 0, conflict = 0;
        for (const q of Object.values(r.quotes)) {
          if (q.status !== 'ok' || !byCode.has(q.code)) continue;
          Math.abs(q.price / byCode.get(q.code) - 1) * 100 <= 0.5
            ? agree++ : conflict++;
        }
        sina = { sampled: sample.length, agree, conflict };
      }
    }
    const uniqRows = [...new Map(rows.map(r => [r.code, r])).values()];
    const missing = [...wanted].filter(c => !have.has(c));
    // 13号蒸馏接入:批量回包收成统一版本戳快照(全市场10分钟档
    // 逐行validateSnapshot,陈旧/未来/缺价行列undetermined不填零),
    // 下游扫描只认snapshot.version,不再各拿行集自算口径。
    const snapshot = buildSupplySnapshot(
      { rows: uniqRows, requested: keys.length },
      { scenario: 'full-market-10m', nowMs: now(), includeRows: false });
    return { snapshot, status: uniqRows.length ? 'ok' : 'missing',
      requested: keys.length, received: uniqRows.length, missing,
      coverageRatio: keys.length ? uniqRows.length / keys.length : null,
      stale: t?.stale ?? null, emptyShards: t?.emptyShards ?? null,
      requests: t?.requests ?? 0, primaryError,
      failover: failoverInfo,
      latencyMs: now() - t0, sinaCrosscheck: sina, rows: uniqRows,
      note: failoverInfo
        ? '腾讯主源缺失已切新浪补缺(行标failover);仍缺如实列名不填零'
        : '腾讯批量为主、新浪抽样校验；缺失如实列名不填零' };
  }

  async function mainForceEastmoney({ code } = {}) {
    let secid; try { secid = codeToSecid(code); } catch { return null; }
    return track('eastmoney', async () => {
      const r = await em.minuteFundFlow(secid);
      // batch91: 按时点取末行(不信数组顺序),伪日期/时刻行剔除
      const valid = (Array.isArray(r.rows) ? r.rows : [])
        .filter(x => x && Number.isFinite(x.mainNetYuan) &&
          /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(x.time ?? '') &&
          new Date(Date.parse(x.time.slice(0, 10) + 'T00:00:00Z'))
            .toISOString().slice(0, 10) === x.time.slice(0, 10) &&
          +x.time.slice(11, 13) <= 23 && +x.time.slice(14, 16) <= 59)
        .sort((a, b) => a.time < b.time ? -1 : 1);
      const last = valid.at(-1);
      const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})$/.exec(last?.time ?? '');
      if (!last || !m || r.code !== code) return null;
      return envelope('eastmoney', 'mainForce', { source: 'eastmoney', code,
        granularity: 'minute', date: m[1], time: m[2], unit: 'yuan',
        semantics: 'cumulative', mainNet: last.mainNetYuan,
        tiers: { xlarge: { net: last.superLargeNetYuan },
          large: { net: last.largeNetYuan },
          medium: { net: last.mediumNetYuan },
          small: { net: last.smallNetYuan } },
        at: Date.parse(`${m[1]}T${m[2]}:00+08:00`),
        kind: 'vendor-calculated' });
    }).catch(e => { throw Object.assign(e,
      { supplyUnavailable: unavailableResult(e) }); });
  }
  async function readSinaDaily({ code, market, targetDay } = {}) {
    const key = keyOf(code, market); if (!key || !targetDay) return null;
    const produce = () => track('sina', async () => {
      const r = await fetchSinaFundFlow(key,
        { fetchImpl, code, expectedDate: targetDay });
      const daily = fromSinaFundFlow(sinaDailyEvidence(r,code,targetDay));
      if (!daily) return null;
      return envelope('sina', 'mainForce', { ...daily,
        at: null, kind: 'vendor-calculated',
        note: '新浪主力为 r0，日级缺分钟和收盘终态凭据' });
    });
    // 仅历史目标日缓存（当日日级累计盘中仍变，不缓存冒充定版）
    return targetDay < shanghaiDay()
      ? cachedDaily('sina-mainflow-daily', targetDay,
          {code, market: market ?? null, mainField: 'r0_net'}, 7 * 24 * 3600000, produce,
          record => verifiedSinaDailyRecord(record,code,targetDay),
          r => [r,r.supply,r.receipt,r.receipt?.raw].some(withdrawnSinaFlow))
      : produce();
  }
  // 旧归档读取接口仍按历史键返回四档总额。只转换副本，不写回缓存、不进路由。
  async function mainForceSinaDaily(input) {
    const daily = await readSinaDaily(input);
    return daily && {...daily, legacyOnly:true, signalEligible:false, mainField:'netamount',
      mainNet:daily.netAmountYuan, mainRatio:daily.netRatio, note:'旧档 mainNet 为四档总额，禁止作为主力使用'};
  }
  const emCall = (field, fn, shape) => async (ctx = {}) =>
    track('eastmoney', async () => {
      const r = await fn(ctx);
      if (!r?.ok && !Array.isArray(r?.rows)) return null;
      const rec = shape(r, ctx);
      return rec ? envelope('eastmoney', field, rec) : null;
    }).catch(e => { throw Object.assign(e,
      { supplyUnavailable: unavailableResult(e) }); });

  const stockAnomalyEastmoney = emCall('stockAnomaly',
    () => em.stockChanges({ pagesize: 100 }),
    r => ({ code: null, rows: r.rows, total: r.total, date: null,
      at: r.asOf ? Date.parse(r.asOf) : null, source: 'eastmoney',
      kind: 'vendor-calculated',
      note: '个股异动行仅时刻无日期，asOf缺失时不编造交易日' }));
  const boardAnomalyEastmoney = emCall('boardAnomaly',
    () => em.boardChanges({ pagesize: 100 }),
    r => ({ code: null, rows: r.rows, date: r.asOf?.slice(0, 10) ?? null,
      at: r.asOf ? Date.parse(r.asOf) : null, source: 'eastmoney',
      kind: 'vendor-calculated' }));
  const sectorEastmoney = emCall('sector',
    () => em.boardRank({ kind: 'industry', pz: 100 }),
    r => ({ code: null, rows: r.rows, total: r.total, date: null, at: null,
      source: 'eastmoney', kind: 'native',
      note: 'clist无行内时点，asOf=null不得冒充实时板块' }));
  async function sectorSina() {
    return track('sina', async () => {
      const r = await fetchSinaIndustryBoards({ fetchImpl });
      if (r.status !== 'ok') return null;
      return envelope('sina', 'sector', { code: null, ...r, date: null,
        at: null, source: 'sina', kind: 'native',
        note: '49行业无日期无时刻，只作板块证据不升级裁决' });
    });
  }

  function ashareQuota() {
    const t = now();
    if (!Number.isFinite(t) || t <= 0)
      return { usable: false, reason: 'now-invalid' };
    // batch91: 额度日界按上海日(UTC 日界在 08:00 CST 误重置)
    const dayKey = new Date(t + 8 * 3600000).toISOString().slice(0, 10);
    const minuteKey = Math.floor(t / 60_000);
    if (ashare.dayKey !== dayKey) { ashare.dayKey = dayKey; ashare.usedToday = 0; }
    if (ashare.minuteKey !== minuteKey) {
      ashare.minuteKey = minuteKey; ashare.usedThisMinute = 0; }
    return wave9FreeQuotaGuard(ashare.usedToday, ashare.usedThisMinute);
  }
  async function dailyAshare({ code, market } = {}) {
    const key = keyOf(code, market); if (!key) return null;
    // 日级序列 5 分钟物化缓存：命中不取数、不烧额度，age 如实标注
    return cachedDaily('ashare-daily', shanghaiDay(),
      {code, market: market ?? null}, 5 * 60000, async () => {
    if (!ashareQuota().usable) return null;
    ashare.usedToday++; ashare.usedThisMinute++;
    return track('ashareapi-cloud-plugin', async () => {
      const r = await fetchAshareQuote(key, { fetchImpl });
      if (r.status !== 'ok') return null;
      return envelope('ashareapi-cloud-plugin', 'daily',
        { code, date: r.latest.date, time: null, at: null,
          granularity: 'daily', latest: r.latest, rows: r.rows,
          upstream: r.upstream, source: 'ashareapi-cloud-plugin',
          kind: 'native', note: '日级序列无时刻，禁止冒充盘中报价' });
    });
    });
  }
  async function breadthAshare() {
    if (!ashareQuota().usable) return null;
    ashare.usedToday++; ashare.usedThisMinute++;
    return track('ashareapi-cloud-plugin', async () => {
      const r = await fetchImpl('https://api.ashareapi.com/v1/changedist');
      if (!r?.ok) return null;
      const p = parseAshareChangeDist(await r.json());
      if (p.status !== 'ok') return null;
      return envelope('ashareapi-cloud-plugin', 'breadth',
        { code: null, date: null, at: null, ...p,
          source: 'ashareapi-cloud-plugin', kind: 'vendor-calculated',
          note: '涨跌家数旁证无日期字段，约5分钟档不冒充实时分布' });
    });
  }

  // EasyTick/连板网只收行：无行不取数、不烧额度、不抓取。
  function ingestEasyTick(row, kind = 'symbols') {
    const g = guardEasyTickQuota(etCalls[kind] ?? [], kind, { now: now() });
    if (!g.usable) return { status: g.status, usable: false, quota: g,
      note: 'easytick-quota-or-kind-blocked-not-fetched' };
    const r = normalizeEasyTickQuote(row, { now: now() });
    if (!r.usable) return { ...r, quota: g };
    etCalls[kind].push(now());
    return envelope('easytick-nokey', 'quote',
      { code: r.symbol.slice(0, 6), price: r.last, volume: r.volume,
        amount: r.amount, date: null, at: r.quoteTs,
        source: 'easytick-nokey', kind: 'native',
        note: '收盘后交叉校验候选，上游未披露不计独立备份' },
      { scenario: 'crosscheck' });
  }
  function ingestLianban(row) {
    if (payloadRejection(row)) return { status: 'rejected',
      usable: false, note: 'row-envelope-rejected-by-truth-source' };
    const g = guardLianbanRow(row);
    if (!g.usable) return { status: g.status, usable: false, note: g.note };
    return envelope('lianban-ccby', 'daily',
      { code: row.code ?? null, date: row.date ?? row.tradeDate ?? null,
        at: null, row, source: 'lianban-ccby', kind: 'vendor-calculated',
        attribution: wave6Source('lianban-ccby').attribution,
        note: '盘后复盘聚合，展示必须带署名；字段口径未核不作主源' },
      { scenario: 'daily-postclose',
        attribution: wave6Source('lianban-ccby').attribution });
  }

  // 核心桥注入面：键=路由 sourceId。桥按场景/就绪/同上游决定分发，
  // 本层只保证被分发时真取数或如实 null/抛不可用（桥隔离单源）。
  function fetchersByField(ctx = {}) {
    // 326模块12: 桥分发时传入的 ctx(code/market/targetDay/scenario)
    // 为准,不得被建表时旧 ctx 覆盖串股/串日;同一轮 quote/orderBook5/
    // focus 共用同一报价回包(同源只取一次),避免重复请求与三处时点
    // 不一致。memo 只活在本 fetchersByField 实例内,不跨轮借旧价。
    const memo = new Map();
    const quoteOnce = (source, bridgeCtx = {}) => {
      if (circuitOpen(source)) return Promise.resolve(null);
      const c = { ...ctx, ...bridgeCtx };
      const key = [source, c.code, c.market, c.targetDay, c.scenario].join('|');
      if (!memo.has(key))
        memo.set(key, source === 'tencent' ? quoteTencent(c) : quoteSina(c));
      return memo.get(key);
    };
    const withCtx = (fn, sourceId) => (bridgeCtx = {}) =>
      sourceId && circuitOpen(sourceId) ? Promise.resolve(null)
        : fn({ ...ctx, ...bridgeCtx });
    return {
      quote: { tencent: c => quoteOnce('tencent', c),
        sina: c => quoteOnce('sina', c),
        'easytick-nokey': async (c = {}) => (c.easytickRow ?? ctx.easytickRow)
          ? ingestEasyTick(c.easytickRow ?? ctx.easytickRow,
              c.easytickKind ?? ctx.easytickKind) : null },
      orderBook5: { tencent: c => quoteOnce('tencent', c),
        sina: c => quoteOnce('sina', c) },
      // focus=重点股5-10秒新鲜报价,复用同轮报价回包,不另造字段
      focus: { tencent: c => quoteOnce('tencent', c),
        sina: c => quoteOnce('sina', c) },
      // 06接线:batch 字段真取数器(此前 quoteBatch 无生产调用者)。
      // 腾讯主+新浪补缺/校验在 quoteBatch 内完成,行标 source/failover
      // 不冒充;桥证据 okSources 只记 tencent 入口,实际构成看记录
      // rows[].source 与 failover/sinaCrosscheck。codes 由桥 ctx 或
      // 建表 ctx 传(全市场名册),缺省单股。
      batch: { tencent: (bridgeCtx = {}) => {
        const c = { ...ctx, ...bridgeCtx };
        const codes = Array.isArray(c.codes) && c.codes.length ? c.codes
          : c.code ? [`${c.market ?? ''}${c.code}`] : [];
        const key = ['batch', codes.join(','), c.targetDay].join('|');
        if (!memo.has(key)) memo.set(key,
          quoteBatch(codes, { targetDay: c.targetDay ?? null }));
        return memo.get(key);
      } },
      mainForce: { eastmoney: withCtx(mainForceEastmoney, 'eastmoney'),
        sina: withCtx(readSinaDaily, 'sina') },
      stockAnomaly: { eastmoney: withCtx(stockAnomalyEastmoney, 'eastmoney') },
      boardAnomaly: { eastmoney: withCtx(boardAnomalyEastmoney, 'eastmoney') },
      sector: { eastmoney: withCtx(sectorEastmoney, 'eastmoney'),
        sina: () => circuitOpen('sina') ? Promise.resolve(null) : sectorSina() },
      daily: { 'ashareapi-cloud-plugin': withCtx(dailyAshare),
        'lianban-ccby': async (c = {}) => (c.lianbanRow ?? ctx.lianbanRow)
          ? ingestLianban(c.lianbanRow ?? ctx.lianbanRow) : null },
    };
  }

  function healthSnapshot() {
    return Object.fromEntries([...health.entries()].map(([id, h]) => [id, {
      ...h, state: h.attempts === 0 ? 'unknown'
        : h.consecutiveFailures === 0 ? 'healthy'
        : h.consecutiveFailures >= 3 ? 'down' : 'degraded' }]));
  }
  // 只报实测健康（尝试过且最近一次成功），未探针源不自报健康。
  // 可分发源:未熔断者(含未探针,首探放行);供路由healthySourceIds
  // 入参,坏源被路由跳过而非每轮重打。healthySourceIds仍只报实测健康。
  function dispatchableSourceIds() {
    return SUPPLY_SOURCES.map(x => x.id).filter(id => !circuitOpen(id)).sort();
  }
  function healthySourceIds() {
    return Object.entries(healthSnapshot())
      .filter(([, h]) => h.state === 'healthy').map(([id]) => id).sort();
  }
  // 06接线:ScanExecutor fetchBatch 适配——调度器选源与供数熔断
  // 同口径:选 sina 走新浪整批,选 tencent 走主+补缺;返回 {rows}
  // 供执行器逐码对账,缺码如实不在 rows 不填零。
  const scanFetchBatch = async ({ source, codes, targetDay = null } = {}) =>
    quoteBatch(codes, { targetDay,
      primarySource: source === 'sina' ? 'sina' : 'tencent' });
  return { quoteTencent, quoteSina, quoteBatch, scanFetchBatch,
    mainForceEastmoney,
    mainForceSinaDaily, stockAnomalyEastmoney, boardAnomalyEastmoney,
    sectorEastmoney, sectorSina, dailyAshare, breadthAshare,
    ingestEasyTick, ingestLianban, fetchersByField,
    healthSnapshot, healthySourceIds, dispatchableSourceIds, circuitOpen,
    ashareQuota, materializedCacheSize: () => dailyCache.size,
    sources: SUPPLY_SOURCES, fieldMatrix: SUPPLY_FIELD_MATRIX };
}
