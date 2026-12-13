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
  const gated = M.gateCompetitionRanking(comp, [], at(80));
  assert.ok(gated.groups[0].systems.every(s => s.rank === null && s.verificationStatus === 'unverified'));
  assert.ok(gated.groups[0].systems.every(s => s.descriptiveRank !== null)); // metrics preserved
  const g = comp.groups[0];
  const ok = M.gateCompetitionRanking(comp,
    [{ groupId: g.id, system: SYSTEMS[0], verifier: 'independent-qs-review', method: 'replay', verifiedAt: at(79) }], at(80));
  const s0 = ok.groups[0].systems.find(s => s.system === SYSTEMS[0]);
  assert.equal(s0.rank, s0.descriptiveRank);
  assert.equal(s0.promotionEligible, false);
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
