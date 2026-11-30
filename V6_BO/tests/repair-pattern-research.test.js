'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { VERSION, catalog, repairRuleManifest, SIGNAL_TTL_MS, evaluateRepairPattern, validateRepairSignal,
  emptyRepairState, reduceRepairSignal, reduceRepairSignals, expireRepairSignals } = require('../src/strategy/repair-pattern-research');

function sessions(count = 80) {
  const dates = [];
  for (const day = new Date('2026-08-04T00:00:00Z'); dates.length < count; day.setUTCDate(day.getUTCDate() + 1)) {
    if (![0, 6].includes(day.getUTCDay())) dates.push(day.toISOString().slice(0, 10));
  }
  return dates;
}
const dates = sessions();
function bar(close, index, extra = {}) {
  return { date: dates[index], open: +(close - .06).toFixed(4), high: +(close + .02).toFixed(4),
    low: +(close - .12).toFixed(4), close, volume: 1000000, amount: 80000000,
    knownAt: Date.parse(dates[index] + 'T15:05:00+08:00'), complete: true, ...extra };
}
function repairRows({ confirmed = true } = {}) {
  const finish = [13.6, 13.5, 13.4, 13.3, 13.2, 13.1, 13, 13, 13.02, 13.05, 13.08, 13.1, 13.15, 13.2, confirmed ? 13.7 : 13.22];
  return Array.from({ length: 60 }, (_, i) => bar(i < 45 ? +(10 + i * .08).toFixed(4) : finish[i - 45], i,
    { volume: i === 59 && confirmed ? 1500000 : i >= 45 ? 500000 : 1000000 }));
}
function evaluate(rows = repairRows(), extra = {}) {
  const asOf = rows.at(-1).knownAt + 300000;
  return evaluateRepairPattern({ code: '600000', name: '测试样本', rows, asOf, source: 'eastmoney',
    observedAt: asOf, priceBasis: 'unadjusted', amountUnit: 'CNY', ...extra });
}
function append(rows, price, extra = {}) { return [...rows, bar(price, rows.length, extra)]; }

test('six frozen computable hypotheses and explicit unverified validity contract', () => {
  assert.equal(catalog.length, 6);
  assert.equal(new Set(catalog.map(rule => rule.id)).size, 6);
  assert.ok(catalog.every(rule => rule.window && rule.setup && rule.confirmation && rule.invalidation));
  assert.equal(repairRuleManifest.calibratedProbability, false);
  assert.equal(repairRuleManifest.version, VERSION);
  assert.equal(repairRuleManifest.validity.hours, 72);
  assert.ok(Object.isFrozen(repairRuleManifest.catalog[0]));
});

test('successful repair requires completed price and volume confirmation and keeps limitations', () => {
  const signal = evaluate();
  assert.equal(signal.state, 'repair_confirmed');
  assert.equal(signal.lifecycle, 'active');
  assert.equal(signal.eligibleForPlanReview, true);
  assert.ok(signal.patterns.some(pattern => pattern.id === 'trend_pullback' && pattern.matched));
  assert.equal(signal.canTrade, false);
  assert.equal(signal.canNotify, false);
  assert.equal(signal.researchStatus, 'unverified');
  assert.equal(signal.levels.executable, false);
  assert.ok(signal.alternatives.some(item => item.id === 'event_coverage_unknown'));
  assert.equal(validateRepairSignal(signal), true);
});

test('repair candidate is an early observation, and lack of confirmation remains explicit', () => {
  const signal = evaluate(repairRows({ confirmed: false }));
  assert.equal(signal.state, 'repair_candidate');
  assert.equal(signal.eligibleForPlanReview, false);
  assert.ok(signal.counterEvidence.some(item => item.id === 'confirmation_absent'));
  assert.ok(signal.confirmationConditions.length > 0);
});

test('ordinary observation has no manufactured setup or probability', () => {
  const rows = Array.from({ length: 60 }, (_, i) => bar(10 + (i % 2 ? .02 : 0), i));
  const signal = evaluate(rows);
  assert.equal(signal.state, 'observing');
  assert.equal(signal.patterns.some(pattern => pattern.matched), false);
  assert.equal(signal.eligibleForPlanReview, false);
  assert.equal('probability' in signal, false);
});

test('false repair breaks the previous frozen level and retracts with old evidence intact', () => {
  const confirmed = evaluate();
  const rows = append(repairRows(), 12.75, { volume: 2000000 });
  const failed = evaluate(rows, { previousSignal: confirmed });
  assert.equal(failed.state, 'weakening');
  assert.equal(failed.lifecycle, 'invalidated');
  assert.equal(failed.levels.invalidation, confirmed.levels.invalidation);
  assert.equal(failed.supersedesSignalId, confirmed.signalId);
  assert.ok(failed.counterEvidence.some(item => item.id === 'structure_broken'));
  let state = reduceRepairSignal(emptyRepairState(), { signal: confirmed, asOf: confirmed.evaluatedAt }).state;
  const before = JSON.stringify(state);
  const next = reduceRepairSignal(state, { signal: failed, asOf: failed.evaluatedAt });
  assert.equal(next.events[0].kind, 'weakened');
  assert.equal(next.events[0].previousSignalId, confirmed.signalId);
  assert.equal(next.state.events[0].signal.state, 'repair_confirmed');
  assert.equal(JSON.stringify(state), before);
});

test('continuous grinding decline is not rescued by shrinking volume', () => {
  const rows = Array.from({ length: 60 }, (_, i) => bar(20 - i * .13, i, { volume: i < 45 ? 1000000 : 300000 }));
  const signal = evaluate(rows);
  assert.equal(signal.state, 'weakening');
  assert.equal(signal.eligibleForPlanReview, false);
  assert.ok(signal.counterEvidence.some(item => item.id === 'structure_broken'));
});

