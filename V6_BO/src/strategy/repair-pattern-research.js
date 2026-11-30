'use strict';
const {matchesDeclaredSecurity}=require('./repair-evidence-identity');
const {latestEvidenceTime}=require('./repair-evidence-time');
const {contextVisible, contextReference}=require('./research-context-evidence');

// Frozen, point-in-time hypotheses. A matched formation is neither an inferred
// account position nor a calibrated forecast. I/O, orders and delivery belong to
// the existing application boundaries, not this evaluator.
const crypto = require('node:crypto');
const { validateHistoricalBars } = require('./feed-quality');
const { detectPatterns } = require('./a-share-patterns');
const { sma } = require('./historical-indicators');
const { evaluateVolumeProcess, summarizeVolumeProcess } = require('./volume-process-research');
const { buildVolumeProfile, summarizeVolumeProfile } = require('./volume-profile-research');

const VERSION = 'fayo-repair-patterns-20261130-v1';
const MIN_BARS = 40;
const MAX_FEATURE_BARS = 240;
const MAX_REPAIR_BATCH_SIGNALS = 128;
const SIGNAL_TTL_MS = 72 * 60 * 60 * 1000;
const finite = n => typeof n === 'number' && Number.isFinite(n);
const validClock = n => Number.isSafeInteger(n) && n > 0 && n < 8e15;
const mean = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
const percent = (a, b) => finite(a) && finite(b) && b > 0 ? 100 * (a / b - 1) : null;
const round = n => finite(n) ? +n.toFixed(6) : null;
const unique = values => [...new Set(values)];
const bases = new Set(['unadjusted', 'qfq', 'hfq', 'split-adjusted-point-in-time']);
const states = new Set(['observing', 'repair_candidate', 'repair_confirmed', 'weakening', 'insufficient_evidence']);
const lifecycleValues = new Set(['active', 'invalidated', 'expired']);
const labels = Object.freeze({
  observing: '回撤整理观察', repair_candidate: '修复候选', repair_confirmed: '修复确认',
  weakening: '转弱或疑似派发风险', insufficient_evidence: '证据不足'
});

function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const item of Object.values(value)) freeze(item);
    Object.freeze(value);
  }
  return value;
}
function stable(value) {
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort()
    .filter(key => value[key] !== undefined).map(key => JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}';
  return JSON.stringify(value);
}
const digest = value => crypto.createHash('sha256').update(stable(value)).digest('hex');
const copy = value => JSON.parse(JSON.stringify(value));
function identityOf(signal) {
  const { signalId, evidenceFingerprint, evaluatedAt, supersedesSignalId, coverage, availableAt, ...body } = signal;
  const sourceEvidence = copy(body.sourceEvidence);
  // Re-fetching the same public facts is not a new signal. Availability still
  // gates feature construction and the first accepted snapshot keeps its clock.
  for (const key of ['market', 'sector']) if (sourceEvidence[key]) delete sourceEvidence[key].knownAt;
  for (const event of sourceEvidence.events) delete event.knownAt;
  const profileSpec = body.profileSpec ? copy(body.profileSpec) : null;
  if (profileSpec) delete profileSpec.knownAt;
  const volumeProcess = body.volumeProcess ? copy(body.volumeProcess) : null;
  if (volumeProcess) for (const process of volumeProcess.processes) if (process.reference) delete process.reference.knownAt;
  const volumeProfile = body.volumeProfile ? copy(body.volumeProfile) : null;
  if (volumeProfile) {
    delete volumeProfile.profileFingerprint;
    if (volumeProfile.referencePrice) delete volumeProfile.referencePrice.at;
  }
  return { ...body, sourceEvidence, profileSpec, volumeProcess, volumeProfile, lifecycle: 'active', eligibleForPlanReview: false };
}
function dayOk(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value + 'T00:00:00Z')) && new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;
}
function stamp(value) {
  if (validClock(value)) return value;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(value) ||
    !dayOk(value.slice(0, 10)) || +value.slice(11, 13) >= 24 || +value.slice(14, 16) >= 60 || +value.slice(17, 19) >= 60) return null;
  const parsed = Date.parse(value);
  return validClock(parsed) ? parsed : null;
}
const closeAt = date => dayOk(date) ? Date.parse(date + 'T15:00:00+08:00') : null;
const text = value => typeof value === 'string' ? value.trim().slice(0, 240) : '';

const catalog = freeze([
  { id: 'platform_contraction', name: '平台收敛后突破', family: 'base-breakout', window: 40,
    setup: '前20日高低区间≤12%；末5日平均振幅≤此前10日75%，均量≤此前15日85%；MA20不下行',
    confirmation: '已完成日线收盘越过前20日高点0.3%，成交量≥前20日均量1.25倍，收在当日区间上部35%',
    invalidation: '跌破观察时冻结的结构支撑1%，或突破后重新跌回冻结确认位1%以下' },
  { id: 'trend_pullback', name: '上升趋势内回撤修复', family: 'trend-repair', window: 40,
    setup: '回撤前20日涨幅≥6%；回撤3%至15%、持续3至15根；守住MA20附近结构且MA20不下行',
    confirmation: '低点不再下移、重新站回MA10及前3日高点0.3%，成交量≥前20日均量1.25倍',
    invalidation: '冻结结构支撑跌破1%，或已确认突破重新跌回冻结确认位1%以下' },
  { id: 'first_wave_continuation', name: '第一波上涨后整理再启动', family: 'trend-continuation', window: 40,
    setup: '前置20日上涨8%至35%；随后10日区间≤12%、整理低点≥前波末收88%、均量≤前波85%',
    confirmation: '收盘越过前10日高点0.3%，量≥前20日均量1.25倍，并收于当日区间上部35%',
    invalidation: '冻结箱体下沿跌破1%，或重新跌回冻结确认位1%以下' },
  { id: 'higher_lows', name: '低点抬高与结构改善', family: 'trend-improvement', window: 40,
    setup: '最近15根分成三个5根窗口，各窗口最低价依次抬高≥0.5%，收盘高于不下行MA20',
    confirmation: '收盘越过前10日高点0.3%，量≥前20日均量1.25倍，并收于当日区间上部35%',
    invalidation: '冻结最近一组低点跌破1%，或重新跌回冻结确认位1%以下' },
  { id: 'sector_relative_strength', name: '板块转强与个股相对强势', family: 'relative-strength', window: 40,
    setup: '同日可得5/20日板块收益为正，5日强于此前5日；个股20日涨幅分别超市场、板块2个百分点',
    confirmation: '价格突破前10日高点0.3%及量价确认；板块与市场日期、期限、可得时间均一致',
    invalidation: '结构破坏、同期相对强势转负，或板块证据过期/撤回' },
  { id: 'public_event_followthrough', name: '可核验公开事件与持续确认', family: 'event-confirmation', window: 40,
    setup: '30日内已公开、含来源链接、首次可知时间和核验声明的正面事件；近5日≥3日上涨且累计涨幅≥3%',
    confirmation: '收盘突破前10日高点0.3%，量≥前20日均量1.25倍，并收于当日区间上部35%',
    invalidation: '事件撤回/实质负面更新，或冻结结构支撑/确认位失守' }
]);

