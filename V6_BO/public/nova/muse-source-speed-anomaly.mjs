// 自算涨速与个股异动引擎（11/15）：基于腾讯/新浪分钟与报价时间序列。
// 输入是已解析的时间序列点（腾讯分时 parseTencentMinute 的 points、
// 新浪/腾讯报价快照逐次采样），本模块只自算不取数、不下单。
// 口径：涨速/放量/突破均为 calculated（自算），不是原生指标，窗口
// 必须标注自算口径与实际窗口；缺失为 null/missing 不填零；跨日、
// 午休、停牌、序列缺口一律如实标状态，不跨段拼窗口冒充短时涨速。
// 发现与 15 秒确认分离：发现可由 1 分钟分时触发，但分钟点不能
// 冒充 15 秒确认；确认须有发现之后、确认期限内、15 秒内新鲜的
// 报价点，且异动条件在确认点仍成立，才算 confirmed。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';

const fin = v => typeof v === 'number' && Number.isFinite(v);
export const SPEED_WINDOWS_MS = Object.freeze({'1m': 60000, '3m': 180000, '5m': 300000});
export const SPEED_ANOMALY_DEFAULTS = Object.freeze({
  // 引擎发现阈值（调用方可覆盖；非正式策略阈值，不在此改策略口径）
  thresholds: Object.freeze({speed1mPct: 0.5, speed3mPct: 1, speed5mPct: 1.5,
    volumeSurge: 2, breakoutPct: 0.05}),
  volumeRecentMs: 60000, volumeBaseMs: 300000, breakoutLookbackMs: 300000,
  decisionFreshMs: 15000, minuteFreshMs: 75000, confirmWindowMs: 15000,
  clockSkewMs: 2000,
});

const shanghaiParts = at => {
  const d = new Date(at + 8 * 3600000);
  return {y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, da: d.getUTCDate(),
    h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds()};
};
export function shanghaiTradeDay(at) {
  if (!fin(at)) return null;
  const p = shanghaiParts(at);
  const pad = n => String(n).padStart(2, '0');
  return `${p.y}-${pad(p.mo)}-${pad(p.da)}`;
}
export function sessionOf(at) {
  if (!fin(at)) return null;
  const p = shanghaiParts(at);
  const t = p.h * 3600 + p.mi * 60 + p.s;
  if (t >= 9 * 3600 + 15 * 60 && t < 9 * 3600 + 30 * 60) return 'auction';
  if (t >= 9 * 3600 + 30 * 60 && t <= 11 * 3600 + 30 * 60) return 'morning';
  if (t > 11 * 3600 + 30 * 60 && t < 13 * 3600) return 'lunch';
  if (t >= 13 * 3600 && t <= 15 * 3600) return 'afternoon';
  return t < 9 * 3600 + 15 * 60 ? 'pre-open' : 'post-close';
}

const cumVolHandsOf = p => {
  // 腾讯分时 vol=累计手；报价快照可用 cumVolHands/cumVolShares 明示单位。
  // 单位不明不猜：只认明示字段与分时契约的 vol（累计手）。
  if (fin(p.cumVolHands)) return p.cumVolHands;
  if (fin(p.cumVolShares)) return p.cumVolShares / 100;
  if (fin(p.vol)) return p.vol;
  if (fin(p.volHands) && p.cumulative === true) return p.volHands;
  return null;
};