test('low liquidity shrinkage and missing amount unit cannot confirm repair', () => {
  const thin = evaluate(repairRows().map(row => ({ ...row, amount: 3000000 })));
  assert.equal(thin.state, 'insufficient_evidence');
  assert.equal(thin.eligibleForPlanReview, false);
  assert.ok(thin.missingEvidence.some(item => item.includes('缺乏成交')));
  const unknown = evaluate(undefined, { amountUnit: undefined });
  assert.equal(unknown.state, 'insufficient_evidence');
  assert.equal(unknown.metrics.median20AmountCny, null);
});

test('high-position heavy decline retains distribution evidence and alternate explanations', () => {
  const rows = repairRows();
  rows[59] = bar(12.5, 59, { open: 13.4, high: 13.5, low: 12.4, volume: 3000000 });
  const signal = evaluate(rows);
  assert.equal(signal.state, 'weakening');
  assert.ok(signal.counterEvidence.some(item => item.id === 'heavy_down_after_rise'));
  assert.ok(signal.alternatives.some(item => item.id === 'selling_alternatives'));
});

test('market decline is recorded as an alternative without overriding a broken structure', () => {
  const rows = repairRows();
  rows[59] = bar(12.5, 59, { open: 13.4, high: 13.5, low: 12.4, volume: 3000000 });
  const signal = evaluate(rows, { market: { source: 'published-index', date: rows.at(-1).date,
    knownAt: rows.at(-1).knownAt, return1Pct: -3, return5Pct: -4, return20Pct: -6 } });
  assert.equal(signal.state, 'weakening');
  assert.ok(signal.alternatives.some(item => item.id === 'market_decline'));
});

test('verified material event shock defeats a geometrically confirmed repair', () => {
  const rows = repairRows(), knownAt = rows.at(-1).knownAt;
  const signal = evaluate(rows, { events: [{ id: 'disclosure-1', title: '公开重大经营变化', source: 'issuer-filing',
    url: 'https://example.test/disclosure', verified: true, publishedAt: knownAt - 3600000, knownAt, direction: 'negative', material: true }] });
  assert.equal(signal.state, 'weakening');
  assert.ok(signal.patterns.some(pattern => pattern.matched));
  assert.ok(signal.counterEvidence.some(item => item.id === 'event_disclosure-1'));
});

test('unverified or future event cannot be invented as positive or negative current evidence', () => {
  const rows = repairRows(), knownAt = rows.at(-1).knownAt;
  const signal = evaluate(rows, { events: [{ id: 'later', source: 'issuer-filing', url: 'https://example.test/later',
    verified: true, publishedAt: knownAt + 900000, knownAt: knownAt + 900000, direction: 'negative', material: true },
  { id: 'rumor', source: 'forum', url: 'https://example.test/rumor', verified: false, publishedAt: knownAt - 1, knownAt, direction: 'positive' }] });
  assert.equal(signal.state, 'repair_confirmed');
  assert.deepEqual(signal.sourceEvidence.events, []);
  assert.equal(signal.patterns.find(pattern => pattern.id === 'public_event_followthrough').status, 'insufficient_evidence');
});

test('intraday spike with weak close or volume stays unconfirmed', () => {
  const rows = repairRows();
  rows[59] = bar(13.22, 59, { high: 14.5, volume: 600000 });
  const signal = evaluate(rows);
  assert.notEqual(signal.state, 'repair_confirmed');
  assert.equal(signal.eligibleForPlanReview, false);
});

test('later outcome prices and unfinished bars cannot alter an earlier completed signal', () => {
  const rows = repairRows(), first = evaluate(rows);
  const future = append(rows, 900, { knownAt: first.evaluatedAt + 86400000 });
  future.push({ date: dates[61], open: null, high: -Infinity, close: NaN, low: null, volume: -2, knownAt: first.evaluatedAt + 2 * 86400000 });
  const replay = evaluate(future, { asOf: first.evaluatedAt, observedAt: first.evaluatedAt });
  assert.equal(replay.signalId, first.signalId);
  assert.deepEqual(replay.metrics, first.metrics);
  const unfinished = [...rows.slice(0, -1), { ...rows.at(-1), complete: false }];
  const provisional = evaluate(unfinished, { asOf: first.evaluatedAt });
  assert.notEqual(provisional.signalDate, first.signalDate);
  assert.notEqual(provisional.state, 'repair_confirmed');
});

test('late historical correction cannot compress a missing session into a shorter causal window', () => {
  const rows = repairRows(), asOf = rows.at(-1).knownAt + 300000;
  rows[40] = { ...rows[40], knownAt: asOf + 100000 };
  const signal = evaluate(rows, { asOf });
  assert.equal(signal.state, 'insufficient_evidence');
  assert.ok(signal.missingEvidence.some(item => item.includes('不能压缩')));
});

test('current snapshot receipt is permitted but never backfilled to a historical cutoff', () => {
  const rows = repairRows(), observedAt = rows.at(-1).knownAt + 300000;
  const withoutPerBar = rows.map(({ knownAt, ...row }) => row);
  const current = evaluate(withoutPerBar, { asOf: observedAt, observedAt });
  assert.equal(current.state, 'repair_confirmed');
  const past = evaluate(withoutPerBar, { asOf: observedAt - 86400000, observedAt });
  assert.equal(past.state, 'insufficient_evidence');
  assert.equal(past.availableAt, null);
});

