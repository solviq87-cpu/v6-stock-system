import test from 'node:test';
import assert from 'node:assert/strict';
import { MOD060302_SPECS } from '../public/nova/muse-semantics-mod060302.mjs';
import { C329_BINDINGS } from '../public/nova/muse-wiring-runtime.mjs';

const INTRADAY = Date.parse("2026-12-18T10:00:00+08:00");
const NOW = 1797600000000;
const study = pattern => ({ pattern, source: 'hist', firstKnownAt: NOW - 1000, decisionAt: NOW });

// 每条一份合法载荷（pass）与一份违反本条参数域/复核的载荷（rejected）。
const CASES = {
  '16.a': [
    { ...study('strong-auction-weakening'), auctionThresholdPct: 3, weakDropPct: 4, windowMinutes: 30,
      claimedWeakRatePct: 50, cases: [
        { code: '600000', day: '2026-12-17', auctionPct: 5, troughPct: 0, troughMinute: 10 },
        { code: '000001', day: '2026-12-17', auctionPct: 4, troughPct: 3, troughMinute: 20 },
        { code: '000002', day: '2026-12-17', auctionPct: 1, troughPct: -5, troughMinute: 5 }] },
    { ...study('strong-auction-weakening'), auctionThresholdPct: 3, weakDropPct: 4, windowMinutes: 30,
      claimedWeakRatePct: 99, cases: [
        { code: '600000', day: '2026-12-17', auctionPct: 5, troughPct: 0, troughMinute: 10 }] },
  ],
  '16.b': [
    { ...study('auction-valid-window'), claimedBestWindowMinutes: 15, failureFeatures: ['量能萎缩'],
      buckets: [{ windowMinutes: 5, denominator: 100, numerator: 40, claimedRatePct: 40 },
        { windowMinutes: 15, denominator: 100, numerator: 60 }] },
    { ...study('auction-valid-window'), claimedBestWindowMinutes: 5, failureFeatures: ['量能萎缩'],
      buckets: [{ windowMinutes: 5, denominator: 100, numerator: 40 },
        { windowMinutes: 15, denominator: 100, numerator: 60 }] },
  ],
  '20.a': [
    { ...study('hot-sector-rotation'), strategyLagMinutes: 90, claimedSwitches: 1,
      claimedAvgDurationMinutes: 60, rotations: [
        { sector: '半导体', enteredAt: NOW, exitedAt: NOW + 3600000, fundFlow: 100 },
        { sector: '医药', enteredAt: NOW + 3600000, exitedAt: NOW + 7200000, fundFlow: -60 }] },
    { ...study('hot-sector-rotation'), strategyLagMinutes: 10, claimedSwitches: 2,
      claimedAvgDurationMinutes: 60, rotations: [
        { sector: '半导体', enteredAt: NOW, exitedAt: NOW + 3600000, fundFlow: 100 },
        { sector: '医药', enteredAt: NOW + 3600000, exitedAt: NOW + 7200000, fundFlow: -60 }] },
  ],
  '21.a': [
    { ...study('size-style-divergence'), groups: { large: 2, small: -3, growth: 1, value: 0 },
      divergenceThresholdPct: 4, claimedSpreadPct: 5, claimedDiverged: true },
    { ...study('size-style-divergence'), groups: { large: 2, small: -3, growth: 1 },
      divergenceThresholdPct: 4, claimedSpreadPct: 5, claimedDiverged: true },
  ],
  '21.b': [
    { ...study('strategy-regime-fit'), claimedBestStrategyId: 's1', strategies: [
      { id: 's1', regime: 'large', denominator: 100, numerator: 60, claimedRatePct: 60 },
      { id: 's2', regime: 'small', denominator: 100, numerator: 30 }] },
    { ...study('strategy-regime-fit'), claimedBestStrategyId: 's2', strategies: [
      { id: 's1', regime: 'large', denominator: 100, numerator: 60 },
      { id: 's2', regime: 'small', denominator: 100, numerator: 30 }] },
  ],
  '22.b': [
    { ...study('volume-price-regime'), dropThresholdPct: 5, segments: [
      { pct: 1, volumeRatio: 0.5, aboveTrend: false, priorDownDays: 1, claimedLabel: 'weak-rebound' },
      { pct: -6, volumeRatio: 2, aboveTrend: false, priorDownDays: 0, claimedLabel: 'risk-release' },
      { pct: 2, volumeRatio: 1.5, aboveTrend: true, priorDownDays: 5, claimedLabel: 'true-reversal' }] },
    { ...study('volume-price-regime'), dropThresholdPct: 5, segments: [
      { pct: 1, volumeRatio: 0.5, aboveTrend: false, priorDownDays: 1, claimedLabel: 'trend-repair' }] },
  ],
  '23.a': [
    { ...study('policy-shock'), claimedCounts: { policy: 1, announcement: 1, external: 0 }, events: [
      { id: 'e1', kind: 'policy', source: 'gov', legalSource: true, firstKnownAt: NOW - 500 },
      { id: 'e2', kind: 'announcement', source: 'sse', legalSource: true, firstKnownAt: NOW - 400 }] },
    { ...study('policy-shock'), claimedCounts: { policy: 1, announcement: 0, external: 0 }, events: [
      { id: 'e1', kind: 'policy', source: 'rumor', legalSource: false, firstKnownAt: NOW - 500 }] },
  ],
  '25.a': [
    { ...study('market-regime'), claimedState: 'bull',
      features: { indexPct20d: 6, breadthPct: 60, volatilityPct: 18, liquidityChangePct: 2 },
      thresholds: { bullPct: 5, bearPct: 5, accelPct: 10, liquidityDropPct: 20 } },
    { ...study('market-regime'), claimedState: 'bear',
      features: { indexPct20d: 6, breadthPct: 60, volatilityPct: 18, liquidityChangePct: 2 },
      thresholds: { bullPct: 5, bearPct: 5, accelPct: 10, liquidityDropPct: 20 } },
  ],
  RT041: [{ role: 'edit', method: 'GET' }, { role: 'view', method: 'POST' }],
  RT042: [{ role: 'edit', method: 'POST' }, { role: 'unknown', method: 'GET' }],
  RT081: [{ role: 'edit', method: 'GET' }, { role: 'view', method: 'GET' }],
  RT082: [{ role: 'edit', method: 'POST' }, { role: 'edit', method: 'GET' }],
  R01: [
    { code: '600000', day: '2026-12-18', originCenter: 'market-center',
      radar: { code: '600000', price: 10, pct: 1, quoteAt: NOW },
      origin: { code: '600000', price: 10, pct: 1, quoteAt: NOW } },
    { code: '600000', day: '2026-12-18', originCenter: 'market-center',
      radar: { code: '600000', price: 10.5, pct: 1, quoteAt: NOW },
      origin: { code: '600000', price: 10, pct: 1, quoteAt: NOW } },
  ],
  R02: [
    { originCenter: 'opportunity-radar',
      radarEvent: { id: 'ev1', code: '600000', type: 'surge', at: NOW },
      originEvent: { id: 'ev1', code: '600000', type: 'surge', at: NOW } },
    { originCenter: 'market-center',
      radarEvent: { id: 'ev1', code: '600000', type: 'surge', at: NOW },
      originEvent: { id: 'ev1', code: '600000', type: 'surge', at: NOW } },
  ],
  R03: [
    { rosterCount: 4, now: NOW, claimedProgressPct: 50, queue: [
      { code: '600000', status: 'done', enqueuedAt: NOW - 3000, startedAt: NOW - 2000, finishedAt: NOW - 1000 },
      { code: '000001', status: 'done', enqueuedAt: NOW - 3000, startedAt: NOW - 2000, finishedAt: NOW - 1000 },
      { code: '000002', status: 'running', enqueuedAt: NOW - 3000, startedAt: NOW - 1000 }] },
    { rosterCount: 4, now: NOW, claimedProgressPct: 100, queue: [
      { code: '600000', status: 'done', enqueuedAt: NOW - 3000, startedAt: NOW - 2000, finishedAt: NOW - 1000 }] },
  ],
  R06: [
    { targetDay: '2026-12-18', batches: [{ day: '2026-12-18', rows: [{ code: '600000', day: '2026-12-18' }] }] },
    { targetDay: '2026-12-18', batches: [{ day: '2026-12-17', rows: [{ code: '600000', day: '2026-12-17' }] }] },
  ],
  R07: [
    { total: 200, completed: 50, claimedProgressPct: 25, heartbeatAt: NOW - 1000, now: NOW, staleMs: 30000, claimedRunning: true },
    { total: 200, completed: 50, claimedProgressPct: 25, heartbeatAt: NOW - 999999, now: NOW, staleMs: 30000, claimedRunning: true },
  ],
  R08: [
    { claimedUniqueCount: 2, hits: [
      { code: '600000', strategyId: 's1', day: '2026-12-18', signalAt: NOW },
      { code: '600000', strategyId: 's1', day: '2026-12-18', signalAt: NOW + 1000 },
      { code: '000001', strategyId: 's1', day: '2026-12-18', signalAt: NOW }] },
    { claimedUniqueCount: 3, hits: [
      { code: '600000', strategyId: 's1', day: '2026-12-18', signalAt: NOW },
      { code: '600000', strategyId: 's1', day: '2026-12-18', signalAt: NOW + 1000 }] },
  ],
  R09: [
    { claimedUniqueCount: 2, hits: [
      { code: '600000', strategyId: 's1', strategyVersion: 'v1', day: '2026-12-18' },
      { code: '600000', strategyId: 's1', strategyVersion: 'v2', day: '2026-12-18' }] },
    { claimedUniqueCount: 1, hits: [
      { code: '600000', strategyId: 's1', day: '2026-12-18' }] },
  ],
  R10: [
    { publicIds: ['e2'], evidence: [
      { id: 'e1', visibility: 'private', sharedWith: [] },
      { id: 'e2', visibility: 'public', sharedWith: [] }] },
    { publicIds: ['e1'], evidence: [
      { id: 'e1', visibility: 'private', sharedWith: [] }] },
  ],
  R11: [
    { endpoint: '/api/opportunity-radar', sampleId: 'smp1', radarSampleId: 'smp1', duplicateLogic: false },
    { endpoint: '/api/opportunity-radar', sampleId: 'smp1', radarSampleId: 'smp2', duplicateLogic: false },
  ],
  R12: [
    { rosterCount: 5500, scannedCount: 5500, claimedCoveragePct: 100 },
    { rosterCount: 5500, scannedCount: 2750, claimedCoveragePct: 100 },
  ],
  R13: [
    { claimedRecognizedCount: 6, strategies: ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) =>
      ({ id, recognized: true, status: i === 0 ? 'hit' : 'miss' })) },
    { claimedRecognizedCount: 6, strategies: ['a', 'b', 'c', 'd', 'e'].map(id =>
      ({ id, recognized: true, status: 'miss' })) },
  ],
  R16: [
    { code: '600000', day: '2026-12-18', singleRatePct: 40, combinedRatePct: 55,
      claimedResonance: true, claimedEnhancementPct: 15,
      strategies: [{ id: 's1', hit: true }, { id: 's2', hit: true }, { id: 's3', hit: false }] },
    { code: '600000', day: '2026-12-18', singleRatePct: 40, combinedRatePct: 55,
      claimedResonance: true, claimedEnhancementPct: 15,
      strategies: [{ id: 's1', hit: true }, { id: 's2', hit: false }] },
  ],
  R19: [
    { signalDay: '2026-12-18', reviewDay: '2026-12-21',
      tradingDays: ['2026-12-17', '2026-12-18', '2026-12-21'], reviewedAt: NOW },
    { signalDay: '2026-12-18', reviewDay: '2026-12-19',
      tradingDays: ['2026-12-17', '2026-12-18', '2026-12-21'] },
  ],
  R21: [
    { eventId: 'ev1', priority: 9, thresholdPriority: 7, muted: false, duplicate: false,
      claimedShouldNotify: true, receipt: { eventId: 'ev1', status: 'delivered' } },
    { eventId: 'ev1', priority: 9, thresholdPriority: 7, muted: true, duplicate: false,
      claimedShouldNotify: true },
  ],
  R23: [
    { claimedTotal: 150, claimedPassed: 148, claimedAllPassed: true, suites: [
      { name: 'unit', total: 100, passed: 99, failed: 0, skipped: 1 },
      { name: 'e2e', total: 50, passed: 49, failed: 0, skipped: 1 }] },
    { claimedTotal: 100, claimedPassed: 100, claimedAllPassed: true, suites: [
      { name: 'unit', total: 100, passed: 99, failed: 1, skipped: 0 }] },
  ],
  MD25: [
    { day: '2026-12-18',
      sector: { day: '2026-12-18', claimedAvgPct: 2, members: [{ pct: 3 }, { pct: 1 }] },
      index: { day: '2026-12-18', pct: 1.5 },
      limitUp: { day: '2026-12-18', count: 55, total: 5500, claimedRatePct: 1 } },
    { day: '2026-12-18',
      sector: { day: '2026-12-17', members: [{ pct: 3 }, { pct: 1 }] },
      index: { day: '2026-12-18', pct: 1.5 },
      limitUp: { day: '2026-12-18', count: 55, total: 5500 } },
  ],
  MD31: [
    { indices: [
      { code: '000001', name: '上证指数', market: 'SSE', kind: 'index' },
      { code: '399001', name: '深证成指', market: 'SZSE', kind: 'index' },
      { code: '399006', name: '创业板指', market: 'SZSE', kind: 'index' },
      { code: '000688', name: '科创50', market: 'SSE', kind: 'index' }] },
    { indices: [
      { code: '000001', name: '上证指数', market: 'SSE', kind: 'index' },
      { code: '000001', name: '平安银行', market: 'SZSE', kind: 'stock' },
      { code: '399006', name: '创业板指', market: 'SZSE', kind: 'index' },
      { code: '000688', name: '科创50', market: 'SSE', kind: 'index' }] },
  ],
  EV15: [
    { decisionAt: NOW, items: ['announcement', 'policy', 'news', 'fund'].map(kind =>
      ({ kind, source: 'src', firstKnownAt: NOW - 1000, usedInDecision: true })) },
    { decisionAt: NOW, items: ['announcement', 'policy', 'news', 'fund'].map(kind =>
      ({ kind, source: 'src', firstKnownAt: kind === 'news' ? NOW + 1000 : NOW - 1000, usedInDecision: true })) },
  ],
  RT003: [{ role: 'edit', method: 'GET', route: '/api/auction-resonance' }, { role: 'view', method: 'POST' }],
  RT019: [{ role: 'edit', method: 'POST' }, { role: 'edit', method: 'DELETE' }],
  RT049: [{ role: 'edit', method: 'GET', route: '/api/quant-picks' }, { role: 'view', method: 'GET', route: '/api/intraday-strong' }],
  RT105: [{ role: 'edit', method: 'GET' }, { role: 'view', method: 'GET' }],
  MD29: [
    { now: NOW, claimedAcceptedCodes: ['600000'], inputs: [
      { code: '600000', quoteAt: NOW - 1000 }, { code: '000001', quoteAt: NOW - 999999 },
      { code: '000002', quoteAt: null }] },
    { now: NOW, claimedAcceptedCodes: ['600000', '000001'], inputs: [
      { code: '600000', quoteAt: NOW - 1000 }, { code: '000001', quoteAt: NOW - 999999 }] },
  ],
  MD30: [
    { now: NOW, segment: 'morning', purpose: 'ranking', claimedUsable: true,
      cache: { code: '600000', quoteAt: NOW - 500000, segment: 'morning' } },
    { now: NOW, segment: 'afternoon', purpose: 'ranking', claimedUsable: true,
      cache: { code: '600000', quoteAt: NOW - 500000, segment: 'morning' } },
  ],
  SYS08: [
    { concurrencyLimit: 2, claimedRunningCount: 2, tasks: [
      { id: 't1', priority: 9, queuedAt: NOW - 3000, startedAt: NOW - 2000, status: 'running' },
      { id: 't2', priority: 8, queuedAt: NOW - 3000, startedAt: NOW - 2000, status: 'running' },
      { id: 't3', priority: 1, queuedAt: NOW - 1000, status: 'queued' }] },
    { concurrencyLimit: 1, claimedRunningCount: 2, tasks: [
      { id: 't1', priority: 9, queuedAt: NOW - 3000, startedAt: NOW - 2000, status: 'running' },
      { id: 't2', priority: 8, queuedAt: NOW - 3000, startedAt: NOW - 2000, status: 'running' }] },
  ],
  SYS37: [
    { route: '/api/wash-trend', method: 'GET', mode: 'read-only', triggeredScan: false, triggeredNotify: false },
    { route: '/api/wash-trend', method: 'GET', mode: 'read-only', triggeredScan: true, triggeredNotify: false },
  ],
  SYS42: [
    { claimedAccepted: true,
      cursor: { day: '2026-12-18', snapshotId: 'snap1', offset: 100, prevOffset: 50 },
      batch: { day: '2026-12-18', snapshotId: 'snap1', rows: [{ code: '600000', day: '2026-12-18' }] } },
    { claimedAccepted: true,
      cursor: { day: '2026-12-18', snapshotId: 'snap1', offset: 100 },
      batch: { day: '2026-12-17', snapshotId: 'snap1', rows: [{ code: '600000', day: '2026-12-17' }] } },
  ],
  EV04: [
    { universe: ['600000', '000001', '000002'], claimedComplete: true, strategies: [
      { id: 's1', claimedCodes: ['600000'], independentCodes: ['600000'],
        sampledExclusions: [{ code: '000001', reason: '未命中' }] }] },
    { universe: ['600000', '000001'], claimedComplete: true, strategies: [
      { id: 's1', claimedCodes: ['600000'], independentCodes: ['600000', '000001'] }] },
  ],
  FLOW01: [
    { sampleId: 'smp1', rosterCount: 5500, chain: [
      { stage: 'market-analysis', sampleId: 'smp1', at: NOW - 1000 },
      { stage: 'full-scan', sampleId: 'smp1', at: NOW }] },
    { sampleId: 'smp1', rosterCount: 5500, chain: [
      { stage: 'market-analysis', sampleId: 'smp1', at: NOW - 1000 },
      { stage: 'full-scan', sampleId: 'smp2', at: NOW }] },
  ],
  FLOW03: [
    { sampleId: 'smp1', code: '600000', chain: [
      { stage: 'judgment', sampleId: 'smp1', code: '600000', at: NOW - 1000, hit: true },
      { stage: 'pool-entry', sampleId: 'smp1', code: '600000', at: NOW }] },
    { sampleId: 'smp1', code: '600000', chain: [
      { stage: 'judgment', sampleId: 'smp1', code: '600000', at: NOW - 1000, hit: false },
      { stage: 'pool-entry', sampleId: 'smp1', code: '600000', at: NOW }] },
  ],
  '15.a': [
    { ...study('intraday-plunge'), windowMs: 60000, now: INTRADAY, dropThresholdPct: 2,
      claimedDownScopes: ['index', 'stock'], series: [
        { scope: 'index', points: [{ at: INTRADAY - 30000, price: 100 }, { at: INTRADAY, price: 97 }] },
        { scope: 'sector', points: [{ at: INTRADAY - 30000, price: 100 }, { at: INTRADAY, price: 99.5 }] },
        { scope: 'stock', code: '600000', points: [
          { code: '600000', at: INTRADAY - 30000, price: 10 }, { code: '600000', at: INTRADAY, price: 9.6 }] }] },
    { ...study('intraday-plunge'), windowMs: 60000, now: INTRADAY, dropThresholdPct: 2,
      claimedDownScopes: ['sector'], series: [
        { scope: 'index', points: [{ at: INTRADAY - 30000, price: 100 }, { at: INTRADAY, price: 97 }] },
        { scope: 'sector', points: [{ at: INTRADAY - 30000, price: 100 }, { at: INTRADAY, price: 99.5 }] },
        { scope: 'stock', code: '600000', points: [
          { code: '600000', at: INTRADAY - 30000, price: 10 }, { code: '600000', at: INTRADAY, price: 9.6 }] }] },
  ],
  '15.b': [
    { claimedWithinBudget: true,
      timeline: { eventAt: NOW, detectedAt: NOW + 5000, dataUpdatedAt: NOW + 8000,
        strategyRespondedAt: NOW + 12000, notifiedAt: NOW + 15000 },
      budgetsMs: { detect: 10000, data: 10000, strategy: 10000, notify: 10000 },
      claimedLatenciesMs: { total: 15000 } },
    { claimedWithinBudget: true,
      timeline: { eventAt: NOW, detectedAt: NOW + 5000, dataUpdatedAt: NOW + 8000,
        strategyRespondedAt: NOW + 12000, notifiedAt: NOW + 99000 },
      budgetsMs: { detect: 10000, data: 10000, strategy: 10000, notify: 10000 } },
  ],
  '18.a': [
    { ...study('limit-reversal'), code: '600000', day: '2026-12-18',
      limitUpPrice: 11, limitDownPrice: 9, claimedType: 'sky-to-floor',
      path: [{ at: INTRADAY, price: 11 }, { at: INTRADAY + 60000, price: 10 }, { at: INTRADAY + 120000, price: 9 }] },
    { ...study('limit-reversal'), code: '600000', day: '2026-12-18',
      limitUpPrice: 11, limitDownPrice: 9, claimedType: 'floor-to-sky',
      path: [{ at: INTRADAY, price: 11 }, { at: INTRADAY + 60000, price: 10 }, { at: INTRADAY + 120000, price: 9 }] },
  ],
  RT016: [{ role: 'edit', method: 'POST' }, { role: 'view', method: 'GET' }],
};