// 归一化：校验单股/模拟/畸形，排序去重，只保留最新交易日一段。
// 任一点畸形整组 invalid（不静默过滤冒充完整序列）；停牌点
// （suspended=true，价可为 null/0）是合法标记保留，不填零价。
export function normalizeSpeedSeries(points, opts = {}) {
  const now = fin(opts.now) ? opts.now : Date.now();
  const base = {status: 'missing', code: null, tradeDay: null, points: [],
    issues: [], droppedPriorDay: 0, sources: [], granularity: null};
  if (!Array.isArray(points) || !points.length)
    return {...base, issues: ['series-empty']};
  if (opts.code != null && !/^\d{6}$/.test(opts.code ?? ''))
    return {...base, status: 'invalid', issues: ['expected-code-invalid']};
  const issues = [];
  const cleaned = [];
  for (const p of points) {
    // suspended 是本模块合法停牌标记，判定真源会把它当拒绝词，
    // 须剥离该字段后查其余拒绝项（同 quote-backup 的 stale 先例）。
    const {suspended: _suspendedFlag, ...rest} =
      p && typeof p === 'object' && !Array.isArray(p) ? p : {};
    if (!p || typeof p !== 'object' || Array.isArray(p) ||
        payloadRejection(rest) || simulatedMarker(p)) { issues.push('point-rejected'); continue; }
    const code = p.code ?? opts.code ?? null;
    if (typeof code !== 'string' || !/^\d{6}$/.test(code)) { issues.push('code-missing'); continue; }
    if (opts.code && code !== opts.code) { issues.push('cross-stock'); continue; }
    if (!fin(p.at) || p.at <= 0) { issues.push('at-invalid'); continue; }
    const suspended = p.suspended === true;
    const price = fin(p.price) && p.price > 0 ? p.price : null;
    if (!suspended && price === null) { issues.push('price-invalid'); continue; }
    const tradeDay = shanghaiTradeDay(p.at);
    if (p.tradeDay != null && p.tradeDay !== tradeDay) { issues.push('trade-day-mismatch'); continue; }
    const cumVolHands = cumVolHandsOf(p);
    if (cumVolHands !== null && cumVolHands < 0) { issues.push('cum-vol-invalid'); continue; }
    cleaned.push({code, price, at: p.at, tradeDay, session: sessionOf(p.at),
      suspended, cumVolHands,
      source: typeof p.source === 'string' && p.source.trim() ? p.source.trim() : null,
      granularity: p.granularity === 'quote' || p.granularity === 'minute'
        ? p.granularity : null});
  }
  const codes = new Set(cleaned.map(p => p.code));
  if (codes.size > 1) issues.push('cross-stock');
  if (issues.length || !cleaned.length)
    return {...base, status: 'invalid', code: opts.code ?? [...codes][0] ?? null,
      issues: [...new Set(issues)]};
  cleaned.sort((a, b) => a.at - b.at);
  // 同刻去重：价差超容忍=双源冲突整组 invalid，不取平均掩盖。
  const deduped = [];
  for (const p of cleaned) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.at === p.at) {
      if (prev.price !== null && p.price !== null &&
          Math.abs(p.price / prev.price - 1) > 0.001)
        return {...base, status: 'invalid', code: p.code, issues: ['duplicate-conflict']};
      prev.cumVolHands = prev.cumVolHands ?? p.cumVolHands;
      prev.granularity = prev.granularity === 'quote' || p.granularity === 'quote'
        ? 'quote' : prev.granularity ?? p.granularity;
      if (p.source && prev.source !== p.source)
        prev.source = [prev.source, p.source].filter(Boolean).join('+');
      continue;
    }
    deduped.push({...p});
  }
  const latestDay = deduped[deduped.length - 1].tradeDay;
  const sameDay = deduped.filter(p => p.tradeDay === latestDay);
  const droppedPriorDay = deduped.length - sameDay.length;
  // 累计量同日须单调不减；回退=字段错位/重置未标注，整组 invalid。
  let prevCum = null;
  for (const p of sameDay) {
    if (p.cumVolHands === null) continue;
    if (prevCum !== null && p.cumVolHands < prevCum)
      return {...base, status: 'invalid', code: p.code, tradeDay: latestDay,
        issues: ['cum-vol-decrease']};
    prevCum = p.cumVolHands;
  }
  const gaps = [];
  for (let i = 1; i < sameDay.length; i++) gaps.push(sameDay[i].at - sameDay[i - 1].at);
  gaps.sort((a, b) => a - b);
  const medianGap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : null;
  const granularity = opts.granularity === 'quote' || opts.granularity === 'minute'
    ? opts.granularity
    : sameDay[sameDay.length - 1].granularity ??
      (medianGap !== null && medianGap >= 45000 ? 'minute' : 'quote');
  const warn = droppedPriorDay ? ['cross-day-truncated'] : [];
  if (opts.expectedTradeDay != null && opts.expectedTradeDay !== latestDay)
    return {status: 'stale', code: sameDay[0].code, tradeDay: latestDay,
      points: sameDay, issues: [...warn, 'cross-day'], droppedPriorDay,
      sources: [...new Set(sameDay.map(p => p.source).filter(Boolean))],
      granularity, medianGapMs: medianGap, now};
  return {status: 'ok', code: sameDay[0].code, tradeDay: latestDay,
    points: sameDay, issues: warn, droppedPriorDay,
    sources: [...new Set(sameDay.map(p => p.source).filter(Boolean))],
    granularity, medianGapMs: medianGap, now};
}

