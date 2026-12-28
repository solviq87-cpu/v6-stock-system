// P3-BC36 证据/验收接线回归（2026-12-19）：36 条规格覆盖、中等21
// 证据齐备可交复核（子集）、自报来源/串证/串版/过期不送审、
// STATE7+复杂8 外部阻断不因来源标注解除、原反例复跑清单、永不自签。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  P3BC36_EVIDENCE_SPEC, P3BC36_REVIEW_CANDIDATE_IDS,
  P3BC36_EXTERNAL_BLOCKED_IDS, P3BC36_COUNTEREXAMPLES,
  validateP3bc36Evidence, assembleP3bc36Evidence,
  verifyP3bc36CounterexampleReplay, p3bc36Summary,
  P3BC21_A18_IDS, P3BC21_B3_IDS, evaluateP3bc21Evidence,
} from '../public/nova/muse-p3bc36-evidence.mjs';
import { P3BC_REMAINING36_IDS } from '../public/nova/muse-p3bc-closeout.mjs';

import {
  createAuthoritativeDenominator, createIsolatedEntryRegistry, sha256Hex,
} from '../public/nova/muse-p3bc21-authority.mjs';
const H = n => String(n).padStart(64, '0');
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
// 中等21 齐备 payload（同 p3bc-remaining36 正例口径）。
const PAYLOADS = {
  ACT01: { query: '600000', generation: 1, displayedGeneration: 1, items: [{ code: '600000' }] },
  ACT02: { filters: { sector: 'bank' }, beforeCount: 10, afterCount: 1, items: [{ code: '600000' }] },
  ACT03: { quoteAtBefore: 1000, quoteAtAfter: 2000, receivedAt: 3000, claimedRefreshed: true },
  ACT06: { from: 'market', to: 'stock', stack: ['market', 'pool', 'stock'] },
  ACT07: { stack: ['market', 'pool'], restoredState: { scroll: 10 }, savedState: { scroll: 10 } },
  ACT08: { selectedDay: '2026-12-18', displayedDay: '2026-12-18', generation: 1, displayedGeneration: 1 },
  ACT09: { historyDay: '2026-12-18', today: '2026-12-19', isHistoricalLabel: true },
  ACT10: { code: '600000', period: 'week', previousPeriod: 'day', barPeriod: 'week',
    bars: [{ day: '2026-12-11', code: '600000' }, { day: '2026-12-18', code: '600000' }] },
  ACT12: { mode: 'live', previousMode: 'history', displayedMode: 'live',
    dataDay: '2026-12-18', displayedDay: '2026-12-18' },
  ACT13: { sequence: ['医药', '科技', '半导体'], displayedCode: '000001',
    lastCode: '000001', staleShown: false },
  UI07: { accountId: 'a', ledgerRows: [{ id: 'l1', accountId: 'a' }],
    rejectedRows: [], page: 1, pageSize: 10, total: 1 },
  REPORT03: { cardsTotal: 40, cardsChecked: 40, unchecked: 0 },
  REPORT04: { indicatorsTotal: 268, indicatorsChecked: 268, evidenceMissing: 0 },
  REPORT11: { featuresBefore: 117, featuresAfter: 117, removed: [] },
  '80.i': { categories: ['selected', 'unselected-outperformer', 'excluded-good',
    'excluded-bad'].map(kind => ({ kind, count: 5 })) },
  REPORT01: { modules: Array.from({ length: 12 }, (_, i) =>
    ({ name: String(i + 1).padStart(2, '0'), checked: true, issues: 0 })) },
  REPORT02: { sources: [{ id: 'tencent', coveragePct: 99, staleRatePct: 1,
    conflictRatePct: 0, asOf: '2026-12-19' }] },
  REPORT07: { flows: [{ name: 'market-to-review', steps: 5, passedSteps: 5, ranAt: OPT.nowMs }] },
  REPORT12: { issues: [{ id: 'i1', rootCause: 'x', fix: 'y', verified: true, evidenceRef: 'ev-1' }] },
  SITE05: { entryKind: 'isolated', entryRef: 'isolated-entry-1', productionTouched: false,
    steps: [{ name: 'open', passed: true }, { name: 'pool', passed: true }, { name: 'stock', passed: true }] },
  OUT01: { version: 'v1', packageHash: 'a'.repeat(64), testedSteps: ['install', 'smoke'],
    rollbackPlan: 'rollback to previous package', testedRevision: 'r1', packageRevision: 'r1' },
};
const item = (id, i, over = {}) => ({ id, revision: REV,
  provenance: P3BC36_EVIDENCE_SPEC[id].provenance[0],
  capturedAt: OPT.nowMs - 60000, evidenceRef: `ev-${id}`,
  evidenceHash: sha256Hex(artifactContent(id)),
  payload: PAYLOADS[id], ...over });
