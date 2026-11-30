'use strict';
const {matchesDeclaredSecurity}=require('./repair-evidence-identity');
const {latestEvidenceTime}=require('./repair-evidence-time');

// Bounded OHLCV arithmetic, not order flow or investor positions. The same
// price/volume history is ONE evidence family even when several transforms agree.
const { assessDailyTurnoverBar } = require('../core/daily-turnover-sanity');
const { aShareCalendarDate, isAShareCalendarDate } = require('../core/a-share-calendar');
const { evaluateQualityMomentumResearch } = require('./quality-volume-reversal-research');

const VERSION = 'fayo-volume-process-20261130-v1';
const MAX_ROWS = 500;
const FAMILY = 'price-volume';
const finite = n => typeof n === 'number' && Number.isFinite(n);
const clock = n => Number.isSafeInteger(n) && n > 0 && n < 8e15;
const rounded = n => finite(n) ? +n.toFixed(6) : null;
const avg = values => values.length && values.every(finite) ? values.reduce((a, b) => a + b, 0) / values.length : null;
const sum = values => values.length && values.every(finite) ? values.reduce((a, b) => a + b, 0) : null;
const change = (a, b) => finite(a) && finite(b) && b > 0 ? 100 * (a / b - 1) : null;
const unique = values => [...new Set(values)];
const closeAt = date => Date.parse(date + 'T15:00:00+08:00');
const unknown = (reason, extra = {}) => ({ status: 'unknown', value: null, reason, ...extra });
function freeze(object) {
  if (object && typeof object === 'object' && !Object.isFrozen(object)) {
    Object.values(object).forEach(freeze); Object.freeze(object);
  }
  return object;
}
function stamp(value) {
  if (clock(value)) return value;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(value) ||
    !isAShareCalendarDate(value.slice(0, 10)) || +value.slice(11, 13) > 23 || +value.slice(14, 16) > 59 || +value.slice(17, 19) > 59) return null;
  const result = Date.parse(value); return clock(result) ? result : null;
}
function multiplier(input) {
  if (input?.volumeUnit === 'shares') return 1;
  if (input?.volumeUnit === 'lots' && Number.isSafeInteger(input.sharesPerLot) && input.sharesPerLot > 0 && input.sharesPerLot <= 10000) return input.sharesPerLot;
  return null;
}
const volumeProcessManifest = freeze({ schemaVersion: 1, version: VERSION, family: FAMILY,
  dailyWindows: [5, 10, 20, 60], relativeVolumeBaseline: 'previous-completed-20-bars-excludes-signal-bar',
  abnormalVolume: 'mid-rank empirical percentile against 60 prior completed observations; not a forecast probability',
  sameTimeMinimumSessions: 5, sameTimeMaximumSessions: 60, sameTimeMaximumLagMs: 120000,
  obv: '20-session signed volume delta, zero at window start; up/down are close versus prior close',
  cmf: 'sum(((close-low)-(high-close))/(high-low)*volume)/sum(volume), 20 complete bars; zero-range contribution 0, zero-volume window unknown',
  vwap: 'sum(actual CNY turnover)/sum(explicit shares), unadjusted prices only; daily range sanity check reused',
  sources: [
    'https://ta-lib.org/functions/cmf.html',
    'https://www.quantconnect.com/docs/v2/writing-algorithms/indicators/supported-indicators/relative-daily-volume',
    'https://www.quantconnect.com/docs/v2/writing-algorithms/indicators/supported-indicators/on-balance-volume',
    'https://www.sse.com.cn/lawandrules/sselawsrules2025/stocks/exchange/c/c_20260424_10816482.shtml'
  ],
  reusedModules: ['src/core/daily-turnover-sanity.js', 'src/strategy/quality-volume-reversal-research.js'],
  riskRules: { volumeExpansion: 1.5, contraction: .7, breakoutBufferPct: .3, failedBreakPct: 1, stallMaximumReturnPct: 1 },
  independentEvidenceMaximum: 1, estimatedHoldings: false, calibratedProbability: false, automaticPromotion: false });

