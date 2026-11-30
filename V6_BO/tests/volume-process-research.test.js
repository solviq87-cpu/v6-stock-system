'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { VERSION, volumeProcessManifest, evaluateVolumeProcess, summarizeVolumeProcess } = require('../src/strategy/volume-process-research');

const dates = [];
for (const day = new Date('2026-07-01T00:00:00Z'); dates.length < 100; day.setUTCDate(day.getUTCDate() + 1)) {
  if (![0, 6].includes(day.getUTCDay())) dates.push(day.toISOString().slice(0, 10));
}
function bar(close, index, extra = {}) {
  const volume = extra.volume ?? 1000000;
  return { date: dates[index], open: close - .03, high: close + .04, low: close - .1, close,
    volume, amount: close * volume, knownAt: Date.parse(dates[index] + 'T15:15:00+08:00'), complete: true, ...extra };
}
const baseline = () => Array.from({ length: 70 }, (_, i) => bar(10 + i * .025, i));
function evaluate(rows = baseline(), extra = {}) {
  return evaluateVolumeProcess({ code: '600000', rows, asOf: rows.at(-1)?.knownAt + 60000, observedAt: rows.at(-1)?.knownAt,
    source: 'eastmoney', priceBasis: 'unadjusted', volumeUnit: 'shares', amountUnit: 'CNY', amountMethod: 'reported', ...extra });
}
const clone = value => JSON.parse(JSON.stringify(value));
function checkpoint(index, time = '10:00', extra = {}) {
  const [hour, minute] = time.split(':').map(Number), clock = hour * 60 + minute;
  return { code: '600000', date: dates[index], source: 'eastmoney', priceBasis: 'unadjusted', volumeUnit: 'shares', amountUnit: 'CNY',
    at: Date.parse(dates[index] + 'T' + time + ':00+08:00'), knownAt: Date.parse(dates[index] + 'T' + time + ':05+08:00'),
    complete: true, coverageComplete: true, auctionExcluded: true, continuous: true,
    completedMinutes: clock <= 690 ? clock - 570 : 120 + clock - 780,
    cumulativeVolume: 1000000, cumulativeAmount: 12000000, segmentMinutes: 5, segmentVolume: 100000, ...extra };
}
function intraday(extra = {}) {
  const current = checkpoint(70, '10:00', { cumulativeVolume: 2000000, cumulativeAmount: 24000000, segmentVolume: 150000 });
  const referenceSessions = [65, 66, 67, 68, 69].map(i => checkpoint(i));
  return evaluate(baseline(), { asOf: current.knownAt + 5000, intraday: current, referenceSessions, tradeDates: dates, ...extra });
}

test('frozen formulas, sources and one price-volume family have no probability or account interpretation', () => {
  assert.equal(volumeProcessManifest.version, VERSION);
  assert.equal(volumeProcessManifest.independentEvidenceMaximum, 1);
  assert.ok(volumeProcessManifest.sources.includes('https://ta-lib.org/functions/cmf.html'));
  const result = evaluate();
  assert.equal(result.family, 'price-volume');
  assert.equal(result.independentEvidenceCount, 1);
  assert.equal(result.calibratedProbability, false);
  assert.equal(result.actualHolderCost, false);
  assert.ok(Object.isFrozen(result.metrics));
});

test('averages require the whole stated window and never fill unknown volume with zero', () => {
  const rows = baseline().slice(0, 19);
  const short = evaluate(rows);
  assert.equal(short.metrics.windows[20].volume.mean, null);
  assert.equal(short.metrics.windows[20].volume.count, 19);
  assert.equal(short.metrics.windows[5].volume.mean, 1000000);
  const missing = baseline(); delete missing[65].volume;
  const incomplete = evaluate(missing);
  assert.equal(incomplete.metrics.windows[20].volume.status, 'unknown');
  assert.equal(incomplete.metrics.windows[20].volume.mean, null);
  assert.equal(incomplete.metrics.relativeVolume20.value, null);
});

