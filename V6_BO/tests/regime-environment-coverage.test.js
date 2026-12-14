'use strict';
// DTL original 27/28/51: the regime label is only the same-day Shanghai index
// direction. These tests pin the frozen evidence identity and the environment
// coverage qualification; ranking gate numbers themselves are unchanged.
const test = require('node:test'), assert = require('node:assert/strict');
const crypto = require('node:crypto');
const S = require('../src/core/evolution-research-statistics');
const D = require('../src/core/research-workspace-decision');
const { digest } = require('../src/core/research-workspace-store');
const { SYSTEMS } = require('../src/core/independent-strategy-attribution');
const { fixture } = require('./helpers/research-workspace-fixtures');
const sha = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const day = i => new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
const at = (i, clock = '16:30:00') => Date.parse(day(i) + 'T' + clock + '+08:00');

function regimeEvidence(regime, tradeDate, changePct) {
  const frozenAt = Date.parse(tradeDate + 'T16:30:00+08:00');
  const body = { schemaVersion: 1, status: regime === 'unknown' ? 'unknown' : 'observed-unverified', regime,
    basis: 'same-day-shanghai-index-change-direction', indexCode: '000001',
    shanghaiChangePct: regime === 'unknown' ? null : changePct,
    tradeDate, marketTradeDate: regime === 'unknown' ? null : tradeDate,
    source: 'eastmoney', knownAt: frozenAt, frozenAt, bundleHash: 'a'.repeat(64),
    observationHash: 'b'.repeat(64), reason: regime === 'unknown' ? 'same-day-shanghai-change-unavailable-or-date-conflict' : null,
    environmentCertified: false, longTermAdvantageClaim: false,
    meaning: '同日上证涨跌方向分组，不是市场环境认证、行情因果或生产市场择时' };
  return { ...body, evidenceHash: digest(body) };
}
function rows(n = 40, regime = 'index-up', changePct = 1.2, offset = 0) {
  return Array.from({ length: n }, (_, k) => { const i = offset + k; return SYSTEMS.map((system, j) => ({
    system, symbol: '600000', signalDate: day(i), entryDate: day(i + 1), exitDate: day(i + 6),
    signalAt: at(i), recordedAt: at(i) + 1, outcomeKnownAt: at(i + 6),
    provider: 'tencent', priceBasis: 'unadjusted', version: 'native-v1', regime, horizon: 5,
    regimeEvidence: regimeEvidence(regime, day(i), changePct),
    costFingerprint: sha('same-fees'), scopeFingerprint: sha('same-universe'),
    verdict: j === 0 || i % 2 ? 'pass' : 'fail', status: 'paper-estimate',
    priceReturnPct: i % 2 ? 4 : -2, netReturnPct: i % 2 ? 3.5 : -2.5, runId: `${regime}/${i}/${j}` })); }).flat();
}

test('decision freezes regime evidence identity, source and clock; repeat is identical', () => {
  const f = fixture(), d = f.stock.bars.at(-1).date;
  f.linkage = { sameMarketTradeDate: true, tradeDate: d, marketTradeDate: d, indices: { shanghaiChangePct: -0.8 } };
  f.evidenceBundle.marketContext = { indices: { source: 'eastmoney', retrievedAt: f.asOf - 1000 } };
  const out = D.buildWorkspaceDecision(f), again = D.buildWorkspaceDecision(structuredClone(f));
  assert.equal(out.regime, 'index-down');
  assert.equal(out.regimeEvidence.status, 'observed-unverified');
  assert.equal(out.regimeEvidence.basis, 'same-day-shanghai-index-change-direction');
  assert.equal(out.regimeEvidence.indexCode, '000001');
  assert.equal(out.regimeEvidence.shanghaiChangePct, -0.8);
  assert.equal(out.regimeEvidence.tradeDate, d);
  assert.equal(out.regimeEvidence.source, 'eastmoney');
  assert.equal(out.regimeEvidence.knownAt, f.asOf - 1000);
  assert.equal(out.regimeEvidence.environmentCertified, false);
  assert.equal(out.regimeEvidence.longTermAdvantageClaim, false);
  assert.match(out.regimeEvidence.evidenceHash, /^[a-f0-9]{64}$/);
  const { evidenceHash, ...body } = out.regimeEvidence;
  assert.equal(digest(body), evidenceHash);
  assert.deepEqual(again.regimeEvidence, out.regimeEvidence);
});

