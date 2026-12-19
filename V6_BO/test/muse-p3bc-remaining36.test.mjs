// 390 剩余 P3-BC36（中等28+复杂8）收口回归（2026-12-19）：
// 权威分母取仓内真源（40卡/12模块）、复杂8与 STATE 自报永不送审、
// 中等21条齐备证据可交主工程复核（封顶 partial，签收新增0）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchIntegrated } from '../public/nova/muse-integration-hub.mjs';
import {
  p3bcCheck, p3bcRemaining, assembleP3CEvidence,
  P3BC_COUNTS, P3BC_REMAINING36_IDS, P3BC_AUTHORITATIVE,
} from '../public/nova/muse-p3bc-closeout.mjs';

import {
  createAuthoritativeDenominator, createIsolatedEntryRegistry, sha256Hex,
} from '../public/nova/muse-p3bc21-authority.mjs';
const H = 'a'.repeat(64);
// P3-BC21 真源注入夹具：合成名册/入口注册表/原件仅模拟主工程注入
// 通道（268/117 为既有夹具规模，非权威数值确认，E3 仍待主工程）。
const NOW = Date.parse('2026-12-19T10:00:00Z');
const REV = 'rev-1';
const artifactContent = id => `artifact:${REV}:${id}`;
const OPT = { nowMs: NOW, today: '2026-12-19', revision: REV,
  denominators: {
    indicators: createAuthoritativeDenominator({ kind: 'indicators',
      ids: Array.from({ length: 268 }, (_, i) => `ind-${i + 1}`),
      revision: REV, sourceRef: 'main-roster/indicators', issuedAt: NOW - 60000 }),
    features: createAuthoritativeDenominator({ kind: 'features',
      ids: Array.from({ length: 117 }, (_, i) => `feat-${i + 1}`),
      revision: REV, sourceRef: 'main-roster/features', issuedAt: NOW - 60000 }),
  },
  isolatedEntries: createIsolatedEntryRegistry([{ entryRef: 'isolated-entry-1',
    environment: 'isolated', productionTouched: false, revision: REV,
    sourceRef: 'main-entry/isolated-1', criticalPath: ['open', 'pool', 'stock'] }]),
  artifactResolver: ref => { const id = String(ref).replace(/^ev-/, '');
    return { content: artifactContent(id), id, revision: REV }; } };
const via = (id, p, opt = OPT) => dispatchIntegrated(id, p, opt);
const ready = (id, p, opt) => {
  const r = via(id, p, opt);
  assert.equal(r.route, 'p3bc-overlay49', id);
  assert.equal(r.state, 'partial', `${id} ${r.reason}`);
  assert.equal(r.closeoutReady, true, `${id} ${r.reason}`);
  assert.equal(r.acceptance, 'not-formally-accepted', id);
};
const unmet = (id, p, opt) => {
  const r = via(id, p, opt);
  assert.equal(r.closeoutReady, false, `${id} 不得送审：${r.reason}`);
  assert.equal(r.computed?.unmet, true, `${id} 应标未达标：${r.reason}`);
  return r;
};

