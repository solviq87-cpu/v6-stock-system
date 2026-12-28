'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const ledger = require('../src/core/wb129-learning-ledger.cjs');

test('C23 研究、复盘和历史查询不能跨过未解决的公司行动或窗口缺口', t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-ledger-event-'));
  t.after(() => fs.rmSync(tmp, {recursive: true, force: true}));
  const dir = path.join(tmp, 'docs', 'validation');
  fs.mkdirSync(dir, {recursive: true});
  const original = file => path.resolve(__dirname, '../../docs/validation', file);
  const inputFile = 'fayo-wb122-real-market-input-20261225.json';
  const logFile = 'fayo-wb128-real-verification-20261226.json';
  const raw = JSON.parse(fs.readFileSync(original(inputFile)));
  const log = JSON.parse(fs.readFileSync(original(logFile)));
  for (const file of ['fayo-wb124-phoenix-backend-interface-20261225.json', 'fayo-c22-six-strategy-backtest-20261220.json'])
    fs.copyFileSync(original(file), path.join(dir, file));
  // Limit the replay to a single 6-session block. The next signal has not been frozen.
  const history = log.learning.dailyLearning;
  history.dailyReport = history.dailyReport.slice(0, 6);
  const days = history.dailyReport.map(r => r.day);
  const middle = days[3], target = days[5];
  raw.tradeDates = raw.tradeDates.filter(d => d <= target);
  for (const s of raw.stocks) s.bars = s.bars.filter(b => b.date <= target);
  const row = (i, d = middle) => raw.stocks[i].bars.find(b => b.date === d);
  // Controls use untouched archive prices. Only these six input records are perturbed in memory.
  row(0).corporateAction = { type: 'cash-and-shares', source: 'isolated', netCashPerShare: 0.1,
    shareMultiplier: 1, referenceClose: 10, publishedAt: middle + 'T09:00:00+08:00',
    cashDate: middle, sharesAvailableDate: middle };
  row(1).corporateAction = true;
  row(2).suspended = true;
  const originalObservation = row(3).observedAt;
  row(3).observedAt = middle + 'T18:00:00+08:00';
  raw.stocks[4].bars = raw.stocks[4].bars.filter(b => b.date !== middle);
  row(5, target).corporateAction = { type: 'unknown' };
  row(6).corporateAction = false;
  fs.writeFileSync(path.join(dir, inputFile), JSON.stringify(raw));
  fs.writeFileSync(path.join(dir, logFile), JSON.stringify(log));

  const book = ledger.buildLearningDailyLedger(tmp);
  const first = book.dailyReports[1], last = book.dailyReports[5];
  const observed = last.maturityLabels.research[5];
  const review = last.maturityLabels.review[5];
  const query = ledger.queryLearningDailyHistory(book, { day: target }).rows[0];
  t.diagnostic(JSON.stringify({source: raw.source, day: target, observed,
    h1: first.maturityLabels.research[1].observed, sample: review.sample,
    engine: review.originalEngineReceipt, training: last.maturityLabels.trainingEligibleRecords,
    IC: last.dailyLearningContent.icWindow.pairsByFactor.qlib_vsumd20, historical: query.newValidSamples}));
  assert.equal(first.maturityLabels.research[1].observed, 24);
  assert.equal(observed.observed, 18);
  assert.equal(observed.unavailableKinds['corporate-action-unresolved'], 3);
  assert.equal(observed.unavailable, 6);
  assert.equal(review.originalEngineReceipt.status, 'invalid-bar');
  assert.equal(review.sample.length, 3);
  for (const sample of review.sample) {
    assert.equal(sample.barValid, false);
    assert.equal(sample.grossPriceChangePct, null);
  }
  assert.equal(query.newValidSamples.today, 18);
  assert.equal(last.maturityLabels.trainingEligibleRecords, 42);
  assert.equal(query.newValidSamples.cumulativeThroughDay, 42);
  // The 18:00 receipt missed its own day's frozen panel. It must not
  // reappear in the following day's 21-bar volume change calculation.
  assert.equal(raw.stocks.length, 24);
  assert.equal(last.dailyLearningContent.icWindow.pairsByFactor.qlib_vsumd20, 18);
  assert.equal(query.actualLearningSamples, null);
  assert.equal(last.version.productionWeightsChanged, false);

  const ctx = ledger.loadContext(tmp), queue = ledger.frozenSignalQueue(ctx);
  const rawView = ledger.forwardForDay(ctx, queue, target);
  const h5 = rawView.records.map(r => r.windows.find(w => w.tradingDays === 5));
  for (const w of h5.slice(0, 6)) assert.equal(w.priceReturnPct, null);
  assert.equal(h5[6].status, 'observed');
  assert.equal(rawView.groups[0].windows.find(w => w.tradingDays === 5).observedCount, 18);

  // Hold all five other defects constant. The original 19-pair reference
  // must be reached with the archived receipt or at the exact cut-off.
  const featureDay = days[4];
  function pairsAt(observedAt) {
    row(3).observedAt = observedAt;
    fs.writeFileSync(path.join(dir, inputFile), JSON.stringify(raw));
    const ctx = ledger.loadContext(tmp);
    const ic = ledger.icSeries(ctx).find(x => x.day === featureDay && x.next === target);
    const pairs = ic.pairsByFactor.qlib_vsumd20;
    const without = ledger.icSeries({...ctx, syms: ctx.syms.filter(s => s !== raw.stocks[3].symbol)});
    assert.equal(without.find(x => x.next === target).pairsByFactor.qlib_vsumd20, 18);
    return pairs;
  }
  assert.equal(pairsAt(middle + 'T15:10:01.001+08:00'), 18);
  assert.equal(pairsAt(middle + 'T15:10:01.000+08:00'), 19);
  assert.equal(pairsAt(originalObservation), 19);
  const restored = ledger.buildLearningDailyLedger(tmp).dailyReports[5];
  assert.equal(restored.dailyLearningContent.icWindow.pairsByFactor.qlib_vsumd20, 19);
  assert.equal(restored.version.productionWeightsChanged, false);
});
