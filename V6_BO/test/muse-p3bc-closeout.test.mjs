// P3-B28+P3-C21 收口 overlay 回归：最新代码探针原反例复跑。
// 离线 partial/unmet 不计完成，签收新增 0，永不自签。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  P3B_IDS, P3C_IDS, P3BC_CLASSIFICATION, p3bcCheck, assembleP3CEvidence,
} from '../public/nova/muse-p3bc-closeout.mjs';
import { sha256Hex } from '../public/nova/muse-p3bc21-authority.mjs';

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
  ready('REPORT03', { cardsTotal: 40, cardsChecked: 40, unchecked: 0 }); // 分母取仓内40卡注册表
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
  unmet('REPORT01', { modules: [{ name: 'm', checked: true, issues: 0 }] }); // 1≠权威12模块
  unmet('REPORT01', { modules: [{ name: 'm', checked: true, issues: 0 }] },
    { ...OPT, expectedModules: 1 }); // 调用方自报分母不计
  ready('REPORT01', { modules: Array.from({ length: 12 }, (_, i) =>
    ({ name: String(i + 1).padStart(2, '0'), checked: true, issues: 0 })) });
  unmet('REPORT12', { issues: [{ id: 'i', rootCause: 'x', fix: 'y', verified: true }] });
  ready('REPORT12', { issues: [{ id: 'i', rootCause: 'x', fix: 'y', verified: true,
    evidenceRef: 'ev-1' }] });
  unmet('STATE01', { injectedState: 'normal',
    trace: [{ stage: 'a', state: 'normal' }, { stage: 'b', state: 'normal' }] });
  // 规范阶段 trace 仍是自报、真实故障注入未验，不计送审
  unmet('STATE01', { injectedState: 'normal',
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

test('assembleP3CEvidence：权威名册+逐项复核，自报 passed 不送审、不自签', () => {
  // 原反例：21 份自报 status/evidenceRef、无 payload，不得送审
  const fake = P3C_IDS.map(id => ({ id, status: 'passed',
    evidenceRef: `ev-${id}`, revision: 'abc1234' }));
  const a = assembleP3CEvidence({ items: fake, revision: 'abc1234', options: OPT });
  assert.equal(a.readyForMainReview, false);
  assert.equal(a.signoffAllowed, false);
  assert.equal(a.notReady.length, 21);
  // 名册外编号 / 缺 revision / 子集冒充全名册
  assert.equal(assembleP3CEvidence({ expectedIds: ['X1'], items: fake,
    revision: 'abc1234' }).readyForMainReview, false);
  assert.equal(assembleP3CEvidence({ items: fake }).readyForMainReview, false);
  const subset = assembleP3CEvidence({ expectedIds: ['REPORT13'], revision: 'r1',
    options: { ...OPT, artifactResolver: () => ({
      content: 'artifact:r1:REPORT13', id: 'REPORT13', revision: 'r1' }) },
    items: [{ id: 'REPORT13', evidenceRef: 'ev-REPORT13', revision: 'r1',
      evidenceHash: sha256Hex('artifact:r1:REPORT13'),
      payload: { items: [{ id: 'x', status: 'blocked', plan: 'p',
        nextWindow: '2026-12-20' }] } }] });
  assert.equal(subset.assembledSubset, true);
  assert.equal(subset.readyForMainReview, false); // 子集不算全名册送审
  const missing = assembleP3CEvidence({ items: fake.slice(1),
    revision: 'abc1234', options: OPT });
  assert.deepEqual(missing.missing, [P3C_IDS[0]]);
  const dup = assembleP3CEvidence({ items: [...fake, fake[0]],
    revision: 'abc1234', options: OPT });
  assert.deepEqual(dup.duplicates, [P3C_IDS[0]]);
});

test('326波01 B3缺权威输入：authorityMissing标注，不借自报分母', () => {
  for (const [id, p] of [
    ['REPORT04', { indicatorsTotal: 268, indicatorsChecked: 268, evidenceMissing: 0 }],
    ['REPORT11', { featuresBefore: 117, featuresAfter: 117, removed: [] }],
    ['SITE05', { entryKind: 'isolated', entryRef: 'iso-1', productionTouched: false,
      steps: [{ name: 'open', passed: true }, { name: 'pool', passed: true },
        { name: 'stock', passed: true }] }],
  ]) {
    const r = p3bcCheck(id, p, OPT);
    assert.equal(r.closeoutReady, false, id);
    assert.equal(r.computed.authorityMissing, true, `${id} ${r.reason}`);
    assert.ok(r.computed.missingReasons.length, id);
    assert.equal(r.ok, false, id);
  }
});
