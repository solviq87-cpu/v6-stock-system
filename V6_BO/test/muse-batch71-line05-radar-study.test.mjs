import test from 'node:test'; import assert from 'node:assert/strict';
import { MOD060302_SPECS as S } from '../public/nova/muse-semantics-mod060302.mjs';
import { auditRadarStudy, checkRadarStudyGuarded, wilsonInterval }
  from '../public/nova/muse-radar-study-guard-batch71.mjs';
const D = Date.parse('2026-12-18T07:00:00Z'); // 决策时点（北京时间 15:00）
const base = pattern => ({ pattern, source: 'tencent-quote-archive', firstKnownAt: D - 86400000, decisionAt: D });
const day = i => new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10);
const code = i => String(600000 + i);

// 原反例：现行语义 partial 放行，守卫必须拦截（逐条对应审计表）。
const counterexamples = [
  ['16.a', { ...base('strong-auction-weakening'), source: {}, firstKnownAt: -5,
    auctionThresholdPct: -999, weakDropPct: 1, windowMinutes: 1e9,
    cases: [{ code: '600000', day: '2099-01-01', auctionPct: 999, troughPct: -999, troughMinute: 5 },
            { code: '600000', day: '2099-01-01', auctionPct: 999, troughPct: -999, troughMinute: 5 }],
    claimedWeakRatePct: 100 }],
  ['16.b', { ...base('auction-valid-window'),
    buckets: [{ windowMinutes: 5, numerator: 1, denominator: 1 },
              { windowMinutes: 10, numerator: 99, denominator: 100 }],
    failureFeatures: [{}, ''], claimedBestWindowMinutes: 5 }],
  ['20.a', { ...base('hot-sector-rotation'),
    rotations: [{ sector: {}, enteredAt: D + 1e12, exitedAt: D + 1e12 + 60000, fundFlow: 1e308 },
                { sector: 'B', enteredAt: D + 1e12 + 60000, exitedAt: D + 1e12 + 120000, fundFlow: 0 }],
    strategyLagMinutes: 0, claimedSwitches: 1, claimedAvgDurationMinutes: 1 }],
  ['21.a', { ...base('size-style-divergence'),
    groups: { large: 9999, small: -500, growth: 0, value: 0 },
    divergenceThresholdPct: 1, claimedSpreadPct: 10499, claimedDiverged: true }],
  ['21.b', { ...base('strategy-regime-fit'),
    strategies: [{ id: 's1', regime: 'large', numerator: 1, denominator: 1 },
                 { id: 's2', regime: 'small', numerator: 99, denominator: 100 }],
    claimedBestStrategyId: 's1' }],
  ['22.b', { ...base('volume-price-regime'), dropThresholdPct: 1,
    segments: [{ pct: -999, volumeRatio: 1e9, aboveTrend: true, priorDownDays: 99999, claimedLabel: 'risk-release' },
               { pct: -999, volumeRatio: 1e9, aboveTrend: true, priorDownDays: 99999, claimedLabel: 'risk-release' }] }],
  ['23.a', { ...base('policy-shock'),
    events: [{ id: 1, kind: 'policy', source: {}, legalSource: true, firstKnownAt: -99 },
             { id: 2, kind: 'policy', source: {}, legalSource: true, firstKnownAt: -99 }],
    claimedCounts: { policy: 2, announcement: 0, external: 0, extra: 9 } }],
  ['25.a', { ...base('market-regime'),
    features: { indexPct20d: -999, breadthPct: 50, volatilityPct: 1e9, liquidityChangePct: -999 },
    thresholds: { bullPct: -1, bearPct: -1, accelPct: -2, liquidityDropPct: -5 },
    claimedState: 'liquidity-contraction' }],
];
test('batch71 原反例现行放行、守卫全拦', () => {
  for (const [id, p] of counterexamples) {
    assert.equal(S[id].check({ id }, p).state, 'partial', `${id} 原反例应复现放行`);
    const g = checkRadarStudyGuarded(id, p, { now: D });
    assert.equal(g.ok, false, id); assert.notEqual(g.state, 'partial', id);
    assert.ok(g.computed.issues.length >= 2, `${id} 应多项拦截：${g.reason}`);
  }
});

