'use strict';

// Quote SSOT audit (batch-40 #3): read-only diagnostic that reconciles the
// same security across view snapshots (e.g. decision card / stock detail /
// opportunity pool) at the same quote instant. It only reports; it never
// feeds the decision chain, repairs a price, or fills a missing value.
//
// Input field口径 follows the existing nova projections, not a new schema:
// - card/detail rows: {code, price, quoteAt|vendorQuoteAt|quoteTimestamp,
//   quoteSource|source, priceBasis?} (market.js quoteAt()/quoteSource(),
//   market-evidence.js projectCardPrices(), decision-model.mjs validCard()).
// - opportunity-radar items: {code, currentPrice, currentQuoteAt,
//   currentQuoteSource} (src/server/opportunity-radar.js view()).
// Alias disagreement inside one row (vendorQuoteAt !== quoteAt, price !==
// currentPrice, code !== symbol) is treated as an invalid observation,
// mirroring quote-observation-view.js explicitQuoteConflict() and
// market-evidence.js: the audit must not pick a convenient alias.
//
// Statuses per code:
// - consistent: every view present, same quoteAt, same integer-cent price.
// - conflict:   two views share a quoteAt but disagree on price (integer
//   cents), even if a third view is at a different instant.
// - time-skew:  every view present and valid, quoteAt differs, and no
//   same-instant price conflict; reported with spreads, never judged wrong.
// - unknown:    a view is missing/invalid, price is non-positive or not
//   tick-aligned to cents, quoteAt is not a valid millisecond instant,
//   duplicate rows in one view disagree, or known price bases differ.
//   Unknown values stay null; nothing is zero-filled or inferred.
const {MAX_MARKET_INSTANT, isAShareCalendarDate} = require('./a-share-calendar');
const {priceToTickCents} = require('./a-share-price-limit');

const CODE_OK = /^\d{6}$/;
const TIME_ALIASES = ['quoteAt', 'vendorQuoteAt', 'quoteTimestamp', 'currentQuoteAt'];
const PRICE_ALIASES = ['price', 'currentPrice'];
const SOURCE_ALIASES = ['quoteSource', 'currentQuoteSource', 'source', 'quoteProvider'];
const KNOWN_BASES = new Set(['unadjusted', 'qfq', 'hfq']);

// Normalize a quote instant to integer milliseconds. Accepts the millisecond
// integers every nova projection already emits, plus ISO-8601 strings with an
// explicit offset. Numeric inputs follow the native millisecond contract;
// no unit scaling is inferred. Fractional milliseconds and out-of-range
// values are rejected: truncation would manufacture a same-instant comparison.
function normalizeQuoteAtMs(value) {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 && value <= MAX_MARKET_INSTANT ? value : null;
  }
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/.test(value)) {
    if (!isAShareCalendarDate(value.slice(0,10))) return null;
    const at = Date.parse(value);
    return Number.isSafeInteger(at) && at > 0 && at <= MAX_MARKET_INSTANT ? at : null;
  }
  return null;
}

function presentAliases(row, aliases) {
  return aliases.filter(key => row?.[key] !== undefined && row?.[key] !== null && row?.[key] !== '');
}

function priceBasisOf(row) {
  const values = [row?.priceBasis, row?.adjust, row?.adjustment,
    row?.priceAdjustment && typeof row.priceAdjustment === 'object' ? row.priceAdjustment.mode : row?.priceAdjustment]
    .filter(raw => raw !== undefined && raw !== null && raw !== '');
  if (!values.length) return null;
  if (values.some(raw => !KNOWN_BASES.has(raw))) return 'unknown';
  return new Set(values).size > 1 ? 'alias-conflict' : values[0];
}