test('missing source, timestamps, mixed basis and contradictory volume fail closed', () => {
  assert.equal(evaluate(undefined, { source: undefined }).state, 'insufficient_evidence');
  assert.equal(evaluate(undefined, { priceBasis: undefined }).state, 'insufficient_evidence');
  const rows = repairRows();
  assert.equal(evaluate(rows.map(({ knownAt, ...row }) => row), { observedAt: undefined, asOf: rows.at(-1).knownAt + 1 }).state, 'insufficient_evidence');
  rows[50].source = 'another-provider';
  assert.equal(evaluate(rows).state, 'insufficient_evidence');
  const basis = repairRows(); basis[50].priceBasis = 'qfq';
  assert.equal(evaluate(basis).state, 'insufficient_evidence');
  const volume = repairRows(); volume[50].vol = volume[50].volume + 1;
  assert.equal(evaluate(volume).state, 'insufficient_evidence');
});

test('daily bar known before close is rejected rather than treated as completed', () => {
  const rows = repairRows(); rows.at(-1).knownAt = Date.parse(rows.at(-1).date + 'T14:59:59+08:00');
  const signal = evaluate(rows, { asOf: Date.parse(rows.at(-1).date + 'T15:10:00+08:00') });
  assert.equal(signal.state, 'insufficient_evidence');
});

test('source corrections that change actual price evidence produce a distinct immutable signal', () => {
  const first = evaluate(), rows = repairRows();
  rows[50].high += .001;
  const corrected = evaluate(rows);
  assert.notEqual(corrected.signalId, first.signalId);
  assert.notEqual(corrected.dataFingerprint, first.dataFingerprint);
});

test('re-reading unchanged data never mints a new signal or extends validity', () => {
  const rows = repairRows(), first = evaluate(rows);
  const refreshed = rows.map(row => ({ ...row, knownAt: row.knownAt + 60000 }));
  const second = evaluate(refreshed, { asOf: first.evaluatedAt + 60000 });
  assert.equal(second.signalId, first.signalId);
  assert.equal(second.validUntil, first.validUntil);
  const state = reduceRepairSignal(emptyRepairState(), { signal: first, asOf: first.evaluatedAt }).state;
  const duplicate = reduceRepairSignal(state, { signal: second, asOf: second.evaluatedAt });
  assert.equal(duplicate.changed, false);
  assert.equal(duplicate.reason, 'duplicate');
  assert.equal(duplicate.state.byCode[first.code].availableAt, first.availableAt);
});

test('signal expiry is anchored to original data, idempotent and cannot be renewed by refresh', () => {
  const signal = evaluate();
  const state = reduceRepairSignal(emptyRepairState(), { signal, asOf: signal.evaluatedAt }).state;
  const expired = expireRepairSignals(state, { asOf: signal.validUntil });
  assert.equal(signal.validUntil, signal.dataAt + SIGNAL_TTL_MS);
  assert.equal(expired.changed, true);
  assert.equal(expired.events[0].kind, 'expired');
  assert.equal(expired.state.byCode[signal.code].signalId, signal.signalId);
  assert.equal(expired.state.byCode[signal.code].lifecycle, 'expired');
  assert.equal(expired.state.byCode[signal.code].eligibleForPlanReview, false);
  assert.equal(expireRepairSignals(expired.state, { asOf: signal.validUntil + 1 }).changed, false);
  const again = reduceRepairSignal(expired.state, { signal, asOf: signal.validUntil + 1 });
  assert.equal(again.changed, false);
  assert.equal(again.state.byCode[signal.code].lifecycle, 'expired');
});

test('a confirmed repair and an existing stop risk remain simultaneously visible', () => {
  const signal = evaluate(undefined, { riskFacts: [{ id: 'holding-stop', label: '原持仓止损条件已触发', triggered: true }] });
  assert.equal(signal.state, 'repair_confirmed');
  assert.equal(signal.independentRisks.length, 1);
  assert.equal(signal.independentRisks[0].priority, 'independent-risk-first');
  assert.equal(signal.eligibleForPlanReview, false);
  assert.ok(signal.counterEvidence.some(item => item.id === 'independent_holding-stop'));
});

test('same stock overlapping patterns remain one signal with conflict evidence', () => {
  const rows = repairRows(), now = rows.at(-1).knownAt;
  const signal = evaluate(rows, { events: [{ id: 'event-1', title: '可核验公开事件', source: 'issuer',
    url: 'https://example.test/event-1', verified: true, publishedAt: now - 86400000, knownAt: now - 80000000, direction: 'positive' }] });
  assert.ok(signal.patterns.filter(pattern => pattern.matched).length >= 2);
  const updated = reduceRepairSignal(emptyRepairState(), { signal, asOf: signal.evaluatedAt });
  assert.equal(Object.keys(updated.state.byCode).length, 1);
  assert.equal(updated.events.length, 1);
  assert.ok(signal.counterEvidence.length > 0 || signal.alternatives.length > 0);
});

test('extreme acceleration and consecutive limits are isolated from ordinary confirmations', () => {
  const rows = repairRows(); rows[57].limitUp = true; rows[58].limitUp = true;
  const signal = evaluate(rows);
  assert.equal(signal.cohort, 'extreme');
  assert.equal(signal.riskBucket, 'extreme-or-extended');
  assert.equal(signal.eligibleForPlanReview, false);
  assert.equal(signal.patterns.some(pattern => pattern.matched), false);
  assert.ok(signal.patterns.some(pattern => pattern.status === 'risk_isolated'));
});

test('adjusted levels explicitly require a price-basis check before plan use', () => {
  const signal = evaluate(undefined, { priceBasis: 'qfq' });
  assert.equal(signal.state, 'repair_confirmed');
  assert.equal(signal.levels.priceBasis, 'qfq');
  assert.equal(signal.levels.executable, false);
  assert.equal(signal.levels.requiresPriceBasisMatch, true);
});

test('suspension or zero-volume cannot manufacture a repair', () => {
  assert.equal(evaluate(undefined, { suspended: true }).state, 'insufficient_evidence');
  const rows = repairRows(); rows[59].volume = 0;
  assert.equal(evaluate(rows).state, 'insufficient_evidence');
});

