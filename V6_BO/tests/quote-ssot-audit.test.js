'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const {auditQuoteSsot, normalizeQuoteAtMs} = require('../src/core/quote-ssot-audit');

const at = Date.parse('2026-12-15T10:00:00+08:00');
// Card/detail口径 (price/quoteAt/quoteSource) and radar口径
// (currentPrice/currentQuoteAt/currentQuoteSource) for the same security.
const card = (rows, extra = {}) => ({view: 'card', asOf: at + 1000, snapshotVersion: 'card-v1', rows, ...extra});
const detail = rows => ({view: 'detail', asOf: at + 1000, rows});
const pool = rows => ({view: 'opportunity-pool', asOf: at + 1000, items: rows});
const cardRow = (code, price, quoteAt = at) => ({code, price, quoteAt, quoteSource: 'tencent'});
const poolRow = (code, currentPrice, currentQuoteAt = at) =>
  ({code, currentPrice, currentQuoteAt, currentQuoteSource: 'tencent'});

test('same quoteAt and same price across card/detail/pool is consistent', () => {
  const report = auditQuoteSsot([
    card([cardRow('600001', 10.25)]),
    detail([{code: '600001', price: 10.25, vendorQuoteAt: at, quoteAt: at, quoteSource: 'tencent'}]),
    pool([poolRow('600001', 10.25)]),
  ]);
  assert.equal(report.diagnosticOnly, true);
  assert.equal(report.canTrade, false);
  assert.deepEqual(report.summary, {codes: 1, consistent: 1, timeSkew: 0, conflict: 0, unknown: 0});
  assert.equal(report.rows[0].status, 'consistent');
  assert.equal(report.rows[0].observations.card.priceCents, 1025);
  assert.equal(report.rows[0].quoteAtSpreadMs, 0);
  assert.deepEqual(report.views.map(view => view.view), ['card', 'detail', 'opportunity-pool']);
  assert.equal(report.views[0].snapshotVersion, 'card-v1');
});

test('same quoteAt with different price is a conflict, even with a skewed third view', () => {
  const report = auditQuoteSsot([
    card([cardRow('600001', 10.25), cardRow('600002', 10.25)]),
    detail([cardRow('600001', 10.26), cardRow('600002', 10.26)]),
    pool([poolRow('600001', 10.25), poolRow('600002', 10.30, at + 5000)]),
  ]);
  assert.deepEqual(report.rows.map(row => row.status), ['conflict', 'conflict']);
  assert.equal(report.summary.conflict, 2);
  assert.match(report.rows[0].reasons.join(','), /same-quote-at-price-conflict/);
  assert.equal(report.rows[0].priceSpreadCents, 1);
});

test('different quoteAt is time-skew, never misjudged as conflict', () => {
  const report = auditQuoteSsot([
    card([cardRow('600001', 10.25, at)]),
    detail([cardRow('600001', 10.40, at + 3000)]),
    pool([poolRow('600001', 10.25, at)]),
  ]);
  assert.equal(report.rows[0].status, 'time-skew');
  assert.equal(report.rows[0].quoteAtSpreadMs, 3000);
  assert.equal(report.rows[0].priceSpreadCents, 15);
  assert.deepEqual(report.rows[0].reasons, ['quote-at-differs']);
});

test('missing view, zero price and invalid quoteAt are unknown without zero-filling', () => {
  const report = auditQuoteSsot([
    card([cardRow('600001', 10.25), cardRow('600002', 0), cardRow('600003', 10.25, at + 0.5)]),
    detail([cardRow('600001', 10.25), cardRow('600002', 10.25), cardRow('600003', 10.25)]),
    pool([poolRow('600002', 10.25), poolRow('600003', 10.25)]),
  ]);
  assert.deepEqual(report.rows.map(row => row.status), ['unknown', 'unknown', 'unknown']);
  const [missing, zero, badTime] = report.rows;
  assert.equal(missing.observations['opportunity-pool'].present, false);
  assert.equal(missing.observations['opportunity-pool'].priceCents, null);
  assert.match(missing.reasons.join(','), /missing-in-opportunity-pool/);
  assert.equal(zero.observations.card.priceCents, null);
  assert.equal(zero.observations.card.price, null);
  assert.match(zero.reasons.join(','), /card:price-non-positive/);
  assert.equal(badTime.observations.card.quoteAt, null);
  assert.match(badTime.reasons.join(','), /card:quote-at-invalid/);
});

