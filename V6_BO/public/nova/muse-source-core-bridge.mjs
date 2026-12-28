// 行情多源并行桥（source 层，2026-12-19）：把分字段分场景路由
// （muse-source-field-router）接进核心链（muse-core-chain）的
// 模块层实现。接线实况（中央集成7核查）：hub 仅 re-export 本桥，
// 候选页/正式入口零生产调用点、fetchersByField 无真实注入方，
// 核心链页面路径仍写死新浪主+腾讯备——模块完成≠页面接通。
// 本层只做调度与门禁，不取数、不联网、不保存 Key：取数器由调用方
// 按 {field:{sourceId:async ctx=>record}} 注入（适配器解析后记录）。
// 红线：
// 1) 并行而非串行故障切换：同字段不同上游家族的 ready 源同时分发，
//    单源抛错/超时只隔离该源，不拖死整字段；同上游通道不并行重复
//    取数、不计独立备份；pending 源不分发、不冒充已接通。
// 2) 自算涨速/异动恒标 calculated+窗口（实际跨度），发现与 15 秒
//    确认分离；厂商涨速窗口未标定者只作补充、永不进决策主链，
//    不得与自算互换标签。
// 3) 主力不冒充：只接受路由候选（口径明确：定义+单位+粒度）的
//    vendor-calculated 记录；proxy（外盘/委差/s_pk/ETF申赎/热度）、
//    口径未公开（如通达信 Zjl_HB）、锁定付费一律拒绝并登记；
//    日级主力在盘中场景只保留登记、不进盘中判定，粒度不互换、
//    跨厂商不合并造值（经 muse-source-mainflow 分组归一）。
// 4) 报价冲突不挑赢家掩盖：主源可作核心链对照值，但独立源同时点
//    价差超限即标 conflict、verified=false、桥门禁 blocked，
//    不升级核心链裁决；主源失败切独立备源须标 failover 单源。
import {routeField, ROUTER_FIELDS} from './muse-source-field-router.mjs';
import {evaluateSpeedAnomaly, normalizeSpeedSeries, shanghaiTradeDay, sessionOf}
  from './muse-source-speed-anomaly.mjs';
