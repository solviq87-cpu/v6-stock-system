'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ledger = require('../src/core/wb129-learning-ledger.cjs');
const root = path.resolve(__dirname, '../..');

test('WB122 prefix replay never imports later receipts, an ambiguous quote or an unavailable review return', t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-replay-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const dir = path.join(tmp, 'docs', 'validation');
  const gaps = path.join(tmp, 'V6_BO', 'docs', 'validation', 'factor-learning-captures');
  fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(gaps, { recursive: true });
  const original = file => path.join(root, 'docs', 'validation', file);
  const copy = file => fs.copyFileSync(original(file), path.join(dir, file));
  const source = 'fayo-wb122-real-market-input-20261225.json';
  const wb = 'fayo-wb128-real-verification-20261226.json';
  copy('fayo-wb124-phoenix-backend-interface-20261225.json');
  copy('fayo-c22-six-strategy-backtest-20261220.json');
  const raw = JSON.parse(fs.readFileSync(original(source)));
  const book = JSON.parse(fs.readFileSync(original(wb)));
  const history = book.learning.dailyLearning;
  history.dailyReport = history.dailyReport.slice(0, 3);
  const [first, second, third] = history.dailyReport.map(r => r.day);
  raw.tradeDates = raw.tradeDates.filter(d => d <= third);
  for (const s of raw.stocks) s.bars = s.bars.filter(b => b.date <= third);
  const row = i => raw.stocks[i].bars.find(b => b.date === second);
  raw.stocks[0].bars = raw.stocks[0].bars.filter(b => b.date !== second);
  row(1).observedAt = second + 'T16:00:00.001+08:00';
  raw.stocks[2].bars.push({ ...row(2) });
  row(3).symbol = raw.stocks[0].symbol;
  row(4).observedAt = second + 'T16:00:00+08:00';
  row(5).knownAt = second + ' 15:00:00+08:00';
  fs.writeFileSync(path.join(dir, source), JSON.stringify(raw));
  fs.writeFileSync(path.join(dir, wb), JSON.stringify(book));
  for (const name of ['cohort-' + third, 'capture-gap-' + third, 'capture-attempt-' + third + '-blocked'])
    fs.writeFileSync(path.join(gaps, name + '.json'), '{}');

  const result = ledger.buildLearningDailyLedger(tmp);
  const [a, b, c] = result.dailyReports;
  assert.equal(a.recovered.lastValidAt, first + 'T07:00:00.000Z');
  assert.equal(a.competition.lastEvidenceDay, null);
  assert.equal(a.competition.excludedFuture, null);
  assert.equal(a.recovered.autoRecaptureAction, 'establish-capture-accumulation-start');
  assert.deepEqual(a.recovered.captureGaps, { partialDays: [], attemptDays: [], recordedGapDays: [] });
  assert.equal(c.recovered.autoRecaptureAction, 'inspect-partial-capture');
  assert.deepEqual(c.recovered.captureGaps.partialDays, [third]);
  assert.equal(b.maturityLabels.review[1].originalEngineReceipt.status, 'invalid-bar');
  for (const r of b.maturityLabels.review[1].sample) {
    assert.equal(r.barValid, false); assert.equal(r.grossPriceChangePct, null);
  }
  assert.equal(b.dailyLearningContent.icWindow.pairsByFactor.qlib_vsumd20, 18);
  assert.equal(b.maturityLabels.research[1].unavailableKinds['missing-or-suspended'], 5);
  assert.equal(b.newValidSamples.today, 19);
  assert.equal(b.newValidSamples.excludedUnavailableOrFuture,
    Object.values(b.maturityLabels.research).reduce((n, r) => n + r.unavailable, 0));
  const query = ledger.queryLearningDailyHistory(result, {day: second}).rows[0];
  assert.equal(query.reportBasis, 'historical-replay-only');
  assert.equal(query.completedAtBasis, 'historical-diagnostic-clock');
  assert.equal(query.completedAt, second + 'T07:11:00.000Z');
  assert.equal(query.recovered.lastValidAt, second + 'T08:00:00.000Z');
  assert.ok(query.recovered.lastValidAt <= query.reportAsOf);
  assert.equal(query.actualLearningCompletedAt, null);
  assert.equal(query.actualLearningSamples, null);
  assert.equal(query.newValidSamples.historicalReplayOnly, true);
});

test('C22 maturity uses the same security window and hides future signals and counts', () => {
  const ctx = ledger.loadContext(root), signal = ctx.c22.signals[0];
  const i = ctx.dates.indexOf(signal.entryDay);
  ctx.c22.signals = [signal];
  const early = ledger.competitionThrough(ctx, ctx.dates[i + 3]);
  assert.equal(early.lastEvidenceDay, null); assert.equal(early.excludedFuture, null);
  assert.equal(ledger.competitionThrough(ctx, ctx.dates[i + 4]).samples, 1);
  ctx.c22.perCode.find(p => p.code === signal.code).windowEnd = ctx.dates[i + 3];
  assert.equal(ledger.competitionThrough(ctx, ctx.dates[i + 4]).samples, 0);
});
