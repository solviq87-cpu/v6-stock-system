// P3-BC21 证据生产者回归（2026-12-19）：overlay 只有判定缺供数
// 的根因修复。本地计算 2 条（REPORT01/03）空载荷可判定但诚实
// unmet；其余 19 条须本地归档原始记录供数，计数一律派生、
// 原件哈希绑定、自报/fixture 不送审。归档夹具为合成记录模拟
// 宿主注入真实回包/复跑/名册通道，非真实证据确认；齐备也只
// 可交主工程复核，永不自签、正式签收新增 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  P3BC21_PRODUCER_IDS, P3BC21_LOCAL_COMPUTED_IDS,
  P3BC21_ARCHIVE_REQUIRED_IDS, produceP3bc21Item,
  produceP3bc21Evidence, p3bc21ProducerStatus,
} from '../public/nova/muse-p3bc21-producer.mjs';
import { P3BC36_EVIDENCE_SPEC } from '../public/nova/muse-p3bc36-evidence.mjs';
import {
  createAuthoritativeDenominator, createIsolatedEntryRegistry,
  verifyEvidenceArtifact,
} from '../public/nova/muse-p3bc21-authority.mjs';
import {
  dispatchIntegrated, summarizeP3bcEvidenceCentral,
  P3BC21_PRODUCER_WIRING,
} from '../public/nova/muse-integration-hub.mjs';

const NOW = Date.parse('2026-12-19T10:00:00Z');
const REV = 'rev-1';
const OPT = { nowMs: NOW, today: '2026-12-19', revision: REV,
  denominators: {
    indicators: createAuthoritativeDenominator({ kind: 'indicators',
      ids: Array.from({ length: 268 }, (_, i) => `ind-${i + 1}`),
      revision: REV, sourceRef: 'main-roster/indicators', issuedAt: NOW - 60000 }),
    features: createAuthoritativeDenominator({ kind: 'features',
      ids: Array.from({ length: 117 }, (_, i) => `feat-${i + 1}`),
      revision: REV, sourceRef: 'main-roster/features', issuedAt: NOW - 60000 }),
  },
  isolatedEntries: createIsolatedEntryRegistry([{ entryRef: 'iso-1',
    environment: 'isolated', productionTouched: false, revision: REV,
    sourceRef: 'main-entry/iso-1', criticalPath: ['open', 'pool', 'stock'] }]) };

