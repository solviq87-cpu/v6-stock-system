'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const crypto = require('node:crypto');
const M = require('../src/core/evolution-stratified-evaluation');
const S = require('../src/core/evolution-research-statistics');
const { SYSTEMS } = require('../src/core/independent-strategy-attribution');
const digest = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const day = i => new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
const at = i => Date.parse(day(i) + 'T16:30:00+08:00');
// Isolated contract fixture only: exercises gating/stratification logic, not
// a provider or live-signal claim. Prior half strong, recent half weak.
function rows(n = 40, patch = {}) {
  return Array.from({ length: n }, (_, i) => SYSTEMS.map((system, j) => ({
    system, symbol: '600000', signalDate: day(i), entryDate: day(i + 1), exitDate: day(i + 6),
    signalAt: at(i), recordedAt: at(i) + 1, outcomeKnownAt: at(i + 6),
    provider: 'tencent', priceBasis: 'unadjusted', version: 'native-test-v1', regime: 'index-up', horizon: 5,
    costFingerprint: digest('same-fees'), scopeFingerprint: digest('same-universe'),
    verdict: 'pass', status: 'paper-estimate',
    priceReturnPct: (i < n / 2 ? 4 : -2) + (i % 3) * 0.1,
    netReturnPct: (i < n / 2 ? 3.5 : -2.5) + (i % 3) * 0.1,
    benchmarkReturnPct: 1, score: 50 + (i % 4) * 15,
    weather: ['green', 'yellow', 'red'][i % 3], runId: `${i}/${j}`, ...patch,
  }))).flat();
}
const sys = (r, id = SYSTEMS[0]) => r.groups[0].systems.find(s => s.system === id);

test('time-window degradation uses same estimator and reports uncertainty', () => {
  const r = M.stratifiedEvaluation(rows(), { asOf: at(80) });
  const t = sys(r).timeWindow;
  assert.equal(t.status, 'degraded');
  assert.ok(t.differencePct < 0 && t.ci95Pct[1] < 0 && t.conclusive);
  assert.equal(t.prior.n, 20); assert.equal(t.recent.n, 20);
  // Same function: overall mean equals original competition mean.
  const comp = S.strategyCompetition(rows(), { asOf: at(80) });
  assert.equal(sys(r).overall.meanNetReturnPct, comp.groups[0].systems[0].meanNetReturnPct);
  assert.equal(r.autoPromotion, false); assert.equal(r.canTrade, false);
});

test('inconclusive difference is retained, not forced into a conclusion', () => {
  const flat = rows(40).map((r, i) => { const k = Math.floor(i / SYSTEMS.length);
    return { ...r, netReturnPct: (k % 2 ? 5 : -5), priceReturnPct: (k % 2 ? 5.5 : -4.5) }; });
  const t = sys(M.stratifiedEvaluation(flat, { asOf: at(80) })).timeWindow;
  assert.equal(t.status, 'inconclusive'); assert.equal(t.conclusive, false);
  assert.ok(t.reason.includes('不支持'));
});

test('score and weather strata respect boundaries; unknown stays unknown', () => {
  const r = M.stratifiedEvaluation(rows(), { asOf: at(80), minStratum: 5 });
  const sc = sys(r).score;
  assert.equal(sc.unknownScoreCount, 0);
  assert.ok(sc.bands.every(b => b.n === 10)); // scores 50/65/80/95, one band each
  const w = sys(r).weather;
  assert.equal(w.unknownWeatherCount, 0);
  assert.ok(w.strata.filter(x => x.weather !== 'unknown').every(x => x.n >= 13));
  // Strip enrichment: historical rows without score/weather remain readable
  // and every such stratum is unknown rather than fabricated.
  const legacy = rows().map(({ score, weather, ...rest }) => rest);
  const lr = M.stratifiedEvaluation(legacy, { asOf: at(80) });
  assert.equal(sys(lr).score.status, 'unknown');
  assert.equal(sys(lr).score.unknownScoreCount, 40);
  assert.equal(sys(lr).weather.status, 'unknown');
  assert.equal(sys(lr).weather.unknownWeatherCount, 40);
  assert.equal(sys(lr).timeWindow.status, 'degraded'); // other dims still work
  const invalidWeather = rows().map(r => ({ ...r, weather: 'purple' }));
  assert.equal(sys(M.stratifiedEvaluation(invalidWeather, { asOf: at(80) })).weather.unknownWeatherCount, 40);
});