test('sector relative strength requires matching date and available exact-horizon comparisons', () => {
  const rows = repairRows(), now = rows.at(-1).knownAt, date = rows.at(-1).date;
  const market = { date, knownAt: now, source: 'index-close', return20Pct: 0 };
  const sector = { date, knownAt: now, source: 'sector-close', return20Pct: 1, return5Pct: 2, previous5Pct: -.5 };
  const signal = evaluate(rows, { market, sector });
  assert.equal(signal.patterns.find(pattern => pattern.id === 'sector_relative_strength').status, 'matched');
  const wrongDate = evaluate(rows, { market, sector: { ...sector, date: rows.at(-2).date } });
  assert.equal(wrongDate.patterns.find(pattern => pattern.id === 'sector_relative_strength').status, 'insufficient_evidence');
});

test('failed evidence withdraws a prior candidate without deleting its original record', () => {
  const candidate = evaluate(repairRows({ confirmed: false }));
  const state = reduceRepairSignal(emptyRepairState(), { signal: candidate, asOf: candidate.evaluatedAt }).state;
  const uncertain = evaluate(append(repairRows({ confirmed: false }), 13.22, { amount: 0 }), { previousSignal: candidate });
  const next = reduceRepairSignal(state, { signal: uncertain, asOf: uncertain.evaluatedAt });
  assert.equal(next.events[0].kind, 'withdrawn');
  assert.equal(next.state.byCode[candidate.code].lifecycle, 'invalidated');
  assert.equal(next.state.events[0].signal.state, 'repair_candidate');
  assert.equal(next.state.events.length, 2);
});

test('altering immutable content, permissions, clocks or identity is rejected', () => {
  const signal = evaluate();
  assert.throws(() => validateRepairSignal({ ...signal, supports: [] }), /不可变/);
  assert.throws(() => validateRepairSignal({ ...signal, canTrade: true }), /合同/);
  assert.throws(() => evaluateRepairPattern({ code: '__proto__', rows: [], asOf: signal.evaluatedAt }), /身份/);
  assert.throws(() => evaluate(undefined, { asOf: 0 }), /时点/);
  const state = reduceRepairSignal(emptyRepairState(), { signal, asOf: signal.evaluatedAt }).state;
  assert.throws(() => expireRepairSignals(state, { asOf: signal.evaluatedAt - 1 }), /倒退/);
});

test('older observation cannot replace a newer recorded signal', () => {
  const older = evaluate(repairRows({ confirmed: false }));
  const newer = evaluate(append(repairRows({ confirmed: false }), 13.8, { volume: 2000000 }), { previousSignal: older });
  const state = reduceRepairSignal(emptyRepairState(), { signal: newer, asOf: newer.evaluatedAt }).state;
  const replay = reduceRepairSignal(state, { signal: older, asOf: newer.evaluatedAt + 1 });
  assert.equal(replay.changed, false);
  assert.equal(replay.reason, 'older-observation-rejected');
});

test('duplicate or invalid dates and an explicit calendar gap cannot pass', () => {
  const duplicate = repairRows(); duplicate[30].date = duplicate[29].date;
  assert.equal(evaluate(duplicate).state, 'insufficient_evidence');
  const missing = repairRows().filter((_, index) => index !== 30);
  assert.equal(evaluate(missing, { tradeDates: dates }).state, 'insufficient_evidence');
});

test('same-day revised close cannot move the prior frozen invalidation level lower', () => {
  const rows = repairRows(), confirmed = evaluate(rows);
  const revised = repairRows();
  revised[59] = { ...bar(12.75, 59, { volume: 2000000 }), knownAt: confirmed.availableAt + 60000 };
  const failed = evaluate(revised, { asOf: confirmed.evaluatedAt + 60000, previousSignal: confirmed });
  assert.equal(failed.signalDate, confirmed.signalDate);
  assert.equal(failed.state, 'weakening');
  assert.equal(failed.levels.invalidation, confirmed.levels.invalidation);
  assert.equal(failed.supersedesSignalId, confirmed.signalId);
});

test('same completed evidence evaluated with its previous signal remains idempotent', () => {
  const first = evaluate();
  const again = evaluate(undefined, { asOf: first.evaluatedAt + 60000, previousSignal: first });
  assert.equal(again.signalId, first.signalId);
  assert.equal(again.validUntil, first.validUntil);
});

test('new evidence within the same candidate stage records history without a repeated stage alert', () => {
  const rows = repairRows({ confirmed: false }), first = evaluate(rows);
  const state = reduceRepairSignal(emptyRepairState(), { signal: first, asOf: first.evaluatedAt }).state;
  rows[50].high += .001;
  const second = evaluate(rows, { asOf: first.evaluatedAt + 1000, previousSignal: first });
  assert.notEqual(second.signalId, first.signalId);
  assert.equal(second.state, first.state);
  const changed = reduceRepairSignal(state, { signal: second, asOf: second.evaluatedAt });
  assert.equal(changed.events[0].kind, 'evidence_changed');
  assert.equal(changed.state.events.length, 2);
});

test('persistent weakening records a new observation without repeatedly declaring a new failure', () => {
  const rows = repairRows(); rows[59] = bar(12.5, 59, { volume: 3000000 });
  const first = evaluate(rows);
  const state = reduceRepairSignal(emptyRepairState(), { signal: first, asOf: first.evaluatedAt }).state;
  const second = evaluate(append(rows, 12.35, { volume: 2000000 }), { previousSignal: first });
  assert.equal(second.state, 'weakening');
  const changed = reduceRepairSignal(state, { signal: second, asOf: second.evaluatedAt });
  assert.equal(changed.events[0].kind, 'evidence_changed');
});