const EXPECTED = C329_BINDINGS.filter(b => ['06', '03', '02'].includes(b.module));

test('覆盖:恰46条(06:30/03:12/02:4)与C329绑定清单一致', () => {
  assert.equal(EXPECTED.length, 46);
  assert.equal(EXPECTED.filter(b => b.module === '06').length, 30);
  assert.equal(EXPECTED.filter(b => b.module === '03').length, 12);
  assert.equal(EXPECTED.filter(b => b.module === '02').length, 4);
  assert.deepEqual(Object.keys(MOD060302_SPECS).sort(), EXPECTED.map(b => b.id).sort());
  assert.deepEqual(Object.keys(CASES).sort(), EXPECTED.map(b => b.id).sort());
  const checks = new Set(Object.values(MOD060302_SPECS).map(s => s.check));
  assert.equal(checks.size, 46); // 每条独立 check，非同一函数贴编号
  for (const [id, spec] of Object.entries(MOD060302_SPECS)) {
    assert.ok(['full', 'partial'].includes(spec.level), `${id} level=${spec.level}`);
    assert.equal(typeof spec.check, 'function', id);
  }
});

test('逐条:合法载荷通过/空载荷missing/违规载荷rejected/编号串项rejected', () => {
  for (const [id, [valid, invalid]] of Object.entries(CASES)) {
    const spec = MOD060302_SPECS[id];
    if(['RT041','RT003','RT049'].includes(id)){
      const denied=spec.check({id},{...structuredClone(valid),role:'view'},{});
      assert.equal(denied.state,'rejected',id);
      assert.equal(denied.ok,false,id);
    }
    const ok = spec.check({ id }, structuredClone(valid), {});
    assert.ok(['executed', 'partial'].includes(ok.state), `${id} valid -> ${ok.state}: ${ok.reason}`);
    assert.equal(ok.level, spec.level, id);
    assert.equal(ok.id, id, id);
    assert.equal(ok.acceptance, 'not-formally-accepted', id);
    const empty = spec.check({ id }, {}, {});
    assert.equal(empty.state, 'missing', `${id} empty -> ${empty.state}`);
    assert.equal(empty.ok, false, id);
    const bad = spec.check({ id }, structuredClone(invalid), {});
    assert.equal(bad.state, 'rejected', `${id} invalid -> ${bad.state}: ${bad.reason}`);
    const cross = spec.check({ id }, { ...structuredClone(valid), itemId: 'ZZZ-OTHER' }, {});
    assert.equal(cross.state, 'rejected', `${id} itemId串项 -> ${cross.state}`);
    const specCross = spec.check({ id: 'ZZZ-OTHER' }, structuredClone(valid), {});
    assert.equal(specCross.state, 'rejected', `${id} spec串项 -> ${specCross.state}`);
  }
});