test('benchmark excess with uncertainty; missing benchmark is unknown', () => {
  const b = sys(M.stratifiedEvaluation(rows(), { asOf: at(80) })).benchmark;
  assert.equal(b.status, 'descriptive-only'); assert.equal(b.coverage, 1);
  assert.ok(b.ci95Pct[0] < b.excessMeanPct && b.excessMeanPct < b.ci95Pct[1]);
  const noBench = rows().map(({ benchmarkReturnPct, ...rest }) => rest);
  const nb = sys(M.stratifiedEvaluation(noBench, { asOf: at(80) })).benchmark;
  assert.equal(nb.status, 'unknown'); assert.equal(nb.excessMeanPct, null);
  assert.ok(nb.reason.includes('benchmark'));
});

test('insufficient samples yield unknown strata, never conclusions', () => {
  const r = M.stratifiedEvaluation(rows(8), { asOf: at(80) });
  assert.equal(sys(r).timeWindow.status, 'unknown');
  assert.equal(sys(r).timeWindow.prior.meanNetReturnPct, null);
  assert.equal(sys(r).benchmark.status, 'unknown');
});

test('unverified conclusions never enter ranking; verified ones do, without promotion', () => {
  const r = M.stratifiedEvaluation(rows(), { asOf: at(80) });
  assert.equal(r.ranking.ranked.length, 0);
  assert.equal(r.ranking.excluded.length, 4);
  assert.ok(r.conclusions.every(c => c.verificationStatus === 'unverified' && c.promotionEligible === false));
  const c = r.conclusions[0];
  const receipt = { conclusionId: c.id, inputFingerprint: c.inputFingerprint,
    verifier: 'independent-qs-review', method: 'replay-from-frozen-inputs', verifiedAt: at(79) };
  const r2 = M.stratifiedEvaluation(rows(), { asOf: at(80), verifications: [receipt] });
  assert.equal(r2.ranking.ranked.length, 1);
  assert.equal(r2.ranking.ranked[0].rank, 1);
  assert.equal(r2.ranking.ranked[0].promotionEligible, false);
  // Receipt bound to a different input fingerprint must not verify.
  const bad = { ...receipt, inputFingerprint: digest('other-inputs') };
  const r3 = M.stratifiedEvaluation(rows(), { asOf: at(80), verifications: [bad] });
  assert.equal(r3.ranking.ranked.length, 0);
});

test('original competition rank fails closed until independently verified', () => {
  const comp = S.strategyCompetition(rows(), { asOf: at(80) });
  assert.ok(comp.groups[0].systems.some(s => s.rank === 1)); // descriptive rank exists upstream
  const conclusions = M.stratifiedEvaluation(rows(), { asOf: at(80) }).conclusions;
  const gated = M.gateCompetitionRanking(comp, [], at(80), [], conclusions);
  assert.ok(gated.groups[0].systems.every(s => s.rank === null && s.verificationStatus === 'unverified'));
  // descriptiveRank is withheld too (no rank leak via a side field), while
  // the descriptive metrics themselves are preserved.
  assert.ok(gated.groups[0].systems.every(s => s.descriptiveRank === null &&
    s.descriptiveRankStatus === 'withheld-unverified' && s.rankWithheld === true &&
    s.meanNetReturnPct !== null && s.conclusionId && s.inputFingerprint && s.horizon === 5));
  const c = conclusions.find(x => x.system === SYSTEMS[0]);
  const receipt = { conclusionId: c.id, inputFingerprint: c.inputFingerprint, horizon: c.horizon,
    verifier: 'independent-qs-review', method: 'replay-from-frozen-inputs', verifiedAt: at(79) };
  const ok = M.gateCompetitionRanking(comp, [receipt], at(80), [], conclusions);
  const s0 = ok.groups[0].systems.find(s => s.system === SYSTEMS[0]);
  assert.equal(s0.verificationStatus, 'independently-verified');
  assert.ok(Number.isInteger(s0.rank) && s0.rank === s0.descriptiveRank);
  assert.equal(s0.descriptiveRankStatus, 'verified-descriptive');
  assert.equal(s0.rankWithheld, false);
  assert.equal(s0.promotionEligible, false);
  // Other systems remain withheld: one receipt verifies one conclusion only.
  assert.ok(ok.groups[0].systems.filter(s => s.system !== SYSTEMS[0])
    .every(s => s.rank === null && s.descriptiveRank === null));
});

