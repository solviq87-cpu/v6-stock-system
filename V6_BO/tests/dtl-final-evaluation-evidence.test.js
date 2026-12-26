'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { runCompleteWorkbench } = require('../src/core/complete-workbench');
const { buildFinalEvaluationEvidence } = require('../src/core/final-evaluation-evidence');

function history(stockCount = 1, dayCount = 43) {
  const bars = Array.from({ length: dayCount }, (_, i) => {
    const date = new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10);
    const breakoutDay = i === dayCount - 2;
    const close = 10 + (breakoutDay ? 1 : 0) + i / 100;
    return { date, open: close, high: close, low: close, close,
      volume: breakoutDay ? 200000 : 100000, amount: 1000000 };
  });
  const stocks = Array.from({ length: stockCount }, (_, i) => ({
    symbol: String(i + 1).padStart(6, '0'), market: 'main', volumeUnit: 'shares',
    bars: bars.map(bar => ({ ...bar })),
  }));
  return { source: 'fixture', asOf: bars.at(-1).date, stocks };
}

const breakout = 'playbook:platform_breakout';

function playbookPasses(input, day) {
  const at = Date.parse(day + 'T14:00:00+08:00');
  const features = Object.fromEntries(['lowVolatilityScore','roeQualityScore','resealScore','sealQualityScore'].map(field =>
    [field, { code:'000001', source:'fixture-provenance', evidenceId:field, unit:'score', value:90,
      observedAt:at, availableAt:at, recordedAt:at }]));
  const evidenceByDate = { [day]: { '000001': features } };
  return Object.fromEntries(runCompleteWorkbench({ history: input, evidenceByDate })
    .finalEvaluation80.historicalEvaluation80e.leafEvaluations.map(x => [x.declaredKey,x.pass]));
}

test('workbench dated-score playbook cannot use a bar first recorded after its evidence cutoff', () => {
  const input = history();
  const late = input.stocks[0].bars.at(-2);
  assert.equal(playbookPasses(input, late.date)['playbook:low_vol_quality'], 1);
  late.recordedAt = Date.parse(late.date + 'T16:00:00+08:00');
  const after = playbookPasses(input, late.date);
  assert.equal(after['playbook:low_vol_quality'], 0);
  assert.equal(after[breakout], 1);
  assert.equal(after['playbook:reseal_strength'], 1);
});

test('workbench dated-score playbook uses the current decision cutoff for earlier bars', () => {
  const input = history();
  const { bars } = input.stocks[0];
  const today = bars.at(-1);
  for (const bar of bars.slice(0, -1)) bar.recordedAt = Date.parse(bar.date + 'T16:00:00+08:00');
  today.recordedAt = Date.parse(today.date + 'T15:00:00+08:00');
  assert.equal(playbookPasses(input, today.date)['playbook:low_vol_quality'], 1);

  bars.at(-2).recordedAt = Date.parse(today.date + 'T14:00:00+08:00');
  assert.equal(playbookPasses(input, today.date)['playbook:low_vol_quality'], 1);
  bars.at(-2).recordedAt = Date.parse(today.date + 'T16:00:00+08:00');
  assert.equal(playbookPasses(input, today.date)['playbook:low_vol_quality'], 0);
});

test('workbench dated-score playbook admits a bar valid at decision time and expired by day end', () => {
  const input = history();
  const today = input.stocks[0].bars.at(-2);
  today.recordedAt = Date.parse(today.date + 'T15:00:00+08:00');
  today.expiresAt = Date.parse(today.date + 'T18:00:00+08:00');
  const atClose = playbookPasses(input, today.date);
  assert.equal(atClose['playbook:low_vol_quality'], 1);
  assert.equal(atClose[breakout], 0);
});

