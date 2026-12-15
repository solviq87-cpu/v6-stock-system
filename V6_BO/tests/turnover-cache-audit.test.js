'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {execFileSync} = require('node:child_process');
const {scanTurnoverCache} = require('../src/core/turnover-cache-audit');

const entries = () => [
  {code: '600001', date: '2026-12-14', source: 'cache-a', low: 9, high: 11, volume: 10000, amount: 100000},
  {code: '600002', date: '2026-12-14', source: 'cache-a', low: 9, high: 11, volume: 10000, amount: 150000},
  {code: '600003', date: '2026-12-14', low: 9, high: 11, volume: 0, amount: 0},
  {code: '600004', date: '2026-12-14', low: 9, high: 11, volume: 0, amount: 100},
  {code: '600005', date: '2026-12-14', bar: {low: 9, high: 11, volume: 10.5, amount: 100}},
  {code: '600006', date: '2026-12-14', low: 9, high: 11, volume: 10000, amount: 100},
];

test('scan lists only suspected wrong-volume entries, read-only, input unmutated', () => {
  const input = entries();
  const snapshot = JSON.stringify(input);
  const report = scanTurnoverCache(input);
  assert.equal(JSON.stringify(input), snapshot);
  assert.equal(report.readOnly, true);
  assert.equal(report.mutated, false);
  assert.equal(report.canTrade, false);
  assert.equal(report.disposition, 'report-only-production-disposition-by-owner');
  assert.deepEqual(report.summary, {entries: 6, inRange: 1, noTrades: 1, suspects: 4,
    outsideRange: 2, inconsistentZero: 1, invalidValues: 1, uncomparable: 0});
  assert.deepEqual(report.suspects.map(s => s.code).sort(),
    ['600002', '600004', '600005', '600006']);
  const worst = report.suspects[0];
  assert.ok(worst.deviationBps > 0);
  const invalid = report.suspects.find(s => s.code === '600005');
  assert.equal(invalid.status, 'invalid-values');
  assert.equal(invalid.volume, 10.5);
  assert.equal(invalid.vwap, null);
});

test('clean cache lists nothing; malformed input throws instead of guessing', () => {
  const report = scanTurnoverCache([entries()[0], entries()[2]]);
  assert.equal(report.summary.suspects, 0);
  assert.deepEqual(report.suspects, []);
  assert.throws(() => scanTurnoverCache(null), /entries array/);
  assert.throws(() => scanTurnoverCache({}), /entries array/);
  // A non-object entry is listed as invalid, never silently dropped.
  const odd = scanTurnoverCache([null]);
  assert.equal(odd.summary.invalidValues, 1);
  assert.equal(odd.suspects[0].code, null);
});

test('explicit lots, scaled amount and adjusted prices are not wrong-volume suspects', () => {
  const bar = {low: 9, high: 11, volume: 1000, amount: 10000,
    volumeUnit: 'shares', amountUnit: 'CNY', priceBasis: 'unadjusted'};
  const badUnits = [
    {...bar, volume: 10, volumeUnit: 'lots', sharesPerLot: 100},
    {...bar, amount: 1, amountUnit: 'CNY10000'},
    {...bar, amount: 20000, priceBasis: 'qfq'},
  ];
  const input = [bar, ...badUnits];
  const before = structuredClone(input);
  const report = scanTurnoverCache(input);
  assert.deepEqual(input, before);
  assert.equal(report.summary.inRange, 1);
  assert.equal(report.summary.suspects, 0);
  assert.equal(report.summary.uncomparable, 3);
  assert.deepEqual(report.uncomparable.map(row => [row.low, row.high, row.volume, row.amount, row.status, row.vwap]),
    badUnits.map(row => [row.low, row.high, row.volume, row.amount, 'uncomparable', null]));
  assert.deepEqual(report.uncomparable.map(row => row.reasons),
    [['unsupported-volume-unit'], ['unsupported-amount-unit'], ['unsupported-price-basis']]);
  assert.deepEqual(report.uncomparable[0].metadata.entry,
    {volumeUnit: 'lots', sharesPerLot: 100, amountUnit: 'CNY', priceBasis: 'unadjusted'});
});

