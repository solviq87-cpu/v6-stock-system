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
  const body = { schemaVersion: 1, status: regime === 'unknown' ? 'unknown' : 'observed-unverified', regime,
    basis: 'same-day-shanghai-index-change-direction', indexCode: '000001',
    shanghaiChangePct: regime === 'unknown' ? null : changePct,
    tradeDate, marketTradeDate: regime === 'unknown' ? null : tradeDate,
    source: 'eastmoney', knownAt: at(0), frozenAt: at(0), bundleHash: 'a'.repeat(64),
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