import {normalizeMainFlowBatch,verifiedSinaDailyRecord} from './muse-source-mainflow.mjs';
import {runCoreChain,visibleCoreWires} from './muse-core-chain.mjs';
import {withSourceDeadline} from './muse-source-deadline.mjs';
import {isStrictDateString, payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';

const fin = v => typeof v === 'number' && Number.isFinite(v);
const INTRADAY = new Set(['full-market-10m', 'focus-5-10s', 'decision-15s']);
const COMPUTE_SOURCES = new Set(['self-calc-engine', 'sector-aggregator']);
// 路由源 id -> 主力归一层 source 名（其余同名）
const MAIN_FLOW_ALIAS = {'futu-opend': 'futu'};
export const QUOTE_DIVERGENCE_PCT = 0.5; // 与核心链 MD07 同口径
export const QUOTE_AGREE_WINDOW_MS = 15000;

const DEFAULT_FIELDS = {
  'full-market-10m': ['quote', 'riseSpeed', 'mainForce', 'stockAnomaly', 'sector', 'batch'],
  'focus-5-10s': ['quote', 'orderBook5', 'riseSpeed', 'mainForce', 'stockAnomaly', 'focus'],
  'decision-15s': ['quote', 'orderBook5', 'riseSpeed', 'mainForce', 'stockAnomaly'],
  'sector-watch': ['sector', 'boardAnomaly', 'quote'],
  'daily-postclose': ['daily', 'mainForce', 'quote'],
  'crosscheck': ['quote', 'mainForce', 'daily'],
};

// 分字段分场景并行计划：dispatch=可并行分发（ready+健康+每上游
// 家族首个）；其余如实登记 notDispatched 原因，保留不淘汰。
export function planParallelDispatch({scenario = 'focus-5-10s',
  symbolCount = null, healthySourceIds = null, registry, fields} = {}) {
  const wanted = fields ?? DEFAULT_FIELDS[scenario];
  if (!wanted) throw new Error(`unknown-scenario:${scenario}`);
  const healthy = healthySourceIds ? new Set(healthySourceIds) : null;
  const routes = {}, dispatch = {}, notDispatched = {}, warnings = [];
  for (const field of wanted) {
    if (!ROUTER_FIELDS[field]) throw new Error(`unknown-field:${field}`);
    const route = routeField(field, {scenario, symbolCount,
      healthySourceIds, registry});
    routes[field] = route;
    const seenFamily = new Set(), list = [], skipped = [];
    for (const cand of route.candidates) {
      const entry = {...cand,
        mode: COMPUTE_SOURCES.has(cand.sourceId) ? 'local-compute' : 'fetch'};
      if (!cand.readyNow) {
        skipped.push({sourceId: cand.sourceId, reason: 'pending-not-wired',
          readiness: cand.readiness});
      } else if (healthy && entry.mode !== 'local-compute' &&
          !healthy.has(cand.sourceId)) {
        // 本地自算非取数源,不受供数健康清单过滤(06接线:
        // dispatchableSourceIds 只含供数源,误杀自算引擎)
        skipped.push({sourceId: cand.sourceId, reason: 'unhealthy-not-dispatched'});
      } else if (seenFamily.has(cand.upstreamFamily)) {
        skipped.push({sourceId: cand.sourceId,
          reason: 'same-upstream-channel-not-parallel',
          backupType: cand.backupType,
          countsAsIndependentBackup: false});
      } else {
        seenFamily.add(cand.upstreamFamily);
        list.push(entry);
      }
    }
    dispatch[field] = list;
    notDispatched[field] = skipped;
    if (!list.length) warnings.push(`no-dispatchable-source:${field}`);
    for (const w of route.warnings) warnings.push(`${field}:${w}`);
  }
  return {scenario, symbolCount, fields: [...wanted], routes, dispatch,
    notDispatched, warnings};
}

// 保留原报价时点，不能以接收时间替代原时点，也不能用 at 掩盖串日。
function recordAt(r) {
  if (!r) return null;
  const hasClock = r.date != null && r.time != null;
  const local = hasClock ? `${r.date}T${r.time}` : null;
  if (hasClock && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(local) ||
      !isStrictDateString(local))) return null;
  const stamped = hasClock ? Date.parse(local + '+08:00') : null;
  const at = r.at ?? r.quoteAt ?? stamped;
  if (!fin(at) || at <= 0 || at > 8.64e15 - 28800000 ||
      (r.quoteAt != null && r.quoteAt !== at) ||
      (hasClock && Math.floor(at / 1000) * 1000 !== stamped)) return null;
  if (r.date != null && new Date(at + 28800000).toISOString().slice(0,10) !== r.date)
    return null;
  return at;
}

// 单字段并行分发：全部取数器先同时启动再等结果（Promise.allSettled），
// 抛错/超时/畸形/串股只隔离该源。无取数器如实 missing，不造数。
export async function dispatchFieldParallel(field, dispatchList,
  fetchers = {}, ctx = {}) {
  const runOne = async cand => {
    const base = {field, sourceId: cand.sourceId, label: cand.label,
      kind: cand.kind, calculated: cand.calculated === true,
      kindLabel: cand.kindLabel, window: cand.window ?? null,
      windowCalibrated: cand.windowCalibrated ?? null,
      backupType: cand.backupType,
      countsAsIndependentBackup: cand.countsAsIndependentBackup === true,
      independence: cand.independence, upstreamFamily: cand.upstreamFamily, mode: cand.mode ?? 'fetch',
      definition: cand.definition ?? null, unit: cand.unit ?? null,
      granularity: cand.granularity ?? null,
      status: 'missing', record: null, reason: null};
    if (base.mode === 'local-compute')
      return {...base, status: 'local-compute',
        reason: 'computed-locally-not-fetched'};
    const fetcher = fetchers?.[cand.sourceId];
    if (typeof fetcher !== 'function')
      return {...base, reason: 'no-fetcher-wired'};
    try {
      const record = await withSourceDeadline(
        signal => fetcher({...ctx, signal}), ctx.timeoutMs, ctx.signal);
      if (record == null) return {...base, reason: 'empty-record'};
      if (typeof record !== 'object' || Array.isArray(record) ||
          payloadRejection(record) || simulatedMarker(record))
        return {...base, status: 'rejected', reason: 'payload-rejected'};
      if (ctx.code && record.code != null &&
          String(record.code) !== String(ctx.code))
        return {...base, status: 'rejected', reason: 'cross-stock'};
      // 串日：记录自带日期与目标交易日不一致即拒绝（无日期记录
      // 如新浪行业榜不因此拒绝，其无时点降级由字段层标注）。
      if (ctx.targetDay && record.date != null &&
          String(record.date).slice(0, 10) !== String(ctx.targetDay).slice(0, 10))
        return {...base, status: 'rejected', reason: 'cross-day'};
      return {...base, status: 'ok', record};
    } catch (err) {
      const msg = String(err?.message ?? err);
      return {...base, status: msg === 'fetch-timeout' ? 'timeout' : 'error',
        reason: msg};
    }
  };
  // map 同步启动全部 runOne，首个 await 前各取数器均已排队执行
  return Promise.all((dispatchList ?? []).map(runOne));
}