test('all six hypothesis routes have realizable setups and confirmation rather than unreachable labels', () => {
  const platform = Array.from({ length: 60 }, (_, i) => bar(i < 40 ? 10 + i * .02 : i < 59 ? 10.8 + (i % 2) * .02 : 11.4, i,
    i >= 54 && i < 59 ? { open: 10.8, high: 10.86, low: 10.78, volume: 500000 } :
      i >= 39 && i < 54 ? { high: 11.2, low: 10.4 } : i === 59 ? { volume: 2000000 } : {}));
  assert.equal(evaluate(platform).patterns.find(pattern => pattern.id === 'platform_contraction').status, 'matched');
  const wave = Array.from({ length: 60 }, (_, i) => bar(i < 29 ? 8 + i * .035 : i < 49 ? 9 + (i - 29) * .1 : i < 59 ? 10.9 + (i % 2) * .02 : 11.3, i,
    { volume: i === 59 ? 2000000 : i >= 49 ? 500000 : 1000000 }));
  assert.equal(evaluate(wave).patterns.find(pattern => pattern.id === 'first_wave_continuation').status, 'matched');
  const lows = Array.from({ length: 60 }, (_, i) => bar(i < 44 ? 10 + i * .02 : i < 49 ? 11 : i < 54 ? 11.2 : i < 59 ? 11.5 : 11.8, i,
    { volume: i === 59 ? 2000000 : 1000000 }));
  assert.equal(evaluate(lows).patterns.find(pattern => pattern.id === 'higher_lows').status, 'matched');
  // The pullback, dated relative-strength and verified-event routes have their
  // own positive and missing-evidence examples above, giving six distinct paths.
});

test('missing live observation withdraws a tracked decision, repeated absence deduplicates, and recovery preserves history', () => {
  const first = evaluate();
  const state = reduceRepairSignal(emptyRepairState(), { signal: first, asOf: first.evaluatedAt }).state;
  const absent = evaluateRepairPattern({ code: first.code, rows: [], asOf: first.evaluatedAt + 1000,
    source: first.source, priceBasis: first.priceBasis, previousSignal: first, availabilityIssues: ['当前全A缓存缺少该证券原始报价'] });
  assert.equal(absent.state, 'insufficient_evidence');
  assert.ok(absent.missingEvidence.includes('当前全A缓存缺少该证券原始报价'));
  assert.deepEqual(absent.independentRisks, []);
  const withdrawn = reduceRepairSignal(state, { signal: absent, asOf: absent.evaluatedAt });
  assert.equal(withdrawn.events[0].kind, 'withdrawn');
  assert.equal(withdrawn.state.events[0].signal.signalId, first.signalId);
  const repeated = evaluateRepairPattern({ code: first.code, rows: [], asOf: first.evaluatedAt + 2000,
    source: first.source, priceBasis: first.priceBasis, previousSignal: withdrawn.state.byCode[first.code], availabilityIssues: ['当前全A缓存缺少该证券原始报价'] });
  assert.equal(repeated.signalId, absent.signalId);
  assert.equal(reduceRepairSignal(withdrawn.state, { signal: repeated, asOf: repeated.evaluatedAt }).changed, false);
  const recovered = evaluate(undefined, { asOf: first.evaluatedAt + 3000, previousSignal: withdrawn.state.byCode[first.code] });
  const recovery = reduceRepairSignal(withdrawn.state, { signal: recovered, asOf: recovered.evaluatedAt });
  assert.equal(recovery.events[0].kind, 'confirmed');
  assert.equal(recovery.state.events.length, 3);
  assert.equal(recovery.state.byCode[first.code].validUntil, first.validUntil);
});

test('availability reasons are bounded and cannot be silently interpreted as portfolio risk facts', () => {
  assert.throws(() => evaluate(undefined, { availabilityIssues: Array(9).fill('缺失') }), /可用性/);
  assert.throws(() => evaluate(undefined, { availabilityIssues: [''] }), /可用性/);
  assert.throws(() => evaluate(undefined, { availabilityIssues: '缺失' }), /可用性/);
});

test('reported volume process enters the real repair decision and indicators remain one evidence family', () => {
  const rows = repairRows().map(row => ({ ...row, amount: row.close * row.volume * 10 }));
  const result = evaluate(rows, { volumeUnit: 'lots', sharesPerLot: 10 });
  assert.equal(result.volumeProcess.status, 'descriptive-unverified');
  assert.equal(result.volumeProcess.independentEvidenceCount, 1);
  assert.equal(result.independentEvidenceFamilies.filter(family => family === 'price-volume').length, 1);
  assert.equal(result.volumeProcess.evidenceContribution, 'shared-with-price-patterns');
  assert.equal(result.volumeProfile.evidenceFamily, 'price-volume');
  const failedRows = Array.from({ length: 60 }, (_, i) => bar(i < 55 ? 10 : i === 55 ? 10.6 : i < 59 ? 10.45 : 9.7, i,
    { volume: i === 55 ? 2000000 : i === 59 ? 2500000 : 1000000 }));
  const failed = evaluate(failedRows, { volumeUnit: 'shares' });
  assert.equal(failed.state, 'weakening');
  assert.ok(failed.counterEvidence.some(item => item.id === 'volume_process_false_breakout'));
});

test('estimated turnover cannot pass actual liquidity eligibility even with a favorable shape', () => {
  const header = evaluate(undefined, { amountMethod: 'close-times-volume-estimate' });
  assert.equal(header.state, 'insufficient_evidence');
  assert.equal(header.eligibleForPlanReview, false);
  const rows = repairRows(); rows[50].amountMethod = 'close-times-volume-estimate';
  assert.equal(evaluate(rows).eligibleForPlanReview, false);
});

