// 116攻坚内部账本策略22组装专项：合成夹具只验组装/
// 对账/裁决逻辑，不冒充真实账本回包（fetched 口径在
// 测试中仅验裁决分支，真实供给待宿主）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { assembleInternal22, INTERNAL22_IDS,
  INTERNAL22_GROUPS }
  from '../public/nova/muse-p1a-internal22-assembly.mjs';
import { P1A_MISSING103_CLASSIFICATION }
  from '../public/nova/muse-p1a-public-supply.mjs';

const D = '2026-12-18';

test('22条与missing103内部账本分类逐号对账', () => {
  const internal = Object.values(P1A_MISSING103_CLASSIFICATION)
    .filter(i => i.category === 'internal-ledger')
    .map(i => i.id).sort();
  assert.deepEqual([...INTERNAL22_IDS].sort(), internal);
  assert.equal(Object.values(INTERNAL22_GROUPS).flat().length, 22);
});

test('无供数：22条全外部阻断逐条解除条件，不自产', () => {
  const r = assembleInternal22({ tradeDay: D });
  assert.equal(r.byVerdict['external-blocked'], 22);
  assert.equal(r.candidateCompleteIds.length, 0);
  assert.ok(r.items.every(i => i.lacking.includes('解除：')));
  assert.equal(r.formallyAcceptedNew, 0);
});

test('比率/总分派生标注，宿主已报不覆盖', () => {
  const r = assembleInternal22({ tradeDay: D,
    sourceKind: 'injected',
    hostSupplyById: {
      REVIEW10: { day: D, cohortSize: 10, stillValid: 7 },
      R17: { strategyId: 's1', factors: [
        { name: 'a', score: 80, weight: 1 },
        { name: 'b', score: 60, weight: 1 }] },
      R18: { day: D, signalCount: 10, hitCount: 6,
        claimedHitRate: 55 },
    } });
  assert.equal(r.supplyById.REVIEW10.claimedRate, 70);
  assert.equal(r.supplyById.R17.totalScore, 70);
  assert.equal(r.supplyById.R18.claimedHitRate, 55);
  const byId = Object.fromEntries(r.items.map(i => [i.id, i]));
  assert.deepEqual(byId.REVIEW10.derivedFields, ['claimedRate']);
  // 已报55与复算60不符：冲突不洗绿
  assert.equal(byId.R18.verdict, 'conflict');
  // injected 非 fetched：ready 也只差最后一步不候选完整
  assert.equal(byId.REVIEW10.verdict, 'last-step');
  assert.match(byId.REVIEW10.lacking, /非 fetched/);
});

test('跨号对账：同批次分母不一致/strategyId不一致整组冲突', () => {
  const r = assembleInternal22({ tradeDay: D,
    sourceKind: 'injected',
    hostSupplyById: {
      REVIEW09: { day: D, batchId: 'b1', denominator: 100,
        selected: 10, hitCount: 6 },
      C37: { decisionId: 'd1', batchId: 'b1', version: 'v1',
        denominator: 90, selected: 10, rejected: 70,
        pending: 10, arrived: 10 },
      R15: { strategyId: 's1' },
      R17: { strategyId: 's2', factors: [
        { name: 'a', score: 80, weight: 1 }] },
      EV10: { inputCount: 10, keptCount: 8,
        invalidatedCount: 5 },
    } });
  for (const id of ['REVIEW09', 'C37', 'R15', 'R17', 'EV10'])
    assert.ok(r.conflictIds.includes(id), id);
});

test('拒绝信封整条不供保持外部阻断', () => {
  const r = assembleInternal22({ tradeDay: D,
    sourceKind: 'fetched',
    hostSupplyById: {
      EV06: { ok: false, conclusionDay: D,
        chartValues: [1], rawValues: [1] },
    } });
  assert.deepEqual(r.rejectedSupply, ['EV06']);
  const ev06 = r.items.find(i => i.id === 'EV06');
  assert.equal(ev06.verdict, 'external-blocked');
  assert.match(ev06.lacking, /信封被判定拒绝/);
});

test('fetched齐备无外部剩余才候选完整，仍非签收', () => {
  const r = assembleInternal22({ tradeDay: D,
    sourceKind: 'fetched',
    hostSupplyById: {
      EV06: { conclusionDay: D, chartValues: [1.5],
        rawValues: [1.5] },
      REVIEW10: { day: D, cohortSize: 10, stillValid: 7 },
    } });
  assert.ok(r.candidateCompleteIds.includes('EV06'));
  assert.equal(r.acceptance, 'not-formally-accepted');
  assert.equal(r.signoffDelta, 0);
  assert.match(r.line, /326剩余不在此改/);
});
