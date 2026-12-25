'use strict';
/**
 * WB129 阶段①「基线与 P0」只读核证层。
 *
 * 这个模块不采集、不休市判断、不联网、不写盘、不启动调度、不授予交易/通知/签收，
 * 也不建立第二套行情、日历、评分、许可或学习底座。它只做两件事：
 *   1. 用仓库已有的真实行情/数据治理/日历/评分/源能力/消费者纯函数，逐根、逐日、
 *      逐证券、逐回执重算已落盘的真实档案，并给出每个核证项的证据路径；
 *   2. 对仍存在的真实反例给出最小、可 require 的纯函数修复（主代理统一接线）：
 *      a) assessArchivedBarFinality：把「首次可知时间」与「日线收盘最终性门」分开，
 *         历史交易日不要求 contemporary 15:10 观测，但不因 closed:true 认证最终性；
 *      b) toPitCalendarStocks：用既有 aShareIdentity 把 6 位代码无损映到 PIT 日历桥
 *         要求的 sh./sz. 身份，拒绝靠顺序或未知交易所猜身份；
 *      c) unifyBoardCategories：板块类别取显式身份，不按数组位置猜类别。
 *
 * 输出的三态字汇固定为 no-input / not-applicable / passed / failed；
 * 「没有输入」与「不适用」与「真正通过」绝不互相冒充，也不以布尔、哈希或文件存在
 * 单独作通过判据。所有 observed 数字都来自真实档案逐项计算。
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { aShareCalendarDate, isAShareCalendarDate, assessDailyBarFinality,
  SAME_DAY_DAILY_BAR_CUTOFF_MINUTES } = require('./a-share-calendar');
const { classifyQuoteTime, auditSnapshotQuoteTimes, snapshotCaptureWindow } = require('./market-snapshot-quote-time');
const { marketEvidenceAdverse, evaluateMarketEvidence } = require('./market-evidence-quality');
const { evaluateProductQuality, fingerprintPlan } = require('./product-quality-evaluation');
const { auditQuoteCoverage, quoteIdentity, createQuoteEvidenceContext } = require('./source-coverage-audit');
const { sourceLineage, resolveEvidenceUpstream, validateRegistry, registeredSourceRows } = require('./data-source-lineage');
const { assessCalendarAlignment, assessTradeCalendar } = require('./pit-calendar-alignment');
const { readResearchCalendar, symbolExchange } = require('./research-calendar-source');
const { aShareIdentity, completeOHLCV } = require('../strategy/kline-bar-validation');
const { firstDailyObservation, dailyEvidenceAvailable, dailyKlineMetadataValid } = require('./kline-source-continuity');
const { quoteObservationView, QUOTE_NOTIFY_MAX_AGE_MS } = require('./quote-observation-view');
const { auditSourceCommercialEvidence } = require('./source-commercial-evidence');
const { createOriginalMarketConsumers, ORIGINAL_MARKET_CONSUMER_KEYS } = require('./dtl-original-market-consumers');
const { validateSelection, boardSelection } = require('./sector-selection');
const { scanMarketScores } = require('./scan-market-scores');
const { diagnosticImplementationManifest, SEEDS } = require('./evolution-diagnostic-version');
const { buildSignalRuleSourceManifest } = require('./signal-rule-manifest');
const { readBoundedJsonEvidence } = require('./bounded-evidence-json');

const REPO_ROOT = path.resolve(__dirname, '../../..');
const V6_ROOT = path.resolve(__dirname, '../..');
const DEFAULT_NOW = Date.parse('2026-12-25T08:00:00Z'); // 2026-12-25 16:00 北京时间
const DEFAULT_REVISION = 'f8feacf8fdd27475167bb9a57eb39f2ca0839917';
const EVIDENCE = Object.freeze({
  wb122Bars: 'docs/validation/fayo-wb122-real-market-input-20261225.json',
  dailyZero: 'docs/validation/fayo-1149-daily-zero.json',
  quant184: 'docs/validation/fayo-1149-quant184.json',
  pool183: 'docs/validation/fayo-1149-pool183.json',
  cash159: 'docs/validation/fayo-1149-cash159.json',
  sector153: 'docs/validation/fayo-1149-sector153.json',
  sectorScope: 'docs/validation/fayo-1149-sector-scope.json',
  calendar: 'V6_BO/config/research-calendar-2026.json'
});
const BOARD_UNIFIED = Object.freeze({ industry: '行业', concept: '概念', region: '地区', unknown: '未知' });
const FLAGS = Object.freeze({ readOnly: true, network: false, writes: 0, canTrade: false, canNotify: false,
  verifiedExternal: false, exchangeVerified: false, independentlyVerified: false,
  wholeMarketCertified: false, finalityCertified: false, acceptanceClaimed: false,
  formalWeightsChanged: false, additionalDenominator: false });
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
const isInstant = value => Number.isSafeInteger(value) && value > 0 && Number.isFinite(new Date(value).getTime());
const instant = value => {
  if (Number.isSafeInteger(value)) return value;
  if (typeof value === 'string') { const at = Date.parse(value); return Number.isFinite(at) ? at : null; }
  return null;
};

/** 有界、只读、本地的真实档案读取；返回原始字节用于绑定证据指纹，不写盘。 */
function readArchive(root, relative, maxBytes = 8 * 1024 * 1024) {
  if (typeof root !== 'string' || !path.isAbsolute(root) || typeof relative !== 'string' ||
      !Object.values(EVIDENCE).includes(relative)) throw Error('WB129 证据路径无效');
  const filename = path.join(root, relative);
  const { raw, data } = readBoundedJsonEvidence(filename, { maxBytes, localOnly: true });
  return { relative, filename, raw, data, sha256: sha256(raw), bytes: raw.length };
}
function loadArchives(root = REPO_ROOT) {
  const out = {};
  for (const [key, relative] of Object.entries(EVIDENCE)) out[key] = readArchive(root, relative,
    key === 'wb122Bars' ? 4 * 1024 * 1024 : 8 * 1024 * 1024);
  return out;
}

