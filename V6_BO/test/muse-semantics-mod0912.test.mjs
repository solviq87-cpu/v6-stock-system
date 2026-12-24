// 模块09(61)+12(27) 逐项语义测试：每条至少缺参 + 正例 + 一反例，
// 另核编号与 C329 清单对齐、独立闭包、串项拒绝、不冒充正式验收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { C329_BINDINGS } from '../public/nova/muse-wiring-runtime.mjs';
import {
  MOD0912_SPECS, MOD0912_IDS, MOD09_IDS, MOD12_IDS, mod0912Check, mod0912Summary,
} from '../public/nova/muse-semantics-mod0912.mjs';

import {readFileSync,existsSync} from 'node:fs';
import {ORIGINAL_TASK_IDS} from '../public/nova/muse-semantics-mod0912.mjs';
// 仅复用仓库原表首列编号。状态与证据为本地测试夹具，保留重复行正例。
// 本地子集无原表时回退模块只读索引；原表存在时以原表为准并交叉核对索引。
const csvUrl = new URL('../../docs/validation/fayo-168-20261217/items.csv',import.meta.url);
const ids = existsSync(csvUrl)
  ? readFileSync(csvUrl,'utf8').trimEnd().split(/\r?\n/).slice(1).map(line=>line.split(',')[0])
  : [...ORIGINAL_TASK_IDS];
if (existsSync(csvUrl)) {
  const {default:assert0} = await import('node:assert/strict');
  assert0.deepEqual(new Set(ids), new Set(ORIGINAL_TASK_IDS));
}
const NOW = 1797600000000;
const H = 'a'.repeat(64);
const sample = (kind, extra = {}, denominator = 100, numerator = 40) => ({
  sample: { kind, denominator, numerator, source: 'hist', firstKnownAt: NOW - 1000, decisionAt: NOW, ...extra },
});
const act = (action, extra = {}) => ({ action, role: 'edit', ...extra });
const chain = (sampleId, stages) => stages.map((stage, i) => ({ stage, sampleId, at: NOW + i * 1000, code: '600000' }));