const medium21 = () => P3BC36_REVIEW_CANDIDATE_IDS.map((id, i) => item(id, i));

test('规格覆盖 36：中等21 可复核 + STATE7/复杂8 外部阻断 15', () => {
  assert.deepEqual(Object.keys(P3BC36_EVIDENCE_SPEC).sort(),
    [...P3BC_REMAINING36_IDS].sort());
  assert.equal(P3BC36_REVIEW_CANDIDATE_IDS.length, 21);
  assert.equal(P3BC36_EXTERNAL_BLOCKED_IDS.length, 15);
  assert.deepEqual(Object.keys(PAYLOADS).sort(),
    [...P3BC36_REVIEW_CANDIDATE_IDS].sort());
  for (const id of P3BC36_EXTERNAL_BLOCKED_IDS)
    assert.ok(P3BC36_EVIDENCE_SPEC[id].externalBlocker, id);
  // 特殊来源收紧：权威名册/隔离入口/包产物/故障注入/真机
  assert.deepEqual([...P3BC36_EVIDENCE_SPEC.REPORT04.provenance], ['authoritative-roster']);
  assert.deepEqual([...P3BC36_EVIDENCE_SPEC.SITE05.provenance], ['isolated-entry']);
  assert.deepEqual([...P3BC36_EVIDENCE_SPEC.STATE01.provenance], ['fault-injection']);
  assert.deepEqual([...P3BC36_EVIDENCE_SPEC.REPORT08.provenance], ['real-device']);
});

test('中等21 证据齐备：子集可交复核，全36 不就绪、永不自签', () => {
  const b = assembleP3bc36Evidence({ items: medium21(), revision: REV, options: OPT });
  assert.equal(b.mediumSubsetReady, true, b.reason);
  assert.equal(b.readyForMainReview, false); // 外部阻断未解除
  assert.equal(b.signoffAllowed, false);
  assert.equal(b.formalSignoffDelta, 0);
  assert.equal(b.counts.readyForReview, 21);
  assert.equal(b.counts.externalBlocked, 15);
  assert.equal(b.missing.length, 15);
  assert.ok(b.blockedExternal.every(x => !x.submitted));
  // 指纹确定性：同内容同指纹、改 payload 变指纹
  const again = assembleP3bc36Evidence({ items: medium21(), revision: REV, options: OPT });
  assert.equal(again.bundleFingerprint, b.bundleFingerprint);
  const changed = medium21();
  changed[0] = { ...changed[0], payload: { ...changed[0].payload, generation: 2, displayedGeneration: 2 } };
  assert.notEqual(assembleP3bc36Evidence(
    { items: changed, revision: REV, options: OPT }).bundleFingerprint,
    b.bundleFingerprint);
  assert.equal(p3bc36Summary(b).mediumSubsetReady, true);
});