test('missing or date-conflicting linkage freezes unknown evidence without leaking the stale value', () => {
  const f = fixture(), d = f.stock.bars.at(-1).date;
  f.linkage = { sameMarketTradeDate: true, tradeDate: d, marketTradeDate: '2025-01-01', indices: { shanghaiChangePct: 2 } };
  const conflict = D.buildWorkspaceDecision(f);
  assert.equal(conflict.regime, 'unknown');
  assert.equal(conflict.regimeEvidence.status, 'unknown');
  assert.equal(conflict.regimeEvidence.shanghaiChangePct, null);
  assert.equal(conflict.regimeEvidence.source, null);
  const missing = D.buildWorkspaceDecision(fixture());
  assert.equal(missing.regime, 'unknown');
  assert.equal(missing.regimeEvidence.status, 'unknown');
  assert.equal(missing.regimeEvidence.shanghaiChangePct, null);
});

test('single environment can still rank under the unchanged gate but is explicitly qualified', () => {
  const result = S.strategyCompetition(rows(), { asOf: at(90) });
  assert.equal(result.groups.length, 1);
  const g = result.groups[0];
  assert.ok(g.systems.every(x => Number.isInteger(x.rank)), 'gate numbers unchanged: 40 samples / 40 dates still rank');
  assert.equal(g.environmentCoverage.singleEnvironment, true);
  assert.equal(g.environmentCoverage.rankingScope, 'single-environment-only');
  assert.deepEqual(g.environmentCoverage.coveredRegimes.map(x => [x.regime, x.commonSamples, x.commonDates]),
    [['index-up', 40, 40]]);
  assert.deepEqual(g.environmentCoverage.uncoveredRegimes, ['index-down', 'index-flat']);
  assert.equal(g.environmentCoverage.applicabilityBeyondCovered, 'unknown');
  assert.equal(g.environmentCoverage.longTermAdvantageClaim, false);
  assert.match(g.environmentCoverage.qualification, /单一行情不得冒充长期优势/);
  assert.equal(g.rankingConclusion.status, 'ranked-descriptive-only');
  assert.equal(g.rankingConclusion.scope, 'single-environment-only');
  assert.equal(g.rankingConclusion.longTermAdvantageClaim, false);
  assert.equal(g.regimeEvidence.status, 'frozen');
  assert.equal(g.regimeEvidence.evidenceHashCount, 40);
  assert.match(g.regimeEvidence.evidenceSetHash, /^[a-f0-9]{64}$/);
  assert.deepEqual(g.regimeEvidence.sources, ['eastmoney']);
  assert.equal(result.environmentCoverageSummary.singleEnvironmentGroups, 1);
  for (const s of g.systems) {
    assert.equal(s.applicability.status, 'single-environment-observed');
    assert.deepEqual(s.applicability.applicableRegimes, ['index-up']);
    assert.equal(s.applicability.beyondCovered, 'unknown');
    assert.equal(s.applicability.certified, false);
    assert.equal(s.invalidation.status, 'unknown');
    assert.equal(s.invalidation.certified, false);
    assert.ok(s.invalidation.conditions.length >= 3);
    assert.equal(s.riskExposure.status, 'descriptive-only');
    assert.equal(s.riskExposure.certified, false);
    assert.equal(s.statisticalUncertainty.singleEnvironment, true);
    assert.equal(s.statisticalUncertainty.independentObservations, false);
    assert.equal(s.statisticalUncertainty.longTermAdvantageClaim, false);
  }
});

test('two covered environments are multi-environment descriptive, still not a long-term claim', () => {
  const input = [...rows(40, 'index-up', 1.2, 0), ...rows(40, 'index-down', -1.1, 100)];
  const result = S.strategyCompetition(input, { asOf: at(200) });
  assert.equal(result.groups.length, 2);
  for (const g of result.groups) {
    assert.equal(g.environmentCoverage.singleEnvironment, false);
    assert.equal(g.environmentCoverage.rankingScope, 'multi-environment-descriptive');
    assert.equal(g.environmentCoverage.coveredKnownRegimeCount, 2);
    assert.deepEqual(g.environmentCoverage.uncoveredRegimes, ['index-flat']);
    assert.equal(g.environmentCoverage.longTermAdvantageClaim, false);
    assert.equal(g.systems[0].applicability.status, 'covered-environments-observed');
    assert.equal(g.systems[0].applicability.beyondCovered, 'unknown');
  }
  assert.equal(result.environmentCoverageSummary.multiEnvironmentGroups, 2);
  const fusion = S.fusionStudy(input, { asOf: at(200) });
  assert.ok(fusion.groups.every(g => g.environmentCoverage.rankingScope === 'multi-environment-descriptive'
    && g.regimeEvidence.status === 'frozen'));
});