function causalRows(input) {
  const rows = [], missing = [], skipped = [], scale = multiplier(input);
  if (!Array.isArray(input.rows) || input.rows.length > MAX_ROWS) return { rows, missing: ['invalid-or-oversized-history'], fatal: true, scale };
  let fatal = false;
  for (const row of input.rows) {
    if (!row || !isAShareCalendarDate(row.date)) { fatal = true; missing.push('invalid-original-date'); continue; }
    const knownAt = latestEvidenceTime(row, stamp, input.observedAt), closed = closeAt(row.date);
    if (closed > input.asOf || row.complete === false || knownAt !== null && knownAt > input.asOf) {
      if (closed <= input.asOf) skipped.push(row.date);
      continue;
    }
    if (knownAt === null || knownAt < closed) { fatal = true; missing.push('unknown-or-preclose-availability'); continue; }
    if (!matchesDeclaredSecurity(row, input.code ?? input.symbol)) { fatal = true; missing.push('security-identity-conflict'); continue; }
    if (row.source !== undefined && row.source !== input.source || row.priceBasis !== undefined && row.priceBasis !== input.priceBasis ||
      row.volumeUnit != null && row.volumeUnit !== input.volumeUnit || row.amountUnit != null && row.amountUnit !== input.amountUnit ||
      row.sharesPerLot != null && (input.volumeUnit !== 'lots' || row.sharesPerLot !== input.sharesPerLot) ||
      row.volume !== undefined && row.vol !== undefined && row.volume !== row.vol) {
      fatal = true; missing.push('mixed-source-basis-or-units'); continue;
    }
    if (![row.open, row.high, row.low, row.close].every(finite) || Math.min(row.open, row.high, row.low, row.close) <= 0 ||
      row.high < Math.max(row.open, row.low, row.close) || row.low > Math.min(row.open, row.close) ||
      rows.length && row.date <= rows.at(-1).date) { fatal = true; missing.push('invalid-price-or-date-order'); continue; }
    const raw = row.volume ?? row.vol;
    const shares = scale !== null && Number.isSafeInteger(raw) && raw >= 0 && Number.isSafeInteger(raw * scale) ? raw * scale : null;
    if (shares === null) missing.push(scale === null ? 'unknown-volume-unit' : 'missing-or-invalid-volume');
    const amountReported = (input.amountMethod === undefined || input.amountMethod === 'reported') &&
      (row.amountMethod === undefined || row.amountMethod === 'reported');
    const amount = input.amountUnit === 'CNY' && amountReported && finite(row.amount) && row.amount >= 0 ? row.amount : null;
    if (amount === null) missing.push('missing-cny-turnover');
    if (!amountReported) missing.push('estimated-amount-is-not-observed-turnover');
    rows.push({ date: row.date, open: row.open, high: row.high, low: row.low, close: row.close,
      volume: shares, amount, knownAt, complete: true, suspended: row.suspended === true,
      incomparable: row.suspended === true || row.tradable === false || row.corporateAction === true || row.limitLocked === true ||
        row.high === row.low && (row.limitUp === true || row.limitDown === true) });
  }
  if (rows.length && skipped.some(date => date < rows.at(-1).date)) { fatal = true; missing.push('unavailable-interior-session'); }
  if (!input.source || typeof input.source !== 'string' || !input.source.trim()) { fatal = true; missing.push('unknown-source'); }
  if (!['unadjusted', 'qfq', 'hfq', 'split-adjusted-point-in-time'].includes(input.priceBasis)) { fatal = true; missing.push('unknown-price-basis'); }
  if (Array.isArray(input.tradeDates)) {
    const dates = input.tradeDates;
    if (dates.some((date, i) => !isAShareCalendarDate(date) || i && date <= dates[i - 1])) { fatal = true; missing.push('invalid-calendar'); }
    else {
      const indexed = new Map(dates.map((date, i) => [date, i]));
      if (rows.some((row, i) => !indexed.has(row.date) || i && indexed.get(row.date) !== indexed.get(rows[i - 1].date) + 1)) { fatal = true; missing.push('missing-calendar-session'); }
    }
  }
  return { rows, missing: unique(missing), fatal, scale };
}