// 合成归档原始记录（模拟宿主真实回包/复跑归档；计数字段故意
// 写错值验证生产者派生不采信自报计数）。
const DATA = {
  ACT01: { query: '600000', generation: 1, displayedGeneration: 1,
    items: [{ code: '600000' }] },
  ACT02: { filters: { sector: 'bank' }, beforeCount: 999, afterCount: 999,
    itemsBefore: Array.from({ length: 10 }, (_, i) =>
      ({ code: `60000${i}` })),
    itemsAfter: [{ code: '600000' }] },
  ACT03: { quoteAtBefore: NOW - 2000, quoteAtAfter: NOW - 1000,
    receivedAt: NOW - 500, claimedRefreshed: false },
  ACT06: { stack: ['market', 'pool', 'stock'] },
  ACT07: { stack: ['market', 'pool'], savedState: { scroll: 10 },
    restoredState: { scroll: 10 } },
  ACT08: { selectedDay: '2026-12-18', displayedDay: '2026-12-18',
    generation: 1, displayedGeneration: 1 },
  ACT09: { historyDay: '2026-12-18' },
  ACT10: { code: '600000', period: 'week', previousPeriod: 'day',
    bars: [{ day: '2026-12-11', code: '600000' },
      { day: '2026-12-18', code: '600000' }] },
  ACT12: { mode: 'live', previousMode: 'history', displayedMode: 'live',
    dataDay: '2026-12-18', displayedDay: '2026-12-18' },
  ACT13: { sequence: [{ name: '医药', code: '000001', displayedCode: '000001' },
    { name: '科技', code: '000002', displayedCode: '000002' },
    { name: '半导体', code: '000003', displayedCode: '000003' }] },
  UI07: { accountId: 'a', page: 1, pageSize: 10, total: 999,
    allLedgerRows: Array.from({ length: 12 }, (_, i) =>
      ({ id: `l${i + 1}`, accountId: 'a' })),
    allRejectedRows: [] },
  REPORT01: { modules: Array.from({ length: 12 }, (_, i) =>
    ({ name: String(i + 1).padStart(2, '0'), checked: true, issues: 0 })) },
  REPORT02: { sources: [{ id: 'tencent', covered: 99, universe: 100,
    stale: 1, conflict: 0, coveragePct: 1, asOf: '2026-12-19' }] },
  REPORT03: { perCard: Array.from({ length: 40 }, (_, i) =>
    ({ cardId: `C${String(i + 1).padStart(2, '0')}`, checked: true })) },
  REPORT04: { indicatorsTotal: 1,
    indicators: Array.from({ length: 268 }, (_, i) =>
      ({ id: `ind-${i + 1}`, checked: true, evidenceRef: `ev-ind-${i + 1}` })) },
  REPORT07: { flows: [{ name: 'market-to-review', ranAt: NOW - 1000,
    steps: Array.from({ length: 5 }, () => ({ passed: true })) }] },
  REPORT11: { featuresBefore: 1,
    featuresBeforeList: Array.from({ length: 117 }, (_, i) => `feat-${i + 1}`),
    featuresAfterList: Array.from({ length: 117 }, (_, i) => `feat-${i + 1}`) },
  REPORT12: { issues: [{ id: 'i1', rootCause: 'x', fix: 'y',
    verified: true, evidenceRef: 'ev-1' }] },
  '80.i': { samples: ['selected', 'unselected-outperformer',
    'excluded-good', 'excluded-bad']
    .flatMap(kind => Array.from({ length: 5 }, () => ({ kind }))) },
  SITE05: { entryRef: 'iso-1', productionTouched: false,
    steps: [{ name: 'open', passed: true }, { name: 'pool', passed: true },
      { name: 'stock', passed: true }] },
  OUT01: { version: 'v1', packageContent: `pkg:${REV}`,
    testedSteps: ['install', 'smoke'],
    rollbackPlan: 'rollback to previous package',
    testedRevision: REV, packageRevision: REV },
};
const archive = () => P3BC21_PRODUCER_IDS.map(id => ({ id, revision: REV,
  provenance: P3BC36_EVIDENCE_SPEC[id].provenance[0],
  capturedAt: NOW - 60000, sourceRef: `archive/${id}`, data: DATA[id] }));

test('范围：21=本地计算2+归档必需19，hub 接线登记', () => {
  assert.equal(P3BC21_PRODUCER_IDS.length, 21);
  assert.deepEqual([...P3BC21_LOCAL_COMPUTED_IDS], ['REPORT01', 'REPORT03']);
  assert.equal(P3BC21_ARCHIVE_REQUIRED_IDS.length, 19);
  assert.deepEqual(Object.keys(DATA).sort(), [...P3BC21_PRODUCER_IDS].sort());
  assert.equal(P3BC21_PRODUCER_WIRING.total21, 21);
  assert.equal(P3BC21_PRODUCER_WIRING.signoffDelta, 0);
});

test('无归档：本地计算2可判定诚实unmet，19缺归档missing不造数', () => {
  const r = produceP3bc21Evidence({ revision: REV, options: OPT });
  assert.deepEqual(r.counts, { total21: 21, produced: 2, localComputed: 2,
    fromArchive: 0, readyForReview: 0, notReady: 2, missing: 19, invalid: 0 });
  assert.deepEqual(r.judgableIds, ['REPORT01', 'REPORT03']);
  assert.equal(r.mediumSubsetReady, false);
  assert.equal(r.signoffAllowed, false);
  assert.equal(r.formalSignoffDelta, 0);
  // 本地结果不冒充通过：REPORT01 pending 问题、REPORT03 无证据6卡
  const checks = Object.fromEntries(r.bundle.checks.map(c => [c.id, c]));
  assert.equal(checks.REPORT01.ready, false);
  assert.match(checks.REPORT01.reason, /未达标/);
  assert.equal(checks.REPORT03.ready, false);
  assert.match(checks.REPORT03.reason, /34\/40/);
  const item03 = r.items.find(x => x.id === 'REPORT03');
  assert.deepEqual(item03.payload,
    { cardsTotal: 40, cardsChecked: 34, unchecked: 6 });
  // 原件闭环：resolver 取回本地计算原件重算哈希通过
  assert.deepEqual(verifyEvidenceArtifact(item03,
    { revision: REV, artifactResolver: r.artifactResolver }), []);
  assert.equal(p3bc21ProducerStatus(r).counts.missing, 19);
});