test('unknown environment never ranks and carries unknown 27.b applicability', () => {
  const result = S.strategyCompetition(rows(40, 'unknown', null), { asOf: at(90) });
  const g = result.groups[0];
  assert.equal(g.status, 'unknown-environment');
  assert.ok(g.systems.every(x => x.rank === null));
  assert.equal(g.environmentCoverage.rankingScope, 'unknown-environment');
  assert.equal(g.environmentCoverage.unknownRegimeSamples, 40);
  assert.equal(g.rankingConclusion.status, 'not-ranked');
  assert.equal(g.systems[0].applicability.status, 'unknown');
  assert.deepEqual(g.systems[0].applicability.applicableRegimes, []);
});

test('tampered or cross-system conflicting regime evidence fails closed', () => {
  const tampered = rows(1);
  tampered[0].regimeEvidence = { ...tampered[0].regimeEvidence, shanghaiChangePct: 9.9 };
  const a = S.strategyCompetition(tampered, { asOf: at(90) });
  assert.equal(a.commonSamples, 0);
  assert.equal(a.exclusions['regime-evidence-identity-conflict'], 1);
  const conflict = rows(1);
  conflict[1].regimeEvidence = regimeEvidence('index-up', day(0), 2.5);
  const b = S.strategyCompetition(conflict, { asOf: at(90) });
  assert.equal(b.commonSamples, 0);
  assert.ok(b.exclusions['different-window-cost-or-environment'] >= 1);
  const wrongDate = rows(1);
  for (const r of wrongDate) r.regimeEvidence = regimeEvidence('index-up', day(3), 1.2);
  assert.equal(S.strategyCompetition(wrongDate, { asOf: at(90) }).commonSamples, 0);
});

test('legacy rows without frozen evidence keep historical behaviour with unknown evidence status', () => {
  const legacy = rows().map(({ regimeEvidence: _drop, ...r }) => ({ ...r, regime: 'range' }));
  const result = S.strategyCompetition(legacy, { asOf: at(90) });
  const g = result.groups[0];
  assert.equal(g.commonSamples, 40);
  assert.ok(g.systems.every(x => Number.isInteger(x.rank)), 'historical gate behaviour preserved');
  assert.equal(g.regimeEvidence.status, 'unknown');
  assert.equal(g.regimeEvidence.evidenceSetHash, null);
  assert.equal(g.environmentCoverage.basis, 'unknown');
  assert.equal(g.environmentCoverage.uncoveredRegimes, null);
  assert.equal(g.environmentCoverage.applicabilityBeyondCovered, 'unknown');
  assert.equal(g.environmentCoverage.longTermAdvantageClaim, false);
});

test('repeat execution and identical duplicates are idempotent; empty cohort stays not-evaluated', () => {
  const input = rows();
  const first = S.strategyCompetition(input, { asOf: at(90) });
  const second = S.strategyCompetition([...input, input[0]], { asOf: at(90) });
  assert.deepEqual(second.groups[0].environmentCoverage, first.groups[0].environmentCoverage);
  assert.deepEqual(second.groups[0].rankingConclusion, first.groups[0].rankingConclusion);
  assert.equal(second.commonSamples, 40);
  const empty = S.strategyCompetition([], { asOf: at(90) });
  assert.equal(empty.status, 'not-evaluated');
  assert.equal(empty.commonSamples, 0);
  assert.equal(empty.environmentCoverageSummary.status, 'unknown');
  assert.equal(empty.environmentCoverageSummary.longTermAdvantageClaim, false);
});