function completeWindow(rows, period, field) {
  const selected = rows.slice(-period), present = selected.filter(row => finite(row[field])).length;
  if (selected.length !== period || present !== period) return { status: 'unknown', count: present, required: period, mean: null, total: null, reason: 'incomplete-window' };
  const total = sum(selected.map(row => row[field]));
  if (!finite(total)) return { status: 'unknown', count: present, required: period, mean: null, total: null, reason: 'overflow' };
  return { status: 'observed', count: period, required: period, mean: rounded(total / period), total: rounded(total), reason: null };
}
function signedWindow(rows, period = 20) {
  if (rows.length < period + 1 || rows.slice(-period).some(row => !finite(row.volume) || row.incomparable)) return null;
  const group = rows.slice(-period - 1), buckets = { up: [], down: [], flat: [] }, signed = [];
  for (let i = 1; i < group.length; i++) {
    const direction = Math.sign(group[i].close - group[i - 1].close);
    buckets[direction > 0 ? 'up' : direction < 0 ? 'down' : 'flat'].push(group[i].volume);
    signed.push(direction * group[i].volume);
  }
  return { buckets, signed, total: sum(group.slice(1).map(row => row.volume)) };
}
function groupedVolumes(rows) {
  const signed = signedWindow(rows);
  if (!signed) return unknown('incomplete-or-incomparable-21-bar-window');
  return { status: 'observed', unit: 'shares', directionBasis: 'close-vs-previous-close',
    ...Object.fromEntries(Object.entries(signed.buckets).map(([name, values]) => [name,
      { days: values.length, total: values.length ? rounded(sum(values)) : 0, mean: rounded(avg(values)) }])) };
}
function cmf20(rows) {
  const window = rows.slice(-20);
  if (window.length !== 20 || window.some(row => !finite(row.volume) || row.incomparable)) return unknown('incomplete-or-incomparable-20-bar-window');
  const total = sum(window.map(row => row.volume));
  if (!(total > 0)) return unknown('zero-volume-window');
  const numerator = sum(window.map(row => row.high === row.low ? 0 : ((row.close - row.low) - (row.high - row.close)) / (row.high - row.low) * row.volume));
  return { status: 'derived-proxy', value: rounded(numerator / total), zeroRangeBars: window.filter(row => row.high === row.low).length,
    family: FAMILY, actualMoneyFlow: false };
}
function obv20(rows) {
  const signed = signedWindow(rows);
  if (!signed || !(signed.total > 0)) return unknown('incomplete-or-zero-volume-window');
  let ratio = sum(signed.signed) / signed.total, change5 = sum(signed.signed.slice(-5)), reused = false;
  // Reuse the existing frozen diagnostic when its own complete 45-bar gate is
  // met. Shorter complete windows retain only the declared 20-session arithmetic.
  if (rows.length >= 45 && rows.every(row => Number.isSafeInteger(row.volume) && !row.incomparable)) {
    const existing = evaluateQualityMomentumResearch({ code: '000000', bars: rows.map(({ amount, ...row }) => row) });
    const prior = existing.strategies.find(strategy => strategy.id === 'obv_volume_accumulation20')?.metrics;
    if (finite(prior?.signedVolumeRatio) && finite(prior?.signedVolume5)) { ratio = prior.signedVolumeRatio; change5 = prior.signedVolume5; reused = true; }
  }
  return { status: 'derived-proxy', change20: rounded(sum(signed.signed)), change5: rounded(change5), ratio20: rounded(ratio),
    unit: 'shares', base: 'zero-at-window-start', reusedExistingDiagnostic: reused, actualMoneyFlow: false };
}
function vwapFor(rows, input) {
  if (input.priceBasis !== 'unadjusted') return unknown('adjusted-price-not-comparable-to-raw-turnover');
  if (!rows.length || rows.some(row => row.incomparable || !finite(row.amount) || !Number.isSafeInteger(row.volume))) return unknown('missing-or-incomparable-turnover-volume');
  const checks = rows.map(assessDailyTurnoverBar);
  if (checks.some(check => !['in-range', 'no-trades'].includes(check.status))) return unknown('turnover-price-range-inconsistent');
  const shares = sum(rows.map(row => row.volume));
  if (!(shares > 0)) return unknown('zero-volume-window');
  return { status: 'turnover-arithmetic-unverified', value: rounded(sum(rows.map(row => row.amount)) / shares),
    bars: rows.length, method: 'sum-cny-turnover/sum-shares', priceBasis: 'unadjusted', actualHolderCost: false };
}
function anchoredVwap(rows, input) {
  const anchor = input.anchor, knownAt = latestEvidenceTime(anchor, stamp), declaredAt = stamp(anchor?.declaredAt);
  if (!anchor || !isAShareCalendarDate(anchor.date) || !['predeclared-event', 'rule-breakout', 'session-open'].includes(anchor.selection) ||
    typeof anchor.source !== 'string' || !anchor.source.trim() || typeof anchor.evidenceId !== 'string' || !anchor.evidenceId.trim() ||
    knownAt === null || declaredAt === null || knownAt > declaredAt || declaredAt > input.asOf ||
    declaredAt > Date.parse(anchor.date + 'T23:59:59.999+08:00')) return unknown('missing-or-retrospective-anchor');
  const index = rows.findIndex(row => row.date === anchor.date);
  if (index < 0 || knownAt > rows[index].knownAt || declaredAt > rows[index].knownAt) return unknown('anchor-not-known-at-start');
  return { ...vwapFor(rows.slice(index), input), anchorDate: anchor.date, anchorEvidenceId: anchor.evidenceId.slice(0, 120),
    anchorSelection: anchor.selection, anchorCausality: 'declared-on-anchor-date-before-first-bar-receipt' };
}
function turnover20(rows, input) {
  const history = input.freeFloatHistory;
  if (!Array.isArray(history) || !history.length || history.length > 1000 || rows.length < 20) return unknown('missing-point-in-time-free-float');
  const values = [];
  for (const row of rows.slice(-20)) {
    if (!finite(row.volume) || row.incomparable) return unknown('missing-or-incomparable-volume');
    const applicable = history.filter(record => record && isAShareCalendarDate(record.effectiveDate) && record.effectiveDate <= row.date &&
      matchesDeclaredSecurity(record, input.code ?? input.symbol));
    if (applicable.some(record => latestEvidenceTime(record, stamp) === null))
      return unknown('missing-or-conflicting-historical-free-float');
    const available = applicable.filter(record => latestEvidenceTime(record, stamp) <= closeAt(row.date));
    available.sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate) || latestEvidenceTime(b, stamp) - latestEvidenceTime(a, stamp));
    const latest = available[0];
    // A malformed newer denominator cannot silently resurrect an older value.
    // Check every equally recent record, not only the first two array entries.
    const valid = record => typeof record.source === 'string' && record.source.trim() &&
      Number.isSafeInteger(record.floatShares) && record.floatShares > 0 &&
      (record.floatSharesUnit == null || record.floatSharesUnit === 'shares') && record.verified !== false;
    if (!latest || !valid(latest) || available.some(record => record.effectiveDate === latest.effectiveDate &&
      latestEvidenceTime(record, stamp) === latestEvidenceTime(latest, stamp) && (!valid(record) || record.floatShares !== latest.floatShares)))
      return unknown('missing-or-conflicting-historical-free-float');
    values.push(100 * row.volume / latest.floatShares);
  }
  return { status: 'derived-point-in-time', currentPct: rounded(values.at(-1)), meanPct: rounded(avg(values)),
    sumPct: rounded(sum(values)), samples: 20, outstandingTurnoverNotUniqueHolders: true };
}