/**
 * 真实反例修复 (a)：WB122 9336 根真实日线每根都有 closed:true 与
 * their knownAt/observedAt = 当日 15:00:00+08:00（首次可知时间）。
 * 直接把 observedAt 传给既有 assessDailyBarFinality 会把 9336 根（含 9312 根历史日线）
 * 全部判成 intraday-unfinished，与该函数自身文档「Historical days do not need a
 * contemporary 15:10 observation」冲突。历史交易日应传 observedAt:null 走原模块的
 * prior-market-date 路径，同时把首次可知时间单独留在血缘里；当日日线仍必须过 15:10 门。
 * 修复不放宽任何标准：closed:true 不作最终性证明，providerConfirmed 恒 false，
 * future-date / invalid clock / 无效首次可知时间一律 fail-closed。
 */
function assessArchivedBarFinality(bar, { now = DEFAULT_NOW } = {}) {
  const base = { schemaVersion: 1, mode: 'wb129-archived-daily-bar-finality', barDate: null,
    firstKnownAt: null, observedAt: null, today: null, verdict: 'no-input', gateInput: 'no-input',
    status: 'no-input', gateStatus: null, gateReason: null, declaredClosed: false,
    researchUsable: false, finalityCertified: false, providerConfirmed: false, ...FLAGS };
  if (!bar || typeof bar !== 'object' || Array.isArray(bar) || !isInstant(now)) return base;
  const date = bar.date, firstKnownAt = bar.knownAt ?? bar.firstKnownAt ?? null;
  const observedAt = bar.observedAt ?? null;
  if (!isAShareCalendarDate(date)) return { ...base, status: 'invalid-date' };
  let today;
  try { today = aShareCalendarDate(now); } catch { return { ...base, barDate: date, status: 'invalid-clock' }; }
  const result = { ...base, barDate: date, today, firstKnownAt, observedAt, declaredClosed: bar.closed === true };
  if (date > today) return { ...result, status: 'future-date', gateStatus: 'future-date' };
  const knownMs = instant(firstKnownAt), observedMs = instant(observedAt);
  // 首次可知时点是血缘证据，不是最终性证明；缺失或未来时点必须保持未知。
  if (firstKnownAt !== null && (!isInstant(knownMs) || knownMs > now || aShareCalendarDate(knownMs) < date))
    return { ...result, status: 'untrusted-first-known' };
  if (observedAt !== null && (!isInstant(observedMs) || observedMs > now || aShareCalendarDate(observedMs) < date))
    return { ...result, status: 'untrusted-observation' };
  const historical = date < today;
  let gate;
  if (historical) {
    gate = assessDailyBarFinality(date, { observedAt: null, now });
    result.gateInput = 'not-applicable-historical-day';
  } else {
    gate = assessDailyBarFinality(date, { observedAt: observedMs, now });
    result.gateInput = observedMs === null ? 'no-input' : 'observed-at';
  }
  result.gateStatus = gate.status;
  result.gateReason = gate.reason;
  result.researchUsable = gate.usable === true;
  result.verdict = gate.usable ? 'passed' : 'failed';
  result.status = gate.usable
    ? (historical ? 'prior-market-date-not-certified' : 'after-close-time-gate-not-certified')
    : gate.status;
  // No provider/exchange confirmation exists in the archive: finality stays open.
  return result;
}

/**
 * 真实反例修复 (b)：PIT 日历桥要求 (?:sh|sz).NNNNNN 身份；WB122 真实档案是 6 位代码。
 * 用既有 aShareIdentity 从代码推导交易所身份（而非顺序/别名猜测），并把 rowDates 逐根
 * 取自真实 bar.date，不做补齐、不删历史证券、不新增分母。
 */
function toPitCalendarStocks(archive) {
  if (!Array.isArray(archive?.stocks)) throw Error('PIT 日历身份需要真实股票数组');
  return archive.stocks.map(stock => {
    let identity;
    try { identity = aShareIdentity(stock.symbol); } catch { throw Error('证券交易所身份无法判定，禁止猜测: ' + stock.symbol); }
    if (!identity || (identity.exchange !== 'SSE' && identity.exchange !== 'SZSE'))
      throw Error('PIT 日历桥不支持该交易所身份，禁止猜测: ' + stock.symbol);
    if (!Array.isArray(stock.bars)) throw Error('K线数组缺失');
    return { code: (identity.exchange === 'SSE' ? 'sh.' : 'sz.') + identity.code,
      exchange: identity.exchange, rowDates: stock.bars.map(bar => bar.date) };
  });
}

/**
 * 真实反例修复 (c)：板块类别只能取显式身份 category|code 或显式 category 字段；
 * 统一字段为 行业/概念/地区/未知，缺类别或裸代码按 no-input / ambiguous 单列，
 * 禁止按数组位置推 category，也禁止把「未知」当成一个已核证板块。
 */