// Normalize one projection row. Returns null only when the row carries no
// usable 6-digit code; otherwise returns an observation whose invalid parts
// are null with a stable invalidReason (never zero-filled).
function normalizeQuoteRow(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  const code = typeof row.code === 'string' ? row.code : typeof row.symbol === 'string' ? row.symbol : null;
  if (!code || !CODE_OK.test(code)) return null;
  const observation = {code, priceCents: null, price: null, quoteAt: null, source: null,
    priceBasis: priceBasisOf(row), invalidReason: null};
  if (row.code != null && row.symbol != null && row.code !== row.symbol) {
    observation.invalidReason = 'code-alias-conflict';
    return observation;
  }
  for (const key of SOURCE_ALIASES) {
    if (typeof row[key] === 'string' && row[key].trim()) { observation.source = row[key].trim(); break; }
  }
  const priceKeys = presentAliases(row, PRICE_ALIASES);
  const prices = priceKeys.map(key => row[key]);
  if (!priceKeys.length) observation.invalidReason = 'price-missing';
  else if (prices.some(price => typeof price !== 'number' || !Number.isFinite(price) || price <= 0)) {
    observation.invalidReason = 'price-non-positive';
  } else if (new Set(prices).size > 1) observation.invalidReason = 'price-alias-conflict';
  else {
    const cents = priceToTickCents(prices[0]);
    if (cents === null) observation.invalidReason = 'price-not-tick-aligned';
    else { observation.priceCents = cents; observation.price = cents / 100; }
  }
  const timeKeys = presentAliases(row, TIME_ALIASES);
  const instants = timeKeys.map(key => normalizeQuoteAtMs(row[key]));
  if (!timeKeys.length) observation.invalidReason ||= 'quote-at-missing';
  else if (instants.some(at => at === null)) observation.invalidReason ||= 'quote-at-invalid';
  else if (new Set(instants).size > 1) observation.invalidReason ||= 'quote-at-alias-conflict';
  else observation.quoteAt = instants[0];
  if (observation.priceBasis === 'alias-conflict') {
    observation.priceBasis = 'unknown';
    observation.invalidReason ||= 'price-basis-alias-conflict';
  } else if (observation.priceBasis === 'unknown') observation.invalidReason ||= 'price-basis-invalid';
  return observation;
}

function normalizeView(view) {
  if (!view || typeof view !== 'object' || typeof view.view !== 'string' || !view.view.trim()) {
    throw TypeError('quote SSOT audit view requires a view name');
  }
  const rows = view.rows ?? view.items;
  if (!Array.isArray(rows)) throw TypeError(`quote SSOT audit view ${view.view} requires rows/items array`);
  const byCode = new Map();
  let invalidRows = 0;
  for (const row of rows) {
    const observation = normalizeQuoteRow(row);
    if (!observation) { invalidRows++; continue; }
    const prior = byCode.get(observation.code);
    if (!prior) { byCode.set(observation.code, {...observation, duplicateCount: 1, sources: observation.source ? [observation.source] : []}); continue; }
    prior.duplicateCount++;
    if (observation.source && !prior.sources.includes(observation.source)) prior.sources.push(observation.source);
    // Duplicate口径: identical duplicates (same cents, instant, basis) dedupe
    // to one observation; disagreeing duplicates make the view's observation
    // unknown instead of letting either row win by position.
    const identical = !prior.invalidReason && !observation.invalidReason &&
      prior.priceCents === observation.priceCents && prior.quoteAt === observation.quoteAt &&
      prior.priceBasis === observation.priceBasis;
    if (!identical && !prior.invalidReason) {
      prior.invalidReason = 'duplicate-code-conflict';
      prior.priceCents = null; prior.price = null; prior.quoteAt = null;
    }
  }
  return {
    view: view.view,
    asOf: normalizeQuoteAtMs(view.asOf),
    snapshotVersion: typeof view.snapshotVersion === 'string' || Number.isSafeInteger(view.snapshotVersion)
      ? view.snapshotVersion : null,
    rowCount: rows.length,
    invalidRows,
    duplicateCodes: [...byCode.values()].filter(row => row.duplicateCount > 1).map(row => row.code),
    byCode,
  };
}