function sameTimeKey(checkpoint) {
  const at = stamp(checkpoint?.at ?? checkpoint?.cutoffAt);
  if (at === null || checkpoint?.at != null && checkpoint?.cutoffAt != null && stamp(checkpoint.cutoffAt) !== at) return null;
  const shifted = new Date(at + 8 * 3600000), minute = shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
  if (shifted.getUTCSeconds() !== 0 || shifted.getUTCMilliseconds() !== 0) return null;
  // The comparison excludes opening/closing auctions and lunch. No volume is
  // linearly prorated across elapsed clock time or the midday break.
  const completedMinutes = minute >= 571 && minute <= 690 ? minute - 570 : minute >= 781 && minute <= 896 ? 120 + minute - 780 : null;
  if (completedMinutes === null) return null;
  return { at, date: aShareCalendarDate(at), minute, completedMinutes };
}
function sameTimeVolume(input) {
  const current = input.intraday, references = input.referenceSessions;
  if (!current || !Array.isArray(references) || references.length > 120) return unknown('missing-same-time-history', { baselineSessions: 0 });
  if (!Array.isArray(input.tradeDates) || !input.tradeDates.length || input.tradeDates.length > 10000 || input.tradeDates.some((date, i) =>
    !isAShareCalendarDate(date) || i && date <= input.tradeDates[i - 1])) return unknown('missing-explicit-trading-calendar', { baselineSessions: 0 });
  const tradingDays = new Set(input.tradeDates);
  const key = sameTimeKey(current), scale = multiplier(current), knownAt = latestEvidenceTime(current, stamp);
  function usable(row, info) {
    const known = latestEvidenceTime(row, stamp), factor = multiplier(row);
    return info && tradingDays.has(info.date) && row.date === info.date && row.code === input.code && matchesDeclaredSecurity(row, input.code) && row.source === input.source && row.priceBasis === input.priceBasis &&
      known !== null && known >= info.at && known <= input.asOf && row.complete === true && row.coverageComplete === true &&
      row.auctionExcluded === true && row.continuous === true && row.completedMinutes === info.completedMinutes &&
      row.suspended !== true && row.tradable !== false && row.limitLocked !== true && factor !== null &&
      Number.isSafeInteger(row.cumulativeVolume) && row.cumulativeVolume >= 0 && Number.isSafeInteger(row.cumulativeVolume * factor) &&
      Number.isSafeInteger(row.segmentMinutes) && row.segmentMinutes >= 1 && row.segmentMinutes <= 30 &&
      Number.isSafeInteger(row.segmentVolume) && row.segmentVolume >= 0 && row.segmentVolume <= row.cumulativeVolume;
  }
  if (!usable(current, key) || key.date !== aShareCalendarDate(input.asOf) || input.asOf - key.at > 120000 || key.at > input.asOf ||
    knownAt === null || current.segmentMinutes > key.completedMinutes ||
    key.minute > 780 && current.segmentMinutes > key.minute - 780) return unknown('incomplete-or-noncontinuous-current-checkpoint', { baselineSessions: 0 });
  const byDate = new Map(); let rejected = 0;
  for (const record of references) {
    const info = sameTimeKey(record);
    if (!usable(record, info) || info.date >= key.date || info.minute !== key.minute ||
      record.segmentMinutes !== current.segmentMinutes || record.volumeUnit !== current.volumeUnit || record.sharesPerLot !== current.sharesPerLot) { rejected++; continue; }
    if (byDate.has(info.date)) return unknown('duplicate-historical-session', { baselineSessions: byDate.size, rejected });
    byDate.set(info.date, record);
  }
  const selected = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-60);
  if (selected.length < 5) return unknown('fewer-than-five-same-time-sessions', { baselineSessions: selected.length, rejected });
  const cumulative = avg(selected.map(row => row.cumulativeVolume * scale)), segment = avg(selected.map(row => row.segmentVolume * scale));
  if (!(cumulative > 0) || !(segment > 0)) return unknown('zero-same-time-baseline', { baselineSessions: selected.length, rejected });
  // An explicitly estimated, unknown or inconsistent amount is not observed
  // turnover. Preserve independent share-volume ratios when only amount fails.
  const usableAmount = row => row.amountUnit === 'CNY' &&
    (row.amountMethod == null || row.amountMethod === 'reported') &&
    finite(row.cumulativeAmount) && row.cumulativeAmount >= 0 &&
    (row.cumulativeVolume === 0 ? row.cumulativeAmount === 0 : row.cumulativeAmount > 0);
  const amountsKnown = usableAmount(current) && selected.every(usableAmount);
  const amountBaseline = amountsKnown ? avg(selected.map(row => row.cumulativeAmount)) : null;
  return { status: 'observed-same-time-comparison', baselineSessions: selected.length, rejected,
    cutoff: new Date(key.at + 8 * 3600000).toISOString().slice(11, 16), completedMinutes: key.completedMinutes,
    cumulativeVolumeRatio: rounded(current.cumulativeVolume * scale / cumulative),
    segmentVolumeRatio: rounded(current.segmentVolume * scale / segment),
    cumulativeAmountRatio: amountBaseline > 0 ? rounded(current.cumulativeAmount / amountBaseline) : null,
    linearTimeProjection: false, includesAuction: false };
}