test('自报/fixture 来源、串版、未来/过期、缺引用：不送审', () => {
  const base = { revision: REV, nowMs: OPT.nowMs };
  assert.ok(validateP3bc36Evidence(item('ACT01', 0, { provenance: 'self-reported' }), base)
    .some(x => x.includes('永不构成证明')));
  assert.ok(validateP3bc36Evidence(item('REPORT04', 0, { provenance: 'real-return' }), base)
    .some(x => x.includes('不满足本条规格')));
  assert.ok(validateP3bc36Evidence(item('ACT01', 0, { revision: 'old' }), base)
    .some(x => x.includes('串版')));
  assert.ok(validateP3bc36Evidence(item('ACT01', 0, { capturedAt: OPT.nowMs + 3600000 }), base)
    .some(x => x.includes('未来')));
  assert.ok(validateP3bc36Evidence(item('ACT01', 0, { capturedAt: OPT.nowMs - 86400000 }),
    { ...base, maxAgeMs: 3600000 }).some(x => x.includes('过期')));
  assert.ok(validateP3bc36Evidence(item('ACT01', 0, { evidenceHash: 'x' }), base)
    .some(x => x.includes('64 位')));
  assert.ok(validateP3bc36Evidence({ id: 'NOPE' }, base).length);
  assert.ok(validateP3bc36Evidence({ id: '__proto__' }, base).length);
  // 自报 status 无 payload 不算通过
  const items = medium21();
  items[0] = { ...items[0], payload: undefined, status: 'passed' };
  const b = assembleP3bc36Evidence({ items, revision: REV, options: OPT });
  assert.equal(b.mediumSubsetReady, false);
  assert.ok(b.notReady.includes('ACT01'));
});

test('串证/重复/未知/缺 revision：fail-closed', () => {
  const dupHash = medium21();
  dupHash[1] = { ...dupHash[1], evidenceHash: dupHash[0].evidenceHash };
  let b = assembleP3bc36Evidence({ items: dupHash, revision: REV, options: OPT });
  assert.equal(b.mediumSubsetReady, false);
  assert.ok(b.hashReuse.length);
  const dupId = [...medium21(), item('ACT01', 99)];
  b = assembleP3bc36Evidence({ items: dupId, revision: REV, options: OPT });
  assert.equal(b.mediumSubsetReady, false);
  assert.deepEqual(b.duplicates, ['ACT01']);
  b = assembleP3bc36Evidence({ items: [{ id: 'XXX' }], revision: REV, options: OPT });
  assert.deepEqual(b.unknown, ['XXX']);
  b = assembleP3bc36Evidence({ items: medium21(), options: OPT });
  assert.equal(b.mediumSubsetReady, false);
  assert.ok(b.reason.includes('revision'));
});

test('STATE7+复杂8：来源标注合格也只登记，阻断不解除', () => {
  const trace = st => [{ stage: 'quote', state: st }, { stage: 'signal', state: st }];
  const extra = [
    { id: 'STATE01', payload: { injectedState: 'normal', trace: trace('normal') } },
    { id: 'REPORT08', payload: { desktopChecked: true, mobileChecked: true, realDevice: true } },
    { id: 'OUT06', payload: { items: [{ id: 'i', codeDone: true, merged: true,
      ran: true, accepted: true, authorityRef: 'auth-1' }] } },
  ].map((x, i) => ({ ...x, revision: REV,
    provenance: P3BC36_EVIDENCE_SPEC[x.id].provenance[0],
    capturedAt: OPT.nowMs - 60000, evidenceRef: `ev-${x.id}`,
    evidenceHash: sha256Hex(artifactContent(x.id)) }));
  const b = assembleP3bc36Evidence(
    { items: [...medium21(), ...extra], revision: REV, options: OPT });
  assert.equal(b.readyForMainReview, false);
  assert.equal(b.signoffAllowed, false);
  for (const id of ['STATE01', 'REPORT08', 'OUT06']) {
    const blk = b.blockedExternal.find(x => x.id === id);
    assert.equal(blk.submitted, true, id);
    assert.equal(blk.provenanceRecorded, true, id); // 登记来源
    assert.ok(blk.blocker, id); // 阻断仍在
    assert.ok(!b.readyIds.includes(id), id);
  }
});

test('原反例复跑：全覆盖同 revision 才 complete，缺/败/串版不通过', () => {
  const ids = Object.keys(P3BC36_COUNTEREXAMPLES);
  assert.ok(ids.length >= 25);
  const all = ids.map(id => ({ id, passed: true, revision: REV }));
  let r = verifyP3bc36CounterexampleReplay({ results: all, revision: REV });
  assert.equal(r.replayComplete, true, r.reason);
  assert.equal(r.signoffAllowed, false);
  r = verifyP3bc36CounterexampleReplay({ results: all.slice(1), revision: REV });
  assert.equal(r.replayComplete, false);
  assert.equal(r.missing.length, 1);
  const stale = all.map(x => ({ ...x }));
  stale[0] = { ...stale[0], revision: 'old' };
  r = verifyP3bc36CounterexampleReplay({ results: stale, revision: REV });
  assert.equal(r.replayComplete, false);
  assert.ok(r.failed.length);
  r = verifyP3bc36CounterexampleReplay({ results: all });
  assert.equal(r.replayComplete, false);
});