test('归档齐备+权威注入：21供数可判定全ready候选，计数派生不采信自报', () => {
  const r = produceP3bc21Evidence({ archive: archive(), revision: REV,
    options: OPT });
  assert.deepEqual(r.counts, { total21: 21, produced: 21, localComputed: 0,
    fromArchive: 21, readyForReview: 21, notReady: 0, missing: 0, invalid: 0 },
    r.reason);
  assert.equal(r.mediumSubsetReady, true);
  assert.equal(r.readyForMainReview, false);
  assert.equal(r.signoffAllowed, false);
  const byId = Object.fromEntries(r.items.map(x => [x.id, x]));
  // 自报计数 999/1 被原始行/清单派生覆盖
  assert.equal(byId.ACT02.payload.beforeCount, 10);
  assert.equal(byId.ACT02.payload.afterCount, 1);
  assert.equal(byId.UI07.payload.total, 12);
  assert.equal(byId.UI07.payload.ledgerRows.length, 10);
  assert.equal(byId.REPORT02.payload.sources[0].coveragePct, 99);
  assert.equal(byId.REPORT04.payload.indicatorsTotal, 268);
  assert.equal(byId.REPORT11.payload.featuresBefore, 117);
  assert.deepEqual(byId.REPORT11.payload.removed, []);
  assert.equal(byId.ACT03.payload.claimedRefreshed, true);
  assert.equal(byId.ACT13.payload.lastCode, '000003');
  assert.equal(byId.ACT13.payload.staleShown, false);
  assert.match(byId.OUT01.payload.packageHash, /^[a-f0-9]{64}$/);
  // 每项原件经 resolver 重算绑定通过；篡改原件即暴露
  for (const item of r.items)
    assert.deepEqual(verifyEvidenceArtifact(item,
      { revision: REV, artifactResolver: r.artifactResolver }), [], item.id);
  assert.ok(verifyEvidenceArtifact(byId.ACT01, { revision: REV,
    artifactResolver: () => ({ content: 'forged', id: 'ACT01',
      revision: REV }) }).some(x => x.includes('SHA-256')));
});

test('归档缺权威注入：供数可判定但REPORT04/11/SITE05不ready', () => {
  const r = produceP3bc21Evidence({ archive: archive(), revision: REV,
    options: { nowMs: NOW, today: OPT.today } });
  assert.equal(r.counts.produced, 21);
  assert.equal(r.counts.readyForReview, 18);
  assert.deepEqual(r.notReadyIds.sort(), ['REPORT04', 'REPORT11', 'SITE05']);
  assert.equal(r.mediumSubsetReady, false);
});