test('volume shares and explicitly declared lots agree; unknown units cannot be guessed', () => {
  const shares = evaluate();
  const lots = evaluate(baseline().map(row => ({ ...row, volume: row.volume / 100 })), { volumeUnit: 'lots', sharesPerLot: 100 });
  assert.equal(lots.metrics.windows[20].volume.mean, shares.metrics.windows[20].volume.mean);
  assert.equal(lots.metrics.vwap20.value, shares.metrics.vwap20.value);
  const unknown = evaluate(undefined, { volumeUnit: 'lots', sharesPerLot: undefined });
  assert.equal(unknown.metrics.windows[20].volume.mean, null);
  assert.equal(unknown.independentEvidenceCount, 0);
});

test('inconsistent source or mixed volume units fail closed', () => {
  const mixed = baseline(); mixed[55].volumeUnit = 'lots';
  assert.equal(evaluate(mixed).status, 'insufficient_evidence');
  const source = baseline(); source[55].source = 'another-provider';
  assert.equal(evaluate(source).status, 'insufficient_evidence');
});

test('signal-day volume is excluded from prior mean and empirical rank is not a probability', () => {
  const rows = baseline(); rows.at(-1).volume = 3000000; rows.at(-1).amount = rows.at(-1).close * 3000000;
  const result = evaluate(rows);
  assert.equal(result.metrics.relativeVolume20.value, 3);
  assert.equal(result.metrics.relativeVolume20.baselineMeanShares, 1000000);
  assert.equal(result.metrics.volumePercentile60.value, 100);
  assert.equal(result.metrics.volumePercentile60.probability, false);
  assert.equal(evaluate(rows.slice(-60)).metrics.volumePercentile60.value, null);
});

test('up-day and down-day totals and per-day averages are separate with zero-count means unknown', () => {
  const rows = baseline();
  for (let i = 50; i < 70; i++) rows[i] = bar(i % 2 ? 12 : 11, i, { volume: i % 2 ? 2000000 : 1000000, amount: (i % 2 ? 12 : 11) * (i % 2 ? 2000000 : 1000000) });
  const groups = evaluate(rows).metrics.upDownVolume20;
  assert.equal(groups.up.days, 10); assert.equal(groups.up.total, 20000000); assert.equal(groups.up.mean, 2000000);
  assert.equal(groups.down.days, 10); assert.equal(groups.down.total, 10000000); assert.equal(groups.down.mean, 1000000);
  assert.equal(groups.flat.days, 0); assert.equal(groups.flat.total, 0); assert.equal(groups.flat.mean, null);
});

test('VWAP uses actual reported turnover, checks ranges, and never compares raw turnover with qfq', () => {
  const rows = baseline(), result = evaluate(rows);
  const expected = rows.slice(-20).reduce((sum, row) => sum + row.amount, 0) / 20000000;
  assert.equal(result.metrics.vwap20.value, +expected.toFixed(6));
  assert.equal(result.metrics.vwap20.actualHolderCost, false);
  assert.equal(evaluate(rows, { priceBasis: 'qfq' }).metrics.vwap20.value, null);
  const bad = baseline(); bad[65].amount *= 10;
  assert.equal(evaluate(bad).metrics.vwap20.reason, 'turnover-price-range-inconsistent');
});

test('close-times-volume estimates are not actual turnover or VWAP evidence', () => {
  const result = evaluate(undefined, { amountMethod: 'close-times-volume-estimate' });
  assert.equal(result.metrics.windows[20].amount.mean, null);
  assert.equal(result.metrics.vwap20.value, null);
  assert.ok(result.missingEvidence.includes('estimated-amount-is-not-observed-turnover'));
  assert.equal(result.metrics.relativeVolume20.status, 'observed');
});