test('self-reported or misbound receipts cannot restore competition rank', () => {
  const comp = S.strategyCompetition(rows(), { asOf: at(80) });
  const conclusions = M.stratifiedEvaluation(rows(), { asOf: at(80) }).conclusions;
  const c = conclusions.find(x => x.system === SYSTEMS[0]);
  const bound = { conclusionId: c.id, inputFingerprint: c.inputFingerprint, horizon: c.horizon,
    verifier: 'independent-qs-review', method: 'replay-from-frozen-inputs', verifiedAt: at(79) };
  const gate = (receipts, concl = conclusions) =>
    M.gateCompetitionRanking(comp, receipts, at(80), [], concl)
      .groups[0].systems.find(s => s.system === SYSTEMS[0]);
  const withheld = s => s.rank === null && s.descriptiveRank === null &&
    s.verificationStatus === 'unverified' && s.rankWithheld === true;
  // Legacy self-report: groupId+system alone (the old bypass) verifies nothing.
  assert.ok(withheld(gate([{ groupId: comp.groups[0].id, system: SYSTEMS[0],
    verifier: 'independent-qs-review', method: 'replay', verifiedAt: at(79) }])));
  // Bound receipt but no conclusion records to bind against: fail closed.
  assert.ok(withheld(gate([bound], [])));
  assert.ok(withheld(M.gateCompetitionRanking(comp, [bound], at(80))
    .groups[0].systems.find(s => s.system === SYSTEMS[0])));
  // Misbound identity: wrong fingerprint / horizon / conclusion.
  assert.ok(withheld(gate([{ ...bound, inputFingerprint: digest('other-inputs') }])));
  assert.ok(withheld(gate([{ ...bound, horizon: 20 }])));
  assert.ok(withheld(gate([{ ...bound, conclusionId: digest('other-conclusion') }])));
  const { horizon: _drop, ...noHorizon } = bound;
  assert.ok(withheld(gate([noHorizon])), 'gate receipts must bind horizon explicitly');
  // Producer cannot verify its own conclusion, by either name.
  assert.ok(withheld(gate([{ ...bound, verifier: c.producer }])));
  assert.ok(withheld(gate([{ ...bound, verifier: 'dtl-stratified-evaluation' }])));
  assert.ok(withheld(gate([{ ...bound, producer: 'someone-else' }])));
  // verifiedAt sanity: future, epoch, and before inputs were known all fail.
  assert.ok(withheld(gate([{ ...bound, verifiedAt: at(81) }])));
  assert.ok(withheld(gate([{ ...bound, verifiedAt: 0 }])));
  assert.ok(withheld(gate([{ ...bound, verifiedAt: c.inputKnownAt - 1 }])));
  // Conflicting duplicate receipts fail closed; identical duplicates are fine.
  assert.ok(withheld(gate([bound, { ...bound, verifier: 'another-reviewer' }])));
  assert.ok(Number.isInteger(gate([bound, { ...bound }]).rank));
  // The same misbinding also fails at the conclusion layer.
  const selfVerified = M.stratifiedEvaluation(rows(), { asOf: at(80),
    verifications: [{ ...bound, verifier: c.producer }] });
  assert.equal(selfVerified.ranking.ranked.length, 0);
  const early = M.stratifiedEvaluation(rows(), { asOf: at(80),
    verifications: [{ ...bound, verifiedAt: c.inputKnownAt - 1 }] });
  assert.equal(early.ranking.ranked.length, 0);
});

test('correction enumerates transitive dependents, withdraws, reruns idempotently', () => {
  const r = M.stratifiedEvaluation(rows(), { asOf: at(80) });
  const base = r.conclusions[0];
  const dependent = { id: 'dependent-conclusion', system: SYSTEMS[0], status: 'active',
    inputIds: [], inputFingerprint: digest('dep'), dependsOn: [base.id], meanNetReturnPct: 1,
    verificationStatus: 'independently-verified' };
  const untouched = { id: 'untouched', system: SYSTEMS[1], status: 'active', inputIds: ['other'],
    inputFingerprint: digest('other'), dependsOn: [], meanNetReturnPct: 2, verificationStatus: 'unverified' };
  const conclusions = [...r.conclusions, dependent, untouched];
  const plan = M.planCorrectionRerun(conclusions, { correctionId: 'corr-1', kind: 'label',
    affectedInputIds: [base.inputIds[0]], newInputFingerprint: digest('corrected'), correctedAt: at(79) });
  assert.ok(plan.affectedConclusionIds.includes(base.id));
  assert.ok(plan.affectedConclusionIds.includes('dependent-conclusion')); // transitive
  assert.ok(!plan.affectedConclusionIds.includes('untouched'));
  assert.ok(plan.affectedConclusionIds.indexOf(base.id) < plan.affectedConclusionIds.indexOf('dependent-conclusion'));
  let calls = 0;
  const recompute = (original) => { calls++; return { ...original, id: original.id + '-v2',
    inputFingerprint: digest('corrected'), meanNetReturnPct: 0.5 }; };
  const first = M.applyCorrectionRerun({ conclusions, appliedKeys: [] }, plan, recompute);
  assert.equal(first.executed.length, plan.steps.length);
  const withdrawn = first.state.conclusions.find(c => c.id === base.id);
  assert.equal(withdrawn.status, 'withdrawn'); // retained for audit, not deleted
  assert.equal(first.ranking.ranked.length, 0); // replacements unverified; withdrawn excluded
  const second = M.applyCorrectionRerun(first.state, plan, recompute);
  assert.equal(second.executed.length, 0);
  assert.equal(second.skippedIdempotent.length, plan.steps.length);
  assert.equal(calls, plan.steps.length); // repeat execution is a no-op
  assert.equal(second.state.conclusions.length, first.state.conclusions.length);
});

