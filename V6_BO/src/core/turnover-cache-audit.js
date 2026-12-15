'use strict';

// Batch41 #2: read-only scan listing suspected stale/wrong-volume daily bars
// already sitting in a cache export. It reuses the daily-turnover-sanity
// validator (raw CNY amount / share volume must sit inside the raw high/low
// band) and only LISTS suspects. It never deletes, quarantines, repairs or
// rewrites any entry: production disposition stays with the owner (主Codex).
const {assessDailyTurnoverBar, TOLERANCE_BPS} = require('./daily-turnover-sanity');

const SUSPECT_STATUSES = new Set(['outside-range', 'inconsistent-zero', 'invalid-values']);
const MAX_ENTRIES = 200000;
const METADATA_FIELDS = ['volumeUnit', 'amountUnit', 'turnoverUnit', 'priceUnit', 'quoteUnits',
  'volumeAdjustment', 'amountBasis', 'turnoverBasis', 'priceBasis', 'adjust', 'adjustment',
  'priceAdjustment', 'fqt', 'adjustflag', 'lotSize', 'sharesPerLot'];
const vendorModes = {
  'eastmoney-public-history-fqt-0': 'unadjusted', 'eastmoney-public-history-fqt-1': 'qfq',
  'eastmoney-public-history-fqt-2': 'hfq', 'baostock-adjustflag-1': 'hfq',
  'baostock-adjustflag-2': 'qfq', 'baostock-adjustflag-3': 'unadjusted',
};
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const rawBasis = value => value === 'raw' ? 'unadjusted' : value;
const vendorMode = value => typeof value === 'string' && Object.hasOwn(vendorModes, value.trim().toLowerCase())
  ? vendorModes[value.trim().toLowerCase()] : undefined;
const flagMode = (prefix, value) => typeof value === 'string' || typeof value === 'number'
  ? vendorMode(prefix + value) : undefined;

function barOf(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
  const bar = entry.bar && typeof entry.bar === 'object' && !Array.isArray(entry.bar) ? entry.bar : entry;
  return bar;
}

function label(value) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 64) : null;
}

function declaredMetadata(value) {
  if (!isRecord(value)) return {};
  const fields = METADATA_FIELDS.filter(key => Object.hasOwn(value, key));
  for (const key of ['provider', 'source']) if (vendorMode(value[key]) !== undefined) fields.push(key);
  return Object.fromEntries(fields.map(key => [key, value[key]]));
}

function ownValues(record, keys) {
  return keys.filter(key => Object.hasOwn(record, key)).map(key => record[key]);
}

function priceBasisValues(fields) {
  const declarations = ownValues(fields, ['priceBasis', 'adjust', 'adjustment']);
  const adjustment = fields.priceAdjustment;
  if (Object.hasOwn(fields, 'priceAdjustment')) {
    if (isRecord(adjustment)) {
      declarations.push(adjustment.mode, ...ownValues(adjustment, ['priceBasis', 'adjust', 'adjustment']));
    } else declarations.push(adjustment);
  }
  for (const layer of [fields, isRecord(adjustment) ? adjustment : {}]) {
    for (const key of ['provider', 'source']) {
      const mode = vendorMode(layer[key]);
      if (mode !== undefined) declarations.push(mode);
    }
    if (Object.hasOwn(layer, 'fqt')) declarations.push(flagMode('eastmoney-public-history-fqt-', layer.fqt));
    if (Object.hasOwn(layer, 'adjustflag')) declarations.push(flagMode('baostock-adjustflag-', layer.adjustflag));
  }
  return declarations.map(rawBasis);
}

