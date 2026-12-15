'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {execFileSync} = require('node:child_process');
const {buildQuoteSsotDiagnostic} = require('../src/core/quote-ssot-diagnostic');
const {operationalHealthFailures} = require('../src/core/operational-health-failures');

const at = Date.parse('2026-12-15T10:00:00+08:00');
const views = (cardPrice, poolAt = at) => [
  {view: 'card', asOf: at + 1000, snapshotVersion: 'card-v1',
    rows: [{code: '600001', price: cardPrice, quoteAt: at, quoteSource: 'tencent'}]},
  {view: 'detail', asOf: at + 2000,
    rows: [{code: '600001', price: 10.25, quoteAt: at, quoteSource: 'tencent'}]},
  {view: 'opportunity-pool', asOf: at + 3000,
    items: [{code: '600001', currentPrice: 10.25, currentQuoteAt: poolAt, currentQuoteSource: 'eastmoney'}]},
];

test('diagnostic reports three views asOf/sources and stays out of decision chain', () => {
  const report = buildQuoteSsotDiagnostic(views(10.25), {now: at + 5000});
  assert.equal(report.diagnosticOnly, true);
  assert.equal(report.canTrade, false);
  assert.equal(report.decisionChain, false);
  assert.equal(report.generatedAt, at + 5000);
  assert.deepEqual(report.views.map(v => [v.view, v.asOf, v.sources]), [
    ['card', at + 1000, ['tencent']],
    ['detail', at + 2000, ['tencent']],
    ['opportunity-pool', at + 3000, ['eastmoney']],
  ]);
  assert.equal(report.summary.consistent, 1);
  assert.deepEqual(report.alert, {level: 'none', reason: null, conflictCodes: []});
});

test('only same-instant conflict alerts; time-skew and unknown do not', () => {
  const conflict = buildQuoteSsotDiagnostic(views(10.26), {now: at + 5000});
  assert.equal(conflict.alert.level, 'alert');
  assert.deepEqual(conflict.alert.conflictCodes, ['600001']);
  const skewed = buildQuoteSsotDiagnostic(views(10.25, at + 5000), {now: at + 9000});
  assert.equal(skewed.rows[0].status, 'time-skew');
  assert.equal(skewed.alert.level, 'none');
  const missing = views(10.25); missing[2].items = [];
  const unknown = buildQuoteSsotDiagnostic(missing, {now: at + 5000});
  assert.equal(unknown.rows[0].status, 'unknown');
  assert.equal(unknown.alert.level, 'none');
});

test('health consumer surfaces conflict only, fixed label, recent diagnostic only', () => {
  const now = at + 5000;
  const conflict = buildQuoteSsotDiagnostic(views(10.26), {now});
  const rows = operationalHealthFailures({quoteSsot: conflict, now});
  assert.equal(rows.length, 1);
  assert.match(rows[0], /报价SSOT冲突/);
  assert.match(rows[0], /不修正报价/);
  const skewed = buildQuoteSsotDiagnostic(views(10.25, at + 5000), {now});
  assert.deepEqual(operationalHealthFailures({quoteSsot: skewed, now}), []);
  // Stale or non-diagnostic input never alerts.
  assert.deepEqual(operationalHealthFailures({quoteSsot: conflict, now: now + 16 * 60 * 1000}), []);
  assert.deepEqual(operationalHealthFailures({quoteSsot: {summary: {conflict: 3}, generatedAt: now}, now}), []);
  assert.deepEqual(operationalHealthFailures({now}), []);
});

test('CLI entry is read-only: exit 2 on conflict, 0 otherwise, input untouched', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssot-diag-'));
  const script = path.resolve(__dirname, '../scripts/quote-ssot-diagnostic.js');
  const runCli = payload => {
    const file = path.join(dir, 'views.json');
    fs.writeFileSync(file, JSON.stringify(payload));
    const before = fs.readFileSync(file, 'utf8');
    let status = 0, stdout = '';
    try { stdout = execFileSync(process.execPath, [script, file], {encoding: 'utf8'}); }
    catch (e) { status = e.status; stdout = e.stdout; }
    assert.equal(fs.readFileSync(file, 'utf8'), before);
    return {status, report: JSON.parse(stdout)};
  };
  const ok = runCli({views: views(10.25)});
  assert.equal(ok.status, 0);
  assert.equal(ok.report.alert.level, 'none');
  const bad = runCli(views(10.26));
  assert.equal(bad.status, 2);
  assert.equal(bad.report.alert.level, 'alert');
  fs.rmSync(dir, {recursive: true, force: true});
});