test('all declared aliases are checked across a wrapped entry and its bar', () => {
  const raw = {low: 9, high: 11, volume: 1000, amount: 10000,
    volumeUnit: 'shares', amountUnit: 'CNY', priceAdjustment: {mode: 'unadjusted'}};
  const report = scanTurnoverCache([
    {volumeUnit: 'shares', amountUnit: 'CNY', priceBasis: 'unadjusted', bar: raw},
    {volumeUnit: 'lots', lotSize: 100, amountUnit: 'CNY', priceBasis: 'unadjusted',
      bar: {...raw, quoteUnits: {amount: 'CNY10000'}, adjust: 'qfq'}},
    {bar: {...raw, amountUnit: null}},
    {bar: {...raw, amountBasis: 'adjusted-turnover'}},
    {...raw, priceAdjustment: {mode: 'unadjusted', provider: 'eastmoney-public-history-fqt-1'}},
    {low: 9, high: 11, volume: 1000, amount: 10000, fqt: {toString: 0}},
  ]);
  assert.equal(report.summary.inRange, 1);
  assert.equal(report.summary.uncomparable, 5);
  assert.equal(report.summary.suspects, 0);
  const [conflict, unknown, amountBasis, vendorConflict, malformed] = report.uncomparable;
  assert.deepEqual(conflict.reasons, ['conflicting-volume-unit', 'conflicting-amount-unit', 'conflicting-price-basis']);
  assert.deepEqual(conflict.metadata.entry,
    {volumeUnit: 'lots', lotSize: 100, amountUnit: 'CNY', priceBasis: 'unadjusted'});
  assert.deepEqual(conflict.metadata.bar, {volumeUnit: 'shares', amountUnit: 'CNY', quoteUnits: {amount: 'CNY10000'},
    priceAdjustment: {mode: 'unadjusted'}, adjust: 'qfq'});
  assert.deepEqual(unknown.reasons, ['unknown-amount-unit']);
  assert.deepEqual(amountBasis.reasons, ['unsupported-amount-basis']);
  assert.deepEqual(vendorConflict.reasons, ['conflicting-price-basis']);
  assert.deepEqual(malformed.reasons, ['unknown-price-basis']);
});

test('CLI entry only reads: exit 2 with suspects, 0 clean, file untouched', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'turnover-audit-'));
  const script = path.resolve(__dirname, '../scripts/turnover-cache-audit.js');
  const runCli = payload => {
    const file = path.join(dir, 'cache.json');
    fs.writeFileSync(file, JSON.stringify(payload));
    const before = fs.readFileSync(file, 'utf8');
    let status = 0, stdout = '';
    try { stdout = execFileSync(process.execPath, [script, file], {encoding: 'utf8'}); }
    catch (e) { status = e.status; stdout = e.stdout; }
    assert.equal(fs.readFileSync(file, 'utf8'), before);
    assert.deepEqual(fs.readdirSync(dir), ['cache.json']);
    return {status, report: JSON.parse(stdout)};
  };
  const bad = runCli({entries: entries()});
  assert.equal(bad.status, 2);
  assert.equal(bad.report.summary.suspects, 4);
  const ok = runCli([entries()[0]]);
  assert.equal(ok.status, 0);
  assert.equal(ok.report.summary.suspects, 0);
  const unknown = runCli({volumeUnit: 'lots', entries: [{...entries()[0], volumeUnit: 'shares'}]});
  assert.equal(unknown.status, 0);
  assert.equal(unknown.report.summary.suspects, 0);
  assert.equal(unknown.report.summary.inRange, 0);
  assert.equal(unknown.report.summary.uncomparable, 1);
  assert.deepEqual(unknown.report.uncomparable[0].metadata.export, {volumeUnit: 'lots'});
  fs.rmSync(dir, {recursive: true, force: true});
});