const repairRuleManifest = freeze({ schemaVersion: 1, version: VERSION, minimumBars: MIN_BARS,
  maximumFeatureBars: MAX_FEATURE_BARS, validity: { milliseconds: SIGNAL_TTL_MS, anchor: 'original-last-completed-bar-close', unit: 'elapsed-hours', hours: 72 },
  thresholds: { minMedianAmountCny: 20000000, minLastAmountCny: 10000000, confirmationVolumeRatio: 1.25,
    confirmationBufferPct: .3, supportBreakPct: 1, maximumChaseOverStructurePct: 5 },
  researchStatus: 'unverified', automaticPromotion: false, calibratedProbability: false, catalog });

function evidence(id, description, value = null) { return { id, description, value: finite(value) ? round(value) : value }; }
function condition(id, description, passed, value = null) { return { ...evidence(id, description, value), passed: passed === true }; }

function normalizeRows(input) {
  const { rows, asOf, source, observedAt, priceBasis, code } = input;
  const gaps = [], normalized = [], skippedInside = [], originals = new Map(), volumeUnits = new Set(), amountUnits = new Set(), lotSizes = new Set();
  if (!Array.isArray(rows) || rows.length > 10000) return { rows: [], gaps: ['K线输入无效或超出10000根限制'], ignored: 0, originals };
  const batchKnown = stamp(observedAt);
  let ignored = 0;
  for (const row of rows) {
    if (!row || !dayOk(row.date)) { gaps.push('K线原始日期无效'); continue; }
    const closed = closeAt(row.date);
    const known = latestEvidenceTime(row, stamp, batchKnown);
    // Future prices never enter current features. The availability boundary is
    // independent of the market date; a historical revision may arrive later.
    if (closed > asOf || row.complete === false || known !== null && known > asOf) {
      ignored++;
      if (closed <= asOf) skippedInside.push(row.date);
      continue;
    }
    if (known === null || known < closed) { gaps.push('已完成日线缺少可信可得时点或可得时点早于收盘'); continue; }
    if (!matchesDeclaredSecurity(row, code)) { gaps.push('K线证券身份冲突'); continue; }
    if (row.source !== undefined && row.source !== source || row.priceBasis !== undefined && row.priceBasis !== priceBasis) {
      gaps.push('K线来源或复权口径冲突'); continue;
    }
    if (row.volume !== undefined && row.vol !== undefined && row.volume !== row.vol) { gaps.push('成交量字段相互冲突'); continue; }
    if (row.volumeUnit != null) volumeUnits.add(row.volumeUnit);
    if (row.amountUnit != null) amountUnits.add(row.amountUnit);
    if (row.sharesPerLot != null) lotSizes.add(row.sharesPerLot);
    // Legacy uniform series can still provide dimensionless ratios. Explicit
    // contradictory unit declarations must block the main formation too.
    if (row.volumeUnit != null && (!['shares','lots'].includes(row.volumeUnit) ||
          input.volumeUnit != null && row.volumeUnit !== input.volumeUnit) ||
        row.amountUnit != null && (row.amountUnit !== 'CNY' || input.amountUnit != null && row.amountUnit !== input.amountUnit) ||
        row.sharesPerLot != null && (!Number.isSafeInteger(row.sharesPerLot) || row.sharesPerLot <= 0 || row.sharesPerLot > 10000 ||
          input.volumeUnit === 'shares' || row.volumeUnit === 'shares' || input.sharesPerLot != null && row.sharesPerLot !== input.sharesPerLot)) {
      gaps.push('K线成交量或成交额单位冲突'); continue;
    }
    const normalizedRow = { date: row.date, open: row.open, high: row.high, low: row.low, close: row.close,
      volume: row.volume ?? row.vol, knownAt: known, complete: true };
    for (const key of ['amount', 'amountMethod', 'amountUnit', 'volumeUnit', 'suspended', 'tradable', 'isST', 'isDelisting', 'noPriceLimit', 'ipoNoLimit', 'limitUp', 'limitDown', 'corporateAction']) {
      if (row[key] !== undefined && row[key] !== null) normalizedRow[key] = row[key];
    }
    normalized.push(normalizedRow);
    // Bind the profile's auxiliary evidence to this accepted original row.
    // Never reselect from the raw array by date after the causal cutoff.
    originals.set(row.date, row);
  }
  if (volumeUnits.size > 1 || amountUnits.size > 1 || lotSizes.size > 1) gaps.push('K线成交量或成交额单位冲突');
  if (normalized.length && skippedInside.some(date => date < normalized.at(-1).date)) gaps.push('历史窗口中有当时尚不可得或未完成日线，不能压缩时间窗口');
  if (normalized.length >= 2) gaps.push(...validateHistoricalBars(normalized, { requireDates: true }).errors);
  if (Array.isArray(input.tradeDates) && normalized.length) {
    const dates = input.tradeDates;
    if (dates.some((date, i) => !dayOk(date) || i && date <= dates[i - 1])) gaps.push('显式交易日历无效');
    else {
      const map = new Map(dates.map((date, i) => [date, i]));
      if (normalized.some((row, i) => !map.has(row.date) || i && map.get(row.date) !== map.get(normalized[i - 1].date) + 1)) gaps.push('形态窗口不连续或不属于所提供交易日历');
    }
  }
  return { rows: normalized.slice(-MAX_FEATURE_BARS), gaps: unique(gaps), ignored, originals };
}

