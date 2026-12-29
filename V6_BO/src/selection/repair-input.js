'use strict';
const {matchesDeclaredSecurity}=require('../strategy/repair-evidence-identity');
const {latestEvidenceTime}=require('../strategy/repair-evidence-time');
const {assessDailyBarFinality} = require('../core/a-share-calendar');
const validClock = at => Number.isSafeInteger(at) && at > 0 && at <= 8e15;
function repairInputFromCachedBars({stock, rows, readMeta, now, previousSignal = null, riskFacts = []} = {}) {
  const snapshot = readMeta?.snapshot || {};
  const observedAt = snapshot.receivedAt;
  const source = snapshot.source || snapshot.src || null;
  const basis = [snapshot.priceBasis, snapshot.adjustment, snapshot.adjust].filter(x => x != null);
  const priceBasis = basis.length && new Set(basis).size === 1 ? basis[0] : 'unknown';
  const identityMatches = matchesDeclaredSecurity(snapshot, String(stock?.code || '')) &&
    matchesDeclaredSecurity(stock, String(stock?.code || ''));
  const usableReceipt = identityMatches && validClock(observedAt) && observedAt <= now;
  const reportedLegacy = ['em', 'ths', 'eastmoney', 'tonghuashun'].includes(source);
  const exactAmount = (snapshot.amountUnit == null || snapshot.amountUnit === 'CNY') &&
    (snapshot.amountMethod === 'reported' || snapshot.amountMethod == null && reportedLegacy);
  let tradeDates;
  try { tradeDates = require('../../config/research-calendar-2026.json').sessions.filter(session => session.open).map(session => session.date); }
  catch { /* An unavailable calendar stays unknown; never infer weekdays. */ }
  let invalidAvailability = false;
  const adapted = (Array.isArray(rows) ? rows : []).map(row => {
    const explicit = row.knownAt != null || row.availableAt != null;
    const rowAt = latestEvidenceTime(row, value => validClock(value) ? value : null, observedAt);
    if (explicit && rowAt === null) invalidAvailability = true;
    const knownAt = usableReceipt && rowAt !== null ? Math.max(rowAt, observedAt) : null;
    const complete = usableReceipt && knownAt !== null && row.complete !== false &&
      assessDailyBarFinality(row.date, {observedAt, now}).usable;
    return {...row, knownAt, availableAt: knownAt, complete,
      // Tencent's legacy daily adapter estimates amount as volume * close.
      // That estimate is not evidence of actual turnover or traded prices.
      // Batch defaults may fill an omitted unit, never overwrite an explicit
      // incompatible unit or certify a row-level estimated amount.
      amount: exactAmount && (row.amountUnit == null || row.amountUnit === 'CNY') &&
        (row.amountMethod == null || row.amountMethod === 'reported') ? row.amount : null,
      ...(exactAmount && row.amountUnit == null ? {amountUnit: 'CNY'} : {})};
  });
  return {code: String(stock?.code || ''), name: stock?.name || '', rows: adapted,
    asOf: now, observedAt: usableReceipt ? observedAt : null, source, priceBasis,
    amountUnit: exactAmount ? 'CNY' : null,
    amountMethod: exactAmount ? 'reported' : snapshot.amountMethod || 'unknown',
    volumeUnit: ['shares', 'lots'].includes(snapshot.volumeUnit) ? snapshot.volumeUnit : null,
    sharesPerLot: snapshot.volumeUnit === 'lots' && Number.isSafeInteger(snapshot.sharesPerLot) && snapshot.sharesPerLot > 0
      ? snapshot.sharesPerLot : null,
    tradeDates, currentPrice: stock?.price, currentPriceAt: stock?.quoteAt,
    currentPriceBasis: stock?.priceBasis || 'unadjusted',
    availabilityIssues: [
      ...(readMeta?.cacheLayer === 'held-after-source-failure' ? ['本轮历史行情回源失败，旧档案不能当作已经完成的最新核验'] : []),
      ...(invalidAvailability ? ['历史K线显式可得时点无效'] : []),
      ...(!identityMatches ? ['历史K线缓存证券身份冲突'] : [])
    ],
    previousSignal, riskFacts,
    suspended: stock?.suspended === true, limitUp: stock?.limitUp === true,
    limitDown: stock?.limitDown === true};
}

function continueRepairCandidates(stocks, initial, signals, {limit = 128} = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 128) throw Error('修复跟踪预算无效');
  const quotes = new Map();
  const ambiguous = new Set();
  for (const stock of stocks || []) {
    const code = String(stock?.code || '');
    if (!/^\d{6}$/.test(code) || ambiguous.has(code)) continue;
    if (quotes.has(code)) { quotes.delete(code); ambiguous.add(code); }
    else quotes.set(code, stock);
  }
  const result = [], seen = new Set();
  const priority = {repair_confirmed: 0, repair_candidate: 1, observing: 2, weakening: 3, insufficient_evidence: 4};
  const tracked = [...(signals || [])].filter(signal => signal &&
    ['active', 'invalidated', 'expired'].includes(signal.lifecycle) && Object.hasOwn(priority, signal.state))
    .sort((a, b) => (a.lifecycle === 'active' ? 0 : 1) - (b.lifecycle === 'active' ? 0 : 1) ||
    priority[a.state] - priority[b.state] ||
    (b?.dataAt || 0) - (a?.dataAt || 0) || String(a?.code).localeCompare(String(b?.code)));
  const needsContinuity = signal => signal.lifecycle === 'active' &&
    ['repair_candidate', 'repair_confirmed'].includes(signal.state);
  const appendTracked = signal => {
    if (result.length >= limit) return;
    const quote = quotes.get(signal.code);
    if (quote && !seen.has(signal.code)) { result.push(quote); seen.add(signal.code); }
  };
  // Confirmations and candidates must reach failure/confirmation checks even
  // when they leave the entry screen. Ordinary observations and terminal
  // history cannot occupy every future slot and permanently exclude new names.
  for (const signal of tracked) if (needsContinuity(signal)) appendTracked(signal);
  for (const stock of initial || []) {
    if (result.length >= limit) break;
    if (quotes.get(stock?.code) === stock && !seen.has(stock.code)) { result.push(stock); seen.add(stock.code); }
  }
  for (const signal of tracked) if (!needsContinuity(signal)) appendTracked(signal);
  return result;
}

module.exports={repairInputFromCachedBars,continueRepairCandidates};