test('correction with unavailable corrected inputs stays withdrawn and pending', () => {
  const r = M.stratifiedEvaluation(rows(), { asOf: at(80) });
  const plan = M.planCorrectionRerun(r.conclusions, { correctionId: 'corr-2', kind: 'data',
    affectedInputFingerprints: [r.conclusions[0].inputFingerprint] });
  assert.equal(plan.steps.length, 4); // shared group input fingerprint
  const out = M.applyCorrectionRerun({ conclusions: r.conclusions, appliedKeys: [] }, plan, () => null);
  assert.equal(out.pending.length, 4);
  assert.ok(out.state.conclusions.every(c => c.status === 'withdrawn'));
  assert.equal(out.ranking.ranked.length, 0);
  const none = M.planCorrectionRerun(r.conclusions, { correctionId: 'corr-3', kind: 'calculation',
    affectedInputIds: ['not-present'] });
  assert.equal(none.status, 'no-affected-conclusions');
});

// Multi-horizon fixture: same candidates at horizons 1/5/20, sign flips at 20.
function multiRows() {
  const out = [];
  for (const [horizon, net] of [[1, 2], [5, 3], [20, -4]])
    for (let i = 0; i < 40; i++) for (const [j, system] of SYSTEMS.entries()) out.push({
      system, symbol: '600000', signalDate: day(i), entryDate: day(i + 1), exitDate: day(i + 1 + horizon),
      signalAt: at(i), recordedAt: at(i) + 1, outcomeKnownAt: at(i + 1 + horizon),
      provider: 'tencent', priceBasis: 'unadjusted', version: 'native-test-v1', regime: 'index-up', horizon,
      costFingerprint: digest('same-fees'), scopeFingerprint: digest('same-universe'),
      verdict: 'pass', status: 'paper-estimate', priceReturnPct: net + 0.5, netReturnPct: net,
      benchmarkReturnPct: 1, runId: `${horizon}/${i}/${j}` });
  return out;
}

test('multi-horizon x regime matrix qualifies single-environment conclusions', () => {
  const r = M.multiHorizonRegimeEvaluation(multiRows(), { asOf: at(120) });
  assert.deepEqual(r.horizons, [1, 5, 20, 60]);
  assert.equal(r.matrix.length, 12); // 3 present horizons x 1 regime x 4 systems; 60 honestly absent
  assert.ok(r.matrix.every(c => c.regime === 'index-up' && c.singleEnvironment));
  assert.ok(r.matrix.every(c => c.environmentScope === 'single-environment-only'));
  assert.ok(r.matrix.every(c => c.qualification.includes('单一行情不得冒充长期优势')));
  // Legacy rows carry no frozen regime evidence: unknown, never certified.
  assert.ok(r.matrix.every(c => c.regimeEvidenceStatus === 'unknown'));
  assert.ok(r.conclusions.every(c => c.environmentScope === 'single-environment-only'));
  assert.equal(r.byHorizon[60].status, 'not-evaluated');
  // Duplicate exact rows are idempotent (original commonCohorts dedupe).
  const dup = M.multiHorizonRegimeEvaluation([...multiRows(), ...multiRows()], { asOf: at(120) });
  assert.equal(dup.matrix.length, r.matrix.length);
  assert.deepEqual(dup.matrix.map(c => c.meanNetReturnPct), r.matrix.map(c => c.meanNetReturnPct));
  assert.throws(() => M.multiHorizonRegimeEvaluation(multiRows(), { asOf: at(120), horizons: [3] }), /原集合/);
});

test('cross-horizon contradiction limits ranking scope without changing thresholds', () => {
  const base = M.multiHorizonRegimeEvaluation(multiRows(), { asOf: at(120) });
  assert.ok(base.crossHorizonConsistency.every(e => e.status === 'cross-horizon-contradictory'));
  assert.ok(base.conclusions.every(c => c.crossHorizon.conclusionScope === 'single-horizon-only'));
  const receipts = base.conclusions.map(c => ({ conclusionId: c.id, inputFingerprint: c.inputFingerprint,
    verifier: 'independent-qs-review', method: 'replay-from-frozen-inputs', verifiedAt: at(119) }));
  const r = M.multiHorizonRegimeEvaluation(multiRows(), { asOf: at(120), verifications: receipts });
  assert.equal(r.ranking.ranked.length, 12); // contradiction qualifies, does not delete/exclude
  assert.ok(r.ranking.ranked.every(x => x.crossHorizonStatus === 'cross-horizon-contradictory' &&
    x.conclusionScope === 'single-horizon-only' && x.promotionEligible === false));
  assert.ok(r.ranking.qualification.includes('不得合并为跨期限或长期优势'));
  // Original competition gate consumes the same consistency qualification.
  const comp = S.strategyCompetition(multiRows(), { asOf: at(120), horizon: 5 });
  const gated = M.gateCompetitionRanking(comp, [], at(120), r.crossHorizonConsistency);
  assert.ok(gated.groups[0].systems.every(x => x.crossHorizonStatus === 'cross-horizon-contradictory' &&
    x.rankQualification.includes('跨期限方向矛盾')));
});