test('legacy unknown projection is idempotent and never mass-excludes historical cohorts', () => {
  // Regression: workspaceStatisticalRows used to rewrite legacy null evidence
  // into the unknown projection below; commonCohorts re-validated that object
  // as tampered frozen evidence (identity-conflict) and excluded everything.
  const legacy = rows().map(r => ({ ...r, regime: 'range',
    regimeEvidence: S.validatedRegimeEvidence(null, { regime: 'range', tradeDate: r.signalDate }) }));
  assert.equal(legacy[0].regimeEvidence.status, 'unknown');
  assert.deepEqual(S.validatedRegimeEvidence(legacy[0].regimeEvidence,
    { regime: 'range', tradeDate: legacy[0].signalDate }), legacy[0].regimeEvidence);
  const result = S.strategyCompetition(legacy, { asOf: at(90) });
  assert.equal(result.commonSamples, 40, 'historical cohort must not be excluded');
  assert.equal(result.exclusions['regime-evidence-identity-conflict'] || 0, 0);
  assert.equal(result.groups[0].regimeEvidence.status, 'unknown');
  // A mutated unknown projection is no longer the exact legacy shape and
  // still fails closed (forged source/hash/clock claims are not honoured).
  for (const mutate of [
    e => ({ ...e, source: 'eastmoney' }),
    e => ({ ...e, evidenceHash: 'a'.repeat(64) }),
    e => ({ ...e, knownAt: at(0) }),
    e => ({ ...e, regime: 'index-up' }),
    e => ({ ...e, environmentCertified: true }),
  ]) {
    const forged = rows(1).map(r => ({ ...r, regime: 'range',
      regimeEvidence: mutate(S.validatedRegimeEvidence(null, { regime: 'range', tradeDate: r.signalDate })) }));
    const out = S.strategyCompetition(forged, { asOf: at(90) });
    assert.equal(out.commonSamples, 0);
    assert.equal(out.exclusions['regime-evidence-identity-conflict'], 1);
  }
});

test('workspace rows preserve original null regime evidence for legacy events', () => {
  const { native, event, at: t } = require('./helpers/research-workspace-fixtures');
  const signal = D.buildWorkspaceDecision(fixture(), native());
  const later = D.buildWorkspaceDecision(fixture({ index: 140 }), native(140));
  for (const d of [signal, later]) {
    d.name = '原生合同观察'; d.nativeInputs.gpt.source = 'provider:observed-factors';
    d.nativeInputs.python.provenance = 'python-runtime:provider-native-bridge';
    delete d.regimeEvidence; // legacy event frozen before regime evidence existed
  }
  for (const s of signal.systems) s.verdict = 'pass';
  const projected = S.workspaceStatisticalRows([event(signal), event(later, 2)], { asOf: t(140) });
  assert.ok(projected.length > 0);
  assert.ok(projected.every(r => r.regimeEvidence === null && r.regimeEvidenceStatus === 'unknown'));
  const common = S.strategyCompetition(projected, { asOf: t(140), horizon: 5 });
  assert.equal(common.commonSamples, 1, 'legacy workspace cohort survives re-validation');
  assert.equal(common.exclusions['regime-evidence-identity-conflict'] || 0, 0);
});

test('frozen evidence requires source/frozenAt and a non-future knownAt; frozen unknown stays unknown', () => {
  const reseal = body => { const { evidenceHash, ...rest } = body; return { ...rest, evidenceHash: digest(rest) }; };
  const base = regimeEvidence('index-up', day(0), 1.2);
  const cases = [
    { ...base, source: null },                       // observed without source
    { ...base, source: '' },
    { ...base, frozenAt: null },                     // no freeze clock
    { ...base, knownAt: null },                      // observed without knownAt
    { ...base, knownAt: at(0) + 1000 },              // known after it was frozen
  ].map(reseal);
  for (const evidence of cases) {
    const input = rows(1).map(r => ({ ...r, regimeEvidence: evidence }));
    const out = S.strategyCompetition(input, { asOf: at(90) });
    assert.equal(out.commonSamples, 0);
    assert.equal(out.exclusions['regime-evidence-identity-conflict'], 1);
  }
  // knownAt/frozenAt in the future relative to the review asOf fail closed.
  const future = rows(1).map(r => ({ ...r,
    regimeEvidence: reseal({ ...base, knownAt: at(95), frozenAt: at(95) }) }));
  assert.equal(S.strategyCompetition(future, { asOf: at(90) }).commonSamples, 0);
  assert.equal(S.validatedRegimeEvidence(base, { regime: 'index-up', tradeDate: day(0), asOf: at(0) - 1 }).status,
    'identity-conflict');
  // Frozen unknown (source/knownAt null, as decision freezes it) is kept as
  // unknown and its cohort is not excluded for lacking a source.
  const frozenUnknown = rows(40, 'unknown', null).map(r => ({ ...r,
    regimeEvidence: reseal({ ...r.regimeEvidence, source: null, knownAt: null }) }));
  const kept = S.strategyCompetition(frozenUnknown, { asOf: at(90) });
  assert.equal(kept.commonSamples, 40);
  assert.equal(kept.groups[0].status, 'unknown-environment');
});