function volumeProcesses(rows, relativeVolume20, cmf, obv) {
  const definitions = [
    ['pullback_contraction', 'support', '上涨后的缩量回撤，需结构保持与后续确认'],
    ['stabilization', 'support', '回撤波动收敛且低点企稳，仍需价格确认'],
    ['breakout_retest_hold', 'support', '事前突破后缩量回踩结构保持'],
    ['false_breakout', 'risk', '已发生突破后重新失守原结构'],
    ['expanded_support_break', 'risk', '放量跌破前20日结构低点'],
    ['high_volume_stall', 'risk', '上涨后成交量显著增加但价格停滞'],
    ['price_volume_divergence', 'risk', '价格创新高但同期方向成交量不支持']
  ];
  const ready = rows.length >= 26 && rows.slice(-26).every(row => finite(row.volume) && !row.incomparable) && finite(relativeVolume20.value);
  const result = definitions.map(([id, side, description]) => ({ id, side, family: FAMILY, status: ready ? 'not_matched' : 'unknown', description }));
  if (!ready) return result;
  const n = rows.length, last = rows.at(-1), earlier = rows.slice(-11, -6), recent = rows.slice(-6, -1);
  const before20 = rows.slice(-21, -1), volume20 = avg(before20.map(row => row.volume));
  const min = group => Math.min(...group.map(row => row.low)), max = group => Math.max(...group.map(row => row.high));
  const range = group => avg(group.map(row => (row.high - row.low) / row.close));
  const priorRise = change(rows.at(-6).close, rows.at(-26).close), recentReturn = change(last.close, rows.at(-6).close);
  const contracted = avg(recent.map(row => row.volume)) <= avg(earlier.map(row => row.volume)) * .7;
  const stable = min(rows.slice(-3)) >= min(rows.slice(-8, -3)) * .995;
  const matched = new Set();
  if (priorRise >= 6 && recentReturn < 0 && recentReturn >= -12 && contracted && last.close >= min(before20)) matched.add('pullback_contraction');
  if (stable && range(rows.slice(-3)) <= range(rows.slice(-8, -3)) * .75 && contracted) matched.add('stabilization');
  let breakout = null;
  for (let i = Math.max(20, n - 11); i < n - 1; i++) {
    const before = rows.slice(i - 20, i), boundary = max(before), baseline = avg(before.map(row => row.volume));
    if (before.some(row => row.incomparable || !finite(row.volume))) continue;
    if (rows[i].close > boundary * 1.003 && baseline > 0 && rows[i].volume >= baseline * 1.25) {
      breakout = { date: rows[i].date, knownAt: rows[i].knownAt, boundary, volume: rows[i].volume }; break;
    }
  }
  if (breakout) {
    if (last.close < breakout.boundary * .99) matched.add('false_breakout');
    if (last.low <= breakout.boundary * 1.01 && last.close >= breakout.boundary && last.volume <= breakout.volume * .8 && stable) matched.add('breakout_retest_hold');
  }
  if (last.close < min(before20) * .99 && relativeVolume20.value >= 1.5) matched.add('expanded_support_break');
  const return3 = change(last.close, rows.at(-4).close);
  if (priorRise >= 8 && Math.abs(return3) <= 1 && avg(rows.slice(-3).map(row => row.volume)) >= volume20 * 1.5) matched.add('high_volume_stall');
  if (max(rows.slice(-10)) > max(rows.slice(-20, -10)) && finite(obv.change5) && obv.change5 < 0 && cmf.value !== null && cmf.value < 0) matched.add('price_volume_divergence');
  for (const process of result) if (matched.has(process.id)) {
    process.status = 'matched';
    if (process.id.includes('breakout')) process.reference = { date: breakout.date, knownAt: breakout.knownAt, level: rounded(breakout.boundary) };
  }
  return result;
}