// 每条正例载荷（按该条自己的参数域构造）
const VALID = {
  '09.a': sample('recent-stage-coverage', { stageStart: '2026-12-01', stageEnd: '2026-12-17', tradeDays: 12, rosterCount: 5500 }, 66000, 60000),
  '09.o': sample('recent-correct-rejection', { benchmarkReturnPct: 2, rejectedReturnPct: -1, claimedDeltaPct: -3 }),
  '09.p': sample('recent-degraded-strategy', { strategy: 's1', baselineExpectancyPct: 1.2, recentExpectancyPct: 0.3, degraded: true }),
  '09.r': sample('recent-anomaly-missed', { anomalyKind: 'stale', missedCount: 50 }, 1000, 30),
  '41.c': sample('unselected-outperformer', { riseThresholdPct: 10, avgLaterReturnPct: 15 }),
  '41.d': sample('excluded-underperformer', { excludeReason: 'risk', avgLaterReturnPct: -2, benchmarkReturnPct: 1 }),
  '42.b': sample('edge-vs-market-luck', { strategyReturnPct: 8, marketReturnPct: 3, claimedDeltaPct: 5 }, 200, 120),
  '44.a': sample('missed-riser-reasons', { riseThresholdPct: 9, reasons: [{ reason: 'gate', count: 25 }, { reason: 'data', count: 15 }] }),
  '45.a': sample('gate-rejection-aftermath', { gateKind: 'risk', avgAvoidedLossPct: 4 }),
  '45.b': sample('filter-value-control', { controlRatePct: 25, filterName: 'f1', claimedDeltaPct: 15 }),
  '48.c': sample('ablation-effective-factor', { factor: 'mom', fullRatePct: 55, ablatedRatePct: 45, minEffectPct: 3, claimedDeltaPct: 10 }),
  '48.e': sample('ablation-ineffective-factor', { factor: 'noise', fullRatePct: 50, ablatedRatePct: 49, minEffectPct: 3 }),
  '49.b': sample('data-value-capital', { dataKind: 'capital', baseRatePct: 40, withDataRatePct: 47, claimedDeltaPct: 7 }),
  '49.d': sample('data-value-news', { dataKind: 'news', baseRatePct: 40, withDataRatePct: 44, newsFirstKnownChecked: true }),
  '49.e': sample('data-value-fundamental', { dataKind: 'fundamental', baseRatePct: 40, withDataRatePct: 43, reportPeriod: '2026Q3' }),
  '49.g': sample('data-value-history', { dataKind: 'history', baseRatePct: 40, withDataRatePct: 42, experienceCutoffDay: '2026-11-30' }),
  '51.a': sample('fair-rank-same-data', { strategies: [{ id: 'a', dataHash: H }, { id: 'b', dataHash: H }] }, 2, 2),
  '51.b': sample('fair-rank-same-window', { strategies: [{ id: 'a', from: '2026-01-01', to: '2026-12-01' }, { id: 'b', from: '2026-01-01', to: '2026-12-01' }] }, 2, 2),
  '51.c': sample('fair-rank-same-benchmark', { strategies: [{ id: 'a', benchmark: 'CSI300' }, { id: 'b', benchmark: 'CSI300' }] }, 2, 2),
  '51.d': sample('fair-rank-same-tradability', { strategies: [{ id: 'a', fillRule: 'limit-aware', costPct: 0.1 }, { id: 'b', fillRule: 'limit-aware', costPct: 0.1 }] }, 2, 2),
  '53.e': sample('decay-vs-regime', { strategy: 's1', baselineExpectancyPct: 1, recentExpectancyPct: 0.2, regimeAdjustedExpectancyPct: 0.4, trueDecay: true }),
  FN095: act('adaptiveRun', { regime: 'range', universeCount: 5500, asOf: '2026-12-17' }),
  FN096: act('complete', { from: '2020-01-01', to: '2026-12-17', rosterIncluded: true }),
  FN099: act('learnRun', { samples: 100, evidenceHash: H, confirm: true }),
  FN103: act('scan', { fileHash: H, rows: 1000, from: '2026-01-01', to: '2026-12-01' }),
  FN104: act('ledger', { account: 'paper-1', rows: 500, fingerprint: H }),
  FN106: act('cacheLedger', { cacheId: 'c1', from: '2026-01-01', to: '2026-12-01', maxRows: 10000 }),
  FN107: act('diskSave', { cacheDay: '2026-12-17', bars: 5500, checksum: H }),
  FN109: act('diskLedger', { ledgerId: 'l1', from: '2026-01-01', to: '2026-12-01', rows: 500 }),
  FN111: act('observedRegime', { regime: 'bull', day: '2026-12-17', source: 'hist' }),
  FN113: act('liveMarket', { day: '2026-12-17', marketCount: 5500, candidateCount: 100, intersectionCount: 80 }),
  FN114: act('decisionPipeline', { sampleId: 'S1', stages: chain('S1', ['scan', 'strategy', 'decision']) }),
  FN116: act('nativeDaily', { systems: ['a', 'b', 'c', 'd'], day: '2026-12-17' }),
  FN117: act('workbook', { fileHash: H, format: 'xlsx', sheetCount: 3, rows: 1000 }),
  RT025: { role: 'edit' }, RT051: { role: 'edit' }, RT058: { role: 'edit' }, RT061: { role: 'edit' },
  RT062: { role: 'edit' }, RT064: { role: 'edit' }, RT065: { role: 'edit' }, RT068: { role: 'edit' },
  RT069: { role: 'edit' }, RT070: { role: 'edit' }, RT074: { role: 'edit' }, RT075: { role: 'edit' },
  RT080: { role: 'edit' }, RT083: { role: 'edit' }, RT089: { role: 'edit' },
  SYS39: { proposalId: 'p1', shadowOnly: true, autoApply: false, strategyVersionBefore: 'v6', strategyVersionAfter: 'v6' },
  SYS40: { records: [{ id: 'r1', registeredAt: NOW - 2000, firstKnownAt: NOW - 1000, decisionAt: NOW, hash: H }] },
  STR02: { holdingDays: 5, returns: [-2, 1, 3, 5], immatureCount: 2, claimedUpPct: 75, claimedMedianPct: 3 },
  STR04: { strata: [{ regime: 'bull', n: 60, expectancyPct: 2, winRatePct: 60 }, { regime: 'bear', n: 40, expectancyPct: -1, winRatePct: 35 }], claimedTotalN: 100, claimedExpectancyPct: 0.8 },
  STR07: { ids: ['a', 'b', 'b', 'c'], missingCount: 1, correlation: 0.2, claimedDuplicates: 1, claimedEffectiveN: 2 },
  STR08: { decisionTime: NOW, features: [{ name: 'price', kind: 'quote', time: NOW - 10 }, { name: 'ver', kind: 'version', time: NOW - 20, version: 'v6' }] },
  STR09: { asOfDay: '2025-01-02', roster: [{ code: '600000', status: 'listed' }, { code: '000001', status: 'delisted' }, { code: '000002', status: 'suspended' }], claimedDelisted: 1 },
  STR10: { trials: [{ paramsHash: H, score: 1.5 }, { paramsHash: 'b'.repeat(64), score: 1.2 }], frozenParamsHash: H, selectedParamsHash: H, thresholdChangedAfterFreeze: false, claimedBestScore: 1.5 },
  STR11: { holdingDays: 5, purge: 5, samples: Array.from({ length: 100 }, (_, i) => ({ time: NOW + i * 86400000 })) },
  STR13: { recentReturns: Array.from({ length: 40 }, () => -1), alertState: 'normal', autoPromote: false, autoModifyStrategy: false },
  FLOW09: { sampleId: 'S1', chain: chain('S1', ['signal', 'tracking', 'review']) },
  FLOW10: { sampleId: 'S1', chain: chain('S1', ['review', 'evaluation']), reviewEvidence: { code: '600000', signalDate: '2026-12-01', window: 'T+5', returnPct: 3, source: 'hist' } },
  '80.i': { categories: [{ kind: 'selected', count: 40 }, { kind: 'unselected-outperformer', count: 10 }, { kind: 'excluded-good', count: 30 }, { kind: 'excluded-bad', count: 20 }], claimedTotal: 100 },
  '80.p': { items: [{ id: 'i1', runLogHash: H, reportOnly: false }, { id: 'i2', runLogHash: 'b'.repeat(64), reportOnly: false }] },
  REPORT01: { modules: [{ name: 'market', checked: true, issues: 0 }, { name: 'strategy', checked: true, issues: 0 }], claimedCoveragePct: 100 },
  REPORT02: { sources: [{ id: 'tencent', coveragePct: 99, staleRatePct: 1, conflictRatePct: 0.5 }, { id: 'sina', coveragePct: 98, staleRatePct: 2, conflictRatePct: 1 }], claimedWorstStalePct: 2 },
  REPORT05: { rosterCount: 5500, coveredCount: 5445, elapsedMs: 300000, claimedCoveragePct: 99 },
  REPORT06: { strategies: [{ id: 's1', samples: 100, hitRatePct: 55, expectancyPct: 1 }, { id: 's2', samples: 100, hitRatePct: 50, expectancyPct: 0.5 }], claimedExpectancyPct: 0.75 },
  REPORT07: { flows: [{ name: 'scan-to-notify', steps: 5, passedSteps: 5, ranAt: NOW }, { name: 'review', steps: 3, passedSteps: 3, ranAt: NOW }], claimedPassRatePct: 100 },
  REPORT09: { checks: ['security', 'permission', 'risk', 'recovery'].map(area => ({ area, passed: true })), claimedPassed: 4 },
  REPORT10: { uptimeMs: 86400000, cpuPct: 30, memMb: 512, p95Ms: 800, budgets: { maxCpuPct: 80, maxMemMb: 2048, maxP95Ms: 2000, minUptimeMs: 3600000 } },
  REPORT12: { issues: [{ id: 'x1', rootCause: 'stale-cache', fix: 'ttl-guard', verified: true }], claimedVerified: 1 },
  REPORT13: { items: [{ id: 'x1', status: 'blocked', plan: 'wait-window', nextWindow: '2026-12-19' }] },
  REPORT14: { version: 'v6', commit: 'abc1234def', testStats: { total: 10, passed: 9, failed: 0, skipped: 1 }, evidence: { caseId: 'case-1', log: 'test log line ok', revision: 'abc1234', fingerprint: H } },
  STATE01: { injectedState: 'normal', trace: [{ stage: 'quote', state: 'normal' }, { stage: 'signal', state: 'normal' }] },
  STATE02: { injectedState: 'missing', displayedValue: null, trace: [{ stage: 'quote', state: 'missing' }, { stage: 'signal', state: 'isolated' }] },
  STATE03: { injectedState: 'stale', ageMs: 20000, ttlMs: 15000, labeledRealtime: false, trace: [{ stage: 'quote', state: 'stale' }, { stage: 'signal', state: 'stale' }] },
  STATE04: { injectedState: 'conflict', sourceValues: [10, 12], displayedValue: null, trace: [{ stage: 'quote', state: 'conflict' }, { stage: 'signal', state: 'isolated' }] },
  STATE05: { injectedState: 'offline', retryBackoffMs: 5000, queuePreserved: true, freshClaimed: false, trace: [{ stage: 'quote', state: 'offline' }, { stage: 'signal', state: 'stale' }] },
  STATE06: { injectedState: 'interface-error', httpStatus: 503, fallbackLabeled: true, trace: [{ stage: 'quote', state: 'interface-error' }, { stage: 'signal', state: 'isolated' }] },
  STATE07: { injectedState: 'permission-denied', role: 'view', route: '/api/learn-status', method: 'GET', denied: true, leakedFields: [], trace: [{ stage: 'route', state: 'permission-denied' }, { stage: 'display', state: 'isolated' }] },
  STATE08: { injectedState: 'recovery', beforeState: 'offline', afterState: 'normal', failureAt: NOW, recoveryAt: NOW + 60000, backlogBefore: 10, backlogAfter: 0, trace: [{ stage: 'quote', state: 'offline' }, { stage: 'signal', state: 'normal' }] },
  SITE05: { entryKind: 'isolated', productionTouched: false, steps: [{ name: 'open', passed: true }, { name: 'scan', passed: true }, { name: 'review', passed: true }] },
  OUT01: { version: 'v6', packageHash: H, testedSteps: ['install', 'smoke'], rollbackPlan: 'restore-prev', testedRevision: 'abc1234', packageRevision: 'abc1234' },
  OUT02: { sources: [{ id: 'tencent', qualityScore: 90, coveragePct: 99, gap: null, plan: null }, { id: 'eastmoney', qualityScore: 60, coveragePct: 80, gap: 'rate-limit', plan: 'layered-collect' }], claimedAvgCoveragePct: 89.5 },
  OUT03: { ids: [...ids,ids[1]], mappedCount: ids.length, claimedUnique: ids.length, claimedDuplicates: 1,
    originalRows: ids.map(id=>({编号:id,独立验收对象:'测试对象'+id,核对状态:'处理中',证据或现状:'test/'+id})) },
  OUT04: { batches: [{ id: 'b1', result: 'passed', dependsOn: [], nextWindow: '2026-12-19' }, { id: 'b2', result: 'partial', dependsOn: ['b1'], nextWindow: '2026-12-20' }] },
  OUT06: { items: [{ id: 't1', codeDone: true, merged: true, ran: true, accepted: true }, { id: 't2', codeDone: true, merged: false, ran: true, accepted: false }], claimedAccepted: 1 },
  SYS50: { modules: Array.from({ length: 12 }, (_, i) => ({ module: String(i + 1).padStart(2, '0'), verdict: 'reuse', evidence: 'path+test' })) },
};
// batch70：STATE01–08 自报 trace 上限 partial（真实注入未验），移出 EXECUTED
const EXECUTED = new Set(['SYS39', 'SYS40', 'STR02', 'STR04', 'STR07', 'STR08', 'STR09', 'STR10',
  'STR11', 'STR13', 'FLOW09', 'FLOW10', 'OUT03']);