test('防冒充：自报/fixture、只有结论、缺原始行、串版、重复归档全拦', () => {
  const base = { revision: REV, nowMs: NOW, today: OPT.today };
  const rec = (id, over = {}) => ({ id, revision: REV,
    provenance: P3BC36_EVIDENCE_SPEC[id].provenance[0],
    capturedAt: NOW - 60000, data: DATA[id], ...over });
  assert.equal(produceP3bc21Item('ACT01',
    { ...base, archiveRecord: rec('ACT01', { provenance: 'fixture' }) })
    .state, 'invalid');
  assert.equal(produceP3bc21Item('ACT01',
    { ...base, archiveRecord: rec('ACT01', { provenance: 'self-reported' }) })
    .state, 'invalid');
  // 只有 status 结论、无 data 原始记录不供数
  const noData = produceP3bc21Item('ACT01',
    { ...base, archiveRecord: { id: 'ACT01', status: 'passed' } });
  assert.equal(noData.state, 'invalid');
  assert.match(noData.issues.join('；'), /原始记录/);
  // ACT02 只有自报计数、无行不供数
  assert.equal(produceP3bc21Item('ACT02', { ...base,
    archiveRecord: rec('ACT02', { data: { filters: { a: 1 },
      beforeCount: 10, afterCount: 1, items: [{ code: '600000' }] } }) })
    .state, 'invalid');
  // SITE05 productionTouched 不代填
  assert.equal(produceP3bc21Item('SITE05', { ...base,
    archiveRecord: rec('SITE05', { data: { entryRef: 'iso-1',
      steps: DATA.SITE05.steps } }) }).state, 'invalid');
  // 串版 / 串项 / 未来时点
  assert.equal(produceP3bc21Item('ACT01',
    { ...base, archiveRecord: rec('ACT01', { revision: 'rev-0' }) })
    .state, 'invalid');
  assert.equal(produceP3bc21Item('ACT01',
    { ...base, archiveRecord: rec('ACT02') }).state, 'invalid');
  assert.equal(produceP3bc21Item('ACT01',
    { ...base, archiveRecord: rec('ACT01', { capturedAt: NOW + 3600000 }) })
    .state, 'invalid');
  // 重复/未知归档记录登记问题，不静默吞
  const dup = produceP3bc21Evidence({ revision: REV, options: OPT,
    archive: [...archive(), rec('ACT01'), { id: 'NOPE' }] });
  assert.equal(dup.archiveIssues.length, 2);
  // 缺 revision 不组装送审
  const noRev = produceP3bc21Evidence({ archive: archive(), options: OPT });
  assert.equal(noRev.bundle, null);
  assert.equal(noRev.counts.readyForReview, 0);
});

test('hub/candidate：空载荷本地计算判定、归档注入供数、无归档missing', () => {
  const local = dispatchIntegrated('REPORT03', {}, OPT);
  assert.equal(local.route, 'p3bc-overlay49');
  assert.equal(local.state, 'partial');
  assert.equal(local.closeoutReady, false);
  assert.equal(local.producerEvidence.source, 'local-computed');
  assert.equal(local.producerEvidence.countsAsReal, false);
  // 无归档的归档必需项仍 missing，不造数
  const bare = dispatchIntegrated('ACT01', {}, OPT);
  assert.equal(bare.state, 'missing');
  assert.equal(bare.producerEvidence, undefined);
  // 归档注入后空载荷变可判定
  const fed = dispatchIntegrated('ACT01', {},
    { ...OPT, p3bc21Archive: archive() });
  assert.equal(fed.state, 'partial');
  assert.equal(fed.closeoutReady, true, fed.reason);
  assert.equal(fed.producerEvidence.source, 'local-archive');
  assert.equal(fed.producerEvidence.countsAsReal, false);
  // 注入归档但缺该项记录：missing 明示
  const miss = dispatchIntegrated('ACT01', {},
    { ...OPT, p3bc21Archive: archive().filter(x => x.id !== 'ACT01') });
  assert.equal(miss.state, 'missing');
  assert.equal(miss.producerEvidence.state, 'missing');
  // 非空载荷不被生产者覆盖
  const manual = dispatchIntegrated('REPORT03',
    { cardsTotal: 40, cardsChecked: 40, unchecked: 0 }, OPT);
  assert.equal(manual.closeoutReady, true);
  assert.equal(manual.producerEvidence, undefined);
  // candidate 展示生产者描述符
  const html = readFileSync(new URL(
    '../public/nova/muse-candidate.html', import.meta.url), 'utf8');
  assert.match(html, /integrated\.producerEvidence/);
  assert.match(html, /P3-BC21 证据生产者/);
});

test('中央汇总：archive 先生产再组装，21 ready、外部阻断不解除', () => {
  const r = summarizeP3bcEvidenceCentral(
    { archive: archive(), revision: REV, options: OPT });
  assert.equal(r.producer21.counts.produced, 21);
  assert.equal(r.producer21.counts.readyForReview, 21);
  assert.equal(r.mediumSubsetReady, true, r.reason);
  assert.equal(r.counts.readyMedium21, 21);
  assert.equal(r.reviewSubsetReady, false); // 全49 仍缺简单13/阻断15
  assert.equal(r.readyForMainReview, false);
  assert.equal(r.signoffAllowed, false);
  assert.equal(r.formalSignoffDelta, 0);
});