test('兄弟串项:同模块合法载荷喂兄弟条不通过', () => {
  const feed = (from, to) =>
    MOD060302_SPECS[to].check({ id: to }, structuredClone(CASES[from][0]), {}).state;
  assert.notEqual(feed('16.a', '16.b'), 'executed');
  assert.equal(feed('16.a', '16.b'), 'rejected'); // pattern 串项
  assert.equal(feed('21.a', '21.b'), 'rejected');
  assert.equal(feed('R01', 'R02'), 'rejected'); // originCenter 串项
  assert.equal(feed('R08', 'R09'), 'rejected'); // 缺 strategyVersion
  assert.equal(feed('FLOW01', 'FLOW03'), 'missing'); // 缺 code
  assert.equal(feed('15.a', '18.a'), 'rejected'); // pattern 串项
  assert.equal(feed('RT003', 'RT105'), 'rejected'); // 已授权本人会话也不得串用路由
});

test('计算复核抽核:R12覆盖率/MD30缓存分段/15.b延迟/R16增强', () => {
  const r12 = MOD060302_SPECS.R12.check({ id: 'R12' },
    { rosterCount: 5500, scannedCount: 2750, claimedCoveragePct: 50 }, {});
  assert.equal(r12.state, 'executed');
  assert.equal(r12.computed.coveragePct, 50);
  const md30 = MOD060302_SPECS.MD30.check({ id: 'MD30' },
    { now: NOW, segment: 'morning', purpose: 'signal', claimedUsable: false,
      cache: { code: '600000', quoteAt: NOW - 500000, segment: 'morning' },
      refetchedAt: NOW - 60000 }, {});
  assert.equal(md30.state, 'executed'); // 复取已超15秒，如实报不可用
  assert.equal(md30.computed.usable, false);
  const md30miss = MOD060302_SPECS.MD30.check({ id: 'MD30' },
    { now: NOW, segment: 'morning', purpose: 'publish', claimedUsable: true,
      cache: { code: '600000', quoteAt: NOW - 1000, segment: 'morning' } }, {});
  assert.equal(md30miss.state, 'missing'); // 发布前无复取时点
  const b = MOD060302_SPECS['15.b'].check({ id: '15.b' }, structuredClone(CASES['15.b'][0]), {});
  assert.equal(b.computed.latenciesMs.total, 15000);
  const r16 = MOD060302_SPECS.R16.check({ id: 'R16' }, structuredClone(CASES.R16[0]), {});
  assert.equal(r16.computed.enhancementPct, 15);
  // 路由:RT016 双白名单 edit 全通 executed；RT041 POST 未入白名单 partial 不冒充
  assert.equal(MOD060302_SPECS.RT016.check({ id: 'RT016' }, { role: 'edit', method: 'POST' }, {}).state, 'partial'); // batch70:仅矩阵审计
  assert.equal(MOD060302_SPECS.RT041.check({ id: 'RT041' }, { role: 'edit', method: 'GET' }, {}).state, 'partial');
  assert.equal(MOD060302_SPECS.RT042.check({ id: 'RT042' }, { audit: true }, {}).state, 'partial'); // 前端严于 V
});