// 每条一反例：违反该条自己的参数域/复核（不是通用缺参）
const INVALID = {
  '09.a': p => { p.sample.stageStart = '2026-11-01'; },
  '09.o': p => { p.sample.claimedDeltaPct = 9; },
  '09.p': p => { p.sample.degraded = false; },
  '09.r': p => { p.sample.numerator = 60; },
  '41.c': p => { p.sample.avgLaterReturnPct = 5; },
  '41.d': p => { p.sample.avgLaterReturnPct = 3; },
  '42.b': p => { p.sample.denominator = 10; p.sample.numerator = 8; },
  '44.a': p => { p.sample.reasons[0].count = 99; },
  '45.a': p => { p.sample.avgAvoidedLossPct = -1; },
  '45.b': p => { p.sample.claimedDeltaPct = 99; },
  '48.c': p => { p.sample.ablatedRatePct = 54; p.sample.claimedDeltaPct = 1; },
  '48.e': p => { p.sample.ablatedRatePct = 40; },
  '49.b': p => { p.sample.dataKind = 'news'; },
  '49.d': p => { p.sample.newsFirstKnownChecked = false; },
  '49.e': p => { p.sample.reportPeriod = '2026Q5'; },
  '49.g': p => { p.sample.experienceCutoffDay = '2026-13-01'; },
  '51.a': p => { p.sample.strategies[1].dataHash = 'b'.repeat(64); },
  '51.b': p => { p.sample.strategies[1].to = '2026-11-01'; },
  '51.c': p => { p.sample.strategies[1].benchmark = 'CSI500'; },
  '51.d': p => { p.sample.strategies[1].costPct = 0.5; },
  '53.e': p => { p.sample.trueDecay = false; },
  FN095: p => { p.regime = 'sideways'; },
  FN096: p => { p.rosterIncluded = false; },
  FN099: p => { p.samples = 3; },
  FN103: p => { p.fileHash = 'xyz'; },
  FN104: p => { p.rows = 0; },
  FN106: p => { p.maxRows = 99999999; },
  FN107: p => { p.cacheDay = '2026-02-30'; },
  FN109: p => { p.from = '2026-12-02'; },
  FN111: p => { p.regime = 'moon'; },
  FN113: p => { p.intersectionCount = 200; },
  FN114: p => { p.stages[2].sampleId = 'OTHER'; },
  FN116: p => { p.systems = ['a', 'b', 'c']; },
  FN117: p => { p.format = 'exe'; },
  SYS39: p => { p.autoApply = true; },
  SYS40: p => { p.records[0].registeredAt = NOW + 1; },
  STR02: p => { p.claimedUpPct = 10; },
  STR04: p => { p.claimedTotalN = 999; },
  STR07: p => { p.claimedDuplicates = 0; },
  STR08: p => { p.features[0].time = NOW + 1; },
  STR09: p => { p.claimedDelisted = 5; },
  STR10: p => { p.thresholdChangedAfterFreeze = true; },
  STR11: p => { p.purge = 1; },
  STR13: p => { p.autoPromote = true; },
  FLOW09: p => { p.chain[2].sampleId = 'OTHER'; },
  FLOW10: p => { p.reviewEvidence.returnPct = null; },
  '80.i': p => { p.categories = p.categories.slice(0, 3); },
  '80.p': p => { p.items[0].reportOnly = true; },
  REPORT01: p => { p.claimedCoveragePct = 50; },
  REPORT02: p => { p.sources[0].synthetic = true; },
  REPORT05: p => { p.elapsedMs = 700000; },
  REPORT06: p => { p.claimedExpectancyPct = 9; },
  REPORT07: p => { p.flows[0].passedSteps = 99; },
  REPORT09: p => { p.checks = p.checks.slice(0, 3); },
  REPORT10: p => { p.cpuPct = 99; },
  REPORT12: p => { p.issues[0].rootCause = ''; },
  REPORT13: p => { p.items[0].plan = ''; },
  REPORT14: p => { p.testStats.passed = 10; },
  STATE01: p => { p.trace[1].state = 'stale'; },
  STATE02: p => { p.displayedValue = 0; },
  STATE03: p => { p.labeledRealtime = true; },
  STATE04: p => { p.displayedValue = 11; },
  STATE05: p => { p.freshClaimed = true; },
  STATE06: p => { p.httpStatus = 200; },
  STATE07: p => { p.leakedFields = ['holdings']; },
  STATE08: p => { p.afterState = 'offline'; },
  SITE05: p => { p.entryKind = 'production'; },
  OUT01: p => { p.packageRevision = 'zzz9999'; },
  OUT02: p => { p.sources[1].plan = null; },
  OUT03: p => { p.claimedUnique = 4; },
  OUT04: p => { p.batches[0].dependsOn = ['b2']; },
  OUT06: p => { p.items[1].accepted = true; },
  SYS50: p => { p.modules[0].verdict = 'unknown'; },
};
for (const id of MOD0912_IDS.filter(x => x.startsWith('RT'))) INVALID[id] = p => { p.role = 'view'; };