test('36 口径：中等28+复杂8，权威分母 40卡/12模块', () => {
  assert.deepEqual({ ...P3BC_COUNTS },
    { total: 49, simple: 13, medium: 28, complex: 8, remaining36: 36 });
  assert.equal(P3BC_REMAINING36_IDS.length, 36);
  assert.equal(new Set(P3BC_REMAINING36_IDS).size, 36);
  assert.equal(P3BC_AUTHORITATIVE.cards, 40);
  assert.deepEqual([...P3BC_AUTHORITATIVE.modules],
    ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12']);
  const rem = p3bcRemaining();
  assert.equal(rem.medium.length, 28);
  assert.equal(rem.complex.length, 8);
});

test('中等21条：齐备证据经 hub 可送审（STATE7 除外，见下）', () => {
  ready('ACT01', { query: '600000', generation: 1, displayedGeneration: 1, items: [{ code: '600000' }] });
  ready('ACT02', { filters: { sector: 'bank' }, beforeCount: 10, afterCount: 1, items: [{ code: '600000' }] });
  ready('ACT03', { quoteAtBefore: 1000, quoteAtAfter: 2000, receivedAt: 3000, claimedRefreshed: true });
  ready('ACT06', { from: 'market', to: 'stock', stack: ['market', 'pool', 'stock'] });
  ready('ACT07', { stack: ['market', 'pool'], restoredState: { scroll: 10 }, savedState: { scroll: 10 } });
  ready('ACT08', { selectedDay: '2026-12-18', displayedDay: '2026-12-18', generation: 1, displayedGeneration: 1 });
  ready('ACT09', { historyDay: '2026-12-18', today: '2026-12-19', isHistoricalLabel: true });
  ready('ACT10', { code: '600000', period: 'week', previousPeriod: 'day', barPeriod: 'week',
    bars: [{ day: '2026-12-11', code: '600000' }, { day: '2026-12-18', code: '600000' }] });
  ready('ACT12', { mode: 'live', previousMode: 'history', displayedMode: 'live',
    dataDay: '2026-12-18', displayedDay: '2026-12-18' });
  ready('ACT13', { sequence: ['医药', '科技', '半导体'], displayedCode: '000001',
    lastCode: '000001', staleShown: false });
  ready('UI07', { accountId: 'a', ledgerRows: [{ id: 'l1', accountId: 'a' }],
    rejectedRows: [], page: 1, pageSize: 10, total: 1 });
  ready('REPORT03', { cardsTotal: 40, cardsChecked: 40, unchecked: 0 });
  ready('REPORT04', { indicatorsTotal: 268, indicatorsChecked: 268, evidenceMissing: 0 });
  ready('REPORT11', { featuresBefore: 117, featuresAfter: 117, removed: [] });
  ready('80.i', { categories: ['selected', 'unselected-outperformer', 'excluded-good',
    'excluded-bad'].map(kind => ({ kind, count: 5 })) });
  ready('REPORT01', { modules: Array.from({ length: 12 }, (_, i) =>
    ({ name: String(i + 1).padStart(2, '0'), checked: true, issues: 0 })) });
  ready('REPORT02', { sources: [{ id: 'tencent', coveragePct: 99, staleRatePct: 1,
    conflictRatePct: 0, asOf: '2026-12-19' }] });
  ready('REPORT07', { flows: [{ name: 'market-to-review', steps: 5, passedSteps: 5, ranAt: OPT.nowMs }] });
  ready('REPORT12', { issues: [{ id: 'i1', rootCause: 'x', fix: 'y', verified: true, evidenceRef: 'ev-1' }] });
  ready('SITE05', { entryKind: 'isolated', entryRef: 'isolated-entry-1', productionTouched: false,
    steps: [{ name: 'open', passed: true }, { name: 'pool', passed: true }, { name: 'stock', passed: true }] });
  ready('OUT01', { version: 'v1', packageHash: H, testedSteps: ['install', 'smoke'],
    rollbackPlan: 'rollback to previous package', testedRevision: 'r1', packageRevision: 'r1' });
});

test('原反例：自报分母/空证据/串项不再送审', () => {
  unmet('REPORT03', { cardsTotal: 1, cardsChecked: 1, unchecked: 0 },
    { ...OPT, expectedCards: 1 }); // 自报分母缩小
  unmet('REPORT01', { modules: [{ name: 'm', checked: true, issues: 0 }] },
    { ...OPT, expectedModules: 1 });
  unmet('REPORT04', { indicatorsTotal: 1, indicatorsChecked: 1, evidenceMissing: 0 },
    { nowMs: OPT.nowMs, today: OPT.today }); // 无权威指标名册
  unmet('REPORT11', { featuresBefore: 1, featuresAfter: 1, removed: [] },
    { nowMs: OPT.nowMs, today: OPT.today });
  assert.equal(via('REPORT11', { featuresBefore: 117, featuresAfter: 117, removed: 0 }).state,
    'rejected'); // removed 非数组冒充零移除
  unmet('ACT02', { filters: {}, beforeCount: 0, afterCount: 0, items: [] });
  unmet('ACT06', { from: 'market', to: 'stock', stack: ['stock'] });
  assert.notEqual(via('ACT07', { stack: ['market'], restoredState: {}, savedState: {} }).closeoutReady, true); // 空状态不送审（基础层拒绝）
  unmet('ACT09', { historyDay: '2026-12-18', today: '2099-01-01', isHistoricalLabel: true });
  unmet('ACT10', { code: '600000', period: 'day', barPeriod: 'day', bars: [{ day: '2026-12-18' }] });
  unmet('ACT12', { mode: 'live', displayedMode: 'live', dataDay: '2026-12-18', displayedDay: '2026-12-18' });
  assert.equal(via('ACT13', { sequence: ['医药', '医药', '医药'], displayedCode: '000001',
    lastCode: '000001', staleShown: false }).state, 'rejected');
  unmet('UI07', { accountId: 'a', ledgerRows: [], rejectedRows: [], page: 1, pageSize: 10, total: 5 });
  unmet('SITE05', { entryKind: 'isolated', productionTouched: false,
    steps: [{ name: 'a', passed: true }, { name: 'b', passed: true }, { name: 'c', passed: true }] });
  unmet('REPORT12', { issues: [{ id: 'i', rootCause: 'x', fix: 'y', verified: false }] });
  assert.equal(via('REPORT02', { sources: [
    { id: 's', coveragePct: 99, staleRatePct: 0, conflictRatePct: 0, asOf: '2026-12-19' },
    { id: 's', coveragePct: 99, staleRatePct: 0, conflictRatePct: 0, asOf: '2026-12-19' }] }).state,
    'rejected'); // 重名源冒充多源
});

test('STATE7 + 复杂8：自报证据永不送审，如实标外部/注入未验', () => {
  const trace = st => [{ stage: 'quote', state: st }, { stage: 'signal', state: st }];
  unmet('STATE01', { injectedState: 'normal', trace: trace('normal') });
  unmet('STATE02', { injectedState: 'missing', displayedValue: null,
    trace: [{ stage: 'quote', state: 'missing' }, { stage: 'signal', state: 'isolated' }] });
  unmet('STATE03', { injectedState: 'stale', ageMs: 20000, ttlMs: 15000,
    labeledRealtime: false, trace: trace('stale') });
  unmet('STATE04', { injectedState: 'conflict', sourceValues: [10, 12], displayedValue: null,
    trace: [{ stage: 'quote', state: 'conflict' }, { stage: 'signal', state: 'isolated' }] });
  unmet('STATE05', { injectedState: 'offline', retryBackoffMs: 5000, queuePreserved: true,
    freshClaimed: false, trace: [{ stage: 'quote', state: 'offline' }, { stage: 'signal', state: 'stale' }] });
  unmet('STATE06', { injectedState: 'interface-error', httpStatus: 503, fallbackLabeled: true,
    trace: [{ stage: 'quote', state: 'interface-error' }, { stage: 'signal', state: 'isolated' }] });
  unmet('STATE08', { injectedState: 'recovery', beforeState: 'offline', afterState: 'normal',
    failureAt: OPT.nowMs, recoveryAt: OPT.nowMs + 60000, backlogBefore: 10, backlogAfter: 0,
    trace: [{ stage: 'quote', state: 'offline' }, { stage: 'signal', state: 'normal' }] });
  unmet('ACT11', { orientation: 'landscape', width: 800, height: 400, closeVisible: true });
  unmet('ACT17', { inputType: 'date', value: '2026-12-18', displayedDay: '2026-12-18' });
  unmet('UI05', { marketDay: '2026-12-18', poolDay: '2026-12-18', stockCode: '600000',
    klineCode: '600000', klineDay: '2026-12-18' });
  unmet('REPORT08', { desktopChecked: true, mobileChecked: true, realDevice: true });
  unmet('80.p', { items: [{ id: 'x', runLogHash: H, reportOnly: false }] });
  unmet('REPORT06', { strategies: [{ id: 's', samples: 100, hitRatePct: 60, expectancyPct: 1 }] });
  unmet('REPORT10', { uptimeMs: 999999999, cpuPct: 1, memMb: 1, p95Ms: 1,
    budgets: { maxCpuPct: 50, maxMemMb: 9999, maxP95Ms: 9999, minUptimeMs: 1 } });
  unmet('OUT06', { items: [{ id: 'i', codeDone: true, merged: true, ran: true,
    accepted: true, authorityRef: 'x' }] });
});

test('assembleP3CEvidence：全名册逐项复核，缺口如实列 notReady', () => {
  const a = assembleP3CEvidence({ revision: 'r1', options: OPT, items: [] });
  assert.equal(a.readyForMainReview, false);
  assert.equal(a.missing.length, 21);
  assert.equal(p3bcCheck('REPORT03', { cardsTotal: 40, cardsChecked: 40, unchecked: 0 },
    OPT).closeoutReady, true);
});