test('duplicate codes: identical duplicates dedupe, disagreeing duplicates are unknown', () => {
  const report = auditQuoteSsot([
    card([cardRow('600001', 10.25), cardRow('600001', 10.25),
      cardRow('600002', 10.25), cardRow('600002', 10.26)]),
    pool([poolRow('600001', 10.25), poolRow('600002', 10.25)]),
  ]);
  assert.deepEqual(report.rows.map(row => row.status), ['consistent', 'unknown']);
  assert.equal(report.rows[0].observations.card.duplicateCount, 2);
  assert.deepEqual(report.views[0].duplicateCodes, ['600001', '600002']);
  assert.match(report.rows[1].reasons.join(','), /card:duplicate-code-conflict/);
  assert.equal(report.rows[1].observations.card.priceCents, null);
});

test('alias disagreement and sub-cent prices are unknown, not repaired', () => {
  const report = auditQuoteSsot([
    card([
      {code: '600001', price: 10.25, vendorQuoteAt: at, quoteAt: at + 1000, quoteSource: 'tencent'},
      {code: '600002', price: 10.255, quoteAt: at, quoteSource: 'tencent'},
      {code: '600003', price: 10.25, currentPrice: 10.26, quoteAt: at, quoteSource: 'tencent'},
    ]),
    pool([poolRow('600001', 10.25), poolRow('600002', 10.25), poolRow('600003', 10.25)]),
  ]);
  assert.deepEqual(report.rows.map(row => row.status), ['unknown', 'unknown', 'unknown']);
  assert.match(report.rows[0].reasons.join(','), /quote-at-alias-conflict/);
  assert.match(report.rows[1].reasons.join(','), /price-not-tick-aligned/);
  assert.match(report.rows[2].reasons.join(','), /price-alias-conflict/);
});

test('known differing price bases at one instant are undecidable, same basis conflicts', () => {
  const report = auditQuoteSsot([
    card([{...cardRow('600001', 10.25), priceBasis: 'qfq'}, {...cardRow('600002', 10.25), priceBasis: 'qfq'}]),
    detail([{...cardRow('600001', 9.80), priceBasis: 'unadjusted'}, {...cardRow('600002', 9.80), priceBasis: 'qfq'}]),
  ]);
  assert.deepEqual(report.rows.map(row => row.status), ['unknown', 'conflict']);
  assert.deepEqual(report.rows[0].reasons, ['price-basis-mismatch']);
});

test('quoteAt normalization accepts millisecond instants and offset ISO, rejects guesses', () => {
  assert.equal(normalizeQuoteAtMs(at), at);
  assert.equal(normalizeQuoteAtMs('2026-12-15T10:00:00+08:00'), at);
  assert.equal(normalizeQuoteAtMs(Math.floor(at / 1000) * 1000 + 0.5), null);
  assert.equal(normalizeQuoteAtMs(0), null);
  assert.equal(normalizeQuoteAtMs(-at), null);
  assert.equal(normalizeQuoteAtMs('2026-12-15 10:00:00'), null);
  assert.equal(normalizeQuoteAtMs(null), null);
});

test('codes option restricts the抽查 set and malformed inputs throw', () => {
  const views = [card([cardRow('600001', 10.25), cardRow('600002', 10.25)]),
    pool([poolRow('600001', 10.25)])];
  const report = auditQuoteSsot(views, {codes: ['600001', '600001']});
  assert.deepEqual(report.rows.map(row => row.code), ['600001']);
  assert.equal(report.rows[0].status, 'consistent');
  assert.throws(() => auditQuoteSsot([card([])]), /at least two/);
  assert.throws(() => auditQuoteSsot([card([]), card([])]), /distinct/);
  assert.throws(() => auditQuoteSsot(views, {codes: ['bad']}), /6-digit/);
  assert.throws(() => auditQuoteSsot([{view: 'card'}, pool([])]), /rows\/items/);
});