test('清单对齐:09=61,12=27,合计88,与C329绑定逐号一致', () => {
  assert.equal(MOD09_IDS.length, 61);
  assert.equal(MOD12_IDS.length, 27);
  assert.deepEqual(mod0912Summary(), { total: 88, mod09: 61, mod12: 27, dist: { full: 4, partial: 84 } });
  const want = C329_BINDINGS.filter(b => b.module === '09' || b.module === '12');
  assert.equal(want.length, 88);
  for (const b of want) {
    assert.ok(MOD0912_SPECS[b.id], b.id);
    assert.equal(MOD0912_SPECS[b.id].module, b.module, b.id);
    assert.ok(['full', 'partial'].includes(MOD0912_SPECS[b.id].level), b.id);
  }
  assert.deepEqual(Object.keys(VALID).sort(), [...MOD0912_IDS].sort());
  assert.deepEqual(Object.keys(INVALID).sort(), [...MOD0912_IDS].sort());
});

test('每条独立闭包,非同一函数贴编号', () => {
  const fns = new Set(MOD0912_IDS.map(id => MOD0912_SPECS[id].check));
  assert.equal(fns.size, 88);
});

for (const id of MOD0912_IDS) {
  test(`${id} 缺参missing/正例通过/反例rejected`, () => {
    const spec = MOD0912_SPECS[id];
    const empty = mod0912Check(id, {});
    assert.equal(empty.state, 'missing', `${id} 空载荷`);
    assert.equal(empty.ok, false, id);
    assert.equal(empty.acceptance, 'not-formally-accepted', id);
    assert.equal(empty.level, spec.level, id);

    const good = mod0912Check(id, structuredClone(VALID[id]));
    assert.equal(good.state, EXECUTED.has(id) ? 'executed' : 'partial',
      `${id} 正例 state=${good.state} reason=${good.reason}`);
    assert.equal(good.acceptance, 'not-formally-accepted', id);
    assert.ok(good.computed && Object.keys(good.computed).length > 0, `${id} computed`);

    const badPayload = structuredClone(VALID[id]);
    INVALID[id](badPayload);
    const bad = mod0912Check(id, badPayload);
    assert.equal(bad.state, 'rejected', `${id} 反例 state=${bad.state} reason=${bad.reason}`);

    // 编号串项
    const crossed = mod0912Check(id, { ...structuredClone(VALID[id]), itemId: 'NOPE-OTHER' });
    assert.equal(crossed.state, 'rejected', `${id} itemId串项`);
  });
}

