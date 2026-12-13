'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const crypto = require('node:crypto');
const S = require('../src/core/evolution-research-statistics');
const { SYSTEMS } = require('../src/core/independent-strategy-attribution');
const digest = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const day = i => new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
const at = i => Date.parse(day(i) + 'T16:30:00+08:00');
// Isolated contract fixture only: verifies mechanism/denominators, never a
// market conclusion. System 0 rejects with rotating structured kinds.
function rows(n = 40) {
  const kinds = ['sealed-limit', 'risk-reward-discipline', null, 'new-gate-x'];
  return Array.from({ length: n }, (_, i) => SYSTEMS.map((system, j) => ({
    system, symbol: '600000', signalDate: day(i), entryDate: day(i + 1), exitDate: day(i + 6),
    signalAt: at(i), recordedAt: at(i) + 1, outcomeKnownAt: at(i + 6), provider: 'tencent',
    priceBasis: 'unadjusted', version: 'native-test-v1', regime: 'range', horizon: 5,
    costFingerprint: digest('same-fees'), scopeFingerprint: digest('same-universe'),
    verdict: j === 0 && i % 2 === 0 ? 'fail' : 'pass', status: 'paper-estimate',
    priceReturnPct: i % 4 < 2 ? -2 : 4, netReturnPct: i % 4 < 2 ? -2.5 : 3.5, runId: `${i}/${j}`,
    ...(j === 0 && i % 2 === 0 && kinds[(i / 2) % 4] ? { exclusionKind: kinds[(i / 2) % 4] } : {}),
    ...(j === 0 && i % 2 === 0 && !kinds[(i / 2) % 4] ? { reason: '当前已封板，原模拟盘不能成交' } : {}),
  }))).flat();
}
const review = input => S.strategyCompetition(input, { asOf: at(80) }).groups[0].systems[0];

test('counterfactual strata split rejected by structured exclusionKind, unknown stays unknown', () => {
  const sys = review(rows()), x = sys.opportunityReview.exclusionStrata;
  assert.equal(x.denominator, 40); assert.equal(x.rejectedCount, 20);
  const byKind = Object.fromEntries(x.strata.map(s => [s.exclusionKind, s]));
  assert.equal(byKind['sealed-limit'].samples, 5);
  assert.equal(byKind['risk-reward-discipline'].samples, 5);
  // Free-text reason and unlisted kind both land in unknown, never guessed.
  assert.equal(byKind.unknown.samples, 10);
  assert.equal(byKind.unknown.unknownByStatus.missing, 5);
  assert.equal(byKind.unknown.unknownByStatus['unknown-kind'], 5);
  assert.equal(x.knownKindSamples, 10); assert.equal(x.unknownSamples, 10);
  // Denominators reconcile: strata sum to rejected, shares use common n.
  assert.equal(x.strata.reduce((a, s) => a + s.samples, 0), x.rejectedCount);
  assert.equal(byKind['sealed-limit'].shareOfCommonPct, 12.5);
  assert.equal(sys.outcomeReview.exclusionStrataCounts['sealed-limit'], 5);
  assert.equal(sys.outcomeReview.exclusionStrataCounts.unknown, 10);
});

test('all eight vocabulary strata retained incl. empty and non-optimization-supporting', () => {
  const x = review(rows()).opportunityReview.exclusionStrata;
  assert.equal(x.strata.length, 9);
  for (const k of S.EXCLUSION_KINDS) assert.ok(x.strata.some(s => s.exclusionKind === k), k);
  const empty = x.strata.find(s => s.exclusionKind === 'held-position');
  assert.equal(empty.samples, 0); assert.equal(empty.direction, 'no-samples');
  assert.equal(empty.meanNetReturnPct, null);
  // Every stratum, whatever its sign, refuses an optimization claim.
  assert.ok(x.strata.every(s => s.optimizationClaim === false && s.autoPromotion === false));
  assert.ok(x.strata.some(s => s.direction === 'avoided-loss-descriptive')
    || x.strata.some(s => s.direction === 'missed-gain-descriptive'));
  const d = x.overfittingDisclosure;
  assert.equal(d.vocabularySize, 8); assert.equal(d.multipleComparisons, d.strataCompared);
  assert.ok(d.strataCompared >= 3); assert.equal(d.rankingSampleReference, 30);
  assert.ok(x.strata.filter(s => s.samples > 0).every(s => s.belowRankingSampleReference));
});

test('no structured code anywhere: all rejected unknown, no fabricated strata conclusion', () => {
  const input = rows().map(r => { const { exclusionKind, ...rest } = r; return rest; });
  const x = review(input).opportunityReview.exclusionStrata;
  assert.equal(x.knownKindSamples, 0); assert.equal(x.unknownSamples, 20);
  assert.equal(x.unknownByStatus.missing, 20);
});