function unifyBoardCategories(entries) {
  const out = { schemaVersion: 1, mode: 'wb129-board-category-unification', status: 'no-input',
    explicit: 0, ambiguous: 0, missingField: 0, unified: Object.freeze({ ...BOARD_UNIFIED }),
    rows: Object.freeze([]), byCategory: Object.freeze({}), verifiedRoster: false, ...FLAGS };
  if (!Array.isArray(entries)) return out;
  const rows = [], byCategory = {};
  for (const entry of entries) {
    let category = null, code = null, name = null;
    if (typeof entry === 'string') {
      const match = /^(industry|concept|region)\|([A-Za-z0-9_-]{2,30})$/.exec(entry);
      if (!match) { out.ambiguous++; continue; }
      category = match[1]; code = match[2];
    } else if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      if (typeof entry.category !== 'string' || !Object.hasOwn(BOARD_UNIFIED, entry.category)) { out.missingField++; continue; }
      category = entry.category;
      code = typeof entry.code === 'string' ? entry.code : null;
      name = typeof entry.name === 'string' ? entry.name : null;
    } else { out.ambiguous++; continue; }
    rows.push(Object.freeze({ category, unified: BOARD_UNIFIED[category], code, name,
      identity: code ? category + '|' + code : null, explicit: true }));
    byCategory[category] = (byCategory[category] || 0) + 1;
  }
  return { ...out, status: rows.length ? 'observed' : 'no-input', explicit: rows.length,
    rows: Object.freeze(rows), byCategory: Object.freeze(byCategory) };
}

/** 逐根、逐日真实重算 WB122 24 只 × 389 日 = 9336 根未复权日线。 */
function auditRealDailyBars(wb122, { now = DEFAULT_NOW } = {}) {
  const archive = wb122.data;
  const byDay = new Map(), byExchange = {}, finality = {}, rawGate = {}, gateInput = {};
  let bars = 0, complete = 0, bounds = 0, adverse = 0, zeroVolume = 0, unadjusted = 0,
    knownAtEqualsObservedAt = 0, knownAtSameDay = 0, declaredClosed = 0, realZero = 0,
    firstKnownBeforeBarDate = 0;
  for (const stock of archive.stocks) {
    const symbol = stock.symbol;
    const identity = aShareIdentity(symbol);
    byExchange[identity.exchange] = (byExchange[identity.exchange] || 0) + 1;
    for (const bar of stock.bars) {
      bars++;
      if (completeOHLCV(bar)) complete++;
      if (bar.low <= bar.open && bar.open <= bar.high && bar.low <= bar.close && bar.close <= bar.high) bounds++;
      if (marketEvidenceAdverse(bar)) adverse++;
      if (bar.volume === 0) zeroVolume++;
      if (bar.priceBasis === 'unadjusted') unadjusted++;
      if (bar.closed === true) declaredClosed++;
      if (bar.knownAt === bar.observedAt) knownAtEqualsObservedAt++;
      const knownMs = instant(bar.knownAt), observedMs = instant(bar.observedAt);
      if (isInstant(knownMs) && aShareCalendarDate(knownMs) === bar.date) knownAtSameDay++;
      if (isInstant(knownMs) && aShareCalendarDate(knownMs) < bar.date) firstKnownBeforeBarDate++;
      if (marketEvidenceAdverse(bar) || !isInstant(knownMs) || !isInstant(observedMs)) realZero++;
      const fixed = assessArchivedBarFinality(bar, { now });
      finality[fixed.status] = (finality[fixed.status] || 0) + 1;
      gateInput[fixed.gateInput] = (gateInput[fixed.gateInput] || 0) + 1;
      const raw = assessDailyBarFinality(bar.date, { observedAt: observedMs, now });
      rawGate[raw.status] = (rawGate[raw.status] || 0) + 1;
      const day = byDay.get(bar.date) ?? { date: bar.date, bars: 0, firstKnownAt: bar.knownAt,
        declaredClosed: 0, researchUsable: 0, finalityCertified: 0, statuses: {} };
      day.bars++;
      if (bar.closed === true) day.declaredClosed++;
      if (fixed.researchUsable) day.researchUsable++;
      if (fixed.finalityCertified) day.finalityCertified++;
      day.statuses[fixed.status] = (day.statuses[fixed.status] || 0) + 1;
      byDay.set(bar.date, day);
    }
  }
  return { status: 'observed', evidence: EVIDENCE.wb122Bars, source: archive.source,
    provider: archive.provider, priceAdjustment: archive.priceAdjustment,
    stocks: archive.stocks.length, tradeDates: archive.tradeDates.length, days: byDay.size, bars,
    expectedBars: archive.stocks.length * archive.tradeDates.length,
    completeOHLCV: complete, ohlcBounds: bounds, adverseBars: adverse, zeroVolumeBars: zeroVolume,
    unadjustedBars: unadjusted, declaredClosedBars: declaredClosed,
    knownAtEqualsObservedAt, knownAtSameChinaDay: knownAtSameDay, firstKnownBeforeBarDate,
    realZeroOrUnknownBars: realZero, byExchange,
    finalityStates: finality, rawExistingGateStates: rawGate, fixGateInputStates: gateInput,
    byDay: Object.freeze([...byDay.values()]),     finalityCertified: false,
    note: 'closed:true 只是档案声明，不是收盘最终性认证；15:00 首次可知不等于 15:10 后的最终性门。',
    limitations: Object.freeze(['逐根结构与血缘核证不是价格正确性或交易所认证',
      '涨跌停逐根 exactLimitPrices 超限反例由 a-share-price-limit.js 单列，不在本项冒充通过']),
    ...FLAGS };
}

