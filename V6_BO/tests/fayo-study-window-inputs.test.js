'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const C = require('../src/core/total-taskbook-closure-runtime.cjs');
const V = require('../src/core/taskbook-real-verification-runtime.cjs');
const I = require('../src/core/fayo-integration-runtime.cjs');
const root = path.resolve(__dirname, '../..');
const input = require('../../docs/validation/fayo-wb122-real-market-input-20261225.json');
const dates = input.tradeDates, last = dates.at(-1);
const stocks = input.stocks.slice(0, 7), symbols = stocks.map(s => s.symbol);
const [first, other] = symbols;
const original = new Map(stocks.map(s => [s.symbol, new Map(s.bars.map(b => [b.date, b]))]));
const ids = V.factorDefinitions(root).defs.map(d => d.id);
const learn = series => V.dailyLearning(root, dates, symbols, series, dates.length-2, ids).dailyReport;
const altered = patch => {
  const series = structuredClone(original);
  if (patch === null) series.get(first).delete(last);
  else Object.assign(series.get(first).get(last), patch);
  return series;
};

test('same-session foreign quote is a gap in every matured horizon, without changing prior signals', () => {
  const control = learn(original), absent = learn(altered(null));
  for (const patch of [{...original.get(other).get(last), symbol: other}, {code: other}, {exchange:'SZSE'}]) {
    const rows = learn(altered(patch)), final = rows.at(-1);
    assert.deepEqual(rows[0], control[0]);
    assert.equal(final.newSamples.signalsFrozen, symbols.length-1);
    assert.equal(final.returnDrift.excludedLabels, 6);
    assert.deepEqual(final.returnDrift, absent.at(-1).returnDrift);
    assert.deepEqual(final.factorEffect, absent.at(-1).factorEffect);
    assert.ok(Object.values(final.returnDrift.byHorizon).every(x => x.observed === symbols.length-1));
  }
});

test('out-of-sample IC cannot use a later or foreign target close that daily research excluded', () => {
  const measure = map => V.verifyFactors(root, dates, symbols, map, input.splitDay).outOfSample.perFactor;
  const normal = measure(original), gap = measure(altered(null));
  assert.notDeepEqual(normal, gap);
  const target = original.get(other).get(last);
  for (const patch of [{...target, symbol:other}, {...target,observedAt:last+'T15:10:01.001+08:00'}])
    assert.deepEqual(measure(altered(patch)), gap);
  assert.deepEqual(measure(altered({observedAt:last+'T15:10:01.000+08:00'})), normal);
});

test('the read-only learning and verification views do not invent IC drift from missing observations', () => {
  const dailyReport = learn(original), dailyLearning = {dailyReport};
  const learning = {dailyLearning, factorHealth:{lastDay:last,factors:dailyReport.at(-1).health},
    dailyReport:dailyReport.map(r => ({day:r.day,inputQuality:r.health,version:r.version.versionId}))};
  const taskbook = {learning,verification:{dailyLearning}}, before = JSON.stringify(taskbook);
  const read = query => {
    const reply = I.replyFor(root,C.ROUTE,new URL(C.ROUTE+query,'http://localhost'),'edit',{taskbook});
    assert.equal(reply.status,200);
    return JSON.parse(JSON.stringify(reply.body));
  };
  const detail = read('?view=detail');
  for (const body of [detail.learning,detail.verification,read('?section=learning').data,read('?section=verification').data]) {
    const [firstDay, next] = body.dailyLearning.dailyReport;
    assert.ok(firstDay.health.every(r => r.meanShift === null));
    const absent = next.health.find(r => r.factorId === 'amihud_illiq20_rmb');
    assert.equal(absent.meanIC, null);
    assert.equal(absent.meanShift, null);
    const measured = next.health.find(r => r.factorId === 'qlib_cord20');
    const prior = firstDay.health.find(r => r.factorId === measured.factorId);
    assert.equal(measured.meanShift, +(measured.meanIC-prior.meanIC).toFixed(6));
    if (body.dailyReport) {
      assert.deepEqual(body.dailyReport[0].inputQuality,firstDay.health);
      assert.deepEqual(body.dailyReport[1].inputQuality,next.health);
      assert.deepEqual(body.factorHealth.factors,next.health);
    }
  }
  assert.equal(JSON.stringify(taskbook),before);
});