test('consistent horizons and regime evidence stay honest', () => {
  const consistent = multiRows().map(r => r.horizon === 20
    ? { ...r, netReturnPct: 4, priceReturnPct: 4.5 } : r);
  const r = M.multiHorizonRegimeEvaluation(consistent, { asOf: at(120) });
  assert.ok(r.crossHorizonConsistency.every(e => e.status === 'consistent-positive'));
  // Supplied-but-unverifiable/tampered evidence never certifies an environment.
  const withEvidence = rows().map(r => ({ ...r, regimeEvidence: { schemaVersion: 1,
    basis: 'same-day-shanghai-index-change-direction', indexCode: '000001', regime: 'index-up',
    tradeDate: r.signalDate, status: 'observed-unverified', shanghaiChangePct: 1,
    environmentCertified: false, longTermAdvantageClaim: false, evidenceHash: digest('tampered') } }));
  const ev = M.stratifiedEvaluation(withEvidence, { asOf: at(80) });
  if (typeof S.validatedRegimeEvidence === 'function') {
    // Integrated with #1078: tampered evidence is identity-conflict at the
    // commonCohorts gate itself, so the whole candidate is excluded and
    // disclosed before grouping; no group/conclusion/ranking is formed.
    assert.equal(ev.groups.length, 0);
    assert.equal(ev.conclusions.length, 0);
    assert.equal(ev.ranking.ranked.length, 0);
    assert.ok(ev.exclusions['regime-evidence-identity-conflict'] >= 1);
    assert.equal(ev.status, 'not-evaluated');
  } else {
    assert.equal(ev.groups[0].regimeEvidence.status, 'unknown');
    assert.equal(ev.groups[0].regimeEvidence.environmentCertified, false);
  }
});

test('recovered conclusions are consumed in time/horizon/regime order, pending stays pending', () => {
  const base = M.multiHorizonRegimeEvaluation(multiRows(), { asOf: at(120) });
  const plan = M.planCorrectionRerun(base.conclusions, { correctionId: 'corr-mh', kind: 'data',
    affectedInputFingerprints: [base.conclusions.find(c => c.horizon === 20).inputFingerprint],
    newInputFingerprint: digest('corrected-mh'), correctedAt: at(119) });
  assert.equal(plan.steps.length, 4);
  assert.ok(plan.steps.every(x => x.horizon === 20 && x.regime === 'index-up' && x.signalDateRange));
  // Inputs not ready: withdrawn + pending with dimensions, never consumed.
  const pendingOut = M.applyCorrectionRerun({ conclusions: base.conclusions, appliedKeys: [] }, plan, () => null);
  assert.equal(pendingOut.pendingDetails.length, 4);
  assert.ok(pendingOut.pendingDetails.every(x => x.status === 'pending' && x.horizon === 20));
  assert.ok(pendingOut.consumption.pending.length >= 4);
  assert.ok(pendingOut.consumption.consumption.every(x => x.horizon !== 20));
  // Ready: replacements consumed in deterministic order; repeat is a no-op.
  let calls = 0;
  const recompute = original => { calls++; return { ...original, id: original.id + '-v2',
    inputFingerprint: digest('corrected-mh'), meanNetReturnPct: 1 }; };
  const first = M.applyCorrectionRerun({ conclusions: base.conclusions, appliedKeys: [] }, plan, recompute);
  assert.equal(first.executed.length, 4);
  const orders = first.consumption.consumption;
  assert.deepEqual(orders.map(x => x.order), orders.map((_, i) => i + 1));
  const keys = orders.map(x => [x.signalDateRange[0], x.horizon, x.regime, x.system]);
  assert.deepEqual(keys, [...keys].sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1] ||
    a[2].localeCompare(b[2]) || a[3].localeCompare(b[3])));
  assert.ok(orders.filter(x => x.horizon === 20).every(x => x.supersedes));
  assert.ok(orders.every(x => x.qualification && x.promotionEligible === false));
  const second = M.applyCorrectionRerun(first.state, plan, recompute);
  assert.equal(second.executed.length, 0);
  assert.equal(calls, 4);
  assert.deepEqual(second.consumption.consumption, first.consumption.consumption); // idempotent consumption
  // Pure consumption is deterministic and conflicting duplicates fail closed.
  const again = M.consumeRecoveredConclusions(first.state.conclusions);
  assert.deepEqual(again.consumption, first.consumption.consumption);
  const conflict = M.consumeRecoveredConclusions([...first.state.conclusions,
    { ...first.state.conclusions.find(c => c.status === 'active'), meanNetReturnPct: 999 }]);
  assert.equal(conflict.excluded.length, 1);
});