test('causal VWAP anchor must be declared by that date with known evidence, not retrospectively selected lows', () => {
  const rows = baseline(), at = Date.parse(rows[50].date + 'T15:05:00+08:00');
  const anchor = { date: rows[50].date, knownAt: at, declaredAt: at, source: 'frozen-breakout-journal', evidenceId: 'prior-event-1', selection: 'rule-breakout' };
  const good = evaluate(rows, { anchor });
  assert.equal(good.metrics.anchoredVwap.bars, 20);
  assert.ok(good.metrics.anchoredVwap.value > 0);
  assert.equal(evaluate(rows, { anchor: { ...anchor, declaredAt: rows.at(-1).knownAt } }).metrics.anchoredVwap.value, null);
  assert.equal(evaluate(rows, { anchor: { ...anchor, selection: 'retrospective-low' } }).metrics.anchoredVwap.value, null);
});

test('OBV reuses existing signed-volume diagnostic and CMF remains a location-weighted proxy', () => {
  const result = evaluate();
  assert.equal(result.metrics.obv20.change20, 20000000);
  assert.equal(result.metrics.obv20.ratio20, 1);
  assert.equal(result.metrics.obv20.reusedExistingDiagnostic, true);
  assert.equal(result.metrics.obv20.actualMoneyFlow, false);
  assert.ok(result.metrics.cmf20.value > 0);
  assert.equal(result.metrics.cmf20.actualMoneyFlow, false);
  assert.equal(result.independentEvidenceCount, 1);
});

test('zero-range CMF contribution is formula-defined, while zero-volume windows are unknown', () => {
  const flat = baseline().map(row => ({ ...row, open: row.close, high: row.close, low: row.close }));
  const result = evaluate(flat);
  assert.equal(result.metrics.cmf20.value, 0);
  assert.equal(result.metrics.cmf20.zeroRangeBars, 20);
  const zero = evaluate(flat.map(row => ({ ...row, volume: 0, amount: 0 })));
  assert.equal(zero.metrics.cmf20.value, null);
  assert.equal(zero.metrics.relativeVolume20.value, null);
});

test('turnover requires historical free float known before the relevant date and keeps repeated-turnover meaning', () => {
  const rows = baseline(), freeFloatHistory = [{ effectiveDate: rows[0].date,
    knownAt: Date.parse(rows[0].date + 'T08:00:00+08:00'), floatShares: 100000000, source: 'issuer-file' }];
  const result = evaluate(rows, { freeFloatHistory });
  assert.equal(result.metrics.turnover20.currentPct, 1);
  assert.equal(result.metrics.turnover20.sumPct, 20);
  assert.equal(result.metrics.turnover20.outstandingTurnoverNotUniqueHolders, true);
  const late = [{ ...freeFloatHistory[0], knownAt: rows.at(-1).knownAt }];
  assert.equal(evaluate(rows, { freeFloatHistory: late }).metrics.turnover20.value, null);
});

test('conflicting free float denominators are not chosen to create favorable turnover', () => {
  const row = { effectiveDate: dates[0], knownAt: Date.parse(dates[0] + 'T08:00:00+08:00'), source: 'issuer', floatShares: 100000000 };
  const result = evaluate(undefined, { freeFloatHistory: [row, { ...row, floatShares: 200000000 }] });
  assert.equal(result.metrics.turnover20.reason, 'missing-or-conflicting-historical-free-float');
});

test('same-time cumulative and segment ratios use five actual matched checkpoints', () => {
  const metric = intraday().metrics.sameTime;
  assert.equal(metric.status, 'observed-same-time-comparison');
  assert.equal(metric.baselineSessions, 5);
  assert.equal(metric.cumulativeVolumeRatio, 2);
  assert.equal(metric.segmentVolumeRatio, 1.5);
  assert.equal(metric.cumulativeAmountRatio, 2);
  assert.equal(metric.linearTimeProjection, false);
});

test('missing same-time minute history stays unknown; daily volume is never linearly extrapolated', () => {
  const result = evaluate();
  assert.equal(result.metrics.sameTime.status, 'unknown');
  assert.equal(result.metrics.sameTime.reason, 'missing-same-time-history');
  assert.equal(intraday({ referenceSessions: [65, 66, 67, 68].map(i => checkpoint(i)) }).metrics.sameTime.status, 'unknown');
});