// 时点新鲜度：报价点 15 秒决策新鲜；分钟点容忍到 75 秒（当前分钟
// 未走完），但分钟新鲜不等于 15 秒确认新鲜，分别标注。
export function assessPointFreshness(latestAt, now, opts = {}) {
  const decisionMs = fin(opts.decisionFreshMs) ? Math.min(opts.decisionFreshMs, SPEED_ANOMALY_DEFAULTS.decisionFreshMs)
    : SPEED_ANOMALY_DEFAULTS.decisionFreshMs;
  const minuteMs = fin(opts.minuteFreshMs) ? opts.minuteFreshMs
    : SPEED_ANOMALY_DEFAULTS.minuteFreshMs;
  const skew = fin(opts.clockSkewMs) ? opts.clockSkewMs
    : SPEED_ANOMALY_DEFAULTS.clockSkewMs;
  if (!fin(latestAt) || !fin(now))
    return {tier: 'missing', ageMs: null, usableForDiscovery: false,
      usableForConfirmation: false};
  const ageMs = now - latestAt;
  const tier = ageMs < -skew ? 'future'
    : ageMs <= decisionMs ? 'decision-fresh'
    : opts.granularity === 'minute' && ageMs <= minuteMs ? 'minute-fresh'
    : ageMs <= 300000 ? 'recent' : 'stale';
  return {tier, ageMs, decisionFreshMs: decisionMs, minuteFreshMs: minuteMs,
    usableForDiscovery: tier === 'decision-fresh' || tier === 'minute-fresh',
    usableForConfirmation: tier === 'decision-fresh' && ageMs >= 0 && opts.granularity === 'quote'};
}

// 与最新点同交易日、同交易时段、未停牌的价格点段（跨午休/跨日不拼）。
const activeSegment = norm => {
  const pts = norm.points;
  const latest = pts[pts.length - 1];
  if (!latest) return {latest: null, segment: []};
  const segment = pts.filter(p => p.session === latest.session &&
    !p.suspended && p.price !== null && p.at <= latest.at);
  return {latest, segment};
};
const maxGapOf = pts => {
  let m = 0;
  for (let i = 1; i < pts.length; i++) m = Math.max(m, pts[i].at - pts[i - 1].at);
  return m;
};
const anchorNear = (segment, targetAt, toleranceMs) => {
  let best = null;
  for (const p of segment) {
    const off = Math.abs(p.at - targetAt);
    if (off <= toleranceMs && (!best || off < best.off)) best = {point: p, off};
  }
  return best?.point ?? null;
};
// 容忍按序列实际间距：分钟历史+报价末点的混合序列仍按分钟容忍，
// 不因末点是报价就把 60 秒分钟间隔误判缺口。
const tolerances = (norm, opts) => {
  const minuteLike = fin(norm.medianGapMs) ? norm.medianGapMs >= 45000
    : norm.granularity === 'minute';
  return {
    anchorMs: fin(opts.anchorToleranceMs) ? opts.anchorToleranceMs
      : minuteLike ? 30000 : 10000,
    maxGapMs: fin(opts.maxGapMs) ? opts.maxGapMs
      : minuteLike ? 90000 : 30000,
  };
};
const windowLabel = (name, norm) =>
  `自算${name}涨速（${norm.sources.join('/') || '腾讯/新浪'}时间序列，非原生指标）`;