test('串项:兄弟编号载荷互喂不得通过(研究/动作/状态/数据类别)', () => {
  const pairs = [
    ['48.c', '48.e'], ['49.b', '49.d'], ['49.d', '49.e'], ['51.a', '51.b'], ['51.c', '51.d'],
    ['FN103', 'FN117'], ['FN104', 'FN109'], ['STATE02', 'STATE03'], ['STATE04', 'STATE05'],
    ['09.o', '09.p'], ['41.c', '41.d'], ['FLOW09', 'FLOW10'],
  ];
  for (const [a, b] of pairs) {
    for (const [src, dst] of [[a, b], [b, a]]) {
      const r = mod0912Check(dst, structuredClone(VALID[src]));
      assert.ok(['rejected', 'missing'].includes(r.state),
        `${src}载荷喂${dst} 应拒绝,实际 ${r.state}`);
    }
  }
  // 路由方法串项:RT025 只有 GET/POST,DELETE 拒绝;未知角色拒绝
  assert.equal(mod0912Check('RT025', { role: 'edit', method: 'DELETE' }).state, 'rejected');
  assert.equal(mod0912Check('RT025', { role: 'nobody' }).state, 'rejected');
  assert.equal(mod0912Check('RT051', { role: 'edit', method: 'GET' }).state, 'rejected');
});