test('uncertainty uses Welch-t/HAC and Holm adjustment, not 1.96 iid', () => {
  const r = M.stratifiedEvaluation(rows(), { asOf: at(80) });
  const t = sys(r).timeWindow;
  assert.equal(t.uncertaintyBasis, 'welch-t-newey-west-hac-overlapping-windows');
  assert.ok(t.criticalValue > 1.96 && t.degreesOfFreedom > 0 && t.pValue < 0.05);
  assert.ok(t.adjustedPValue >= t.pValue && t.familySize >= 8); // 4 systems x time+benchmark
  assert.equal(r.familySize, t.familySize);
  const b = sys(r).benchmark;
  assert.equal(b.matchedWindows, 40); assert.ok(b.adjustedPValue >= b.pValue);
  assert.ok(b.estimator.includes('equal-window'));
  // Partial benchmark coverage: descriptive subset only, never conclusive.
  const partial = rows().map((row, i) => Math.floor(i / SYSTEMS.length) % 2
    ? { ...row, benchmarkReturnPct: undefined } : row);
  const pb = sys(M.stratifiedEvaluation(partial, { asOf: at(80) })).benchmark;
  assert.equal(pb.coverage, 0.5); assert.equal(pb.conclusive, false);
  assert.ok(pb.reason.includes('选择偏差'));
});

test('ranking rejects self-reported status and tampered results', () => {
  const r = M.stratifiedEvaluation(rows(), { asOf: at(80) });
  const c = r.conclusions[0];
  // Bare self-reported status, no receipt/embedded binding: excluded.
  const forged = M.rankConclusions([{ ...c, verificationStatus: 'independently-verified' }]);
  assert.equal(forged.ranked.length, 0);
  const receipt = { conclusionId: c.id, inputFingerprint: c.inputFingerprint, horizon: c.horizon,
    resultFingerprint: c.resultFingerprint, verifier: 'independent-qs-review',
    method: 'replay-from-frozen-inputs', verifiedAt: at(79) };
  const verified = M.applyVerifications(r.conclusions, [receipt], at(80));
  assert.equal(M.rankConclusions(verified).ranked.length, 1); // embedded binding re-checked
  // Tampering the mean after verification breaks the result fingerprint.
  const tampered = verified.map(x => x.id === c.id ? { ...x, meanNetReturnPct: 99 } : x);
  assert.equal(M.rankConclusions(tampered).ranked.length, 0);
  assert.equal(M.rankConclusions(tampered, { verifications: [receipt], asOf: at(80) }).ranked.length, 0);
  // Receipt binding a different result verifies nothing.
  const wrongResult = { ...receipt, resultFingerprint: digest('other-result') };
  assert.equal(M.applyVerifications(r.conclusions, [wrongResult], at(80))
    .every(x => x.verificationStatus === 'unverified'), true);
  // Conflicting duplicate conclusions fail closed in ranking.
  const dup = M.rankConclusions([...verified, { ...verified[0], meanNetReturnPct: 7 }]);
  assert.equal(dup.ranked.length, 0);
});