test('batch71 Wilson 下限 1/1 不敌 99/100', () => {
  assert.ok(wilsonInterval(1, 1).lowerPct < wilsonInterval(99, 100).lowerPct);
  assert.equal(wilsonInterval(2, 1), null);
});

test('batch71 合规样本守卫通过且仍 partial（不冒充签收）', () => {
  const cases = Array.from({ length: 40 }, (_, i) => ({ code: code(i), day: day(i % 28),
    auctionPct: 5, troughPct: i < 10 ? 1 : 4.5, troughMinute: 10 }));
  const r16 = checkRadarStudyGuarded('16.a', { ...base('strong-auction-weakening'),
    auctionThresholdPct: 3, weakDropPct: 2, windowMinutes: 30, cases, claimedWeakRatePct: 25 }, { now: D });
  assert.equal(r16.state, 'partial'); assert.ok(r16.computed.guard.weakRateWilson.lowerPct > 0);
  assert.equal(r16.computed.guard.sourceBinding, 'self-reported-unverified');

  const r21 = checkRadarStudyGuarded('21.a', { ...base('size-style-divergence'),
    groups: { large: 2, small: -1, growth: 1, value: 0 }, divergenceThresholdPct: 2,
    claimedSpreadPct: 3, claimedDiverged: true, asOf: D - 3600000,
    groupCounts: { large: 300, small: 800, growth: 500, value: 400 } }, { now: D });
  assert.equal(r21.state, 'partial');

  const r25 = checkRadarStudyGuarded('25.a', { ...base('market-regime'),
    features: { indexPct20d: 6, breadthPct: 65, volatilityPct: 18, liquidityChangePct: 5 },
    thresholds: { bullPct: 3, bearPct: 3, accelPct: 8, liquidityDropPct: 20 },
    claimedState: 'bull', asOf: D - 3600000, observationDays: 20, breadthSampleCount: 5000 }, { now: D });
  assert.equal(r25.state, 'partial');
});

test('batch71 最小样本单独判 insufficient-sample，不与造假混同', () => {
  const p = { ...base('size-style-divergence'),
    groups: { large: 2, small: -1, growth: 1, value: 0 }, divergenceThresholdPct: 2,
    claimedSpreadPct: 3, claimedDiverged: true, asOf: D - 3600000,
    groupCounts: { large: 5, small: 800, growth: 500, value: 400 } };
  assert.equal(auditRadarStudy('21.a', p, { now: D }).state, 'insufficient-sample');
  assert.equal(auditRadarStudy('21.a', p, { now: D, minSample: 5 }).state, 'pass');
});

test('batch71 来源绑定：模拟来源/期望不符/逐行串源拦截，getter 隔离', () => {
  const ok = { ...base('market-regime'),
    features: { indexPct20d: 6, breadthPct: 65, volatilityPct: 18, liquidityChangePct: 5 },
    thresholds: { bullPct: 3, bearPct: 3, accelPct: 8, liquidityDropPct: 20 },
    claimedState: 'bull', asOf: D - 3600000, observationDays: 20, breadthSampleCount: 5000 };
  assert.equal(auditRadarStudy('25.a', { ...ok, source: 'simulated-feed' }).ok, false);
  assert.equal(auditRadarStudy('25.a', ok, { expectedSource: 'eastmoney' }).ok, false);
  assert.equal(auditRadarStudy('25.a', ok, { expectedSource: 'tencent-quote-archive' }).ok, true);
  const evil = { ...ok }; Object.defineProperty(evil, 'features', { get() { throw new Error('boom'); } });
  assert.equal(auditRadarStudy('25.a', evil).issues[0].code, 'payload-rejected');
  assert.equal(auditRadarStudy('99.z', ok).ok, false);
});