// Recheck actual planning history rather than trusting a caller's prior
// fingerprint. Re-reception clocks do not change the frozen research identity;
// the planning input must still be complete and available at its own cutoff.
function verifyRepairHistory(signal, rows, {asOf} = {}) {
  try { validateRepairSignal(signal); } catch { return {ok: false, reason: 'invalid-frozen-signal'}; }
  if (!validClock(asOf) || asOf < signal.evaluatedAt ||
      !Array.isArray(rows) || rows.length < MIN_BARS || rows.length > MAX_FEATURE_BARS) {
    return {ok: false, reason: 'invalid-planning-window'};
  }
  const normalized = normalizeRows({rows, asOf, code: signal.code, source: signal.source, priceBasis: signal.priceBasis});
  if (normalized.gaps.length || normalized.ignored || normalized.rows.length !== rows.length) {
    return {ok: false, reason: 'incomplete-or-unavailable-planning-history'};
  }
  const fingerprint = digest(normalized.rows.map(({knownAt, ...row}) => row));
  if (fingerprint !== signal.dataFingerprint || normalized.rows.at(-1).date !== signal.signalDate ||
      rows.some(row => !finite(row.volume) || row.volume < 0)) {
    return {ok: false, reason: 'planning-history-content-mismatch'};
  }
  return {ok: true, fingerprint, availableAt: Math.max(...normalized.rows.map(row => row.knownAt))};
}

