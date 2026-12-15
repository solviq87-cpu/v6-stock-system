'use strict';

// Batch41 #2: read-only scan listing suspected stale/wrong-volume daily bars
// already sitting in a cache export. It reuses the daily-turnover-sanity
// validator (raw CNY amount / share volume must sit inside the raw high/low
// band) and only LISTS suspects. It never deletes, quarantines, repairs or
// rewrites any entry: production disposition stays with the owner (主Codex).
const {assessDailyTurnoverBar, TOLERANCE_BPS} = require('./daily-turnover-sanity');

const SUSPECT_STATUSES = new Set(['outside-range', 'inconsistent-zero', 'invalid-values']);
const MAX_ENTRIES = 200000;

function barOf(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
  const bar = entry.bar && typeof entry.bar === 'object' && !Array.isArray(entry.bar) ? entry.bar : entry;
  return bar;
}

function label(value) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 64) : null;
}

// entries: [{code, date|day, source?, low, high, volume, amount} | {code, date, bar:{...}}]
// Input is never mutated; suspect rows keep their original values verbatim.
function scanTurnoverCache(entries) {
  if (!Array.isArray(entries)) throw TypeError('turnover cache scan requires an entries array');
  if (entries.length > MAX_ENTRIES) throw TypeError(`turnover cache scan exceeds ${MAX_ENTRIES} entries`);
  const summary = {entries: entries.length, inRange: 0, noTrades: 0, suspects: 0,
    outsideRange: 0, inconsistentZero: 0, invalidValues: 0};
  const suspects = [];
  entries.forEach((entry, index) => {
    const bar = barOf(entry);
    const assessed = assessDailyTurnoverBar(bar || {});
    if (assessed.status === 'in-range') summary.inRange++;
    else if (assessed.status === 'no-trades') summary.noTrades++;
    else if (assessed.status === 'outside-range') summary.outsideRange++;
    else if (assessed.status === 'inconsistent-zero') summary.inconsistentZero++;
    else summary.invalidValues++;
    if (!SUSPECT_STATUSES.has(assessed.status)) return;
    suspects.push({
      index,
      code: label(entry?.code ?? entry?.symbol),
      date: label(entry?.date ?? entry?.day ?? bar?.date ?? bar?.day),
      source: label(entry?.source ?? bar?.source),
      status: assessed.status,
      low: bar?.low ?? null, high: bar?.high ?? null,
      volume: bar?.volume ?? null, amount: bar?.amount ?? null,
      vwap: assessed.vwap, deviationBps: assessed.deviationBps,
    });
  });
  summary.suspects = suspects.length;
  // Worst deviation first; unmeasurable rows (null deviation) last, then stable identity.
  suspects.sort((a, b) =>
    (b.deviationBps ?? -1) - (a.deviationBps ?? -1) ||
    String(a.code).localeCompare(String(b.code)) ||
    String(a.date).localeCompare(String(b.date)) ||
    a.index - b.index);
  return {
    schemaVersion: 1,
    kind: 'turnover-cache-audit',
    readOnly: true,
    mutated: false,
    canTrade: false,
    // Listing only: deletion/quarantine of production cache is NOT done here.
    disposition: 'report-only-production-disposition-by-owner',
    toleranceBps: TOLERANCE_BPS,
    summary,
    suspects,
  };
}

module.exports = {scanTurnoverCache, SUSPECT_STATUSES};