// 1/3/5 分钟涨速：锚点须落在目标时点容忍内，实际窗口如实标注；
// 历史不足/缺口/跨时段一律 missing，不拿更短窗口冒充。
export function calcSpeedWindows(points, opts = {}) {
  const norm = normalizeSpeedSeries(points, opts);
  const now = norm.now ?? (fin(opts.now) ? opts.now : Date.now());
  const {latest, segment} = activeSegment(norm);
  const freshness = assessPointFreshness(latest?.at, now,
    {...opts, granularity: norm.granularity});
  const tol = tolerances(norm, opts);
  const windows = {};
  for (const [name, windowMs] of Object.entries(SPEED_WINDOWS_MS)) {
    const label = windowLabel(name.replace('m', '分钟'), norm);
    const miss = reason => ({value: null, kind: 'missing', reason,
      requestedWindowMs: windowMs, actualWindowMs: null, label,
      fromAt: null, toAt: latest?.at ?? null, fromPrice: null,
      toPrice: latest?.price ?? null, pointCount: 0, maxGapMs: null});
    if (norm.status !== 'ok') { windows[name] = miss(norm.status); continue; }
    if (latest.suspended) { windows[name] = miss('suspended'); continue; }
    if (freshness.tier === 'future') { windows[name] = miss('future-point'); continue; }
    const anchor = anchorNear(segment, latest.at - windowMs, tol.anchorMs);
    if (!anchor || anchor.at >= latest.at) {
      windows[name] = miss(segment.length && segment[0].at > latest.at - windowMs
        ? 'insufficient-history' : 'anchor-missing');
      continue;
    }
    const inWindow = segment.filter(p => p.at >= anchor.at && p.at <= latest.at);
    const gap = maxGapOf(inWindow);
    if (gap > tol.maxGapMs) {
      windows[name] = {...miss('series-gap'), maxGapMs: gap,
        actualWindowMs: latest.at - anchor.at, pointCount: inWindow.length};
      continue;
    }
    windows[name] = {value: (latest.price / anchor.price - 1) * 100,
      kind: 'calculated', reason: null, requestedWindowMs: windowMs,
      actualWindowMs: latest.at - anchor.at, label,
      fromAt: anchor.at, toAt: latest.at, fromPrice: anchor.price,
      toPrice: latest.price, pointCount: inWindow.length, maxGapMs: gap};
  }
  return {status: norm.status, code: norm.code, tradeDay: norm.tradeDay,
    latestAt: latest?.at ?? null, latestPrice: latest?.price ?? null,
    session: latest?.session ?? null, suspended: latest?.suspended ?? false,
    granularity: norm.granularity, sources: norm.sources,
    issues: norm.issues, droppedPriorDay: norm.droppedPriorDay,
    freshness, windows};
}