function contextEvidence(context, date, asOf) {
  if (!contextVisible(context, asOf) || context.tradeDate != null && context.tradeDate !== date) return null;
  const receipt = latestEvidenceTime(context, stamp);
  if (!text(context.source) || context.date !== date || receipt === null || receipt > asOf || receipt < closeAt(date)) return null;
  const ref = contextReference(context, 'observed-unverified');
  const knownAt = Math.max(receipt, ...[ref.firstKnownAt, ref.receivedAt, ref.retrievedAt, ref.recordedAt].filter(value => value !== null));
  return { source: text(context.source), date, knownAt,
    return1Pct: finite(context.return1Pct) ? context.return1Pct : null,
    return5Pct: finite(context.return5Pct) ? context.return5Pct : null,
    previous5Pct: finite(context.previous5Pct) ? context.previous5Pct : null,
    return20Pct: finite(context.return20Pct) ? context.return20Pct : null };
}
function publicEvents(events, asOf, code) {
  if (!Array.isArray(events) || events.length > 100) throw TypeError('公开事件列表无效');
  const valid = [];
  for (const event of events) {
    const knownAt = latestEvidenceTime(event, stamp), publishedAt = stamp(event?.publishedAt);
    if (!matchesDeclaredSecurity(event, code) || !text(event.id) || !text(event.source) || !/^https:\/\//.test(event.url || '') || event.verified !== true ||
      knownAt === null || publishedAt === null || knownAt > asOf || publishedAt > knownAt || asOf - publishedAt > 30 * 86400000) continue;
    valid.push({ id: text(event.id), source: text(event.source), url: event.url.slice(0, 1000),
      title: text(event.title), knownAt, publishedAt, direction: ['positive', 'negative', 'neutral'].includes(event.direction) ? event.direction : 'neutral',
      material: event.material === true, withdrawn: event.withdrawn === true });
  }
  return valid.sort((a, b) => a.id.localeCompare(b.id) || a.knownAt - b.knownAt);
}
function independentRisks(facts, asOf) {
  if (!Array.isArray(facts) || facts.length > 100) throw TypeError('独立风险事实列表无效');
  return facts.filter(fact => fact && fact.triggered === true && (latestEvidenceTime(fact, stamp) === null || latestEvidenceTime(fact, stamp) <= asOf))
    .map(fact => ({ id: text(fact.id) || 'existing-risk', description: text(fact.description ?? fact.label ?? fact.reason) || '原风险系统已触发风险',
      knownAt: latestEvidenceTime(fact, stamp), triggered: true, priority: 'independent-risk-first' }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

function fixedProfileSpec(rows, { source, priceBasis, adjustmentRef, availableAt }, previous) {
  if (previous?.profileSpec) return copy(previous.profileSpec);
  if (rows.length < 20) return null;
  const window = rows.slice(-20), minimum = Math.min(...window.map(row => row.low)), maximum = Math.max(...window.map(row => row.high));
  if (![minimum, maximum].every(finite) || minimum <= 0 || maximum <= 0) return null;
  let step = 10 ** (Math.floor(Math.log10(rows.at(-1).close)) - 1);
  let lower, upper;
  do {
    lower = Math.max(step, Math.floor(minimum / step) * step - 2 * step);
    upper = Math.ceil(maximum / step) * step + 2 * step;
    if ((upper - lower) / step <= 32) break;
    step *= 2;
  } while (finite(step));
  const binEdges = Array.from({ length: Math.round((upper - lower) / step) + 1 }, (_, i) => round(lower + step * i));
  const spec = { version: 'fixed-20-session-profile-v1', source, priceBasis, adjustmentRef: adjustmentRef ?? null,
    windowSessions: 20, method: 'close-allocation', originDate: rows.at(-1).date, knownAt: availableAt, binEdges };
  return { ...spec, specHash: digest({ ...spec, knownAt: null }) };
}

function profileForSignal(input, rows, { source, priceBasis, availableAt, originals, historyValid }, previous) {
  const spec = historyValid ? fixedProfileSpec(rows, { source, priceBasis, adjustmentRef: input.adjustmentRef, availableAt }, previous)
    : previous?.profileSpec ? copy(previous.profileSpec) : null;
  const unavailable = reason => ({ spec, summary: { version: 'fayo-volume-profile-20261130-v1', evidenceFamily: 'price-volume',
    independentEvidenceCount: 0, status: 'insufficient-evidence', specHash: spec?.specHash ?? null,
    gaps: [reason], tradedVolume: { peaks: [] }, hypotheticalCost: { status: 'unavailable', reason, actualCost: false },
    actualHoldings: false, actualCost: false, canTrade: false } });
  if (!historyValid) return unavailable('invalid-causal-profile-history');
  if (!spec || rows.length < 20) return unavailable('incomplete-profile-window');
  if (spec.source !== source || spec.priceBasis !== priceBasis || spec.adjustmentRef !== (input.adjustmentRef ?? null)) return unavailable('frozen-profile-source-or-basis-changed');
  const scale = input.volumeUnit === 'shares' ? 1 : input.volumeUnit === 'lots' && Number.isSafeInteger(input.sharesPerLot) && input.sharesPerLot > 0 && input.sharesPerLot <= 10000 ? input.sharesPerLot : null;
  const profileRows = rows.slice(-20).map(row => ({ ...originals.get(row.date), ...row,
    volume: scale !== null ? row.volume * scale : row.volume, volumeUnit: scale === null ? undefined : 'shares' }));
  const compatiblePrice = input.currentPriceBasis === priceBasis && (priceBasis === 'unadjusted' ||
    typeof input.adjustmentRef === 'string' && input.adjustmentRef.trim().length > 0 && input.currentPriceAdjustmentRef === input.adjustmentRef);
  try {
    const result = buildVolumeProfile({ code: input.code ?? input.symbol, rows: profileRows, asOf: input.asOf, source, priceBasis,
      volumeUnit: scale === null ? undefined : 'shares', amountUnit: input.amountUnit,
      binEdges: spec.binEdges, window: { startDate: profileRows[0].date, endDate: profileRows.at(-1).date },
      tradeDates: input.tradeDates, allocation: spec.method, adjustmentRef: input.adjustmentRef,
      adjustmentKnownAt: input.adjustmentKnownAt, currentPrice: compatiblePrice ? input.currentPrice : undefined,
      currentPriceAt: compatiblePrice ? input.currentPriceAt : undefined, currentPriceBasis: input.currentPriceBasis,
      currentPriceAdjustmentRef: input.currentPriceAdjustmentRef, freeFloatHistory: input.freeFloatHistory,
      estimateHoldings: input.estimateHoldings === true });
    return { spec, summary: { ...summarizeVolumeProfile(result), specHash: spec.specHash,
      evidenceContribution: 'shared-with-price-patterns', currentPriceBasisMatched: compatiblePrice } };
  } catch (error) {
    return unavailable('invalid-profile-input:' + String(error.message).slice(0, 100));
  }
}

/** All input prices are a completed point-in-time prefix. qfq/hfq are permitted
 * only as formation evidence; their structure levels are not execution prices. */
function evaluateRepairPattern(input = {}) {
  const { asOf, previousSignal = null } = input;
  if (!validClock(asOf)) throw TypeError('修复研究时点无效');
  const code = String(input.code ?? input.symbol ?? '');
  if (!/^\d{6}$/.test(code) || input.code != null && input.symbol != null && input.code !== input.symbol) throw TypeError('修复研究证券身份无效');
  if (previousSignal !== null) {
    validateRepairSignal(previousSignal);
    if (previousSignal.code !== code || previousSignal.evaluatedAt > asOf || previousSignal.availableAt > asOf) throw Error('前置信号属于其他证券或在当前时点尚不可得');
  }
  const source = text(input.source) || null, priceBasis = bases.has(input.priceBasis) ? input.priceBasis : null;
  const normalized = normalizeRows({ ...input, code, source, priceBasis });
  const rows = normalized.rows, gaps = [...normalized.gaps];
  if (input.availabilityIssues !== undefined) {
    if (!Array.isArray(input.availabilityIssues) || input.availabilityIssues.length > 8 || input.availabilityIssues.some(issue => typeof issue !== 'string' || !issue.trim() || issue.length > 240)) throw TypeError('可用性问题列表无效');
    gaps.push(...input.availabilityIssues);
  }
  if (!source) gaps.push('缺少原始数据来源');
  if (!priceBasis) gaps.push('缺少明确价格口径');
  if (rows.length < MIN_BARS) gaps.push('少于40根当时已完成且可得日线');
  const last = rows.at(-1), signalDate = last?.date ?? null;
  const dataAt = signalDate ? closeAt(signalDate) : null;
  const availableAt = rows.length ? Math.max(...rows.map(row => row.knownAt)) : null;
  const market = contextEvidence(input.market, signalDate, asOf), sector = contextEvidence(input.sector, signalDate, asOf);
  const events = publicEvents(input.events ?? [], asOf, code), risks = independentRisks(input.riskFacts ?? [], asOf);
  const volumeProcess = summarizeVolumeProcess(evaluateVolumeProcess({ ...input, code, rows, source, priceBasis }));
  const profileEvidence = profileForSignal(input, rows, { source, priceBasis, availableAt, originals: normalized.originals,
    historyValid: normalized.gaps.length === 0 }, previousSignal);
  const volumeProfile = profileEvidence.summary;
  const supports = [], counterEvidence = [], alternatives = [], patterns = [];
  let state = 'insufficient_evidence', metrics = {}, levels = { support: null, confirmation: null, invalidation: null,
    priceBasis, executable: false, requiresPriceBasisMatch: true };
  let riskBucket = 'ordinary-trend', liquidityReady = false, setupActive = false, priorBroken = false;
  const validPrevious = previousSignal && previousSignal.code === code && previousSignal.strategyVersion === VERSION &&
    previousSignal.lifecycle === 'active' && previousSignal.priceBasis === priceBasis && validClock(previousSignal.dataAt) && previousSignal.dataAt <= dataAt &&
    previousSignal.validUntil > asOf ? previousSignal : null;

  if (!gaps.length) {
    const closes = rows.map(row => row.close), n = rows.length;
    const prior20 = rows.slice(-21, -1), prior10 = rows.slice(-11, -1), prior3 = rows.slice(-4, -1);
    const recent5 = rows.slice(-6, -1), earlier10 = rows.slice(-16, -6), earlier15 = rows.slice(-21, -6);
    const ma20s = sma(closes, 20), ma10s = sma(closes, 10), ma5s = sma(closes, 5);
    const ma20 = ma20s.at(-1), ma10 = ma10s.at(-1), ma5 = ma5s.at(-1), ma20Rising = ma20 >= ma20s.at(-6);
    const high = bars => Math.max(...bars.map(bar => bar.high)), low = bars => Math.min(...bars.map(bar => bar.low));
    const vol = bars => mean(bars.map(bar => bar.volume));
    const amplitude = bars => mean(bars.map(bar => (bar.high - bar.low) / bar.close));
    const high20 = high(prior20), low20 = low(prior20), high10 = high(prior10), low10 = low(prior10);
    const vol20 = vol(prior20), volumeRatio = vol20 > 0 ? last.volume / vol20 : null;
    const range20 = high20 / low20 - 1, range10 = high10 / low10 - 1;
    const contraction = amplitude(earlier10) > 0 && amplitude(recent5) <= amplitude(earlier10) * .75;
    const shrinking = vol(earlier15) > 0 && vol(recent5) <= vol(earlier15) * .85;
    const lowHolding = low(rows.slice(-3)) >= low(rows.slice(-8, -3)) * .995;
    const reclaim = last.close >= ma5 && last.close > rows.at(-2).close;
    const closeStrong = last.high > last.low && (last.close - last.low) / (last.high - last.low) >= .65;
    const drawdown = percent(last.close, high20);
    const peakIndex = rows.reduce((best, bar, index) => index >= n - 21 && index < n - 1 && (best < 0 || bar.high >= rows[best].high) ? index : best, -1);
    const correctionBars = n - 1 - peakIndex;
    const preReturn20 = percent(rows[n - 11].close, rows[n - 31].close);
    const return20 = percent(last.close, rows[n - 21].close);
    const return5 = percent(last.close, rows[n - 6].close);
    const lastReturn = percent(last.close, rows[n - 2].close);
    const upDays5 = rows.slice(-5).filter((row, i) => row.close > rows[n - 6 + i].close).length;
    const fullAmounts = rows.slice(-20).every(row => finite(row.amount) && row.amount >= 0);
    const amounts = fullAmounts ? rows.slice(-20).map(row => row.amount).sort((a, b) => a - b) : [];
    const medianAmount = fullAmounts ? (amounts[9] + amounts[10]) / 2 : null;
    const reportedAmount = (input.amountMethod === undefined || input.amountMethod === 'reported') &&
      rows.slice(-20).every(row => row.amountMethod === undefined || row.amountMethod === 'reported');
    liquidityReady = input.amountUnit === 'CNY' && reportedAmount && medianAmount >= 20000000 && finite(last.amount) && last.amount >= 10000000 && last.volume > 0;
    if (!liquidityReady) gaps.push(input.amountUnit !== 'CNY' || !fullAmounts ? '成交额或其人民币单位缺失，流动性未确认' : '成交额或成交量不足，缩量可能源于缺乏成交');
    if (!reportedAmount) gaps.push('成交额为价格乘成交量的估算，不能冒充已报告成交额通过流动性准入');
    const structuralSupport = Math.max(low10, Math.min(ma20, low(rows.slice(-5))));
    const confirmation = Math.max(ma10, high(prior3)) * 1.003;
    levels = { ...levels, support: round(validPrevious?.levels?.support ?? structuralSupport),
      confirmation: round(validPrevious?.levels?.confirmation ?? confirmation),
      invalidation: round(validPrevious?.levels?.invalidation ?? structuralSupport * .99) };
    priorBroken = !!validPrevious && (last.close < validPrevious.levels.invalidation ||
      validPrevious.state === 'repair_confirmed' && last.close < validPrevious.levels.confirmation * .99);
    const structureBroken = last.close < low20 * .99 || last.close < ma20 * .97 && !ma20Rising || drawdown < -15 || priorBroken;
    const extended = return20 > 40 || last.close / ma20 > 1.2 || preReturn20 > 40;
    const limitSequence = rows.slice(-3).filter(row => row.limitUp === true).length >= 2;
    if (extended || limitSequence) riskBucket = 'extreme-or-extended';
    const unusableStatus = ['suspended', 'isST', 'isDelisting', 'noPriceLimit', 'ipoNoLimit'].some(key => last[key] === true || input[key] === true) ||
      last.tradable === false || input.tradable === false || last.volume === 0;
    if (unusableStatus) gaps.push('停牌、零成交、ST、退市或无涨跌幅限制状态，不能据此准入普通趋势计划');
    const heavyDrop = lastReturn <= -3 && volumeRatio >= 1.5;
    const distributionRisk = heavyDrop && (preReturn20 >= 8 || extended || last.close < ma20);
    const eventRisk = events.some(event => event.withdrawn || event.direction === 'negative' && event.material);
    const knownPriceRisk = detectPatterns({ symbol: code, bars: rows }).matched.filter(pattern => pattern.side === 'bearish');
    const volumeConfirmed = volumeRatio >= 1.25 && closeStrong && lastReturn > 0;
    function addPattern(rule, setup, confirmationLevel, available = true, extra = []) {
      const conditions = [...setup, condition('completed_price_break', '已完成收盘越过事前结构位置0.3%', last.close > confirmationLevel, last.close),
        condition('volume_confirmation', '确认量≥前20日1.25倍且收在日内上部35%', volumeConfirmed, volumeRatio), ...extra];
      const setupPassed = available && setup.every(item => item.passed);
      const confirmed = setupPassed && conditions.every(item => item.passed) && !structureBroken;
      patterns.push({ id: rule.id, name: rule.name, family: rule.family, status: !available ? 'insufficient_evidence' :
        riskBucket !== 'ordinary-trend' ? 'risk_isolated' : confirmed ? 'matched' : setupPassed ? 'candidate' : 'not_matched',
      matched: confirmed && riskBucket === 'ordinary-trend', setupMatched: setupPassed, confirmationPrice: round(confirmationLevel), conditions,
      invalidation: rule.invalidation });
    }
    addPattern(catalog[0], [condition('platform_range', '前20日区间≤12%', range20 <= .12, range20 * 100),
      condition('range_contraction', '末5日振幅≤此前10日75%', contraction), condition('volume_contraction', '末5日均量≤此前15日85%', shrinking),
      condition('trend_background', 'MA20不下行', ma20Rising)], high20 * 1.003);
    // The setup uses the completed bars before the confirmation day. A genuine
    // breakout should not destroy its own drawdown prerequisite retrospectively.
    const setupDrawdown = percent(Math.min(...recent5.map(row => row.close)), high20);
    addPattern(catalog[1], [condition('prior_trend', '回撤前20日涨幅≥6%', preReturn20 >= 6, preReturn20),
      condition('controlled_drawdown', '确认前回撤3%至15%', setupDrawdown <= -3 && setupDrawdown >= -15, setupDrawdown),
      condition('duration', '回撤持续3至15根', correctionBars >= 3 && correctionBars <= 15, correctionBars),
      condition('support', '未破MA20结构且MA20不下行', last.close >= ma20 * .97 && ma20Rising),
      condition('stable_lows', '近3根低点不再下移', lowHolding)], confirmation);
    const wave = rows.slice(-31, -11), impulse = percent(wave.at(-1).close, wave[0].close);
    addPattern(catalog[2], [condition('first_wave', '前置上涨8%至35%', impulse >= 8 && impulse <= 35, impulse),
      condition('consolidation_range', '10日整理区间≤12%', range10 <= .12, range10 * 100),
      condition('consolidation_support', '整理低点保留前波末收88%', low10 >= wave.at(-1).close * .88),
      condition('consolidation_volume', '整理均量≤前波85%', vol(wave) > 0 && vol(prior10) <= vol(wave) * .85)], high10 * 1.003);
    const lowA = low(rows.slice(-16, -11)), lowB = low(rows.slice(-11, -6)), lowC = low(rows.slice(-6, -1));
    addPattern(catalog[3], [condition('higher_lows', '三个5根窗口低点各抬高≥0.5%', lowB >= lowA * 1.005 && lowC >= lowB * 1.005),
      condition('improving_trend', '收盘高于不下行MA20', ma20Rising && last.close > ma20)], high10 * 1.003);
    const relativeReady = market && sector && finite(market.return20Pct) && [sector.return20Pct, sector.return5Pct, sector.previous5Pct].every(finite);
    addPattern(catalog[4], [condition('sector_strength', '板块5/20日为正且5日改善', relativeReady && sector.return20Pct > 0 && sector.return5Pct > 0 && sector.return5Pct > sector.previous5Pct),
      condition('relative_market', '同期限超市场≥2个百分点', relativeReady && return20 >= market.return20Pct + 2),
      condition('relative_sector', '同期限超板块≥2个百分点', relativeReady && return20 >= sector.return20Pct + 2)], high10 * 1.003, !!relativeReady);
    const positiveEvents = events.filter(event => event.direction === 'positive' && !event.withdrawn);
    addPattern(catalog[5], [condition('public_event', '存在可核验且当时已知公开正面事件', positiveEvents.length > 0),
      condition('price_persistence', '近5根≥3日上涨且累计涨幅≥3%', upDays5 >= 3 && return5 >= 3, return5)], high10 * 1.003, positiveEvents.length > 0);
    setupActive = patterns.some(pattern => pattern.setupMatched);
    if (ma20Rising) supports.push(evidence('trend_holds', 'MA20未下行，趋势背景尚保持', ma20));
    if (contraction) supports.push(evidence('range_contracts', '已完成日线的波动收敛'));
    if (lowHolding) supports.push(evidence('lows_stabilize', '最近低点停止下移'));
    if (shrinking) supports.push(evidence('volume_contracts', '整理期成交量减少，单独不足以判定修复'));
    for (const pattern of patterns.filter(pattern => pattern.setupMatched)) supports.push(evidence(pattern.id, pattern.name + '的预设结构条件成立'));
    if (!volumeConfirmed) counterEvidence.push(evidence('confirmation_absent', '预设确认量价条件尚未同时满足', volumeRatio));
    if (structureBroken) counterEvidence.push(evidence('structure_broken', priorBroken ? '后续价格已破坏上一信号冻结的支撑或确认位置' : '价格已破坏预设趋势结构', last.close));
    if (distributionRisk) counterEvidence.push(evidence('heavy_down_after_rise', '上涨后放量回落，存在派发风险的量价证据；无法认定交易者真实意图', volumeRatio));
    if (extended) counterEvidence.push(evidence('overextended', '涨幅或均线偏离过大，转入极端形态独立研究', return20));
    if (limitSequence) counterEvidence.push(evidence('limit_sequence', '存在连续涨停阶段证据，普通趋势统计和准入隔离'));
    for (const pattern of knownPriceRisk) counterEvidence.push(evidence('existing_' + pattern.id, '已有形态库反面证据：' + pattern.label));
    for (const event of events.filter(event => event.withdrawn || event.direction === 'negative')) counterEvidence.push(evidence('event_' + event.id, '已公开事件的撤回或负面更新：' + (event.title || event.id)));
    if (!market) alternatives.push(evidence('market_context_missing', '缺少同日可得市场比较，不能排除整体市场变化的解释'));
    else if (market.return1Pct < 0 || market.return5Pct < 0) alternatives.push(evidence('market_decline', '整体市场下跌可能解释个股回撤，不单凭下跌推断派发'));
    if (!sector) alternatives.push(evidence('sector_context_missing', '缺少同日可得板块比较，不能判断个股相对板块强弱'));
    if (shrinking) alternatives.push(evidence('thin_trading_alternative', '缩量也可能来自低关注度或缺乏成交，不等于持有人主动洗盘'));
    if (heavyDrop) alternatives.push(evidence('selling_alternatives', '放量下跌也可能来自公开冲击或市场共振，不能识别真实账户卖方'));
    if (!events.length) alternatives.push(evidence('event_coverage_unknown', '未取得合格公开事件证据，不等于不存在经营变化或事件冲击'));
    const processRisk = volumeProcess.processes.some(process => process.status === 'matched' && ['false_breakout', 'expanded_support_break'].includes(process.id));
    for (const process of volumeProcess.processes.filter(process => process.status === 'matched')) {
      const target = process.side === 'risk' ? counterEvidence : supports;
      target.push({ ...evidence('volume_process_' + process.id, process.side === 'risk' ? '已完成量价过程出现反面证据：' + process.id : '已完成量价过程支持观察：' + process.id), family: 'price-volume' });
    }
    if (gaps.length) state = 'insufficient_evidence';
    else if (structureBroken || distributionRisk || eventRisk || processRisk) state = 'weakening';
    else if (riskBucket !== 'ordinary-trend') state = 'observing';
    else if (patterns.some(pattern => pattern.matched)) state = 'repair_confirmed';
    else if (setupActive && lowHolding && (contraction || shrinking || reclaim)) state = 'repair_candidate';
    else state = 'observing';
    const matchingLevels = patterns.filter(pattern => pattern.matched).map(pattern => pattern.confirmationPrice);
    if (!validPrevious && matchingLevels.length) levels.confirmation = round(Math.min(...matchingLevels));
    metrics = { bars: n, ma5: round(ma5), ma10: round(ma10), ma20: round(ma20), ma20Rising,
      return5Pct: round(return5), return20Pct: round(return20), priorTrend20Pct: round(preReturn20), drawdownPct: round(drawdown),
      correctionBars, volumeRatio: round(volumeRatio), range20Pct: round(range20 * 100),
      median20AmountCny: input.amountUnit === 'CNY' ? round(medianAmount) : null, lowHolding, contraction, shrinking,
      upwardDays5: upDays5, confirmationVolumeSatisfied: volumeConfirmed };
  }
  for (const gap of unique(gaps)) counterEvidence.push(evidence('data_gap', gap));
  for (const risk of risks) counterEvidence.push(evidence('independent_' + risk.id, risk.description));
  const overhead = volumeProfile.referencePrice?.status === 'fresh-original-price' && volumeProfile.currentPriceBasisMatched ?
    (volumeProfile.tradedVolume?.peaks || []).filter(peak => peak.share >= .2 && peak.lower > volumeProfile.referencePrice.value && peak.lower <= volumeProfile.referencePrice.value * 1.03)
      .sort((a, b) => a.lower - b.lower)[0] : null;
  const planReviewBlockers = [];
  if (overhead) {
    counterEvidence.push({ ...evidence('near_upper_volume_concentration', '原始参考价上方3%内存在历史成交密集区，需要进一步核查阻力；成交分布不等于真实持仓成本或派发', overhead.lower), family: 'price-volume' });
    levels.profileResistance = overhead.lower;
    planReviewBlockers.push('historical-traded-volume-overhead');
  }
  const validUntil = dataAt === null ? null : dataAt + SIGNAL_TTL_MS;
  const expired = validUntil !== null && asOf >= validUntil;
  const lifecycle = expired ? 'expired' : state === 'weakening' ? 'invalidated' : 'active';
  const eligibleForPlanReview = state === 'repair_confirmed' && lifecycle === 'active' && !risks.length && !planReviewBlockers.length && liquidityReady && riskBucket === 'ordinary-trend';
  const body = { schemaVersion: 1, code, name: text(input.name) || code, strategyVersion: VERSION,
    state, stateLabel: labels[state], lifecycle, signalDate, dataAt, availableAt, source, priceBasis, validUntil,
    supports, counterEvidence, alternatives, patterns, levels, metrics, riskBucket, planReviewBlockers,
    volumeProcess, volumeProfile, profileSpec: profileEvidence.spec,
    independentEvidenceFamilies: unique([...(rows.length >= MIN_BARS && !normalized.gaps.length && source && priceBasis ? ['price-volume'] : []),
      ...(market && sector ? ['market-sector-relative'] : []), ...(events.length ? ['public-event'] : [])]),
    cohort: riskBucket === 'ordinary-trend' ? 'ordinary' : 'extreme',
    dataFingerprint: digest(rows.map(({ knownAt, ...row }) => row)),
    missingEvidence: unique(gaps), independentRisks: risks, riskPriority: 'independent-risk-first',
    sourceEvidence: { market, sector, events },
    confirmationConditions: ['已完成日线满足所属预注册形态确认条件', '当前报价、价格口径、风险空间与不追高限制由参与计划模块重新核验'],
    invalidationConditions: ['跌破冻结支撑或确认位置', '合格公开负面事件或原风险事实优先', '信号到期、来源撤回或关键数据缺失'],
    researchStatus: 'unverified', calibratedProbability: false, canTrade: false, canNotify: false,
    eligibleForPlanReview, weightsChanged: false,
    note: '修复确认只表示预设形态成立；研究规则尚未完成效果验证，不能表述为未来一定上涨或主力真实意图。' };
  // The clock used to read a frozen observation is deliberately not its identity.
  // Even expiry cannot mint a fresh market observation or extend its validity.
  const evidenceFingerprint = digest(identityOf(body));
  return freeze({ ...body, signalId: 'repair-' + digest({ code, version: VERSION, evidenceFingerprint }).slice(0, 28),
    evidenceFingerprint, evaluatedAt: asOf, supersedesSignalId: validPrevious?.signalId ?? null,
    coverage: { consideredBars: rows.length, ignoredUnavailableOrIncompleteBars: normalized.ignored } });
}

function validateRepairSignal(signal) {
  if (!signal || signal.schemaVersion !== 1 || !/^\d{6}$/.test(signal.code || '') || !/^repair-[a-f0-9]{28}$/.test(signal.signalId || '') ||
    signal.strategyVersion !== VERSION || !states.has(signal.state) || !lifecycleValues.has(signal.lifecycle) ||
    !validClock(signal.evaluatedAt) || signal.canTrade !== false || signal.canNotify !== false || signal.researchStatus !== 'unverified' ||
    !Array.isArray(signal.supports) || !Array.isArray(signal.counterEvidence) || !Array.isArray(signal.independentRisks) ||
    !signal.levels || signal.levels.executable !== false || !/^[a-f0-9]{64}$/.test(signal.evidenceFingerprint || '')) throw TypeError('修复研究信号合同无效');
  if (signal.dataAt !== null && (!validClock(signal.dataAt) || signal.dataAt > signal.evaluatedAt || signal.validUntil !== signal.dataAt + SIGNAL_TTL_MS) ||
    signal.availableAt !== null && (!validClock(signal.availableAt) || signal.availableAt > signal.evaluatedAt)) throw TypeError('修复研究信号时间边界无效');
  if (!Array.isArray(signal.planReviewBlockers)) throw TypeError('修复研究信号计划门禁无效');
  if (signal.eligibleForPlanReview && (signal.state !== 'repair_confirmed' || signal.lifecycle !== 'active' || signal.independentRisks.length || signal.planReviewBlockers.length || signal.riskBucket !== 'ordinary-trend')) throw TypeError('修复研究信号准入越权');
  if (signal.lifecycle === 'active' && signal.validUntil !== null && signal.evaluatedAt >= signal.validUntil) throw TypeError('到期信号不能声明为活动状态');
  if (digest(identityOf(signal)) !== signal.evidenceFingerprint ||
    'repair-' + digest({ code: signal.code, version: VERSION, evidenceFingerprint: signal.evidenceFingerprint }).slice(0, 28) !== signal.signalId) throw Error('修复研究信号不可变证据校验失败');
  return true;
}

function emptyRepairState() { return freeze({ schemaVersion: 1, revision: 0, updatedAt: null, byCode: {}, events: [] }); }
function checkedState(state, asOf) {
  if (!validClock(asOf)) throw TypeError('状态处理时点无效');
  if (!state || state.schemaVersion !== 1 || !Number.isSafeInteger(state.revision) || state.revision < 0 ||
    !state.byCode || typeof state.byCode !== 'object' || Array.isArray(state.byCode) || !Array.isArray(state.events) ||
    state.updatedAt !== null && !validClock(state.updatedAt)) throw TypeError('修复研究状态无效');
  if (state.updatedAt !== null && asOf < state.updatedAt) throw Error('拒绝研究状态时钟倒退');
  for (const [code, signal] of Object.entries(state.byCode)) {
    validateRepairSignal(signal);
    if (signal.code !== code) throw Error('修复研究状态证券身份冲突');
  }
}
function eventFor(signal, prior, kind, at, reason) {
  const event = { code: signal.code, signalId: signal.signalId, previousSignalId: prior?.signalId ?? null,
    kind, at, fromState: prior?.state ?? null, toState: signal.state, reason, signal: copy(signal) };
  return { ...event, eventId: 'repair-event-' + digest({ code: signal.code, signalId: signal.signalId, previousSignalId: event.previousSignalId, kind }).slice(0, 28) };
}
function resultWith(state, byCode, events, asOf, reason) {
  if (!events.length) return { state, events: [], changed: false, reason };
  // A real outage/recovery cycle can revisit exactly the same pair of
  // evidence IDs. Preserve the first occurrence's legacy identity, but do
  // not let a later occurrence inherit the first notification's receipt.
  const seen = new Set(state.events.map(event => event.eventId));
  const distinct = events.map((event, index) => {
    if (seen.has(event.eventId)) {
      const baseEventId = event.eventId;
      let occurrence = state.revision + index + 1;
      let eventId;
      do {
        eventId = 'repair-event-' + digest({baseEventId, occurrence: occurrence++, at: event.at}).slice(0, 28);
      } while (seen.has(eventId));
      event = {...event, eventId};
    }
    seen.add(event.eventId);
    return event;
  });
  return { state: freeze({ schemaVersion: 1, revision: state.revision + distinct.length, updatedAt: asOf, byCode,
    events: [...state.events, ...distinct] }), events: freeze(distinct), changed: true, reason };
}
function expireInto(byCode, events, asOf) {
  for (const [code, prior] of Object.entries(byCode)) {
    if (prior.lifecycle !== 'active' || prior.validUntil === null || asOf < prior.validUntil) continue;
    const signal = { ...copy(prior), lifecycle: 'expired', eligibleForPlanReview: false };
    byCode[code] = freeze(signal);
    events.push(eventFor(signal, prior, 'expired', asOf, '原始数据锚定的72小时有效期已到；原信号保留，关联计划需要暂停或重核'));
  }
}
function expireRepairSignals(state = emptyRepairState(), { asOf } = {}) {
  checkedState(state, asOf);
  const byCode = { ...state.byCode }, events = [];
  expireInto(byCode, events, asOf);
  return resultWith(state, byCode, events, asOf, events.length ? 'expired' : 'unchanged');
}

// The caller validates the whole batch before changing this private accumulator.
// No existing signal is re-hashed while another member of the batch is applied.
function applyRepairSignal(byCode, signal, asOf, didExpire) {
  const prior = byCode[signal.code] ?? null;
  if (prior && prior.dataAt !== null && signal.dataAt !== null && signal.dataAt < prior.dataAt) {
    return { event: null, reason: 'older-observation-rejected' };
  }
  // A delayed worker must not replace a more recent evaluation, even when
  // the recent observation had no usable bar (and thus no dataAt).
  if (prior && signal.evaluatedAt < prior.evaluatedAt) {
    return {event: null, reason: 'older-evaluation-rejected'};
  }
  if (prior?.signalId === signal.signalId) {
    if (prior.evidenceFingerprint !== signal.evidenceFingerprint || prior.state !== signal.state || prior.validUntil !== signal.validUntil) throw Error('同信号ID的不可变证据发生冲突');
    return { event: null, reason: didExpire ? 'expired' : 'duplicate' };
  }
  // A re-read of the same original evidence cannot resurrect an invalidated or
  // expired decision merely because its receiver clock is newer.
  if (prior && prior.lifecycle !== 'active' && signal.dataAt !== null && signal.dataAt <= prior.dataAt && signal.state !== 'weakening') {
    return { event: null, reason: 'terminal-observation-not-renewed' };
  }
  const next = copy(signal);
  next.supersedesSignalId = prior?.signalId ?? signal.supersedesSignalId;
  if (next.validUntil !== null && asOf >= next.validUntil) { next.lifecycle = 'expired'; next.eligibleForPlanReview = false; }
  const unchangedStage = prior && prior.state === next.state && prior.lifecycle === next.lifecycle;
  const lostPlanReview = unchangedStage && prior.eligibleForPlanReview === true && next.eligibleForPlanReview === false;
  const kind = lostPlanReview ? 'plan_review_blocked' : unchangedStage ? 'evidence_changed' : next.lifecycle === 'expired' ? 'expired' : next.state === 'weakening' ? 'weakened' :
    prior && ['repair_candidate', 'repair_confirmed'].includes(prior.state) && ['observing', 'insufficient_evidence'].includes(next.state) ? 'withdrawn' :
    next.state === 'repair_confirmed' ? 'confirmed' : next.state === 'repair_candidate' ? 'candidate' : prior ? 'evidence_changed' : 'observed';
  if (kind === 'withdrawn') { next.lifecycle = 'invalidated'; next.eligibleForPlanReview = false; }
  const event = eventFor(next, prior, kind, asOf,
    kind === 'withdrawn' ? '支持原判断的关键证据不足或不再成立，撤回原判断并保留完整历史' :
      kind === 'plan_review_blocked' ? next.independentRisks.length ? '原独立风险优先，参与计划依据暂停；形态确认不能解除已有风险' :
        '参与计划依据暂停：' + next.planReviewBlockers.join('；') : next.stateLabel);
  byCode[next.code] = freeze(next);
  return { event, reason: kind };
}

function reduceRepairSignals(state = emptyRepairState(), { signals, asOf } = {}) {
  checkedState(state, asOf);
  if (!Array.isArray(signals) || signals.length > MAX_REPAIR_BATCH_SIGNALS) throw TypeError('修复研究批量信号须为最多128条的数组');
  const codes = new Set(), ids = new Set();
  for (const signal of signals) {
    validateRepairSignal(signal);
    if (signal.evaluatedAt > asOf) throw Error('尚未发生的研究判断不能写入状态');
    if (codes.has(signal.code) || ids.has(signal.signalId)) throw Error('同一批次不能包含重复证券或信号ID');
    codes.add(signal.code); ids.add(signal.signalId);
  }
  const byCode = { ...state.byCode }, events = [], outcomes = [];
  expireInto(byCode, events, asOf);
  const didExpire = events.length > 0;
  for (const signal of signals) {
    const applied = applyRepairSignal(byCode, signal, asOf, didExpire && outcomes.length === 0);
    if (applied.event) events.push(applied.event);
    outcomes.push({ code: signal.code, signalId: signal.signalId, changed: !!applied.event, reason: applied.reason });
  }
  const reason = signals.length === 1 ? outcomes[0].reason : signals.length === 0 ? didExpire ? 'expired' : 'unchanged' : events.length ? 'batch-applied' : 'batch-unchanged';
  return { ...resultWith(state, byCode, events, asOf, reason), outcomes: freeze(outcomes) };
}

function reduceRepairSignal(state = emptyRepairState(), { signal, asOf } = {}) {
  const { outcomes, ...result } = reduceRepairSignals(state, { signals: [signal], asOf });
  return result;
}

module.exports = { VERSION, MIN_BARS, MAX_FEATURE_BARS, MAX_REPAIR_BATCH_SIGNALS, SIGNAL_TTL_MS, catalog, repairRuleManifest,
  evaluateRepairPattern, validateRepairSignal, verifyRepairHistory, emptyRepairState, reduceRepairSignal, reduceRepairSignals, expireRepairSignals };