function evaluateVolumeProcess(input = {}) {
  if (!clock(input.asOf)) throw TypeError('量价研究时点无效');
  if (input.code !== undefined && !/^\d{6}$/.test(input.code)) throw TypeError('量价研究证券身份无效');
  const cleaned = causalRows(input), rows = cleaned.rows, missing = [...cleaned.missing];
  if (cleaned.fatal) return freeze({ schemaVersion: 1, version: VERSION, family: FAMILY, status: 'insufficient_evidence',
    signalDate: rows.at(-1)?.date ?? null, consideredBars: rows.length, independentEvidenceCount: 0,
    metrics: {}, processes: [], missingEvidence: unique(missing), canTrade: false, calibratedProbability: false, actualHolderCost: false });
  const windows = {};
  for (const period of volumeProcessManifest.dailyWindows) windows[period] = {
    volume: completeWindow(rows, period, 'volume'), amount: completeWindow(rows, period, 'amount') };
  const prior20 = rows.slice(-21, -1), last = rows.at(-1);
  const priorMean = prior20.length === 20 && prior20.every(row => finite(row.volume) && !row.incomparable) ? avg(prior20.map(row => row.volume)) : null;
  const relative = finite(last?.volume) && !last?.incomparable && priorMean > 0 ?
    { status: 'observed', value: rounded(last.volume / priorMean), baselineMeanShares: rounded(priorMean), samples: 20 } : unknown('incomplete-or-zero-prior-20-volume');
  const previous60 = rows.slice(-61, -1);
  const percentile = previous60.length === 60 && previous60.every(row => finite(row.volume) && !row.incomparable) && finite(last?.volume) && !last?.incomparable ? {
    status: 'empirical-rank', value: rounded(100 * (previous60.filter(row => row.volume < last.volume).length + .5 * previous60.filter(row => row.volume === last.volume).length) / 60),
    samples: 60, probability: false } : unknown('requires-60-prior-complete-volume-observations');
  const cmf = cmf20(rows), obv = obv20(rows), flow = groupedVolumes(rows);
  const vwap = rows.length >= 20 ? vwapFor(rows.slice(-20), input) : unknown('incomplete-20-bar-window');
  const anchored = anchoredVwap(rows, input), turnover = turnover20(rows, input), sameTime = sameTimeVolume(input);
  const processes = volumeProcesses(rows, relative, cmf, obv);
  for (const [name, metric] of Object.entries({ relativeVolume20: relative, volumePercentile60: percentile, obv20: obv, cmf20: cmf,
    vwap20: vwap, anchoredVwap: anchored, turnover20: turnover, sameTime })) if (metric.status === 'unknown') missing.push(name + ':' + metric.reason);
  const ready = relative.status === 'observed';
  return freeze({ schemaVersion: 1, version: VERSION, family: FAMILY, status: ready ? 'descriptive-unverified' : 'insufficient_evidence',
    signalDate: last?.date ?? null, consideredBars: rows.length, independentEvidenceCount: ready ? 1 : 0,
    metrics: { windows, relativeVolume20: relative, volumePercentile60: percentile, upDownVolume20: flow, turnover20: turnover,
      vwap20: vwap, anchoredVwap: anchored, obv20: obv, cmf20: cmf, sameTime },
    processes, missingEvidence: unique(missing),
    approximation: 'OBV、CMF和量价过程均来自同一价格成交量家族；不代表真实资金方向、主力持仓或账户成本。',
    canTrade: false, calibratedProbability: false, actualHolderCost: false, automaticPromotion: false });
}

/** A per-signal digest, not a copy of the minute tape, daily bars or manifest. */
function summarizeVolumeProcess(result) {
  const metrics = result.metrics || {};
  const summary = { version: result.version, family: FAMILY, status: result.status,
    independentEvidenceCount: result.independentEvidenceCount, evidenceContribution: 'shared-with-price-patterns',
    metrics, processes: result.processes.map(({ id, side, status, reference }) => ({ id, side, status, ...(reference ? { reference } : {}) })),
    missingEvidence: result.missingEvidence, canTrade: false, actualMoneyFlow: false, actualHolderCost: false };
  return freeze(summary);
}

module.exports = { VERSION, FAMILY, MAX_ROWS, volumeProcessManifest, evaluateVolumeProcess, summarizeVolumeProcess };