// 放量倍数：近窗每分钟量 ÷ 此前基线窗每分钟量（累计量差分）。
// 基线为零/累计量缺失/跨时段 => missing，不报无穷大、不填零。
export function calcVolumeSurge(points, opts = {}) {
  const norm = normalizeSpeedSeries(points, opts);
  const {latest, segment} = activeSegment(norm);
  const recentMs = fin(opts.volumeRecentMs) && opts.volumeRecentMs > 0
    ? opts.volumeRecentMs : SPEED_ANOMALY_DEFAULTS.volumeRecentMs;
  const baseMs = fin(opts.volumeBaseMs) && opts.volumeBaseMs > 0
    ? opts.volumeBaseMs : SPEED_ANOMALY_DEFAULTS.volumeBaseMs;
  const label = `自算放量倍数（近${recentMs / 60000}分钟每分钟量 ÷ 此前${baseMs / 60000}分钟每分钟量，累计量差分）`;
  const miss = reason => ({value: null, kind: 'missing', reason, label,
    recentMs, baseMs, recentVolHands: null, baseVolHands: null,
    recentPerMin: null, basePerMin: null});
  if (norm.status !== 'ok') return miss(norm.status);
  if (latest.suspended) return miss('suspended');
  const tol = tolerances(norm, opts);
  const recentStart = anchorNear(segment, latest.at - recentMs, tol.anchorMs);
  const baseStart = anchorNear(segment, latest.at - recentMs - baseMs, tol.anchorMs);
  if (!recentStart || !baseStart || baseStart.at >= recentStart.at)
    return miss('insufficient-history');
  const span = segment.filter(p => p.at >= baseStart.at && p.at <= latest.at);
  if (maxGapOf(span) > tol.maxGapMs) return {...miss('series-gap'), maxGapMs: maxGapOf(span)};
  if ([baseStart, recentStart, latest].some(p => p.cumVolHands === null))
    return miss('cum-vol-missing');
  const recentVol = latest.cumVolHands - recentStart.cumVolHands;
  const baseVol = recentStart.cumVolHands - baseStart.cumVolHands;
  const recentPerMin = recentVol / ((latest.at - recentStart.at) / 60000);
  const basePerMin = baseVol / ((recentStart.at - baseStart.at) / 60000);
  if (!(basePerMin > 0))
    return {...miss('base-volume-zero'), recentVolHands: recentVol,
      baseVolHands: baseVol, recentPerMin, basePerMin};
  return {value: recentPerMin / basePerMin, kind: 'calculated', reason: null,
    label, recentMs: latest.at - recentStart.at,
    baseMs: recentStart.at - baseStart.at, recentVolHands: recentVol,
    baseVolHands: baseVol, recentPerMin, basePerMin,
    fromAt: baseStart.at, toAt: latest.at};
}

// 短时突破：最新价突破此前回望窗高/低（不含最新点本身）。
// 回望覆盖不足/缺口 => missing；贴高不算突破。
export function detectShortBreakout(points, opts = {}) {
  const norm = normalizeSpeedSeries(points, opts);
  const {latest, segment} = activeSegment(norm);
  const lookbackMs = fin(opts.breakoutLookbackMs) && opts.breakoutLookbackMs > 0
    ? opts.breakoutLookbackMs : SPEED_ANOMALY_DEFAULTS.breakoutLookbackMs;
  const label = `自算短时突破（最新价 vs 此前${lookbackMs / 60000}分钟高低，非原生指标）`;
  const miss = reason => ({state: 'missing', value: null, kind: 'missing',
    reason, label, lookbackMs, priorHigh: null, priorLow: null,
    priorCount: 0, latestPrice: latest?.price ?? null});
  if (norm.status !== 'ok') return miss(norm.status);
  if (latest.suspended) return miss('suspended');
  const tol = tolerances(norm, opts);
  const prior = segment.filter(p => p.at < latest.at &&
    p.at >= latest.at - lookbackMs - tol.anchorMs);
  if (prior.length < 3 || prior[0].at > latest.at - lookbackMs + tol.anchorMs)
    return {...miss('insufficient-history'), priorCount: prior.length};
  const span = [...prior, latest];
  if (maxGapOf(span) > tol.maxGapMs)
    return {...miss('series-gap'), priorCount: prior.length, maxGapMs: maxGapOf(span)};
  const priorHigh = Math.max(...prior.map(p => p.price));
  const priorLow = Math.min(...prior.map(p => p.price));
  const state = latest.price > priorHigh ? 'breakout-up'
    : latest.price < priorLow ? 'breakout-down' : 'inside';
  const ref = state === 'breakout-down' ? priorLow : priorHigh;
  return {state, value: (latest.price / ref - 1) * 100, kind: 'calculated',
    reason: null, label, lookbackMs, actualLookbackMs: latest.at - prior[0].at,
    priorHigh, priorLow, priorCount: prior.length,
    latestPrice: latest.price, latestAt: latest.at};
}

const thresholdsOf = opts => ({...SPEED_ANOMALY_DEFAULTS.thresholds,
  ...(opts.thresholds && typeof opts.thresholds === 'object' ? opts.thresholds : {})});