test('fixed historical volume bins are inherited, not re-fit after an unfavorable new observation', () => {
  const first = evaluate(undefined, { volumeUnit: 'shares', tradeDates: dates });
  assert.equal(first.volumeProfile.status, 'approximation-only');
  const next = evaluate(append(repairRows(), 20, { volume: 2000000 }), { previousSignal: first, volumeUnit: 'shares', tradeDates: dates });
  assert.deepEqual(next.profileSpec.binEdges, first.profileSpec.binEdges);
  assert.equal(next.profileSpec.specHash, first.profileSpec.specHash);
  assert.equal(next.volumeProfile.status, 'insufficient-evidence');
  assert.ok(next.volumeProfile.gaps.includes('fixed-bins-do-not-cover-window'));
});

test('nearby upper historical volume concentration blocks plan review without pretending to identify distribution', () => {
  const first = evaluate(undefined, { volumeUnit: 'shares', tradeDates: dates });
  const asOf = Date.parse(dates[60] + 'T10:00:00+08:00');
  const second = evaluate(undefined, { asOf, previousSignal: first, volumeUnit: 'shares', tradeDates: dates,
    currentPrice: 12.9, currentPriceAt: asOf - 1000, currentPriceBasis: 'unadjusted' });
  assert.equal(second.state, 'repair_confirmed');
  assert.ok(second.counterEvidence.some(item => item.id === 'near_upper_volume_concentration'));
  assert.equal(second.eligibleForPlanReview, false);
  assert.ok(second.planReviewBlockers.includes('historical-traded-volume-overhead'));
  assert.equal(second.levels.profileResistance, 13);
  assert.equal(second.volumeProfile.hypotheticalCost.actualCost, false);
  assert.throws(() => validateRepairSignal({ ...second, eligibleForPlanReview: true }), /越权/);
});

test('stale, absent, or adjusted-incompatible reference prices do not manufacture upper-volume resistance', () => {
  const rows = repairRows(), asOf = rows.at(-1).knownAt + 300000;
  for (const data of [{ currentPrice: 12.9, currentPriceAt: asOf - 15001, currentPriceBasis: 'unadjusted' },
    { currentPrice: 12.9, currentPriceAt: asOf - 1000, currentPriceBasis: 'qfq' }, {}]) {
    const result = evaluate(rows, { volumeUnit: 'shares', tradeDates: dates, asOf, ...data });
    assert.equal(result.counterEvidence.some(item => item.id === 'near_upper_volume_concentration'), false);
  }
});

test('positive profile and volume re-fetches keep signal identity and compact history stable', () => {
  const rows = repairRows(), first = evaluate(rows, { volumeUnit: 'shares', tradeDates: dates });
  const again = evaluate(rows.map(row => ({ ...row, knownAt: row.knownAt + 1000 })),
    { volumeUnit: 'shares', tradeDates: dates, asOf: first.evaluatedAt + 1000, previousSignal: first });
  assert.equal(again.signalId, first.signalId);
  assert.equal(validateRepairSignal(again), true);
  assert.ok(Buffer.byteLength(JSON.stringify(first)) < 20000);
  assert.equal('rows' in first.volumeProcess, false);
  assert.equal('bins' in first.volumeProfile.tradedVolume, false);
});

test('a future, tampered or different-stock predecessor cannot leak back into an earlier formation', () => {
  const first = evaluate();
  assert.throws(() => evaluate(undefined, { asOf: first.evaluatedAt - 1, previousSignal: first }), /尚不可得/);
  assert.throws(() => evaluate(undefined, { previousSignal: { ...first, levels: { ...first.levels, invalidation: 1 } } }), /不可变/);
  const other = evaluate(undefined, { code: '600001' });
  assert.throws(() => evaluate(undefined, { previousSignal: other }), /其他证券/);
});

test('loss of plan eligibility within the same geometric stage emits exactly one corrective transition', () => {
  const first = evaluate();
  const state = reduceRepairSignal(emptyRepairState(), { signal: first, asOf: first.evaluatedAt }).state;
  const blocked = evaluate(undefined, { asOf: first.evaluatedAt + 1000, previousSignal: first,
    riskFacts: [{ id: 'existing-stop', triggered: true, description: '原风险止损触发', knownAt: first.evaluatedAt + 1000 }] });
  assert.equal(blocked.state, 'repair_confirmed');
  assert.equal(blocked.eligibleForPlanReview, false);
  const next = reduceRepairSignal(state, { signal: blocked, asOf: blocked.evaluatedAt });
  assert.equal(next.events[0].kind, 'plan_review_blocked');
  assert.match(next.events[0].reason, /独立风险优先/);
  assert.equal(next.state.byCode[first.code].lifecycle, 'active');
  assert.equal(reduceRepairSignal(next.state, { signal: blocked, asOf: blocked.evaluatedAt + 1 }).changed, false);
  const stillBlocked = evaluate(undefined, { asOf: blocked.evaluatedAt + 2000, previousSignal: blocked,
    riskFacts: [{ id: 'existing-stop', triggered: true, description: '原风险止损仍触发', knownAt: blocked.evaluatedAt + 1000 }] });
  const revised = reduceRepairSignal(next.state, { signal: stillBlocked, asOf: stillBlocked.evaluatedAt });
  assert.equal(revised.events[0].kind, 'evidence_changed');
});