test('the original 3000-cell budget covers the entire symbol-date traversal', () => {
  const input = history(95, 63);
  const native = { details: [], subStrategyDetails: [] };
  for (const { symbol, bars } of input.stocks) {
    for (const { date } of bars) {
      native.details.push({ symbol, date });
      native.subStrategyDetails.push({ symbol, date, subStrategies: [] });
    }
  }
  const report = buildFinalEvaluationEvidence(input, native);
  assert.ok(report.scope.evaluatedCells <= 3000, `evaluated ${report.scope.evaluatedCells}`);
  assert.equal(report.scope.evaluatedCells + report.scope.skippedCells, 5985);
});

test('matrix separates evaluated rejections, unknown and an immature positive from H5 price observations', () => {
  const input = history();
  const report = runCompleteWorkbench({ history: input }).finalEvaluation80;
  const day = input.stocks[0].bars.at(-2).date;
  const scope = report.historicalEvaluation80e.evidenceScope;
  assert.deepEqual(scope.suppliedSessionDates, input.stocks[0].bars.map(bar => bar.date));
  assert.deepEqual(scope.commonFullyEvaluatedDates, []);
  const leaf = report.historicalEvaluation80e.leafEvaluations.find(x => x.declaredKey === breakout);
  assert.ok(leaf.evaluatedDates.includes(day));
  assert.ok(!leaf.missingEvaluationDates.includes(day));
  const { cells } = report.environmentMatrix80d.observedEvidence.rows.find(x => x.declaredKey === breakout);
  assert.equal(cells.up.sampled, cells.up.evaluated + cells.up.unknown);
  assert.equal(cells.up.evaluated, cells.up.pass + cells.up.fail);
  assert.equal(cells.up.pass, 1);
  assert.equal(cells.up.immaturePass, 1);
  assert.equal(cells.up.passH5n, 0);
  assert.equal(cells.up.passMeanH5Pct, null);
});

test('H5 preserves verdicts but excludes missing, late or affected corporate-action windows', () => {
  const h=history(),bars=h.stocks[0].bars;
  h.priceBasis='unadjusted';
  const i=30;
  bars[i].volume=200000;
  for(const b of bars) {
    b.corporateAction=false;
    b.corporateActionKnownAt=Date.parse(b.date+'T09:00:00+08:00');
  }
  const through=bars[i+5];
  Object.assign(through,{open:10,close:10,high:10,low:10});
  const native={details:[],subStrategyDetails:[]};
  for(const {date} of bars) {
    native.details.push({date,symbol:'000001'});
    native.subStrategyDetails.push({date,symbol:'000001',subStrategies:[]});
  }
  const measure=()=>buildFinalEvaluationEvidence(h,native).observedMatrix.rows
    .find(r=>r.declaredKey===breakout).cells.up;
  const baseline=measure();
  assert.equal(baseline.passH5n,1);
  assert.equal(baseline.negativeH5n,1);
  assert.deepEqual(baseline.worstChange,{symbol:'000001',signalDate:bars[i].date,
    through:through.date,changePct:(through.close/bars[i].close-1)*100});
  function unavailable(reason) {
    const result=measure();
    assert.equal(result.pass,baseline.pass);
    assert.equal(result.unavailablePass,1);
    assert.equal(result.unavailableReasons[reason],1);
    assert.equal(result.passH5n,0);
    assert.equal(result.passMeanH5Pct,null);
    assert.equal(result.worstChange,null);
  }
  delete bars[i+1].corporateAction;
  unavailable('unknownAction');
  bars[i+2].corporateAction=true;
  unavailable('corporateAction');
  bars[i+1].corporateAction=bars[i+2].corporateAction=false;
  const cutoff=Date.parse(through.date+'T23:59:59.999+08:00');
  bars[i+1].corporateActionKnownAt=cutoff+1;
  unavailable('unknownAction');
  bars[i+1].corporateActionKnownAt=cutoff;
  assert.deepEqual(measure(),baseline);
  h.settlements=[{symbol:'000001',effectiveDate:through.date}];
  unavailable('corporateAction');
  h.settlements=[{symbol:'000002',effectiveDate:through.date}];
  assert.deepEqual(measure(),baseline);
  delete h.priceBasis;
  unavailable('unknownBasis');
});