test('a later review cannot backdate a resealed environment into the common candidate', () => {
  const input = rows(1, 'index-up', 1.2, 1);
  const { evidenceHash, ...body } = input[0].regimeEvidence;
  const withClocks = patch => {
    const changed = { ...body, ...patch };
    return input.map(r => ({ ...r, regimeEvidence: { ...changed, evidenceHash: digest(changed) } }));
  };
  for (const patch of [
    { knownAt: at(1) + 1, frozenAt: at(1) + 1 },
    { frozenAt: at(1) + 1 },
    { knownAt: at(3), frozenAt: at(3) },
    { knownAt: at(0), frozenAt: at(0) },
    { knownAt: at(0, '23:59:59') },
  ]) {
    const common = S.commonCohorts(withClocks(patch), { asOf: at(90), horizon: 5 });
    assert.equal(common.denominator.commonCandidates, 0, JSON.stringify(patch));
    assert.equal(common.exclusions['regime-evidence-identity-conflict'], 1);
    assert.equal(common.denominator.excludedCandidates, 1);
    assert.equal(common.denominator.reconciled, true);
    assert.equal(S.strategyCompetition(withClocks(patch), { asOf: at(90) }).commonSamples, 0);
  }
  const valid = withClocks({ knownAt: at(1) - 1 });
  assert.equal(S.strategyCompetition(valid, { asOf: at(90) }).commonSamples, 1);
});

test('workspace projection binds environment evidence to the original signal clock', () => {
  const { native, event, at: t } = require('./helpers/research-workspace-fixtures');
  const f = fixture(), d = f.stock.bars.at(-1).date;
  f.linkage = { sameMarketTradeDate: true, tradeDate: d, marketTradeDate: d, indices: { shanghaiChangePct: -0.8 } };
  f.evidenceBundle.marketContext = { indices: { source: 'eastmoney', retrievedAt: f.asOf - 1000 } };
  const signal = D.buildWorkspaceDecision(f, native());
  const later = D.buildWorkspaceDecision(fixture({ index: 140 }), native(140));
  for (const decision of [signal, later]) {
    decision.name = '原生合同观察'; decision.nativeInputs.gpt.source = 'provider:observed-factors';
    decision.nativeInputs.python.provenance = 'python-runtime:provider-native-bridge';
  }
  for (const s of signal.systems) s.verdict = 'pass';
  const project = () => S.workspaceStatisticalRows([event(signal), event(later, 2)], { asOf: t(140) })
    .filter(r => r.signalAt === signal.asOf);
  const original = project();
  assert.ok(original.length > 0);
  assert.ok(original.every(r => r.regime === 'index-down' && r.regimeEvidenceStatus === 'observed-unverified'));
  assert.equal(S.strategyCompetition(original, { asOf: t(140) }).commonSamples, 1);
  const first = structuredClone(event(signal));
  const { evidenceHash, ...body } = signal.regimeEvidence;
  body.frozenAt = body.knownAt = signal.asOf + 1;
  signal.regimeEvidence = { ...body, evidenceHash: digest(body) };
  const repeated = S.workspaceStatisticalRows([first, first, first, event(later, 2)], { asOf: t(140) });
  assert.equal(S.strategyCompetition(repeated, { asOf: t(140) }).commonSamples, 1);
  const conflict = { ...event(signal), hash: first.hash };
  for (const events of [[first, conflict, first], [conflict, first, first], [first, first, conflict]]) {
    const disputed = S.workspaceStatisticalRows([...events, event(later, 2)], { asOf: t(140) });
    assert.ok(disputed.some(r => r.identityConflict && r.verdict === 'unknown'));
    assert.equal(S.strategyCompetition(disputed, { asOf: t(140) }).commonSamples, 0);
  }
  const late = project();
  assert.equal(late.length, original.length);
  assert.ok(late.every(r => r.regime === 'unknown' && r.regimeEvidenceStatus === 'identity-conflict'
    && r.regimeEvidence.evidenceHash === signal.regimeEvidence.evidenceHash));
  const result = S.strategyCompetition(late, { asOf: t(140) });
  assert.equal(result.commonSamples, 0);
  assert.equal(result.exclusions['regime-evidence-identity-conflict'], 1);
});