// 异动发现（phase=discovery，confirmed 恒 false）：汇总涨速/放量/
// 突破信号。过期序列只留证据不判异动；全窗不可算判 insufficient，
// 不冒充 normal。
export function evaluateSpeedAnomaly(points, opts = {}) {
  const speed = calcSpeedWindows(points, opts);
  const volumeSurge = calcVolumeSurge(points, opts);
  const breakout = detectShortBreakout(points, opts);
  const thresholds = thresholdsOf(opts);
  const confirmWindowMs = fin(opts.confirmWindowMs) && opts.confirmWindowMs > 0
    ? opts.confirmWindowMs
    : SPEED_ANOMALY_DEFAULTS.confirmWindowMs;
  const signals = [];
  const speedThreshold = {'1m': thresholds.speed1mPct, '3m': thresholds.speed3mPct,
    '5m': thresholds.speed5mPct};
  for (const [name, w] of Object.entries(speed.windows)) {
    if (w.kind !== 'calculated' || !fin(speedThreshold[name])) continue;
    if (Math.abs(w.value) >= speedThreshold[name])
      signals.push({type: `speed-${w.value >= 0 ? 'up' : 'down'}-${name}`,
        direction: w.value >= 0 ? 'up' : 'down', value: w.value,
        threshold: speedThreshold[name], kind: 'calculated', label: w.label,
        actualWindowMs: w.actualWindowMs, fromAt: w.fromAt, toAt: w.toAt});
  }
  if (volumeSurge.kind === 'calculated' && fin(thresholds.volumeSurge) &&
      volumeSurge.value >= thresholds.volumeSurge) {
    const s1 = speed.windows['1m'];
    signals.push({type: 'volume-surge',
      direction: s1.kind === 'calculated' ? (s1.value >= 0 ? 'up' : 'down') : null,
      value: volumeSurge.value, threshold: thresholds.volumeSurge,
      kind: 'calculated', label: volumeSurge.label,
      actualWindowMs: volumeSurge.recentMs, fromAt: volumeSurge.fromAt,
      toAt: volumeSurge.toAt});
  }
  if ((breakout.state === 'breakout-up' || breakout.state === 'breakout-down') &&
      fin(thresholds.breakoutPct) &&
      Math.abs(breakout.value) >= thresholds.breakoutPct)
    signals.push({type: breakout.state,
      direction: breakout.state === 'breakout-up' ? 'up' : 'down',
      value: breakout.value, threshold: thresholds.breakoutPct,
      kind: 'calculated', label: breakout.label,
      actualWindowMs: breakout.actualLookbackMs, fromAt: null,
      toAt: breakout.latestAt});
  const calculable = Object.values(speed.windows)
      .filter(w => w.kind === 'calculated').length +
    (volumeSurge.kind === 'calculated' ? 1 : 0) +
    (breakout.kind === 'calculated' ? 1 : 0);
  const fresh = speed.freshness.usableForDiscovery;
  const status = speed.status !== 'ok' ? speed.status
    : speed.suspended ? 'suspended'
    : speed.freshness.tier === 'future' ? 'invalid'
    : !fresh ? 'stale'
    : !calculable ? 'insufficient'
    : signals.length ? 'anomaly' : 'normal';
  const isAnomaly = status === 'anomaly';
  const directions = new Set(signals.map(s => s.direction).filter(Boolean));
  return {status, isAnomaly, phase: 'discovery', confirmed: false,
    requiresConfirmation: isAnomaly,
    confirmation: {status: isAnomaly ? 'pending' : 'not-required',
      confirmWindowMs, confirmByAt: isAnomaly && speed.latestAt !== null
        ? speed.latestAt + confirmWindowMs : null},
    code: speed.code, tradeDay: speed.tradeDay, session: speed.session,
    discoveredAt: speed.latestAt, latestPrice: speed.latestPrice,
    granularity: speed.granularity, sources: speed.sources,
    kind: 'calculated',
    label: '自算涨速/个股异动（腾讯/新浪时间序列，非原生指标）',
    freshness: speed.freshness, windows: speed.windows,
    volumeSurge, breakout, signals, signalCount: signals.length,
    direction: directions.size === 1 ? [...directions][0]
      : directions.size > 1 ? 'mixed' : null,
    calculableCount: calculable, thresholds,
    issues: speed.issues, droppedPriorDay: speed.droppedPriorDay};
}