test('correction validation, supersedes taint, cycle and invalid replacements', () => {
  const r = M.stratifiedEvaluation(rows(), { asOf: at(80) });
  const base = r.conclusions[0];
  assert.throws(() => M.planCorrectionRerun([...r.conclusions, { ...base }], // duplicate id
    { correctionId: 'x', kind: 'data', affectedInputIds: [base.inputIds[0]] }), /重复 id/);
  assert.throws(() => M.planCorrectionRerun(r.conclusions,
    { correctionId: 'x', kind: 'data', affectedInputFingerprints: ['not-a-fingerprint'] }), /身份无效/);
  const empty = M.planCorrectionRerun(r.conclusions, { correctionId: 'x', kind: 'data' });
  assert.equal(empty.status, 'no-affected-conclusions'); assert.ok(empty.reason.includes('未指明'));
  // Replacement superseding an affected conclusion is tainted without dependsOn.
  const replacement = { id: 'replacement-1', system: base.system, horizon: base.horizon,
    status: 'active', inputIds: [], inputFingerprint: digest('newer'), supersedes: base.id,
    meanNetReturnPct: 1, verificationStatus: 'unverified' };
  const plan = M.planCorrectionRerun([...r.conclusions, replacement],
    { correctionId: 'corr-s', kind: 'label', affectedInputIds: [base.inputIds[0]],
      newInputFingerprint: digest('corrected-s') });
  assert.ok(plan.affectedConclusionIds.includes('replacement-1'));
  // Invalid replacement (still old fingerprint / wrong system) is refused,
  // original stays withdrawn, key not consumed so a later retry can succeed.
  const bad = M.applyCorrectionRerun({ conclusions: [...r.conclusions, replacement], appliedKeys: [] },
    plan, original => ({ ...original, id: original.id + '-v9' }));
  assert.equal(bad.executed.length, 0); assert.ok(bad.invalidReplacements.length >= 1);
  assert.equal(bad.state.appliedKeys.length, 0);
  assert.ok(bad.state.conclusions.filter(x => plan.affectedConclusionIds.includes(x.id))
    .every(x => x.status === 'withdrawn'));
  const retry = M.applyCorrectionRerun(bad.state, plan, original => ({ ...original,
    id: original.id + '-v10', inputFingerprint: digest('corrected-s'), meanNetReturnPct: 0.25 }));
  assert.equal(retry.executed.length, plan.steps.length);
  // Dependency cycle is reported, not silently ordered.
  const cyc = [{ id: 'a', status: 'active', inputIds: ['bad'], inputFingerprint: digest('a'), dependsOn: ['b'] },
    { id: 'b', status: 'active', inputIds: [], inputFingerprint: digest('b'), dependsOn: ['a'] }];
  const cycPlan = M.planCorrectionRerun(cyc, { correctionId: 'cyc', kind: 'data', affectedInputIds: ['bad'] });
  assert.equal(cycPlan.status, 'rerun-planned-with-dependency-cycle');
  assert.deepEqual(cycPlan.dependencyCycleConclusionIds, ['a', 'b']);
});

test('recovered conclusions verify-then-rank; forged applied keys re-execute', () => {
  const r = M.stratifiedEvaluation(rows(), { asOf: at(80) });
  const plan = M.planCorrectionRerun(r.conclusions, { correctionId: 'corr-v', kind: 'data',
    affectedInputFingerprints: [r.conclusions[0].inputFingerprint],
    newInputFingerprint: digest('corrected-v') });
  const recompute = original => ({ ...original, id: original.id + '-v2',
    inputFingerprint: digest('corrected-v'), meanNetReturnPct: 0.5,
    verificationStatus: 'independently-verified' }); // self-report must be stripped
  const out = M.applyCorrectionRerun({ conclusions: r.conclusions, appliedKeys: [] }, plan, recompute);
  assert.equal(out.ranking.ranked.length, 0);
  assert.equal(out.verificationQueue.length, 4);
  assert.ok(out.verificationQueue.every(q => q.resultFingerprint && q.requiredReceipt.includes('resultFingerprint')));
  const receipts = out.verificationQueue.map(q => ({ conclusionId: q.conclusionId,
    inputFingerprint: q.inputFingerprint, horizon: q.horizon, resultFingerprint: q.resultFingerprint,
    verifier: 'independent-qs-review', method: 'replay-from-frozen-inputs', verifiedAt: at(79) }));
  const verified = M.verifyRecoveredConclusions(out.state, receipts, at(80));
  assert.equal(verified.ranking.ranked.length, 4);
  assert.equal(verified.verificationQueue.length, 0);
  assert.ok(verified.consumption.consumption.every(x => x.promotionEligible === false));
  // Forged applied key without a replacement in state does not skip rerun.
  const forged = M.applyCorrectionRerun(
    { conclusions: r.conclusions, appliedKeys: plan.steps.map(x => x.idempotencyKey) }, plan, recompute);
  assert.equal(forged.executed.length, plan.steps.length);
  // Dependent defers while its dependency is pending.
  const depPlan = M.planCorrectionRerun(
    [...r.conclusions, { id: 'dep-1', system: SYSTEMS[0], status: 'active', inputIds: [],
      inputFingerprint: digest('dep-1'), dependsOn: [r.conclusions[0].id], meanNetReturnPct: 1 }],
    { correctionId: 'corr-d', kind: 'label', affectedInputIds: [r.conclusions[0].inputIds[0]],
      newInputFingerprint: digest('corrected-d') });
  let depCalls = 0;
  const depOut = M.applyCorrectionRerun({ conclusions: [...r.conclusions,
    { id: 'dep-1', system: SYSTEMS[0], status: 'active', inputIds: [],
      inputFingerprint: digest('dep-1'), dependsOn: [r.conclusions[0].id], meanNetReturnPct: 1 }],
    appliedKeys: [] }, depPlan, original => { if (original.id === 'dep-1') depCalls++; return null; });
  assert.equal(depCalls, 0); assert.ok(depOut.pending.includes('dep-1'));
});