test('conflict, legacy field and pass-with-kind are disclosed, not silently stratified', () => {
  assert.deepEqual(S.normalizeExclusion({ exclusionKind: 'sealed-limit', exclusion: { kind: 'held-position' } }),
    { kind: null, status: 'conflict' });
  assert.deepEqual(S.normalizeExclusion({ exclusion: { kind: 'quote-gate' } }), { kind: 'quote-gate', status: 'known' });
  assert.deepEqual(S.normalizeExclusion({ excludedBy: 'risk-gate' }), { kind: null, status: 'legacy-field' });
  assert.deepEqual(S.normalizeExclusion({ reason: '当前已封板' }), { kind: null, status: 'missing' });
  assert.deepEqual(S.normalizeExclusion({ exclusionKind: 42 }), { kind: null, status: 'unknown-kind' });
  // Pass verdict + structured exclusion is an identity conflict: the whole
  // candidate is excluded fail-closed and disclosed, never counted as
  // selected with the exclusion silently dropped (or vice versa).
  const input = rows();
  input.find(r => r.system === SYSTEMS[0] && r.verdict === 'pass').exclusionKind = 'sealed-limit';
  const cohort = S.commonCohorts(input, { asOf: at(80) });
  assert.equal(cohort.exclusions['verdict-exclusion-identity-conflict'], 1);
  const x = review(input).opportunityReview.exclusionStrata;
  assert.equal(x.denominator, 39);
  assert.equal(x.passWithExclusionKind, 0);
  assert.equal(x.strata.reduce((a, s) => a + s.samples, 0), x.rejectedCount);
  // Legacy exclusion identity on a pass row conflicts the same way.
  const legacy = rows();
  legacy.find(r => r.system === SYSTEMS[0] && r.verdict === 'pass').excludedBy = 'risk-gate';
  assert.equal(S.commonCohorts(legacy, { asOf: at(80) })
    .exclusions['verdict-exclusion-identity-conflict'], 1);
});

test('workspace projection: duplicate event/system identity is unknown, not first-wins', () => {
  const D = require('../src/core/research-workspace-decision');
  const { fixture, native, event, at: t } = require('./helpers/research-workspace-fixtures');
  const build = () => {
    const signal = D.buildWorkspaceDecision(fixture(), native());
    const later = D.buildWorkspaceDecision(fixture({ index: 140 }), native(140));
    for (const d of [signal, later]) {
      d.name = '原生合同观察'; d.nativeInputs.gpt.source = 'provider:observed-factors';
      d.nativeInputs.python.provenance = 'python-runtime:provider-native-bridge';
      for (const s of d.systems) s.verdict = s.id === 'python' ? 'fail' : 'pass';
    }
    return [event(signal), event(later, 2)];
  };
  // Duplicate system id with a conflicting verdict/exclusion inside one
  // frozen event: identity is ambiguous, projection must be unknown.
  const dupSystem = build();
  const python = dupSystem[0].data.systems.find(s => s.id === 'python');
  python.exclusionKind = 'sealed-limit';
  dupSystem[0].data.systems.push({ ...python, verdict: 'pass', exclusionKind: undefined });
  const out = S.workspaceStatisticalRows(dupSystem, { asOf: t(140) });
  const conflicted = out.filter(r => r.system === 'python' && r.identityConflict);
  assert.ok(conflicted.length >= 1);
  assert.ok(conflicted.every(r => r.verdict === 'unknown' && r.exclusionKind === undefined));
  assert.equal(S.strategyCompetition(out, { asOf: t(140) }).commonSamples, 0);
  // Two distinct events claiming one hash: neither side wins.
  const dupHash = build();
  const impostor = structuredClone(dupHash[0]);
  impostor.data.systems.find(s => s.id === 'python').verdict = 'pass';
  const out2 = S.workspaceStatisticalRows([...dupHash, impostor], { asOf: t(140) });
  assert.ok(out2.some(r => r.identityConflict && r.verdict === 'unknown'));
  assert.equal(S.strategyCompetition(out2, { asOf: t(140) }).commonSamples, 0);
});

test('empty cohort and repeat execution are stable', () => {
  const empty = S.strategyCompetition([], { asOf: at(80) });
  assert.equal(empty.commonSamples, 0); assert.equal(empty.status, 'not-evaluated');
  const a = review(rows()).opportunityReview.exclusionStrata;
  const b = review(rows()).opportunityReview.exclusionStrata;
  assert.deepEqual(a, b);
});