// 15 秒确认（与发现分离）：须有发现后新增的报价点，在确认期限内、
// 15 秒新鲜、同日同时段，且异动条件在确认点仍成立（同类或同向
// 信号延续）。无新点=pending，超期=expired，条件消失=rejected；
// 分钟点不能确认，旧点重复提交不能确认。
export function confirmSpeedAnomaly(discovery, points, opts = {}) {
  const now = fin(opts.now) ? opts.now : Date.now();
  const out = (status, reason, extra = {}) => ({status,
    confirmed: status === 'confirmed', phase: 'confirmation', reason,
    code: discovery?.code ?? null,
    discoveredAt: discovery?.discoveredAt ?? null,
    confirmByAt: discovery?.confirmation?.confirmByAt ?? null,
    confirmedAt: null, matchedTypes: [], ...extra});
  if (!discovery || discovery.phase !== 'discovery' ||
      discovery.isAnomaly !== true || !fin(discovery.discoveredAt) ||
      !/^\d{6}$/.test(discovery.code ?? ''))
    return out('invalid', 'discovery-invalid');
  const norm = normalizeSpeedSeries(points, {...opts, code: discovery.code});
  if (norm.status !== 'ok') return out('invalid', norm.issues[0] ?? norm.status);
  const {latest} = activeSegment(norm);
  if (!latest || latest.at <= discovery.discoveredAt)
    return out('pending', 'no-new-point');
  if (latest.suspended)
    return out('rejected', 'suspended-at-confirmation', {confirmedAt: latest.at});
  const limit = discovery.discoveredAt + SPEED_ANOMALY_DEFAULTS.confirmWindowMs;
  const declared = discovery.confirmation?.confirmByAt ?? limit;
  if (!fin(declared)) return out('invalid', 'confirm-window-invalid');
  // 发现后的等待窗口独立于本条报价的最大年龄。
  const confirmByAt = declared;
  if (latest.at > confirmByAt)
    return out('expired', 'confirm-window-elapsed', {confirmedAt: latest.at});
  if (latest.tradeDay !== discovery.tradeDay || latest.session !== discovery.session)
    return out('rejected', 'cross-day-or-session', {confirmedAt: latest.at});
  // 序列间隔、期望代码和同秒其他点不能为确认点补身份、类型或来源。
  const original = points.filter(p => p.at === latest.at);
  if (original.length !== 1 || original[0].code !== discovery.code || !latest.source)
    return out('invalid', 'confirmation-identity-missing-or-ambiguous');
  if (latest.granularity !== 'quote')
    return out('pending', 'minute-point-cannot-confirm-15s',
      {confirmedAt: latest.at});
  const freshness = assessPointFreshness(latest.at, now, {...opts, granularity: latest.granularity});
  if (!freshness.usableForConfirmation)
    return out(freshness.tier === 'future' ? 'invalid' : 'stale',
      `confirmation-${freshness.tier}`, {confirmedAt: latest.at, freshness});
  const evaluation = evaluateSpeedAnomaly(points,
    {...opts, code: discovery.code, thresholds: discovery.thresholds});
  const before = new Set((discovery.signals ?? []).map(s => s.type));
  const matchedTypes = evaluation.signals.map(s => s.type)
    .filter(t => before.has(t));
  const sameDirection = discovery.direction && discovery.direction !== 'mixed' &&
    evaluation.signals.some(s => s.direction === discovery.direction);
  if (evaluation.isAnomaly && (matchedTypes.length || sameDirection))
    return out('confirmed', null, {confirmedAt: latest.at, matchedTypes,
      freshness, evaluation});
  return out('rejected', 'anomaly-not-persisting',
    {confirmedAt: latest.at, matchedTypes, freshness, evaluation});
}