// 报价多源合并：按路由序选首个新鲜 ok 作对照值；独立家族同时点
// 一致才 verified；价差超限标 conflict 不掩盖；切备源标 failover。
export function mergeQuoteResults(results, {code, now,
  maxAgeMs = null} = {}) {
  const ok = [], rejected = [];
  for (const r of results ?? []) {
    if (!r || typeof r !== 'object') {
      rejected.push({sourceId: null, status:'rejected', reason:'invalid-source-result'});
      continue;
    }
    if (r.status !== 'ok') { rejected.push({sourceId: r.sourceId,
      status: r.status, reason: r.reason}); continue; }
    const price = r.record?.price, at = recordAt(r.record);
    if (!fin(price) || price <= 0 || price > 1e6) { rejected.push({sourceId: r.sourceId,
      status: 'rejected', reason: 'price-invalid'}); continue; }
    if (payloadRejection(r.record) || simulatedMarker(r.record)) {
      rejected.push({sourceId: r.sourceId, status: 'rejected',
        reason: 'payload-rejected'}); continue;
    }
    if (typeof r.record.code !== 'string' || !/^\d{6}$/.test(r.record.code) ||
        (code != null && r.record.code !== code)) {
      rejected.push({sourceId: r.sourceId, status: 'rejected',
        reason: 'cross-stock'}); continue;
    }
    if (!Number.isSafeInteger(at) || !Number.isSafeInteger(now) ||
        (maxAgeMs != null && (!fin(maxAgeMs) || maxAgeMs < 0))) {
      rejected.push({sourceId: r.sourceId, status: 'rejected',
        reason: 'quote-clock-invalid'}); continue;
    }
    if (at - now > 2000) {
      rejected.push({sourceId: r.sourceId, status: 'rejected',
        reason: 'future-quote'}); continue;
    }
    if (maxAgeMs != null && now - at > maxAgeMs) {
      rejected.push({sourceId: r.sourceId, status: 'stale',
        reason: 'quote-stale-for-scenario'}); continue;
    }
    ok.push({...r, price, at});
  }
  if (!ok.length) return {status: 'missing', chosen: null,
    chosenSourceId: null, failover: false, verified: false,
    agreeingSources: [], conflicts: [], rejected,
    label: '多源报价全缺失，未判定（不填零、不借旧价）'};
  const chosen = ok[0];
  const agreeing = [], conflicts = [];
  for (const other of ok.slice(1)) {
    if (other.record.code !== chosen.record.code) continue;
    const independent = [chosen.upstreamFamily, other.upstreamFamily,
      chosen.sourceId, other.sourceId].every(v => typeof v === 'string' && v.trim()) &&
      chosen.independence !== 'unproven' && other.independence !== 'unproven' &&
      other.countsAsIndependentBackup !== false &&
      other.upstreamFamily !== chosen.upstreamFamily && other.sourceId !== chosen.sourceId;
    const sameMoment = fin(chosen.at) && fin(other.at) &&
      Math.abs(chosen.at - other.at) <= QUOTE_AGREE_WINDOW_MS;
    const divPct = Math.abs(other.price / chosen.price - 1) * 100;
    if (!sameMoment) continue; // 异时点不可比，不冒充一致也不报冲突
    if (divPct > QUOTE_DIVERGENCE_PCT)
      conflicts.push({sourceId: other.sourceId, price: other.price,
        divergencePct: divPct, at: other.at,
        independent});
    else if (independent)
      agreeing.push(other.sourceId);
  }
  const primaryId = (results ?? [])[0]?.sourceId ?? null;
  const failover = chosen.sourceId !== primaryId;
  return {status: conflicts.length ? 'conflict' : 'ok',
    chosen: {sourceId: chosen.sourceId, price: chosen.price, at: chosen.at,
      kind: chosen.kind, upstreamFamily: chosen.upstreamFamily,
      record: chosen.record},
    chosenSourceId: chosen.sourceId, failover,
    failoverFrom: failover ? primaryId : null,
    verified: agreeing.length > 0 && !conflicts.length,
    agreeingSources: agreeing, conflicts, rejected,
    okSources: ok.map(x => x.sourceId),
    label: conflicts.length
      ? `多源报价冲突（${conflicts.map(c => c.sourceId).join('/')}与${chosen.sourceId}同时点价差>${QUOTE_DIVERGENCE_PCT}%），未验证不挑赢家掩盖`
      : failover
        ? agreeing.length
          ? `主源${primaryId}不可用，切换${chosen.sourceId}，与${agreeing.join('/')}独立源同时点一致`
          : `主源${primaryId}不可用，故障切换${chosen.sourceId}单源（不冒充双源验证）`
        : agreeing.length
          ? `${chosen.sourceId}主源+${agreeing.join('/')}独立源同时点一致`
          : `${chosen.sourceId}单源（无独立源同时点印证）`};
}