const COMPARABILITY_RULES = [
  ['volume-unit', 'shares', layer => [...ownValues(layer, ['volumeUnit']), ...ownValues(layer.quoteUnits || {}, ['volume'])]],
  ['amount-unit', 'CNY', layer => [...ownValues(layer, ['amountUnit', 'turnoverUnit']), ...ownValues(layer.quoteUnits || {}, ['amount'])]],
  ['price-unit', 'CNY/share', layer => [...ownValues(layer, ['priceUnit']), ...ownValues(layer.quoteUnits || {}, ['price'])]
    .map(unit => ['CNY', 'CNY-per-share'].includes(unit) ? 'CNY/share' : unit)],
  ['volume-basis', 'unadjusted', layer => ownValues(layer, ['volumeAdjustment']).map(rawBasis)],
  ['amount-basis', 'unadjusted', layer => ownValues(layer, ['amountBasis', 'turnoverBasis'])
    .map(value => value === 'actual-unadjusted-turnover' ? 'unadjusted' : rawBasis(value))],
  ['price-basis', 'unadjusted', priceBasisValues],
];
const UNKNOWN_DECLARATIONS = new Set(['', 'unknown', 'unverified', 'unspecified']);

function comparabilityReasons(metadata) {
  const layers = Object.values(metadata).filter(layer => Object.keys(layer).length);
  if (!layers.length) return [];
  const reasons = [];
  if (layers.some(layer => Object.hasOwn(layer, 'quoteUnits') && !isRecord(layer.quoteUnits))) reasons.push('unknown-quote-units');
  for (const [name, expected, collect] of COMPARABILITY_RULES) {
    const declared = [...new Set(layers.flatMap(collect))];
    if (declared.length > 1) reasons.push('conflicting-' + name);
    else if (declared.length === 1 && declared[0] !== expected) {
      const value = declared[0];
      const unknown = typeof value !== 'string' || UNKNOWN_DECLARATIONS.has(value.trim().toLowerCase());
      reasons.push((unknown ? 'unknown-' : 'unsupported-') + name);
    }
  }
  return reasons;
}

// entries: [{code, date|day, source?, low, high, volume, amount} | {code, date, bar:{...}}]
// Undeclared units retain the original raw CNY/shares contract. Every explicit
// declaration must support it. Uncomparable rows never enter the VWAP check.
function scanTurnoverCache(entries, {exportMetadata = null} = {}) {
  if (!Array.isArray(entries)) throw TypeError('turnover cache scan requires an entries array');
  if (entries.length > MAX_ENTRIES) throw TypeError(`turnover cache scan exceeds ${MAX_ENTRIES} entries`);
  const summary = {entries: entries.length, inRange: 0, noTrades: 0, suspects: 0,
    outsideRange: 0, inconsistentZero: 0, invalidValues: 0, uncomparable: 0};
  const outer = declaredMetadata(exportMetadata);
  const suspects = [];
  const uncomparable = [];
  entries.forEach((entry, index) => {
    const bar = barOf(entry);
    const metadata = {export: outer, entry: declaredMetadata(entry), bar: bar === entry ? {} : declaredMetadata(bar)};
    const reasons = bar ? comparabilityReasons(metadata) : [];
    const assessed = reasons.length ? {status: 'uncomparable', vwap: null, deviationBps: null} : assessDailyTurnoverBar(bar || {});
    if (assessed.status === 'in-range') { summary.inRange++; return; }
    if (assessed.status === 'no-trades') { summary.noTrades++; return; }
    const detail = {
      index,
      code: label(entry?.code ?? entry?.symbol),
      date: label(entry?.date ?? entry?.day ?? bar?.date ?? bar?.day),
      source: label(entry?.source ?? bar?.source),
      status: assessed.status,
      low: bar?.low ?? null, high: bar?.high ?? null,
      volume: bar?.volume ?? null, amount: bar?.amount ?? null,
      vwap: assessed.vwap, deviationBps: assessed.deviationBps,
      metadata,
    };
    if (assessed.status === 'uncomparable') {
      uncomparable.push({...detail, reasons});
      return;
    }
    if (assessed.status === 'outside-range') summary.outsideRange++;
    else if (assessed.status === 'inconsistent-zero') summary.inconsistentZero++;
    else summary.invalidValues++;
    if (SUSPECT_STATUSES.has(assessed.status)) suspects.push(detail);
  });
  summary.suspects = suspects.length;
  summary.uncomparable = uncomparable.length;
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
    uncomparable,
  };
}

module.exports = {scanTurnoverCache, SUSPECT_STATUSES};