test('动作回读一致才executed,回读不一致rejected,view角色rejected', () => {
  const p = { ...structuredClone(VALID.FN104), readback: { account: 'paper-1', rows: 500 } };
  assert.equal(mod0912Check('FN104', p).state, 'executed');
  assert.equal(mod0912Check('FN104', { ...p, readback: { account: 'paper-1', rows: 1 } }).state, 'rejected');
  assert.equal(mod0912Check('FN104', { ...structuredClone(VALID.FN104), role: 'view' }).state, 'rejected');
  const noAction = structuredClone(VALID.FN104); delete noAction.action;
  assert.equal(mod0912Check('FN104', noAction).state, 'missing');
});

test('helpers注入:外部result/missing/rejected/passed被使用且形状一致', () => {
  const calls = [];
  const helpers = {
    result: (spec, state, reason, computed, checks) => {
      calls.push(state);
      return { ok: state === 'executed', state, level: spec.level, kind: spec.kind, reason, computed, checks, acceptance: 'not-formally-accepted' };
    },
    missing: (spec, fields) => helpers.result(spec, 'missing', fields.join(','), { missingFields: fields }, []),
    rejected: (spec, reason, computed, checks) => helpers.result(spec, 'rejected', reason, computed, checks),
    passed: (spec, computed, checks) => helpers.result(spec, spec.passState, 'ok', computed, checks),
  };
  const spec = MOD0912_SPECS.STR02;
  assert.equal(spec.check(spec, structuredClone(VALID.STR02), helpers).state, 'executed');
  assert.equal(spec.check(spec, {}, helpers).state, 'missing');
  assert.ok(calls.length >= 2);
  // 未知编号不贴编号假成功
  assert.equal(mod0912Check('NOPE', {}), null);
});

test('OUT03 原表缺证、缺状态、重号与缺号不得报执行通过',()=>{
  for(const change of [r=>r[0].证据或现状=' ',r=>delete r[0].核对状态,
    r=>r[1].编号=r[0].编号,r=>r.pop()]){
    const p=structuredClone(VALID.OUT03);
    change(p.originalRows);
    assert.equal(mod0912Check('OUT03',p).ok,false);
  }
});
test('OUT03 同时篡改两份投影编号却保持总量不变也应拒绝',()=>{
  const p=structuredClone(VALID.OUT03);
  p.ids[0]=p.originalRows[0].编号='FD9999';
  assert.equal(mod0912Check('OUT03',p).ok,false);
});
