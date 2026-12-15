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
    outsideRange: 2, inconsistentZero: 1, invalidValues: 1});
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
  fs.rmSync(dir, {recursive: true, force: true});
});
