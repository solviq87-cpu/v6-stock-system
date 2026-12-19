// P3-B28+P3-C21 收口 overlay 回归：最新代码探针原反例复跑。
// 离线 partial/unmet 不计完成，签收新增 0，永不自签。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  P3B_IDS, P3C_IDS, P3BC_CLASSIFICATION, p3bcCheck, assembleP3CEvidence,
} from '../public/nova/muse-p3bc-closeout.mjs';

const H = 'a'.repeat(64);
const OPT = { nowMs: Date.parse('2026-12-19T10:00:00Z'), today: '2026-12-19' };
const unmet = (id, p, opt = OPT) => {
  const r = p3bcCheck(id, p, opt);
  assert.equal(r.state, 'partial', `${id} ${r.reason}`);
  assert.equal(r.ok, false, id);
  assert.equal(r.computed.unmet, true, `${id} 应标未达标：${r.reason}`);
  assert.equal(r.closeoutReady, false, id);
  assert.equal(r.acceptance, 'not-formally-accepted', id);
  return r;
};
const ready = (id, p, opt = OPT) => {
  const r = p3bcCheck(id, p, opt);
  assert.equal(r.state, 'partial', `${id} ${r.reason}`); // 封顶 partial
  assert.equal(r.ok, false, id);
  assert.equal(r.closeoutReady, true, `${id} ${r.reason}`);
  return r;
};

test('分类全覆盖 49 条：B28+C21，简单13/中等28/复杂8', () => {
  assert.equal(P3B_IDS.length, 28);
  assert.equal(P3C_IDS.length, 21);
  const tiers = Object.values(P3BC_CLASSIFICATION).map(x => x.tier);
  assert.equal(tiers.length, 49);
  assert.equal(tiers.filter(t => t === 'simple').length, 13);
  assert.equal(tiers.filter(t => t === 'medium').length, 28);
  assert.equal(tiers.filter(t => t === 'complex').length, 8);
  assert.equal(p3bcCheck('FN001', {}).state, 'rejected'); // 非本桶不贴标
});

test('P3-B 原反例：未查完/非真机/空证据不再假通过', () => {
  unmet('UI02', { prototypeHash: H, previewHash: H, checksPassed: 0, checksTotal: 10 });
  ready('UI02', { prototypeHash: H, previewHash: H, checksPassed: 10, checksTotal: 10 });
  unmet('REPORT03', { cardsTotal: 40, cardsChecked: 0, unchecked: 40 });
  ready('REPORT03', { cardsTotal: 40, cardsChecked: 40, unchecked: 0 },
    { ...OPT, expectedCards: 40 });
  unmet('REPORT03', { cardsTotal: 1, cardsChecked: 1, unchecked: 0 },
    { ...OPT, expectedCards: 40 }); // 分母自报缩小
  unmet('REPORT08', { desktopChecked: true, mobileChecked: true, realDevice: false });
  unmet('UI04', { modules: 0, demoDataRemaining: 0, missingFilled: 0 });
  unmet('ACT07', { stack: [], restoredState: { x: 1 }, savedState: { x: 1 } });
  unmet('ACT10', { code: '600000', period: 'day', barPeriod: 'day', bars: [] });
  unmet('ACT01', { query: '600', generation: 2, displayedGeneration: 2,
    items: [{ code: '000001' }] });
  unmet('ACT03', { quoteAtBefore: 1000, quoteAtAfter: 1000, receivedAt: 2000,
    claimedRefreshed: false });
  assert.equal(p3bcCheck('ACT03', { quoteAtBefore: 1000, quoteAtAfter: 2000,
    receivedAt: 1500, claimedRefreshed: true }, OPT).state, 'rejected'); // 时间倒流
  unmet('ACT08', { selectedDay: '2099-01-01', displayedDay: '2099-01-01',
    generation: 1, displayedGeneration: 1 });
  unmet('ACT17', { inputType: 'date', value: '2099-01-01', displayedDay: '2099-01-01' });
  unmet('ACT09', { historyDay: '2026-12-19', today: '2026-12-19', isHistoricalLabel: true });
  unmet('UI10', { templateId: 't', version: 'v1', readbackVersion: 'v1',
    deleted: false, replayed: false, replayRejected: true });
  ready('UI10', { templateId: 't', version: 'v1', readbackVersion: 'v1',
    deleted: true, replayed: true, replayRejected: true });
  assert.equal(p3bcCheck('UI08', { receiptId: 'r', taskId: 't',
    cancelState: 'whatever', claimedStopped: false }, OPT).state, 'rejected');
  ready('UI08', { receiptId: 'r', taskId: 'task-1',
    cancelState: 'cancel-requested', claimedStopped: false });
});