test('a batch preserves ordered single-signal transitions, risk priority, withdrawal and immutable history', () => {
  const first = evaluate(), other = evaluate(undefined, { code: '600001' });
  const initial = reduceRepairSignals(emptyRepairState(), { signals: [first, other], asOf: first.evaluatedAt }).state;
  const before = JSON.stringify(initial), asOf = first.evaluatedAt + 1000;
  const blocked = evaluate(undefined, { asOf, previousSignal: first,
    riskFacts: [{ id: 'stop', triggered: true, description: '原止损风险', knownAt: asOf }] });
  const missing = evaluateRepairPattern({ code: other.code, rows: [], asOf, source: other.source,
    priceBasis: other.priceBasis, previousSignal: other, availabilityIssues: ['当前报价缺失'] });
  const incoming = evaluate(repairRows({ confirmed: false }), { code: '600002', asOf });
  const signals = [blocked, missing, incoming], sequentialEvents = [];
  let sequential = initial;
  for (const signal of signals) {
    const result = reduceRepairSignal(sequential, { signal, asOf });
    sequential = result.state; sequentialEvents.push(...result.events);
  }
  const batch = reduceRepairSignals(initial, { signals, asOf });
  assert.deepEqual(batch.state, sequential);
  assert.deepEqual(batch.events, sequentialEvents);
  assert.deepEqual(batch.events.map(event => event.kind), ['plan_review_blocked', 'withdrawn', 'candidate']);
  assert.equal(batch.state.byCode[first.code].state, 'repair_confirmed');
  assert.equal(batch.state.byCode[other.code].lifecycle, 'invalidated');
  assert.equal(JSON.stringify(initial), before);
  assert.ok(Object.isFrozen(batch.outcomes));
});

test('batch expiry runs once and never renews duplicate or terminal observations', () => {
  const signals = [evaluate(), evaluate(undefined, { code: '600001' })];
  const initial = reduceRepairSignals(emptyRepairState(), { signals, asOf: signals[0].evaluatedAt }).state;
  const asOf = signals[0].validUntil, expired = reduceRepairSignals(initial, { signals, asOf });
  assert.deepEqual(expired.events.map(event => event.kind), ['expired', 'expired']);
  assert.equal(expired.state.revision, 4);
  assert.equal(expired.outcomes.every(outcome => outcome.changed === false), true);
  assert.equal(expired.state.byCode['600000'].validUntil, signals[0].validUntil);
  assert.equal(reduceRepairSignals(expired.state, { signals, asOf: asOf + 1 }).changed, false);
  const expiryOnly = reduceRepairSignals(initial, { signals: [], asOf });
  assert.deepEqual(expiryOnly.state, expired.state);
  assert.equal(expiryOnly.reason, 'expired');
});

test('invalid, future, duplicate-code and over-budget batches reject atomically before expiry', () => {
  const first = evaluate(), other = evaluate(undefined, { code: '600001' });
  const initial = reduceRepairSignal(emptyRepairState(), { signal: first, asOf: first.evaluatedAt }).state;
  const before = JSON.stringify(initial), asOf = first.validUntil;
  assert.throws(() => reduceRepairSignals(initial, { signals: [other, { ...first, evidenceFingerprint: '0'.repeat(64) }], asOf }), /不可变/);
  assert.throws(() => reduceRepairSignals(initial, { signals: [first, first], asOf }), /重复/);
  const revised = evaluate(undefined, { previousSignal: first,
    riskFacts: [{ id: 'risk', triggered: true, description: '风险事实' }] });
  assert.throws(() => reduceRepairSignals(initial, { signals: [first, revised], asOf }), /重复/);
  const future = evaluate(append(repairRows(), 13.8), { code: other.code });
  assert.throws(() => reduceRepairSignals(initial, { signals: [other, future], asOf: first.evaluatedAt }), /尚未发生/);
  assert.throws(() => reduceRepairSignals(initial, { signals: Array(129).fill(first), asOf }), /最多128/);
  assert.equal(JSON.stringify(initial), before);
});

test('the bounded 128-member batch keeps every code and repeated capture remains idempotent', t => {
  const signals = Array.from({ length: 128 }, (_, i) => evaluate(undefined, {
    code: String(600000 + i), volumeUnit: 'shares', tradeDates: dates }));
  const asOf = signals[0].evaluatedAt, started = performance.now();
  const applied = reduceRepairSignals(emptyRepairState(), { signals, asOf });
  const repeated = reduceRepairSignals(applied.state, { signals, asOf: asOf + 1 });
  t.diagnostic('128 new signals plus idempotent replay: ' + (performance.now() - started).toFixed(1) + 'ms; descriptive timing only');
  assert.equal(Object.keys(applied.state.byCode).length, 128);
  assert.equal(applied.events.length, 128);
  assert.equal(applied.state.revision, 128);
  assert.equal(repeated.changed, false);
  assert.equal(repeated.state, applied.state);
  assert.equal(repeated.outcomes.every(outcome => outcome.reason === 'duplicate'), true);
});

test('explicit mixed volume, amount or lot declarations cannot confirm a favorable formation or profile',()=>{
  for(const [patch,header] of [
    [{volumeUnit:'lots'},{volumeUnit:'shares'}],
    [{amountUnit:'USD'},{volumeUnit:'shares'}],
    [{sharesPerLot:10},{volumeUnit:'lots',sharesPerLot:100}]
  ]){
    const rows=repairRows();Object.assign(rows[50],patch);
    const signal=evaluate(rows,{tradeDates:dates,...header});
    assert.equal(signal.state,'insufficient_evidence');
    assert.equal(signal.eligibleForPlanReview,false);
    assert.ok(signal.missingEvidence.includes('K线成交量或成交额单位冲突'));
    assert.equal(signal.volumeProfile.status,'insufficient-evidence');
  }
  const rows=repairRows();rows[50].volumeUnit='shares';rows[51].volumeUnit='lots';
  assert.equal(evaluate(rows).state,'insufficient_evidence');
});

