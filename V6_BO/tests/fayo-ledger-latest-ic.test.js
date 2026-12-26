'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const ledger = require('../src/core/wb129-learning-ledger.cjs');
const root = path.resolve(__dirname, '../..');

// Independent oracle on WB122 archived volumes, no existing factor or rank code.
function historicalVsumdIC(ctx, target) {
  const i = ctx.dates.indexOf(target);
  const x = [], y = [];
  for (const bars of ctx.bySym.values()) {
    const v = ctx.dates.slice(i - 21, i).map(d => bars.get(d).volume);
    const distance = v.slice(1).reduce((a,b,k) => a + Math.abs(b - v[k]), 0);
    if (!distance) continue;
    x.push((v[20] - v[0]) / distance);
    y.push(bars.get(target).close / bars.get(ctx.dates[i - 1]).close - 1);
  }
  const norm = values => {
    const centered = values.map(v => values.reduce((a,b) => a + Math.sign(v - b), 0));
    const length = Math.hypot(...centered);
    return centered.map(v => v / length);
  };
  const returns = norm(y);
  return norm(x).reduce((acc, v, j) => acc + v * returns[j], 0);
}

test('日报及按日查询仅显示目标日成熟的 RankIC，逐日独立复算', () => {
  const ctx = ledger.loadContext(root);
  const book = ledger.buildLearningDailyLedger(root);
  assert.equal(book.dailyReports[0].dailyLearningContent.icDiagnostics, null);
  const reports = book.dailyReports.slice(1);
  assert.equal(reports.length, 108);
  for (const { day, dailyLearningContent: data } of reports) {
    const expected = historicalVsumdIC(ctx, day);
    const actual = data.icDiagnostics.qlib_vsumd20;
    assert.ok(Math.abs(actual - expected) < 1e-12, day + ' IC ' + actual + ' expected ' + expected);
  }
  for (const { day, dailyLearningContent: data } of reports) {
    const row = ledger.queryLearningDailyHistory(book, { day }).rows[0];
    assert.equal(row.icWindow.featureDay, ctx.dates[ctx.dates.indexOf(day) - 1]);
    assert.equal(row.icWindow.targetDay, day);
    assert.equal(row.icWindow.pairsByFactor.qlib_vsumd20, 24);
    assert.deepEqual(row.icDiagnostics, data.icDiagnostics);
    assert.equal(row.completedAtBasis, 'historical-diagnostic-clock');
    assert.equal(row.actualLearningCompletedAt, null);
  }
});

test('迟报、无时区、未收盘、复权口径不符、源时钟倒置与缺失不得充入 IC 分母', () => {
  const ctx = ledger.loadContext(root), last = ctx.dates.at(-1);
  const bar = (k, offset = -1) => ctx.bySym.get(ctx.syms[k]).get(ctx.dates.at(offset));
  bar(0).observedAt = last + 'T15:11:01+08:00';
  bar(1).observedAt = last + 'T15:05:00';
  bar(2).closed = false;
  bar(3, -2).priceBasis = 'qfq';
  bar(4, -10).observedAt = last + 'T15:05:00+08:00';
  bar(5).knownAt = last + 'T15:01:00+08:00';
  delete bar(6).knownAt;
  bar(7).observedAt = last + 'T15:11:00+08:00';
  const ic = ledger.icSeries(ctx).at(-1);
  assert.equal(ic.pairs, 17);
  assert.equal(ic.pairsByFactor.qlib_vsumd20, 17);
  assert.ok(Number.isFinite(ic.ic.qlib_vsumd20));
  for (const bars of ctx.bySym.values()) bars.get(last).closed = false;
  const unavailable = ledger.icSeries(ctx).at(-1);
  assert.equal(unavailable.pairs, 0);
  assert.equal(unavailable.ic.qlib_vsumd20, null);
});

test('健康诊断沿用源收盘时点，晚到行情不进入当日报表或前向标签', () => {
  const ctx = ledger.loadContext(root), last = ctx.dates.at(-1);
  const target = ctx.dates.at(-2);
  ctx.bySym.get(ctx.syms[0]).get(target).observedAt = target + 'T20:00:00+08:00';
  ctx.bySym.get(ctx.syms[0]).get(last).observedAt = last + 'T20:00:00+08:00';
  const health = ledger.healthSeries(ctx).at(-1);
  const evidence = Object.values(health.rows[1].factorEvidence)[0];
  assert.equal(evidence.timestamp, Date.parse(last + 'T15:00:00+08:00'));
  assert.equal(health.slim[0].validCount, 23);
  const queue = ledger.frozenSignalQueue(ctx);
  assert.ok(!queue.signals.some(s => s.signalDate === last && s.symbol === ctx.syms[0]));
  const obs = ledger.forwardForDay(ctx, queue, target);
  const outcomes = obs.records.filter(r => r.symbol === ctx.syms[0])
    .flatMap(r => r.windows).filter(w => w.targetDate === target);
  assert.ok(outcomes.length);
  for (const w of outcomes) {
    assert.equal(w.status, 'missing-or-suspended');
    assert.equal(w.priceReturnPct, null);
  }
});