test('326波01 A18+B3逐编号：空证据21 missing，齐备只到候选不转完整', () => {
  assert.equal(P3BC21_A18_IDS.length, 18);
  assert.deepEqual([...P3BC21_B3_IDS], ['REPORT04', 'REPORT11', 'SITE05']);
  const empty = evaluateP3bc21Evidence({ items: [], revision: REV, options: OPT });
  assert.equal(empty.rows.length, 21);
  assert.equal(empty.counts.missing, 21);
  assert.equal(empty.counts.candidate, 0);
  assert.equal(empty.counts.complete, 0);
  assert.equal(empty.counts.remaining21, 21);
  assert.ok(empty.rows.every(r => r.state === 'missing' && !r.complete
    && r.countsAsReal === false));
  // 合成归档齐备（模拟宿主注入通道）：21 只到候选，complete 恒 0
  const full = evaluateP3bc21Evidence(
    { items: medium21(), revision: REV, options: OPT });
  assert.equal(full.counts.candidate, 21, full.reason);
  assert.equal(full.counts.a18Candidate, 18);
  assert.equal(full.counts.b3Candidate, 3);
  assert.equal(full.counts.complete, 0);
  assert.equal(full.candidateOnly, true);
  assert.equal(full.signoffAllowed, false);
  assert.ok(full.rows.every(r => r.verdict === 'candidate' && !r.complete));
  // 组装包内嵌同判定（hub/producer 现有 bundle 通道自动携带）
  const b = assembleP3bc36Evidence({ items: medium21(), revision: REV, options: OPT });
  assert.equal(b.p3bc21.counts.candidate, 21);
  assert.equal(b.completeCount, 0);
  assert.ok(b.checks.every(c => c.complete === false
    && c.countsAsReal === false));
});

test('326波01 缺权威分母/注册表/原件：B3如实missing不填零', () => {
  const noAuth = { nowMs: OPT.nowMs, today: OPT.today, revision: REV,
    artifactResolver: OPT.artifactResolver };
  const r = evaluateP3bc21Evidence(
    { items: medium21(), revision: REV, options: noAuth });
  assert.equal(r.counts.a18Candidate, 18, r.reason);
  assert.equal(r.counts.b3Candidate, 0);
  assert.equal(r.counts.b3Missing, 3);
  for (const id of P3BC21_B3_IDS) {
    const row = r.rows.find(x => x.id === id);
    assert.equal(row.state, 'missing', `${id} ${row.reason}`);
    assert.equal(row.authorityMissing, true, id);
    assert.equal(row.candidate, false, id);
  }
  assert.equal(r.mediumSubsetReady, false);
  // 缺 artifactResolver：原件不可取回，21 全 missing 不候选
  const noResolver = evaluateP3bc21Evidence({ items: medium21(),
    revision: REV, options: { ...OPT, artifactResolver: undefined } });
  assert.equal(noResolver.counts.candidate, 0);
  assert.equal(noResolver.counts.missing, 21);
  // fixture 来源/串证污染：不计候选
  const fx = medium21();
  fx[0] = { ...fx[0], provenance: 'fixture' };
  const rFx = evaluateP3bc21Evidence({ items: fx, revision: REV, options: OPT });
  assert.equal(rFx.rows.find(x => x.id === fx[0].id).candidate, false);
  assert.equal(rFx.counts.candidate, 20);
  const dup = medium21();
  dup[1] = { ...dup[1], evidenceHash: dup[0].evidenceHash };
  const rDup = evaluateP3bc21Evidence({ items: dup, revision: REV, options: OPT });
  assert.equal(rDup.rows.find(x => x.id === dup[1].id).candidate, false);
  assert.equal(rDup.mediumSubsetReady, false);
});