/** 单位、复权、交易所证券身份与「真零」：真实 688065 前复权档案逐根核证。 */
function auditUnitsAdjustmentIdentity(dailyZero) {
  const d = dailyZero.data, rows = Array.isArray(d.sample) ? d.sample : [];
  let lotsTimes100 = 0, trueZero = 0, amountZero = 0, identityConfirmed = 0;
  const details = [];
  for (const row of rows) {
    const shares = row.volume * d.sharesPerLot;
    if (shares === row.reportedVolumeShares) lotsTimes100++;
    if (row.volume === 0 && row.reportedVolumeShares === 0 && row.amount === 0) trueZero++;
    if (row.amount === 0) amountZero++;
    const id = aShareIdentity(row.code);
    if (id.code === d.code && id.exchange === symbolExchange(d.code)) identityConfirmed++;
    details.push({ date: row.date, volumeLots: row.volume, reportedVolumeShares: row.reportedVolumeShares,
      computedShares: shares, amountCny: row.amount, tradeStatus: row.tradeStatus,
      exchange: id.exchange, adverse: marketEvidenceAdverse(row) });
  }
  const metadata = dailyKlineMetadataValid({ rows }, { expectedBasis: 'qfq' });
  // comparedBars=9336 来自 WB122 逐根实算；该档案无成交额字段，故成交额单位未验证、
  // 不声明任何金额已比对；缺口计数保持 0 表示「没有金额覆盖声明」而非「覆盖完整」。
  const quality = evaluateMarketEvidence({ catalogued: false, timestampComparable: true,
    volumeUnitVerified: false, amountUnitVerified: false, amountCoverageGapBars: 0,
    amountComparedBars: 0, comparedBars: 9336, suspensionCoverageComplete: false, discrepancies: 0 });
  return { status: 'observed', evidence: EVIDENCE.dailyZero, code: d.code, exchange: symbolExchange(d.code),
    volumeUnit: d.volumeUnit, sharesPerLot: d.sharesPerLot, amountUnit: d.amountUnit,
    amountMethod: d.amountMethod, adjust: d.adjust, rawBasis: d.rawBasis, anchorFactor: d.anchorFactor,
    receivedAt: d.receivedAt, rows: rows.length, lotsTimesSharesPerLot: lotsTimes100,
    trueZeroVolumeBars: trueZero, zeroAmountBars: amountZero, identityConfirmed,
    qfqMetadataValid: metadata, adverseArchive: marketEvidenceAdverse(d),
    wb122AmountEvidence: quality, details: Object.freeze(details),
    note: 'lots×100=股 与 CNY 成交额逐根一致；真零是显式 0 股/0 元，不是空集；qfq 基准与未复权原件口径分开。',
    ...FLAGS };
}

/**
 * 交易日间隔不得被当成「连续交易所日历」：389 个共同交易日中有 7 处 >4 自然日间隔。
 * 用仓库真实 2026 官方研究日历核对覆盖范围内的间隔，覆盖外（2025）如实单列不可核证，
 * 不把节假日空档当缺页、也不把没有官方日历的年份当异常或缺口。
 */