test('future same-date correction cannot replace auxiliary turnover in the accepted original profile',()=>{
  const rows=repairRows().map(row=>({...row,turnoverPct:row.volume/1000000,
    turnoverKnownAt:row.knownAt,turnoverSource:'public-turnover',corporateAction:false,
    corporateActionKnownAt:Date.parse(row.date+'T08:00:00+08:00')}));
  const asOf=rows.at(-1).knownAt+300000, options={asOf,volumeUnit:'shares',tradeDates:dates,estimateHoldings:true,
    freeFloatHistory:[{effectiveDate:dates[0],knownAt:Date.parse(dates[0]+'T08:00:00+08:00'),floatShares:100000000,
      source:'public-capital',code:'600000',verified:true}]};
  const original=evaluate(rows,options);
  assert.equal(original.volumeProfile.hypotheticalCost.status,'assumption-only');
  const future={...rows.at(-1),knownAt:asOf+1000,turnoverPct:99,corporateActionKnownAt:asOf+1000};
  const replay=evaluate([...rows,future],options);
  assert.equal(replay.volumeProfile.hypotheticalCost.status,'assumption-only');
  assert.deepEqual(replay.volumeProfile.hypotheticalCost,original.volumeProfile.hypotheticalCost);
  assert.equal(replay.signalId,original.signalId);
  assert.equal(replay.canTrade,false);
});

test('late or malformed second availability aliases cannot enter formations, market context or public events',()=>{
  const rows=repairRows(),asOf=rows.at(-1).knownAt+300000;
  for(const availableAt of [asOf+1,'invalid-clock']){
    const input=repairRows();input[50].availableAt=availableAt;
    const result=evaluate(input,{asOf,volumeUnit:'shares',tradeDates:dates});
    assert.equal(result.state,'insufficient_evidence');
    assert.equal(result.eligibleForPlanReview,false);
    assert.equal(result.volumeProfile.status,'insufficient-evidence');
  }
  const result=evaluate(rows,{asOf,market:{source:'market',date:rows.at(-1).date,knownAt:rows.at(-1).knownAt,availableAt:asOf+1,return20Pct:5},
    events:[{id:'future-alias',source:'issuer',url:'https://example.test/news',verified:true,publishedAt:rows.at(-1).knownAt-1000,
      knownAt:rows.at(-1).knownAt,availableAt:asOf+1,direction:'negative',material:true}]});
  assert.equal(result.sourceEvidence.market,null);
  assert.deepEqual(result.sourceEvidence.events,[]);
  assert.equal(result.state,'repair_confirmed');
});

test('shared market context guard rejects revoked or synthetic evidence and all late receipt fields',()=>{
  const rows=repairRows(),date=rows.at(-1).date,now=rows.at(-1).knownAt,asOf=now+60000;
  const market={date,knownAt:now,source:'market-close',return20Pct:0};
  const sector={date,knownAt:now,source:'sector-close',return20Pct:1,return5Pct:2,previous5Pct:-.5};
  const evaluateContext=(patch)=>evaluate(rows,{market,sector:{...sector,...patch},asOf});
  for(const patch of [{retracted:true},{withdrawn:true},{sourceConflict:true},{synthetic:true},{status:'stale'},
    {quality:{usable:false}},{receivedAt:asOf+1},{firstKnownAt:'invalid-clock'},{tradeDate:rows.at(-2).date},
    {sourceTimestamp:now+1}]){
    const signal=evaluateContext(patch);
    assert.equal(signal.sourceEvidence.sector,null);
    assert.equal(signal.patterns.find(p=>p.id==='sector_relative_strength').status,'insufficient_evidence');
  }
  const badMarket=evaluate(rows,{market:{...market,retracted:true},sector,asOf});
  assert.equal(badMarket.sourceEvidence.market,null);
  assert.equal(badMarket.patterns.find(p=>p.id==='sector_relative_strength').status,'insufficient_evidence');
  const good=evaluateContext({tradeDate:date,receivedAt:now+1000,recordedAt:now+2000});
  assert.equal(good.sourceEvidence.sector.knownAt,now+2000);
  assert.equal(good.patterns.find(p=>p.id==='sector_relative_strength').status,'matched');
});

test('declared daily bar identity cannot be replaced by the outer research security',()=>{
  const {verifyRepairHistory}=require('../src/strategy/repair-pattern-research');
  const original=evaluate(),now=original.evaluatedAt;
  for(const patch of [{code:'600001'},{symbol:'600001'},{code:'600000',symbol:'600001'},{code:600000}]){
    const rows=repairRows();Object.assign(rows[30],patch);
    const result=evaluate(rows);
    assert.equal(result.state,'insufficient_evidence');
    assert.equal(result.eligibleForPlanReview,false);
    assert.ok(result.missingEvidence.includes('K线证券身份冲突'));
    assert.equal(verifyRepairHistory(original,rows,{asOf:now}).ok,false);
  }
  const rows=repairRows().map(row=>({...row,code:'600000',symbol:'600000'}));
  assert.equal(evaluate(rows).state,'repair_confirmed');
  assert.equal(verifyRepairHistory(original,rows,{asOf:now}).ok,true);
});
test('stock-specific event evidence rejects explicit identity conflicts without hiding valid withdrawal',()=>{
  const rows=repairRows(),now=rows.at(-1).knownAt;
  const event={id:'issuer-negative',source:'issuer',url:'https://example.test/event',verified:true,publishedAt:now-1000,
    knownAt:now,direction:'negative',material:true,withdrawn:true};
  for(const patch of [{code:'600001'},{symbol:'600001'},{code:'600000',symbol:'600001'}]){
    const result=evaluate(rows,{events:[{...event,...patch}]});
    assert.deepEqual(result.sourceEvidence.events,[]);
    assert.equal(result.state,'repair_confirmed');
  }
  for(const patch of [{},{code:'600000',symbol:'600000'}]){
    const result=evaluate(rows,{events:[{...event,...patch}]});
    assert.equal(result.sourceEvidence.events.length,1);
    assert.equal(result.state,'weakening');
  }
});