const PROXY_KEYS = ['outerDiscNet', 'outerDisc', 'weiCha', 'entrustDiff',
  's_pk', 'etfNetSubscription', 'heatScore', 'popularity'];

// 主力门禁合并：路由候选外/proxy/粒度错位一律拒绝或保留登记，
// 通过者经 mainflow 分组归一（跨粒度不合并、跨厂商不造合并值）。
export function gateMainForceResults(results, {scenario, code, date, now} = {}) {
  const accepted = [], rejected = [], retainedNotForScenario = [];
  const expectedSources = [];
  for (const r of results ?? []) {
    if (r.status !== 'ok') {
      if (r.status !== 'local-compute')
        rejected.push({sourceId: r.sourceId, status: r.status,
          reason: r.reason});
      continue;
    }
    const rec = r.record;
    const alias = MAIN_FLOW_ALIAS[r.sourceId] ?? r.sourceId;
    const reject = reason => rejected.push({sourceId: r.sourceId,
      status: 'rejected', reason});
    if (!rec || typeof rec !== 'object') { reject('empty-record'); continue; }
    if (r.kind === 'proxy' || rec.kind === 'proxy' || rec.proxy === true ||
        (!rec.tiers && rec.mainNet == null &&
         PROXY_KEYS.some(k => rec[k] != null))) {
      reject('proxy-not-main-force'); continue;
    }
    if (r.kind !== 'vendor-calculated' || !r.definition || !r.unit ||
        !r.granularity) { reject('main-force-caliber-not-explicit'); continue; }
    if (rec.source != null && rec.source !== alias &&
        rec.source !== r.sourceId) { reject('source-mismatch'); continue; }
    const gran = rec.granularity;
    if (INTRADAY.has(scenario) && gran === 'daily') {
      retainedNotForScenario.push({sourceId: r.sourceId,
        reason: 'daily-main-force-retained-not-intraday', granularity: gran});
      continue;
    }
    if (scenario === 'daily-postclose' && gran !== 'daily') {
      retainedNotForScenario.push({sourceId: r.sourceId,
        reason: 'intraday-main-force-retained-not-daily', granularity: gran});
      continue;
    }
    if (rec.unit !== r.unit || typeof r.granularity !== 'string' ||
        !r.granularity.split('+').includes(gran)) {
      reject('main-force-unit-or-granularity-mismatch'); continue;
    }
    if (rec.authorized === false) { reject('main-force-unauthorized'); continue; }
    if (date != null && rec.date !== date) { reject('main-force-cross-day'); continue; }
    // 资金按自身粒度检查，不以报价的秒级复核窗口限制分钟或日级资金。
    const minuteAt = typeof rec.time === 'string'
      ? Date.parse(`${rec.date}T${rec.time}:00+08:00`) : null;
    if ((rec.at != null && (!fin(rec.at) || shanghaiTradeDay(rec.at) !== rec.date)) ||
        (fin(now) && ((fin(rec.at) && rec.at > now) || (fin(minuteAt) && minuteAt > now)))) {
      reject('main-force-clock-invalid'); continue;
    }
    if (alias === 'sina') {
      if (!verifiedSinaDailyRecord(rec,code,date)) {
        reject('sina-main-force-caliber-unverified'); continue;
      }
      // 此日级源只有观测值，不能靠自报标志升级为终态或加入多源表决。
      retainedNotForScenario.push({sourceId:r.sourceId, granularity:gran,
        reason:'sina-daily-main-not-confirmed-at-close'}); continue;
    }
    expectedSources.push(alias);
    accepted.push({...rec, source: alias,
      _routeDefinition: r.definition, _routeUnit: r.unit,
      _routeGranularity: r.granularity});
  }
  // 归一层不认桥内标注字段，剥离后传入，标注在 acceptedMeta 保留
  const acceptedMeta = accepted.map(({_routeDefinition, _routeUnit,
    _routeGranularity, source, granularity}) => ({source, granularity,
    definition: _routeDefinition, unit: _routeUnit,
    routeGranularity: _routeGranularity}));
  const clean = accepted.map(({_routeDefinition, _routeUnit,
    _routeGranularity, ...rest}) => rest);
  const batch = normalizeMainFlowBatch(clean,
    {code, date, expectedSources});
  return {status: batch.status, verdict: batch.verdict, batch,
    acceptedMeta, rejected, retainedNotForScenario,
    kind: 'vendor-calculated',
    label: '主力按厂商分档计算（新浪为超大单，东财为超大+大），非交易所原生；' +
      'proxy/口径未公开/粒度错位不冒充，跨厂商只比方向量级不合并'};
}