test('P3-C 原反例：质量/有效性/时点/自报验收不再假通过', () => {
  unmet('REPORT02', { sources: [{ id: 's', coveragePct: 0, staleRatePct: 100,
    conflictRatePct: 100 }] });
  ready('REPORT02', { sources: [{ id: 's', coveragePct: 99, staleRatePct: 1,
    conflictRatePct: 0, asOf: '2026-12-19' }] });
  unmet('REPORT06', { strategies: [{ id: 's', samples: 30, hitRatePct: 0,
    expectancyPct: -99 }] });
  unmet('REPORT07', { flows: [{ name: 'f', steps: 1, passedSteps: 1, ranAt: 0 }] });
  assert.equal(p3bcCheck('REPORT07', { flows: [
    { name: 'f', steps: 1, passedSteps: 1, ranAt: OPT.nowMs },
    { name: 'f', steps: 1, passedSteps: 1, ranAt: OPT.nowMs }] }, OPT).state, 'rejected');
  assert.equal(p3bcCheck('REPORT07', { flows: [
    { name: 'f', steps: 1, passedSteps: 1, ranAt: 9999999999999 }] }, OPT).state, 'rejected');
  assert.equal(p3bcCheck('REPORT10', { uptimeMs: 1, cpuPct: 999, memMb: 1, p95Ms: 1,
    budgets: { maxCpuPct: 9999, maxMemMb: 9999, maxP95Ms: 9999, minUptimeMs: 0 } },
    OPT).state, 'rejected');
  unmet('80.i', { categories: [
    { kind: 'selected', count: 1 }, { kind: 'unselected-outperformer', count: 0 },
    { kind: 'excluded-good', count: 0 }, { kind: 'excluded-bad', count: 0 }] });
  unmet('80.p', { items: [{ runLogHash: H }] }); // 缺 id
  unmet('REPORT01', { modules: [{ name: 'm', checked: true, issues: 0 }] }); // 分母自报
  ready('REPORT01', { modules: [{ name: 'm', checked: true, issues: 0 }] },
    { ...OPT, expectedModules: 1 });
  unmet('REPORT12', { issues: [{ id: 'i', rootCause: 'x', fix: 'y', verified: true }] });
  ready('REPORT12', { issues: [{ id: 'i', rootCause: 'x', fix: 'y', verified: true,
    evidenceRef: 'ev-1' }] });
  unmet('STATE01', { injectedState: 'normal',
    trace: [{ stage: 'a', state: 'normal' }, { stage: 'b', state: 'normal' }] });
  ready('STATE01', { injectedState: 'normal',
    trace: [{ stage: 'quote', state: 'normal' }, { stage: 'signal', state: 'normal' }] });
  assert.equal(p3bcCheck('SITE05', { entryKind: 'isolated', productionTouched: false,
    steps: [{ name: 'a', passed: true }, { name: 'a', passed: true },
      { name: 'a', passed: true }] }, OPT).state, 'rejected');
  unmet('OUT01', { version: 'v', packageHash: H, testedSteps: ['a'],
    rollbackPlan: 'x', testedRevision: 'r1', packageRevision: 'r1' });
  unmet('OUT06', { items: [{ id: 'i', codeDone: true, merged: true, ran: true,
    accepted: true }] }); // 自报 accepted
  unmet('REPORT13', { items: [{ id: 'x', status: 'blocked', plan: 'p',
    nextWindow: '2026-12-01' }] }); // 窗口过期
  ready('REPORT13', { items: [{ id: 'x', status: 'blocked', plan: 'p',
    nextWindow: '2026-12-20' }] });
});

test('assembleP3CEvidence：名册对账 fail-closed，齐备也只送审不自签', () => {
  const items = P3C_IDS.map(id => ({ id, status: 'passed',
    evidenceRef: `ev-${id}`, revision: 'abc1234' }));
  const ok = assembleP3CEvidence({ expectedIds: P3C_IDS, items, revision: 'abc1234' });
  assert.equal(ok.readyForMainReview, true);
  assert.equal(ok.signoffAllowed, false);
  assert.equal(ok.ok, false);
  assert.equal(assembleP3CEvidence({ items }).readyForMainReview, false); // 无名册
  const missing = assembleP3CEvidence({ expectedIds: P3C_IDS,
    items: items.slice(1), revision: 'abc1234' });
  assert.deepEqual(missing.missing, [P3C_IDS[0]]);
  const dup = assembleP3CEvidence({ expectedIds: P3C_IDS,
    items: [...items, items[0]], revision: 'abc1234' });
  assert.deepEqual(dup.duplicates, [P3C_IDS[0]]);
  const unknown = assembleP3CEvidence({ expectedIds: P3C_IDS,
    items: [...items.slice(1), { id: 'ZZZ', status: 'passed', evidenceRef: 'e',
      revision: 'abc1234' }], revision: 'abc1234' });
  assert.ok(unknown.unknown.includes('ZZZ'));
  const noEv = items.map(x => ({ ...x }));
  delete noEv[0].evidenceRef;
  assert.ok(assembleP3CEvidence({ expectedIds: P3C_IDS, items: noEv,
    revision: 'abc1234' }).noEvidence.includes(P3C_IDS[0]));
  const revBad = items.map(x => ({ ...x }));
  revBad[0] = { ...revBad[0], revision: 'zzz9999' };
  assert.ok(assembleP3CEvidence({ expectedIds: P3C_IDS, items: revBad,
    revision: 'abc1234' }).revisionMismatch.includes(P3C_IDS[0]));
});