test('auction, lunch, incomplete buckets and halt/locked-limit interference cannot be compared as ordinary minutes', () => {
  for (const time of ['09:25', '12:00', '14:57']) {
    const current = checkpoint(70, time);
    const result = intraday({ intraday: current, asOf: current.knownAt + 5000 });
    assert.equal(result.metrics.sameTime.status, 'unknown');
  }
  for (const extra of [{ auctionExcluded: false }, { complete: false }, { suspended: true }, { limitLocked: true }, { coverageComplete: false }]) {
    assert.equal(intraday({ intraday: checkpoint(70, '10:00', extra) }).metrics.sameTime.status, 'unknown');
  }
});

test('the afternoon segment cannot silently cross lunch and needs a calendar-bound open date', () => {
  const current = checkpoint(70, '13:03');
  const result = intraday({ intraday: current, referenceSessions: [65, 66, 67, 68, 69].map(i => checkpoint(i, '13:03')), asOf: current.knownAt + 1000 });
  assert.equal(result.metrics.sameTime.status, 'unknown');
  assert.equal(intraday({ tradeDates: undefined }).metrics.sameTime.reason, 'missing-explicit-trading-calendar');
});

test('historical same-time duplicates and wrong source are not cherry-picked', () => {
  const duplicate = [65, 66, 67, 68, 69, 69].map(i => checkpoint(i));
  assert.equal(intraday({ referenceSessions: duplicate }).metrics.sameTime.reason, 'duplicate-historical-session');
  const wrong = [65, 66, 67, 68, 69].map(i => checkpoint(i)); wrong[0].source = 'other';
  assert.equal(intraday({ referenceSessions: wrong }).metrics.sameTime.status, 'unknown');
});

test('stale or future intraday observations do not qualify as current volume evidence', () => {
  const current = checkpoint(70);
  assert.equal(intraday({ asOf: current.at + 121000 }).metrics.sameTime.status, 'unknown');
  assert.equal(intraday({ asOf: current.at - 1 }).metrics.sameTime.status, 'unknown');
});

test('later prices and late-received bars cannot alter a prior volume diagnosis', () => {
  const rows = baseline(), first = evaluate(rows), asOf = rows.at(-1).knownAt + 60000;
  const future = [...rows, bar(1000, 70, { volume: 99999999 })];
  const replay = evaluate(future, { asOf, observedAt: asOf });
  assert.deepEqual(replay, first);
  const late = baseline(); late[55].knownAt = asOf + 1000;
  assert.equal(evaluate(late, { asOf }).status, 'insufficient_evidence');
});

test('known suspension and one-price locked-limit days remain noncomparable despite numeric data', () => {
  const suspended = baseline(); suspended[65].suspended = true;
  assert.equal(evaluate(suspended).metrics.relativeVolume20.status, 'unknown');
  const locked = baseline(); locked[65] = { ...locked[65], open: 12, high: 12, low: 12, close: 12, limitUp: true };
  assert.equal(evaluate(locked).metrics.cmf20.status, 'unknown');
});

test('breakout followed by failure carries the original observed boundary without looking for a later low', () => {
  const rows = Array.from({ length: 70 }, (_, i) => bar(i < 65 ? 10 : i === 65 ? 10.6 : i < 69 ? 10.45 : 9.7, i,
    { volume: i === 65 ? 2000000 : i === 69 ? 2500000 : 1000000 }));
  for (const row of rows) row.amount = row.volume * row.close;
  const result = evaluate(rows);
  const failed = result.processes.find(process => process.id === 'false_breakout');
  assert.equal(failed.status, 'matched');
  assert.equal(failed.reference.date, rows[65].date);
  assert.equal(failed.reference.level, 10.04);
  assert.equal(result.processes.find(process => process.id === 'expanded_support_break').status, 'matched');
});