// 自算涨速/异动证据：强制 calculated 标注；厂商涨速只作补充登记，
// 窗口未标定者 excludedFromDecision，不与自算互换标签。
export function buildSpeedAnomalyEvidence(seriesPoints,
  {code, now, thresholds, vendorResults = []} = {}) {
  const discovery = evaluateSpeedAnomaly(seriesPoints ?? [],
    {code, now, thresholds});
  const vendorSupplement = (vendorResults ?? [])
    .filter(r => r.status === 'ok')
    .map(r => ({sourceId: r.sourceId, kind: r.kind,
      window: r.window, windowCalibrated: r.windowCalibrated,
      excludedFromDecision: r.windowCalibrated === false ||
        r.kind !== 'calculated',
      reason: r.windowCalibrated === false
        ? 'vendor-speed-window-uncalibrated-supplement-only'
        : 'vendor-speed-supplement-self-calc-is-primary',
      record: r.record}));
  return {...discovery, kind: 'calculated', calculated: true,
    confirmed: false, // 发现≠确认，15 秒确认走 confirmSpeedAnomaly
    vendorSupplement,
    label: '自算涨速/个股异动 calculated（1/3/5分钟窗口实际跨度见 windows，非原生/厂商指标）'};
}

// 路由并行接核心链：字段间与字段内均并行分发；series 实进核心链
// pipeline（调用方已给 series 不覆盖）；路由证据以 wired 登记，
// 冲突/缺失进桥门禁与 missing，不升级核心链裁决、不冒充签收。
export async function runRoutedCoreChain({code, market = 'sh',
  scenario = 'focus-5-10s', symbolCount = 1, healthySourceIds = null,
  registry, fields, fetchersByField = {}, seriesPoints = null,
  thresholds, timeoutMs, now, targetDay, coreArgs = {},
  runCoreChainImpl = runCoreChain} = {}) {
  const plan = planParallelDispatch({scenario, symbolCount,
    healthySourceIds, registry, fields});
  const ctx = {code, market, scenario, now, targetDay, timeoutMs};
  const dispatchFields = plan.fields.filter(f =>
    plan.dispatch[f].some(c => c.mode === 'fetch') &&
    fetchersByField[f]);
  const dispatched = Object.fromEntries(await Promise.all(
    dispatchFields.map(async f => [f, await dispatchFieldParallel(
      f, plan.dispatch[f], fetchersByField[f], ctx)])));
  const maxAgeMs = scenario === 'decision-15s' ? 15000
    : scenario === 'focus-5-10s' ? 10000
    : scenario === 'full-market-10m' ? 10 * 60 * 1000 : null;
  const quote = dispatched.quote
    ? mergeQuoteResults(dispatched.quote, {code, now, maxAgeMs}) : null;
  const mainForce = dispatched.mainForce
    ? gateMainForceResults(dispatched.mainForce,
        {scenario, code, date: targetDay, now}) : null;
  const speedAnomaly = buildSpeedAnomalyEvidence(seriesPoints,
    {code, now, thresholds, vendorResults: dispatched.riseSpeed ?? []});
  // 全字段证据记账：此前只消费 quote/mainForce/riseSpeed，
  // orderBook5/sector/batch/focus/daily/异动等分发成功也被丢弃
  // 无痕。现逐字段登记 ok/本地计算/失败源，接通后不白取。
  const fieldEvidence = {};
  for (const f of plan.fields) {
    const rs = dispatched[f] ?? null;
    fieldEvidence[f] = rs == null
      ? {dispatched: false,
         plannedSources: plan.dispatch[f].map(c => c.sourceId),
         okSources: [], localComputeSources: [], failed: []}
      : {dispatched: true,
         plannedSources: plan.dispatch[f].map(c => c.sourceId),
         okSources: rs.filter(r => r.status === 'ok')
           .map(r => r.sourceId),
         localComputeSources: rs.filter(r => r.status === 'local-compute')
           .map(r => r.sourceId),
         failed: rs.filter(r => r.status !== 'ok' &&
             r.status !== 'local-compute')
           .map(r => ({sourceId: r.sourceId, status: r.status,
             reason: r.reason}))};
  }

  // series 进核心链：须归一通过且本股，点补 code 供 pipeline 过滤
  let series = coreArgs.series ?? null, seriesWired = null;
  if (series == null && Array.isArray(seriesPoints) && seriesPoints.length) {
    const norm = normalizeSpeedSeries(seriesPoints, {code, now});
    if (norm.status === 'ok') {
      series = norm.points.filter(p => !p.suspended && p.price != null)
        .map(p => ({code, price: p.price, at: p.at,
          vol: p.cumVolHands, source: p.source,
          granularity: p.granularity}));
      seriesWired = `series:路由序列${series.length}点进核心链` +
        `(${(norm.sources ?? []).join('/') || '源未标注'},自算涨速calculated)`;
    }
  }
  const wired = [...(coreArgs.wired ?? [])];
  const missing = [];
  for (const f of plan.fields) {
    const pend = plan.notDispatched[f]
      .filter(x => x.reason === 'pending-not-wired');
    if (pend.length)
      missing.push(`routed-pending-not-wired:${f}:${pend.map(x => x.sourceId).join(',')}`);
    if (!plan.dispatch[f].length) missing.push(`routed-no-dispatch:${f}`);
  }
  if (quote) {
    wired.push(`routedQuote:${quote.label}`);
    if (quote.status === 'missing') missing.push('routedQuote');
    if (quote.status === 'conflict') missing.push('routedQuote-conflict');
  } else missing.push('routedQuote:not-dispatched');
  const speedWin = Object.entries(speedAnomaly.windows ?? {})
    .map(([k, w]) => w.kind === 'calculated'
      ? `${k}${w.value >= 0 ? '+' : ''}${w.value.toFixed(2)}%(实际${Math.round(w.actualWindowMs / 1000)}秒)`
      : `${k}缺失(${w.reason})`).join('/');
  wired.push(`riseSpeed:自算calculated ${speedWin} 异动=${speedAnomaly.status}` +
    `(发现未确认,厂商涨速补充${speedAnomaly.vendorSupplement.length}源不进决策)`);
  if (speedAnomaly.status === 'missing' ||
      speedAnomaly.status === 'insufficient')
    missing.push(`riseSpeed:${speedAnomaly.status}`);
  if (mainForce) {
    wired.push(`routedMainForce:${mainForce.label};判定=${mainForce.verdict}` +
      ` 接受${mainForce.acceptedMeta.length}/拒绝${mainForce.rejected.length}` +
      `/保留${mainForce.retainedNotForScenario.length}`);
    if (mainForce.verdict !== 'usable')
      missing.push(`routedMainForce:${mainForce.status}`);
  } else missing.push('routedMainForce:not-dispatched');
  // 非专用字段（quote/mainForce/riseSpeed 已有专用 wired/missing）
  // 逐字段进 wired/missing：有 ok/本地计算源才算接通证据，
  // 未分发（无取数器）或全失败如实 missing，不冒充已接通。
  for (const f of plan.fields) {
    if (['quote', 'mainForce', 'riseSpeed'].includes(f)) continue;
    const ev = fieldEvidence[f];
    const got = [...ev.okSources, ...ev.localComputeSources];
    if (got.length)
      wired.push(`routedField:${f}=${got.join('/')}ok` +
        (ev.failed.length
          ? `(失败${ev.failed.map(x => `${x.sourceId}:${x.status}`).join('/')})`
          : ''));
    else missing.push(ev.dispatched
      ? `routedField:${f}:all-failed`
      : `routedField:${f}:not-dispatched`);
  }
  if (seriesWired) wired.push(seriesWired);

  const rawCore = await runCoreChainImpl({...coreArgs, code, market, now,
    targetDay, series, wired});
  const core = Array.isArray(rawCore?.wired) ? {...rawCore,wired:visibleCoreWires(rawCore)} : rawCore;
  // 路由报价与核心链报价同时点对照：冲突进桥门禁，不改核心裁决
  let coreQuoteConflict = null;
  const corePrice = core?.quote?.price, coreAt = recordAt(core?.quote);
  if (quote?.chosen && fin(corePrice) && fin(coreAt) &&
      fin(quote.chosen.at) &&
      Math.abs(coreAt - quote.chosen.at) <= QUOTE_AGREE_WINDOW_MS &&
      Math.abs(corePrice / quote.chosen.price - 1) * 100 >
        QUOTE_DIVERGENCE_PCT) {
    coreQuoteConflict = {corePrice, routedPrice: quote.chosen.price,
      routedSourceId: quote.chosenSourceId,
      divergencePct: Math.abs(corePrice / quote.chosen.price - 1) * 100};
    missing.push('routed-quote-conflict-with-core');
  }
  const gateBlocked = quote?.status === 'conflict' || !!coreQuoteConflict;
  // 仅单条即时报价执行15秒复核。资金沿用原始粒度及独立判定。
  const quoteAt = quote?.chosen?.at;
  let end = now;
  if (scenario === 'decision-15s' && coreArgs.decisionClock !== undefined) {
    try { end = coreArgs.decisionClock(); } catch { end = null; }
  }
  const session = sessionOf(end);
  const fresh = at => Number.isSafeInteger(end) && end >= now &&
    Number.isSafeInteger(at) && at <= end && end - at <= QUOTE_AGREE_WINDOW_MS &&
    shanghaiTradeDay(at) === targetDay && sessionOf(at) === session;
  const usableForDecision = scenario === 'decision-15s' && symbolCount === 1 &&
    coreArgs.isTradingDay === true && ['morning','afternoon'].includes(session) &&
    !gateBlocked && core?.verdict?.status !== 'blocked' && quote?.status === 'ok' &&
    core?.quote?.code === code && fresh(coreAt) && fresh(quoteAt) &&
    mainForce?.verdict === 'usable';
  return {status: gateBlocked ? 'blocked' : 'not-blocked',
    gate: gateBlocked ? 'blocked' : 'not-blocked',
    usableForDecision,
    scenario, code, plan, dispatched, fieldEvidence, quote, mainForce,
    speedAnomaly,
    coreQuoteConflict, core, wired, missing,
    acceptance: 'not-formally-accepted',
    summary: `多源并行[${scenario}] 报价=${quote?.status ?? '未分发'}` +
      `(${quote?.chosenSourceId ?? '无'}${quote?.failover ? ',failover' : ''}` +
      `${quote?.verified ? ',独立源一致' : ',未双源验证'})` +
      ` 涨速异动=自算calculated/${speedAnomaly.status}(未确认)` +
      ` 主力=${mainForce?.verdict ?? '未分发'}(厂商分档,proxy不冒充)` +
      ` 桥门禁=${gateBlocked ? 'blocked' : 'not-blocked'}` +
      ` 核心链=${core?.status ?? 'missing'} 缺失=${missing.join(',') || '无'}`};
}