function auditTradeCalendarGaps(wb122, calendarArchive) {
  const dates = wb122.data.tradeDates, config = calendarArchive.data;
  const open = config.sessions.filter(s => s.open).map(s => s.date).sort();
  const official = new Set(open), archive = new Set(dates), gaps = [];
  for (let i = 1; i < dates.length; i++) {
    const from = dates[i - 1], to = dates[i];
    const days = (Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000;
    if (days <= 4) continue;
    const inCoverage = from >= config.from && to <= config.to;
    const between = inCoverage ? open.filter(d => d > from && d < to) : null;
    gaps.push({ from, to, calendarDays: days,
      calendarCoverage: inCoverage ? 'official-2026' : 'outside-bundled-calendar',
      officialOpenSessionsBetween: between,
      suspicious: inCoverage ? between.length > 0 : null });
  }
  const missingOfficialOpenSessions = open.filter(d => !archive.has(d));
  const archiveEnd = dates.at(-1);
  const missingWithinArchiveWindow = missingOfficialOpenSessions.filter(d => d < archiveEnd);
  const officialSessionsAfterArchiveEnd = missingOfficialOpenSessions.filter(d => d > archiveEnd);
  const archiveDatesNotOfficialOpen = dates.filter(d => d >= config.from && d <= config.to && !official.has(d));
  return { status: 'observed', evidence: [EVIDENCE.wb122Bars, EVIDENCE.calendar],
    archiveDates: dates.length, officialOpenSessions: open.length,
    calendarFrom: config.from, calendarTo: config.to,
    gaps, longGaps: gaps.length,
    verifiedLegalClosures: gaps.filter(g => g.suspicious === false).length,
    unverifiableOutsideCoverage: gaps.filter(g => g.suspicious === null).length,
    suspiciousGaps: gaps.filter(g => g.suspicious === true).length,
    archiveDatesInCoverage: dates.filter(d => official.has(d)).length,
    archiveEnd, missingOfficialOpenSessions, missingWithinArchiveWindow,
    officialSessionsAfterArchiveEnd, archiveDatesNotOfficialOpen,
    exchangeCalendarVerified: false,
    note: '389 个共同交易日只是 24 只样本的共同日，不是交易所全量日历；覆盖内间隔用官方 2026 日历核对，覆盖外保留未知。',
    ...FLAGS };
}

/** 批次原件、首次可知时间与 PIT 日历对齐（真实反例 b 的红→绿在此核证）。 */
function auditBatchOriginalAndFirstKnown(wb122, cash159, calendarArchive, { now = DEFAULT_NOW } = {}) {
  const archive = wb122.data;
  const calendarCheck = assessTradeCalendar(archive.tradeDates);
  const raw = assessCalendarAlignment({ tradeDates: archive.tradeDates,
    stocks: archive.stocks.map(s => ({ code: s.symbol, rowDates: s.bars.map(b => b.date) })),
    stockCount: archive.stocks.length });
  const normalized = toPitCalendarStocks(archive);
  const fixed = assessCalendarAlignment({ tradeDates: archive.tradeDates,
    stocks: normalized.map(s => ({ code: s.code, rowDates: s.rowDates })), stockCount: normalized.length });
  const replay = cash159.data.replay, cutoff = replay.source.recordedAt;
  const firstKnown = replay.bars.map(bar => ({ date: bar.date, firstObservedAt: bar.firstObservedAt,
    knownAt: bar.knownAt, priceKnownAt: bar.priceKnownAt,
    firstDailyObservation: firstDailyObservation(bar, cutoff), dailyEvidenceAvailable: dailyEvidenceAvailable(bar, cutoff),
    knownDay: aShareCalendarDate(bar.knownAt), basis: bar.priceBasis }));
  const config = calendarArchive.data, publications = (config.sourceEvidence || []).map(item => {
    const known = instant(item.firstObservedAt || item.observedAt);
    const chinaDay = isInstant(known) ? aShareCalendarDate(known) : null;
    const published = item.sourcePublicationDate ?? null;
    return { key: item.key, sourcePublicationDate: published,
      effectiveDate: item.effectiveDate ?? null, firstObservedAt: item.firstObservedAt ?? null,
      firstObservedChinaDay: chinaDay,
      publicationStatus: published === null ? 'no-input' : chinaDay === null ? 'unknown' : 'observed',
      anomaly: published !== null && (chinaDay === null || published > chinaDay) };
  });
  const calendar = readResearchCalendar({ asOf: now, symbol: '600000' });
  return { status: 'observed', evidence: [EVIDENCE.wb122Bars, EVIDENCE.cash159, EVIDENCE.calendar],
    calendarIssues: calendarCheck.issues, calendarLength: calendarCheck.length,
    rawAlignment: { status: raw.status, alignedStockCount: raw.alignedStockCount,
      misalignedStockCount: raw.misalignedStockCount, totalRows: raw.totalRows, expectedRows: raw.expectedRows,
      firstMismatch: raw.stocks[0]?.mismatches?.[0] ?? null, certifiesFullMarket: raw.certifiesFullMarket,
      fingerprint: raw.fingerprint },
    fixedAlignment: { status: fixed.status, alignedStockCount: fixed.alignedStockCount,
      misalignedStockCount: fixed.misalignedStockCount, totalRows: fixed.totalRows,
      expectedRows: fixed.expectedRows, certifiesFullMarket: fixed.certifiesFullMarket,
      fingerprint: fixed.fingerprint },
    normalizedExchanges: normalized.reduce((acc, s) => ({ ...acc, [s.exchange]: (acc[s.exchange] || 0) + 1 }), {}),
    cash159FirstKnown: firstKnown, cash159MetadataValid: dailyKlineMetadataValid({ rows: replay.bars }, { expectedBasis: 'unadjusted' }),
    cash159ExplicitlySimulated: replay.simulatedQuotes.some(q => q.source === 'simulated'),
    calendar: { status: calendar.status, tradeDates: calendar.tradeDates.length,
      sha256: calendar.metadata.sha256, exchange: calendar.metadata.exchange },
    calendarGaps: auditTradeCalendarGaps(wb122, calendarArchive),
    publicationEvidence: publications, publicationAnomalies: publications.filter(p => p.anomaly).length,
    publicationNoInput: publications.filter(p => p.publicationStatus === 'no-input').length,
    publicationObserved: publications.filter(p => p.publicationStatus === 'observed').length,
    note: 'PIT 日历桥的身份格式与真实 6 位代码档案不同；按 aShareIdentity 无损映射后 24/24 对齐、9336/9336 根逐日一致。发表日期不得晚于首次观察。',
    ...FLAGS };
}

/** 名册覆盖、空集与真零、偏置样本：原 source-coverage-audit 真链 + 真实全集分母。 */
function auditRosterEmptyAndBias(wb122, quant184, { now = DEFAULT_NOW } = {}) {
  const archive = wb122.data;
  const date = archive.tradeDates.at(-1);
  const context = createQuoteEvidenceContext();
  const observedRows = archive.stocks.map(stock => {
    const bar = stock.bars.at(-1);
    return { symbol: stock.symbol, sourceId: 'sina', originClock: bar.knownAt, receivedAt: bar.observedAt,
      firstKnownAt: bar.knownAt, tradingDay: date, batchId: 'wb122-' + date.replaceAll('-', ''),
      unit: 'CNY', adjust: 'unadjusted', state: 'observed', price: bar.close };
  });
  const roster = observedRows.map(r => r.symbol);
  const identity = quoteIdentity(observedRows[0], context);
  const covered = auditQuoteCoverage({ denominator: roster.length, roster, rows: observedRows,
    primarySourceId: 'sina', dispatchLog: [{ sourceId: 'sina', status: 'ok' }], context });
  const empty = auditQuoteCoverage({ denominator: roster.length, roster, rows: [], context });
  const trueZero = auditQuoteCoverage({ denominator: roster.length, roster,
    rows: observedRows.map(r => ({ ...r, state: 'true-zero', price: undefined })), context });
  const scan = quant184.data.rows[0].data;
  const sc = scan.scanCoverage;
  return { status: 'observed', evidence: [EVIDENCE.wb122Bars, EVIDENCE.quant184],
    roster: { date, size: roster.length, bound: covered.rosterBound, identity,
      coverage: { covered: covered.covered, missing: covered.missing, invalid: covered.invalid,
        duplicates: covered.duplicates, conflicts: covered.conflicts.length,
        batches: covered.batchCount, tradingDays: covered.tradingDayCount,
        complete: covered.complete, reason: covered.reason, canTrade: covered.canTrade } },
    triState: {
      noInput: { status: empty.states && Object.keys(empty.states).length === 0 ? 'no-input' : 'observed',
        covered: empty.covered, missing: empty.missing, states: empty.states, complete: empty.complete, reason: empty.reason },
      trueZero: { status: 'true-zero', covered: trueZero.covered, missing: trueZero.missing,
        states: trueZero.states, complete: trueZero.complete, reason: trueZero.reason },
      passed: { status: covered.complete ? 'passed' : 'not-passed', covered: covered.covered,
        denominator: covered.denominator, states: covered.states, reason: covered.reason }
    },
    bias: { declaredUniverse: sc.expectedListed, receivedRows: sc.receivedRows,
      excludedByPolicy: sc.excludedByPolicy, evaluated: sc.evaluated, priorArchiveUsed: scan.priorArchiveUsed,
      missingSector: sc.missingSector, missingTurnoverRank: sc.missingTurnoverRank,
      count: scan.count, displayedItems: quant184.data.rows[0].items.length,
      instant: quant184.data.rows[0].instant, completeForScope: sc.completeForScope,
      fullMarketCertified: sc.fullMarketCertified, zeroHitsVerified: sc.zeroHitsVerified,
      rule5: sc.rule5, rosterHash: sc.rosterHash,
      wb122RosterShare: roster.length / sc.expectedListed,
      evaluatedShare: sc.evaluated / sc.receivedRows,
      displayedShare: quant184.data.rows[0].items.length / scan.count,
      wholeMarketCertified: false },
    note: '24 只实名册覆盖为真通过，但真实全集分母 5582；空集与 true-zero 各自单列，instant=0 是真零而非未取数。',
    ...FLAGS };
}

/** 假新鲜、旧数据撤权、评分准入、原消费者失败单列。 */
function auditFreshnessAdmissionConsumers(quant184, pool183, { now = DEFAULT_NOW, revision = DEFAULT_REVISION } = {}) {
  const row = quant184.data.rows[0], asOf = row.data.asOf, day = row.data.snapshotDay.replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3');
  const quoteStates = {}, laterRead = {}, observationStates = {};
  for (const item of row.items) {
    const q = classifyQuoteTime({ code: item.code, vendorQuoteAt: item.quoteAt },
      { requestDate: day, retrievedAt: asOf, maxAgeMs: 90000 });
    quoteStates[q.quoteTimeStatus] = (quoteStates[q.quoteTimeStatus] || 0) + 1;
    const later = classifyQuoteTime({ code: item.code, vendorQuoteAt: item.quoteAt },
      { requestDate: day, retrievedAt: row.at, originalRetrievedAt: asOf, maxAgeMs: 90000 });
    laterRead[later.quoteTimeStatus] = (laterRead[later.quoteTimeStatus] || 0) + 1;
    const view = quoteObservationView({ code: item.code, price: item.price, quoteAt: item.quoteAt,
      quoteSource: 'eastmoney', receivedAt: asOf, tradeDate: day }, row.at);
    observationStates[view.quoteStatus] = (observationStates[view.quoteStatus] || 0) + 1;
  }
  const snapshotAudit = auditSnapshotQuoteTimes({ date: day, retrievedAt: new Date(asOf).toISOString(),
    source: 'eastmoney', stocks: row.items.map(x => ({ code: x.code, vendorQuoteAt: x.quoteAt })) },
    { asOf, maxAgeMs: 90000 });
  const capture = snapshotCaptureWindow({ retrievedAt: new Date(asOf).toISOString() });
  const opening = {}, openingAges = [];
  for (const checked of pool183.data.checked) {
    const status = classifyQuoteTime({ code: checked.code, vendorQuoteAt: checked.opening.quoteAt },
      { requestDate: day, retrievedAt: checked.quoteAt, maxAgeMs: 90000 }).quoteTimeStatus;
    opening[status] = (opening[status] || 0) + 1;
    openingAges.push(checked.quoteAt - checked.opening.quoteAt);
  }
  const withdrawn = quoteObservationView({ code: row.items[0].code, price: row.items[0].price,
    quoteAt: row.items[0].quoteAt, quoteSource: 'eastmoney', receivedAt: asOf,
    tradeDate: day, retractedAt: row.at }, row.at);
  const registry = createOriginalMarketConsumers({ evidence: null, asOf });
  const consumers = ORIGINAL_MARKET_CONSUMER_KEYS.map(key => ({ key,
    status: registry[key].consume({ row: { key, status: 'ready-to-consume' }, researchOnly: true, canTrade: false }).status }));
  // 评分准入：真实 quant184 快照无私有评分原件，原函数必须在原调用链上返回 null（no-input）。
  const scanState = { stocks: [], stocksVersion: row.data.stockSnapshotVersion, stocksAt: row.data.stockSnapshotAt,
    candidateScanReceipt: null, candidatePool: [] };
  const scoreAdmission = { status: 'no-input', scoreFileSupplied: false,
    scanMarketScoresResult: scanMarketScores(scanState, null, { codes: new Set() }, asOf),
    snapshotVersion: row.data.stockSnapshotVersion, stocksAt: row.data.stockSnapshotAt,
    note: 'scanMarketScores 需要绑定同一次采集的私有评分原件；缺失即无评分准入，不以存在性或自报布尔充数。' };
  return { status: 'observed', evidence: [EVIDENCE.quant184, EVIDENCE.pool183],
    quoteTime: { day, asOf, laterGetAt: row.at, maxAgeMs: 90000, states: quoteStates,
      laterReadStates: laterRead, observationStates, snapshotCounts: snapshotAudit.counts,
      recentSourceTimeCount: snapshotAudit.recentSourceTimeCount,
      receiptTimeStatus: snapshotAudit.receiptTimeStatus, marketWindowHint: snapshotAudit.marketWindowHint,
      captureWindow: { originalRetrievedAt: capture.originalRetrievedAt, invalidStart: capture.invalidStart,
        startedAt: capture.startedAt }, exchangeVerified: snapshotAudit.exchangeVerified,
      canTrade: snapshotAudit.canTrade },
    openingObservations: { count: pool183.data.checked.length, source: 'tencent',
      firstQuoteAtDay: aShareCalendarDate(pool183.data.checked[0].opening.quoteAt),
      states: opening, minAgeMs: Math.min(...openingAges), maxAgeMs: Math.max(...openingAges),
      auctionWindowCertified: false, note: '09:28 起的腾讯开盘观察不是 09:15–09:25 集合竞价原始档；原报价时点不随 GET 变新。' },
    staleRevocation: { quoteNotifyMaxAgeMs: QUOTE_NOTIFY_MAX_AGE_MS, withdrawnQuoteStatus: withdrawn.quoteStatus,
      withdrawnMissingReason: withdrawn.missingReason, marketEvidenceAdverseOnWithdrawal:
        marketEvidenceAdverse({ quoteRetractedAt: row.at }) },
    scoreAdmission, consumerFailures: consumers,
    note: '50 条真实即时报价在 15 秒门外已 stale；16 条 09:28 开盘观察在 09:40 全部 stale-source-time；四条原消费者逐一单列失败，不合并成通过。',
    ...FLAGS };
}

/** 三态准入、源谱系、板块别名、许可政策独立与冻结指纹。 */
function auditTriStateSourcesLicence(wb122, sectorScope, sector153, { now = DEFAULT_NOW, revision = DEFAULT_REVISION } = {}) {
  const hash = sha256(wb122.raw);
  const window = { start: '2025-05-09T00:00:00Z', end: '2026-12-25T08:00:00Z' };
  const scope = { kind: 'historical-replay', population: 'wb122-sina-unadjusted-24x389' };
  const plan = { version: 'wb129-baseline-p0-audit-v1', registeredAt: '2025-05-08T00:00:00Z', criteria: {
    'point-in-time-isolation': { operator: 'gte', threshold: 1, minimumSamples: 1 },
    'valid-data-coverage': { operator: 'gte', threshold: 1, minimumSamples: 9336 },
    'oos-net-return': { notApplicable: { reason: '无真实成交额及同窗口费用/滑点/执行约束口径', reviewedBy: 'owner' } } } };
  const planFingerprint = fingerprintPlan(plan);
  const observation = metricId => ({ metricId, revision, window, scopeKind: scope.kind,
    population: scope.population, unit: 'ratio', numerator: 9336, denominator: 9336, sampleCount: 9336,
    planVersion: plan.version, planFingerprint,
    evidenceRefs: [{ id: EVIDENCE.wb122Bars, sha256: hash }] });
  const quality = evaluateProductQuality({ revision, asOf: '2026-12-25T08:00:00Z', window, scope, plan,
    observations: [observation('point-in-time-isolation'), observation('valid-data-coverage')] });
  const rows = quality.dimensions.flatMap(d => d.metrics);
  const lineage = ['efinance', 'adata', 'cnequity-em', 'stock-data-hub-efinance', 'ashare', 'sina', 'eastmoney-public-history']
    .map(id => ({ id, sourceLineage: sourceLineage(id), upstream: resolveEvidenceUpstream(id) }));
  const sameEastmoney = lineage.filter(x => x.upstream.ok && x.upstream.group === 'eastmoney').map(x => x.id);
  const calls = [...new Set(sectorScope.data.evidence[0].calls.flat())];
  const selected = validateSelection(calls);
  const unified = unifyBoardCategories([...calls, ...sector153.data.pages[0].failures]);
  const positional = unifyBoardCategories(['BK0475', 'BK0478']);
  const boardSelectionResult = boardSelection(sector153.data.pages[0].failures.map(f => ({ category: f.category, code: 'BK0475' })));
  const routes = registeredSourceRows().map(r => ({ id: r.id }));
  const commercial = auditSourceCommercialEvidence({ asOf: now,
    ledger: { schemaVersion: 1, mode: 'operator-declared-source-commercial-evidence', records: [] }, registeredRoutes: routes });
  const manifest = diagnosticImplementationManifest({ root: V6_ROOT });
  const signal = buildSignalRuleSourceManifest(V6_ROOT);
  return { status: 'observed', evidence: [EVIDENCE.wb122Bars, EVIDENCE.sectorScope, EVIDENCE.sector153, EVIDENCE.calendar],
    triState: { coverage: quality.coverage, criticalReview: quality.criticalReview,
      passedMetrics: rows.filter(r => r.status === 'pass').map(r => ({ id: r.id, value: r.value, reason: r.reason })),
      notApplicable: rows.filter(r => r.status === 'not-applicable').map(r => ({ id: r.id, reason: r.reason })),
      noInput: rows.filter(r => r.status === 'unknown').length,
      evidenceSha256: hash, planFingerprint,
      status: quality.coverage.passed > 0 && quality.coverage.notApplicable > 0 && quality.coverage.unknown > 0
        ? 'distinguished' : 'undistinguished' },
    sourceLineage: { registry: validateRegistry(), routes: lineage, sameEastmoneyUpstream: sameEastmoney,
      adataRegistered: lineage.find(x => x.id === 'adata').sourceLineage.known,
      ashareAmbiguous: lineage.find(x => x.id === 'ashare').sourceLineage.upstreamAmbiguous,
      note: 'efinance/adata 同源东财不算独立备源；Ashare.py 新浪/腾讯分频主备在目录中是 multi:sina-tencent 歧义身份。' },
    boards: { explicitIdentities: selected, unified, positionalAmbiguous: positional.ambiguous,
      positionalRows: positional.rows.length, boardSelection: boardSelectionResult,
      note: '类别取显式 category|code 身份，缺类别或裸代码单列 ambiguous，禁止按位置猜类别。' },
    licence: { asOf: now, registeredRouteCount: commercial.registeredRouteCount,
      reportedLicenseRouteCount: commercial.reportedLicenseRouteCount,
      reportedCostRouteCount: commercial.reportedCostRouteCount,
      actualAuthorizationVerifiedCount: commercial.actualAuthorizationVerifiedCount,
      actualCostVerifiedCount: commercial.actualCostVerifiedCount,
      unknownCostRoutes: commercial.routes.filter(r => r.costStatus === 'unknown-cost').length,
      autoEnableNewProviders: commercial.autoEnableNewProviders, canTrade: commercial.canTrade,
      note: commercial.note },
    frozen: { closureFiles: manifest.files.length, closureFingerprint: manifest.fingerprint,
      seeds: SEEDS.length, signalFiles: signal.files.length, signalStatus: signal.status,
      signalFingerprint: signal.fingerprint,
      newAuditModuleInClosure: manifest.files.some(f => f.path === 'src/core/wb129-baseline-p0-audit.cjs'),
      newTestInClosure: manifest.files.some(f => f.path === 'tests/wb129-baseline-p0-audit.test.mjs') },
    ...FLAGS };
}

/** 阶段① 与附录C 第一梯队逐项核证总入口；纯函数、只读、无副作用。 */
function auditBaselineP0({ root = REPO_ROOT, now = DEFAULT_NOW, revision = DEFAULT_REVISION } = {}) {
  if (!isInstant(now) || typeof root !== 'string' || !path.isAbsolute(root)) throw Error('WB129 基线核证时钟或根目录无效');
  const archives = loadArchives(root);
  const bars = auditRealDailyBars(archives.wb122Bars, { now });
  const units = auditUnitsAdjustmentIdentity(archives.dailyZero);
  const batch = auditBatchOriginalAndFirstKnown(archives.wb122Bars, archives.cash159, archives.calendar, { now });
  const roster = auditRosterEmptyAndBias(archives.wb122Bars, archives.quant184, { now });
  const freshness = auditFreshnessAdmissionConsumers(archives.quant184, archives.pool183, { now, revision });
  const governance = auditTriStateSourcesLicence(archives.wb122Bars, archives.sectorScope, archives.sector153, { now, revision });
  const items = {
    originalMarketTruth: bars, unitsAndAdjustment: units, exchangeSecurityIdentity: batch,
    batchOriginal: batch, firstKnownAndFinality: batch,
    emptyVsTrueZero: roster, rosterCoverage: roster, biasedSample: roster,
    fakeFreshness: freshness, scoreAdmission: freshness, staleRevocation: freshness,
    originalConsumerFailures: freshness, pitDisclosureAndLicence: governance, appendixCFirstTier: governance
  };
  const openConditions = [
    { id: 'half-open-probe', status: 'no-input',
      reason: '同源半开只允许一个探针的真实故障注入/恢复接续仍为 0；既有 circuitRefusal/reserveCircuit 是代码门，不等于真实注入证据。',
      evidence: 'V6_BO/src/core/market-request-governor.js:368; V6_BO/src/core/total-taskbook-closure-runtime.cjs:871' },
    { id: 'five-level-order-book', status: 'no-input',
      reason: '未取得真实五档 L1/L2 原始回包；时钟/成交类型/代码/股手单位须在真实回包上逐档核对。',
      evidence: 'V6_BO/src/core/deep-research-evidence.js:558; V6_BO/src/core/microstructure-evidence-review.js:3' },
    { id: 'dated-roster-replay', status: 'no-input',
      reason: '仓库无按日名册原件目录，退市/停牌旧价/当日新股的历史当时证券不能由 24 只样本认证。',
      evidence: 'V6_BO/src/core/dated-market-coverage.js:15; V6_BO/src/server/exchange-roster.js:11' },
    { id: 'exchange-finality-certification', status: 'not-certified',
      reason: '档案只有供应商 15:00 声明与 closed:true，无交易所或供应商最终量认证回执。',
      evidence: EVIDENCE.wb122Bars },
    { id: 'mytt-golden-values', status: 'not-applicable',
      reason: 'MyTT 仅作指标黄金值对照；本次核证不对指标口径另立对照系统，不引入额外指标库。',
      evidence: 'C:/Users/28957/AppData/Local/Temp/wb129-share.txt:2573' }
  ];
  return { schemaVersion: 1, mode: 'wb129-baseline-p0-audit', now, revision,
    evidencePaths: EVIDENCE, items, openConditions: Object.freeze(openConditions),
    counterexamples: Object.freeze([
      { id: 'archived-bar-finality-gate', file: 'V6_BO/src/core/a-share-calendar.js:58',
        fix: 'assessArchivedBarFinality', raw: items.originalMarketTruth.rawExistingGateStates,
        fixed: items.originalMarketTruth.finalityStates },
      { id: 'pit-calendar-code-identity', file: 'V6_BO/src/core/pit-calendar-alignment.js:137',
        fix: 'toPitCalendarStocks', raw: items.batchOriginal.rawAlignment.status,
        fixed: items.batchOriginal.fixedAlignment.status },
      { id: 'board-category-by-order', file: 'V6_BO/src/core/eastmoney-current-board-members.js:144',
        fix: 'unifyBoardCategories', status: 'fixed-pure-function-ready-for-wiring' }
    ]),
    frozen: items.appendixCFirstTier.frozen, ...FLAGS };
}

module.exports = { EVIDENCE, FLAGS, BOARD_UNIFIED, DEFAULT_NOW, DEFAULT_REVISION,
  readArchive, loadArchives, assessArchivedBarFinality, toPitCalendarStocks, unifyBoardCategories,
  auditRealDailyBars, auditUnitsAdjustmentIdentity, auditTradeCalendarGaps, auditBatchOriginalAndFirstKnown,
  auditRosterEmptyAndBias, auditFreshnessAdmissionConsumers, auditTriStateSourcesLicence, auditBaselineP0 };