function classify(code, views) {
  const observations = {};
  const reasons = [];
  const valid = [];
  for (const view of views) {
    const row = view.byCode.get(code);
    if (!row) {
      observations[view.view] = {present: false, priceCents: null, price: null, quoteAt: null,
        source: null, sources: [], priceBasis: null, duplicateCount: 0, invalidReason: 'missing-in-view'};
      reasons.push(`missing-in-${view.view}`);
      continue;
    }
    observations[view.view] = {present: true, priceCents: row.priceCents, price: row.price,
      quoteAt: row.quoteAt, source: row.source, sources: row.sources, priceBasis: row.priceBasis,
      duplicateCount: row.duplicateCount, invalidReason: row.invalidReason};
    if (row.invalidReason) reasons.push(`${view.view}:${row.invalidReason}`);
    else valid.push({view: view.view, ...row});
  }
  const quoteAts = valid.map(row => row.quoteAt);
  const cents = valid.map(row => row.priceCents);
  const base = {code, observations,
    quoteAtSpreadMs: valid.length > 1 ? Math.max(...quoteAts) - Math.min(...quoteAts) : null,
    priceSpreadCents: valid.length > 1 ? Math.max(...cents) - Math.min(...cents) : null};
  if (valid.length !== views.length) return {...base, status: 'unknown', reasons};
  // A common basis is necessary even when nominal prices happen to match
  // or the views are skewed. Equal numbers cannot prove equal adjustment.
  const knownBases = valid.map(row => row.priceBasis).filter(basis => KNOWN_BASES.has(basis));
  if (new Set(knownBases).size > 1) return {...base, status: 'unknown', reasons: ['price-basis-mismatch']};
  // Same-instant disagreement is a conflict even when another view is skewed;
  // differing known price bases make the comparison undecidable instead,
  // mirroring market-evidence.js projectCardPrices().
  for (let i = 0; i < valid.length; i++) for (let j = i + 1; j < valid.length; j++) {
    const a = valid[i], b = valid[j];
    if (a.quoteAt !== b.quoteAt || a.priceCents === b.priceCents) continue;
    reasons.push(`same-quote-at-price-conflict:${a.view}/${b.view}`);
  }
  if (reasons.length) return {...base, status: 'conflict', reasons};
  if (new Set(quoteAts).size === 1) return {...base, status: 'consistent', reasons: []};
  return {...base, status: 'time-skew', reasons: ['quote-at-differs']};
}

// views: [{view, asOf?, snapshotVersion?, rows|items}] with at least two
// distinctly named views. options.codes optionally restricts the抽查 set;
// without it the universe is the union of codes across views, so a code
// absent from any view is unknown rather than silently dropped.
function auditQuoteSsot(views, {codes} = {}) {
  if (!Array.isArray(views) || views.length < 2) {
    throw TypeError('quote SSOT audit requires at least two view snapshots');
  }
  const normalized = views.map(normalizeView);
  if (new Set(normalized.map(view => view.view)).size !== normalized.length) {
    throw TypeError('quote SSOT audit view names must be distinct');
  }
  let universe;
  if (codes !== undefined) {
    if (!Array.isArray(codes) || codes.some(code => typeof code !== 'string' || !CODE_OK.test(code))) {
      throw TypeError('quote SSOT audit codes must be 6-digit strings');
    }
    universe = [...new Set(codes)];
  } else {
    universe = [...new Set(normalized.flatMap(view => [...view.byCode.keys()]))];
  }
  const rows = universe.sort().map(code => classify(code, normalized));
  const summary = {codes: rows.length, consistent: 0, timeSkew: 0, conflict: 0, unknown: 0};
  for (const row of rows) summary[row.status === 'time-skew' ? 'timeSkew' : row.status]++;
  return {
    schemaVersion: 1,
    diagnosticOnly: true,
    canTrade: false,
    views: normalized.map(({byCode, ...view}) => view),
    summary,
    rows,
  };
}

module.exports = {auditQuoteSsot, normalizeQuoteAtMs, normalizeQuoteRow};