test('breakout-retest with held boundary is an observation and does not itself authorize execution', () => {
  const rows = Array.from({ length: 70 }, (_, i) => bar(i < 65 ? 10 : i === 65 ? 10.6 : i < 69 ? 10.2 : 10.1, i,
    { volume: i === 65 ? 2000000 : i > 65 ? 500000 : 1000000 }));
  rows[69].low = 10.02;
  for (const row of rows) row.amount = row.volume * row.close;
  const result = evaluate(rows);
  assert.equal(result.processes.find(process => process.id === 'breakout_retest_hold').status, 'matched');
  assert.equal(result.canTrade, false);
});

test('compact output carries no bars or unbounded tapes and cannot count each indicator as independent evidence', () => {
  const result = evaluate(), summary = summarizeVolumeProcess(result);
  assert.equal(summary.evidenceContribution, 'shared-with-price-patterns');
  assert.equal(summary.independentEvidenceCount, 1);
  assert.equal('rows' in summary, false);
  assert.ok(JSON.stringify(summary).length < 6500);
  assert.equal(result.processes.every(process => process.family === 'price-volume'), true);
});

test('input is never mutated and malformed clocks, dates, volume aliases and over-budget history are rejected', () => {
  const rows = baseline(), before = JSON.stringify(rows);
  evaluate(rows); assert.equal(JSON.stringify(rows), before);
  assert.throws(() => evaluate(rows, { asOf: 0 }), /时点/);
  const duplicate = clone(rows); duplicate[50].date = duplicate[49].date;
  assert.equal(evaluate(duplicate).status, 'insufficient_evidence');
  const conflict = clone(rows); conflict[50].vol = conflict[50].volume + 1;
  assert.equal(evaluate(conflict).status, 'insufficient_evidence');
  assert.equal(evaluateVolumeProcess({ rows: Array(501).fill(rows[0]), asOf: rows.at(-1).knownAt }).status, 'insufficient_evidence');
});

test('null and malformed minute records stay isolated without interrupting a usable daily diagnosis',()=>{
  const refs=[null,{},...([65,66,67,68,69].map(i=>checkpoint(i)))];
  const result=intraday({referenceSessions:refs});
  assert.equal(result.metrics.sameTime.status,'observed-same-time-comparison');
  assert.equal(result.metrics.sameTime.rejected,2);
  assert.equal(result.metrics.sameTime.baselineSessions,5);
  assert.equal(intraday({referenceSessions:[null,{}]}).metrics.sameTime.status,'unknown');
});

test('estimated minute amounts and inconsistent amount-volume pairs cannot impersonate observed turnover',()=>{
  const current=checkpoint(70,'10:00',{cumulativeVolume:2000000,cumulativeAmount:24000000,amountMethod:'close-times-volume-estimate'});
  const metric=intraday({intraday:current}).metrics.sameTime;
  assert.equal(metric.cumulativeVolumeRatio,2);assert.equal(metric.cumulativeAmountRatio,null);
  const referenceSessions=[65,66,67,68,69].map(i=>checkpoint(i));
  referenceSessions[0].amountMethod='unknown';
  assert.equal(intraday({referenceSessions}).metrics.sameTime.cumulativeAmountRatio,null);
  delete referenceSessions[0].amountMethod;referenceSessions[0].cumulativeAmount=0;
  assert.equal(intraday({referenceSessions}).metrics.sameTime.cumulativeAmountRatio,null);
  assert.equal(intraday({intraday:checkpoint(70,'10:00',{tradable:false})}).metrics.sameTime.status,'unknown');
});

test('lot size conflicts are rejected before absolute volume and VWAP calculation',()=>{
  const rows=baseline().map(row=>({...row,volume:row.volume/100}));
  rows[65].sharesPerLot=10;
  const result=evaluate(rows,{volumeUnit:'lots',sharesPerLot:100});
  assert.equal(result.status,'insufficient_evidence');
  assert.ok(result.missingEvidence.includes('mixed-source-basis-or-units'));
});