test('15.a rejects mismatched windows, repeated scopes, late arrivals and cross-stock points',()=>{
 const verify=p=>MOD060302_SPECS['15.a'].check({id:'15.a'},p);
 for(const modify of [
  p=>p.series.push(p.series[0]),
  p=>p.series[0].points[0].at++,
  p=>p.series[2].points.forEach(x=>x.code='600001'),
  p=>p.series[1].points[0].knownAt=p.now+1,
  p=>p.series[1].points[0].at-=86400000,
  p=>p.series[0].points[1].sourceConflict=true,
  p=>p.decisionAt=p.now-1
 ]){
  const p=structuredClone(CASES['15.a'][0]);modify(p);
  assert.equal(verify(p).state,'rejected');
 }
 const tiny=structuredClone(CASES['15.a'][0]);
 tiny.series.forEach(s=>s.points[1].price=s.points[0].price*.9999);
 tiny.claimedDownScopes=[];
 assert.equal(verify(tiny).computed.plunge,false);
});

test('18.a keeps observed direction and signal history separate, with no cross-day or future touch',()=>{
 const verify=p=>MOD060302_SPECS['18.a'].check({id:'18.a'},p);
 for(const modify of [
  p=>p.path[0].at-=86400000,
  p=>p.path[1].at=p.path[0].at,
  p=>p.path[1].knownAt=p.decisionAt+1,
  p=>p.path[2].at=p.decisionAt+1,
  p=>p.path[0].price-=.001,
  p=>p.path[1].suspended=true,
  p=>p.path[2].code='600001'
 ]){
  const p=structuredClone(CASES['18.a'][0]);modify(p);
  assert.equal(verify(p).state,'rejected');
 }
 const p=structuredClone(CASES['18.a'][1]);
 p.path[0].price=9;p.path[2].price=11;
 const facts=verify(p).computed;
 assert.equal(facts.type,'floor-to-sky');
 assert.equal(facts.firstObservedAwayAt,p.path[1].at);
 assert.equal(facts.signalFlip,null);
});
test('15.a keeps a price move exactly at the supplied threshold and rejects an actual near miss',()=>{
 const verify=p=>MOD060302_SPECS['15.a'].check({id:'15.a'},p);
 for(const [from,to,pct] of [[6,5.94,1],[5,4.9,2],[6,5.82,3],[9,8.64,4],[6,5.7,5]]){
  const p=structuredClone(CASES['15.a'][0]);
  p.dropThresholdPct=pct;
  p.claimedDownScopes=['index','sector','stock'];
  for(const row of p.series){row.points[0].price=from;row.points[1].price=to;}
  const result=verify(p);
  assert.equal(result.state,'partial');
  assert.equal(result.computed.plunge,true);
  assert.equal(result.computed.speeds.stock,-pct);
  p.series[2].points[1].price=to+0.0000001;
  assert.equal(verify(p).state,'rejected');
  p.claimedDownScopes=['index','sector'];
  assert.equal(verify(p).computed.plunge,false);
 }
});

test('R10 公开来源或私密来源均不得授权给其他账号', () => {
  for (const grantee of ['edit', 'view', 'guest', 'other-account']) {
    for (const index of [0, 1]) {
      const input = structuredClone(CASES.R10[0]);
      input.evidence[index].sharedWith.push(grantee);
      const result = MOD060302_SPECS.R10.check({ id: 'R10' }, input, {});
      assert.equal(result.state, 'rejected');
    }
  }
});