test('correctionConsumption: no recompute stays pending; recompute unverified stays out of ranking', () => {
  const r = M.stratifiedEvaluation(rows(), { asOf: at(80) });
  const correction = { correctionId: 'corr-consume', kind: 'data',
    affectedInputFingerprints: [r.conclusions[0].inputFingerprint],
    newInputFingerprint: digest('corrected-consume') };
  const pending = M.correctionConsumption(r.conclusions, correction, { asOf: at(80) });
  assert.equal(pending.status, 'correction-pending-rerun');
  assert.equal(pending.recomputeSupplied, false);
  assert.ok(pending.pending.length > 0);
  assert.equal(pending.ranking.ranked.length, 0);
  const applied = M.correctionConsumption(r.conclusions, correction, { asOf: at(80),
    recompute: original => ({ ...original, id: original.id + '-v2',
      inputFingerprint: digest('corrected-consume'), meanNetReturnPct: 0.5 }) });
  assert.equal(applied.status, 'correction-rerun-applied');
  assert.equal(applied.ranking.ranked.length, 0); // unverified replacements
  assert.ok(applied.verificationQueue.length > 0);
  assert.equal(applied.autoPromotion, false);
});

test('quant independent reference: Welch/t/Holm match scipy, HAC definition, degenerate', () => {
  // Reference values computed independently with scipy 1.11.4
  // (stats.ttest_ind equal_var=False, stats.t) on 2026-12-14, embedded as
  // constants so this test cannot pass by re-deriving its own formula.
  const I = M.statisticalInternals;
  const a=[1.2,-0.4,2.1,0.3,1.8,-1.1,0.9,2.4,0.6,-0.2,1.5,0.8];
  const b=[2.6,1.9,3.1,0.7,2.2,1.4,2.9,1.1,2.0,3.4,1.6,2.8,0.9,2.3];
  const w=I.differenceWithUncertainty(a,b,0);
  assert.ok(Math.abs(w.differencePct-1.2392857142857143)<1e-12);
  assert.ok(Math.abs(w.standardErrorPct-0.37921226523612545)<1e-12);
  assert.ok(Math.abs(w.degreesOfFreedom-21.047290605290918)<1e-9);
  assert.ok(Math.abs(w.pValue-0.003665893549460609)<1e-12);
  assert.ok(Math.abs(w.criticalValue-2.0793293658729257)<1e-9);
  assert.ok(Math.abs(I.tPValue(2,5)-0.10193947882985828)<1e-12);
  assert.ok(Math.abs(I.tCritical(0.5)-164.55767352096103)<1e-6);
  // Holm by definition on a known family; invalid p never enters.
  const es=[0.001,0.01,0.04,0.2,0.03,-0.5,1.5].map(p=>({pValue:p,apply:(adj,ok)=>{}}));
  I.holmAdjust(es);
  assert.deepEqual(es.slice(0,5).map(e=>e.adjustedPValue),[0.005,0.04,0.09,0.2,0.09]);
  assert.equal(es[5].adjustedPValue,undefined);
  assert.equal(es[6].adjustedPValue,undefined);
  // HAC: lag0 reduces exactly to sample variance-of-mean (iid reference);
  // positive autocorrelation inflates, negative deflates, never negative var.
  const x=[0.8,1.1,0.9,1.4,1.2,0.6,1.0,1.3,0.7,1.5,1.1,0.9,1.2,1.6,1.0,0.8,1.3,1.1,0.9,1.4];
  assert.ok(Math.abs(Math.sqrt(I.meanVarianceHAC(x,0))-0.0610866511389225)<1e-12);
  const ar=Array.from({length:60},(_,i)=>Math.sin(i/6));
  assert.ok(I.meanVarianceHAC(ar,5)>I.meanVarianceHAC(ar,0));
  assert.equal(I.meanVarianceHAC([1,NaN,2],1),null);
  // Degenerate constant series: no p=0 claim.
  const deg=I.differenceWithUncertainty([1,1,1],[2,2,2],0);
  assert.equal(deg.pValue,null);assert.equal(deg.conclusive,false);
  assert.equal(deg.uncertaintyStatus,'degenerate-zero-variance');
  const degMean=I.meanWithUncertainty([3,3,3,3],0);
  assert.equal(degMean.pValue,null);assert.equal(degMean.conclusive,false);
  // HAC lag consumes effective df: horizon-60 lag on 40 windows -> df 1.
  const capped=I.meanWithUncertainty(Array.from({length:40},(_,i)=>Math.sin(i)),59);
  assert.equal(capped.degreesOfFreedom,1);
  assert.ok(Math.abs(capped.criticalValue-12.706204736432095)<1e-9);
});