test('latest malformed or tied conflicting capital denominators do not fall back to older shares',()=>{
  const base={effectiveDate:dates[0],knownAt:Date.parse(dates[0]+'T08:00:00+08:00'),source:'issuer',floatShares:100000000,code:'600000'};
  const newer={...base,effectiveDate:dates[65],knownAt:Date.parse(dates[65]+'T08:00:00+08:00')};
  for(const patch of [{floatShares:null},{floatSharesUnit:'lots'},{verified:false},{floatShares:100000000.5}]){
    const result=evaluate(undefined,{freeFloatHistory:[base,{...newer,...patch}]});
    assert.equal(result.metrics.turnover20.status,'unknown');
  }
  assert.equal(evaluate(undefined,{freeFloatHistory:[base,{...base},{...base,floatShares:200000000}]}).metrics.turnover20.status,'unknown');
  assert.equal(evaluate(undefined,{freeFloatHistory:[{...base,code:'600001'}]}).metrics.turnover20.status,'unknown');
});

test('daily, minute and capital evidence honor the later receipt alias and reject malformed clocks',()=>{
  const rows=baseline(),asOf=rows.at(-1).knownAt+60000;
  for(const availableAt of [asOf+1,'invalid-clock']){
    rows[55].availableAt=availableAt;
    assert.equal(evaluate(rows,{asOf}).status,'insufficient_evidence');
  }
  const current=checkpoint(70);
  for(const patch of [{availableAt:current.knownAt+60000},{availableAt:'invalid-clock'},{cutoffAt:current.at+60000}]){
    assert.equal(intraday({intraday:{...current,...patch},asOf:current.knownAt+5000}).metrics.sameTime.status,'unknown');
  }
  const refs=[65,66,67,68,69].map(i=>checkpoint(i));
  refs[0].availableAt=current.knownAt+60000;
  assert.equal(intraday({referenceSessions:refs,asOf:current.knownAt+5000}).metrics.sameTime.status,'unknown');
  const cap={effectiveDate:dates[0],source:'issuer',floatShares:100000000,knownAt:Date.parse(dates[0]+'T08:00:00+08:00'),availableAt:asOf+1};
  assert.equal(evaluate(undefined,{freeFloatHistory:[cap]}).metrics.turnover20.value,null);
});

test('anchored VWAP rejects a later or malformed evidence receipt alias without losing ordinary VWAP',()=>{
  const rows=baseline(), at=Date.parse(rows[50].date+'T15:05:00+08:00');
  const anchor={date:rows[50].date,knownAt:at,declaredAt:at,source:'frozen-breakout-journal',evidenceId:'anchor-clock',selection:'rule-breakout'};
  for(const availableAt of [at+1,'invalid-clock']){
    const r=evaluate(rows,{anchor:{...anchor,availableAt}});
    assert.equal(r.metrics.anchoredVwap.value,null);
    assert.ok(r.metrics.vwap20.value>0);
  }
  assert.ok(evaluate(rows,{anchor:{...anchor,availableAt:at}}).metrics.anchoredVwap.value>0);
  const alternate={...anchor,availableAt:at};delete alternate.knownAt;
  assert.ok(evaluate(rows,{anchor:alternate}).metrics.anchoredVwap.value>0);
});

test('volume research rejects conflicting daily, float-share and minute security aliases',()=>{
  for(const patch of [{code:'600001'},{symbol:'600001'},{code:'600000',symbol:'600001'}]){
    const rows=baseline();Object.assign(rows[50],patch);
    const result=evaluate(rows);
    assert.equal(result.status,'insufficient_evidence');
    assert.ok(result.missingEvidence.includes('security-identity-conflict'));
  }
  assert.equal(evaluate(baseline().map(row=>({...row,code:'600000',symbol:'600000'}))).status,'descriptive-unverified');
  const capital={effectiveDate:dates[0],knownAt:Date.parse(dates[0]+'T08:00:00+08:00'),source:'issuer',floatShares:100000000,code:'600000'};
  assert.equal(evaluate(undefined,{freeFloatHistory:[{...capital,symbol:'600001'}]}).metrics.turnover20.value,null);
  const current=checkpoint(70,'10:00',{symbol:'600001'});
  assert.equal(intraday({intraday:current}).metrics.sameTime.status,'unknown');
});
