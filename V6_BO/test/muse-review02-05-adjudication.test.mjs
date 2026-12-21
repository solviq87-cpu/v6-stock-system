import test from 'node:test';
import assert from 'node:assert/strict';
import { adjudicateReview0205, formatReview0205Adjudication,
  REVIEW0205_ROOT_CAUSE }
  from '../public/nova/muse-review02-05-adjudication.mjs';
import { assembleReviewClosure }
  from '../public/nova/muse-review-closure-09.mjs';

const DAY = '2026-12-18';
// 录制公开真实值形状（12-18 东财涨停50/炸板17/跌停12、
// 连板 3板2/2板8/1板40），含完整性证据 total/complete。
const items = (n, flag, lbc) => Array.from({ length: n },
  (_, i) => ({ code: String(600000 + i), name: '样本' + i,
    day: DAY, [flag]: true,
    ...(lbc ? { limitUpDays: lbc(i) } : {}),
    source: 'eastmoney-push2ex adapter-mapped' }));
const ztItems = items(50, 'limitUp',
  i => i < 2 ? 3 : i < 10 ? 2 : 1);
const PUB = {
  REVIEW02: { day: DAY, count: 50, total: 50, complete: true,
    items: ztItems, source: 'eastmoney-push2ex-ZT adapter-mapped' },
  REVIEW03: { day: DAY, count: 17, total: 17, complete: true,
    items: items(17, 'broken'),
    source: 'eastmoney-push2ex-ZB adapter-mapped' },
  REVIEW04: { day: DAY, count: 12, total: 12, complete: true,
    items: items(12, 'limitDown'),
    source: 'eastmoney-push2ex-DT adapter-mapped' },
  REVIEW05: { day: DAY, total: 50, complete: true,
    tiers: [
      { boards: 3, count: 2, codes: ['600000', '600001'] },
      { boards: 2, count: 8,
        codes: ztItems.slice(2, 10).map(r => r.code) },
      { boards: 1, count: 40,
        codes: ztItems.slice(10).map(r => r.code) }],
    source: 'eastmoney-push2ex-ZT lbc adapter-mapped' },
};

test('公开池完整证据四号全候选，根因封顶明示不自报销账', () => {
  const v = adjudicateReview0205({ tradeDay: DAY,
    publicSupplyById: PUB });
  assert.deepEqual(v.candidates,
    ['REVIEW02', 'REVIEW03', 'REVIEW04', 'REVIEW05']);
  assert.ok(v.rows.every(r =>
    r.verdict === 'candidate-public-caliber'
    && r.dispatchState === 'partial' && r.dispatchOk === false));
  assert.equal(v.countsAsReal, false);
  assert.equal(v.signoffDelta, 0);
  assert.match(REVIEW0205_ROOT_CAUSE.detail, /最高 partial/);
  assert.match(formatReview0205Adjudication(v).join('\n'),
    /中央裁决公开池口径/);
});

test('缺完整性证据只列last-step不候选', () => {
  const old = structuredClone(PUB);
  for (const id of Object.keys(old)) {
    delete old[id].total; delete old[id].complete;
  }
  const v = adjudicateReview0205({ tradeDay: DAY,
    publicSupplyById: old });
  assert.deepEqual(v.candidates, []);
  assert.equal(v.lastStep.length, 4);
  assert.ok(v.rows.every(r =>
    r.missing.includes('completeEvidence')));
});

test('池不完整/梯队串档冲突不候选', () => {
  const bad = structuredClone(PUB);
  bad.REVIEW02.total = 51;
  bad.REVIEW05.tiers[0].codes = ['600000', '600002'];
  const v = adjudicateReview0205({ tradeDay: DAY,
    publicSupplyById: bad });
  assert.ok(v.conflicts.includes('REVIEW02'));
  assert.ok(v.conflicts.includes('REVIEW05'));
  assert.ok(!v.candidates.includes('REVIEW02'));
});

test('后端同形状供给候选更强，双供不一致冲突', () => {
  const back = structuredClone(PUB);
  for (const id of Object.keys(back))
    back[id].source = 'backend-route adapter-mapped';
  const v = adjudicateReview0205({ tradeDay: DAY,
    publicSupplyById: PUB, backendSupplyById: back });
  assert.ok(v.rows.every(r =>
    r.verdict === 'candidate-backend-supplied'));
  const clash = structuredClone(back);
  clash.REVIEW03.items[0].code = '600999';
  const v2 = adjudicateReview0205({ tradeDay: DAY,
    publicSupplyById: PUB, backendSupplyById: clash });
  assert.ok(v2.conflicts.includes('REVIEW03'));
});

test('复盘闭环组装携带裁决材料', () => {
  const v = assembleReviewClosure({ tradeDay: DAY,
    publicSupplyById: PUB });
  assert.deepEqual(v.adjudication0205.candidates,
    ['REVIEW02', 'REVIEW03', 'REVIEW04', 'REVIEW05']);
  const r2 = v.rows.find(r => r.id === 'REVIEW02');
  assert.equal(r2.closure, 'last-step');
  assert.equal(r2.adjudication.verdict,
    'candidate-public-caliber');
});

test('拒绝的涨停供给不能独立进入候选或为梯队背书',()=>{
  const result=adjudicateReview0205({tradeDay:DAY,publicSupplyById:{
    ...PUB,REVIEW02:{...PUB.REVIEW02,ok:false}
  }});
  assert.ok(!result.candidates.includes('REVIEW02'));
  assert.ok(!result.candidates.includes('REVIEW05'));
});
test('零行涨停池不支持非空梯队，畸形分档不影响其余池',()=>{
  for(const changes of [
    {REVIEW02:{...PUB.REVIEW02,items:[],count:0,total:0}},
    {REVIEW05:{...PUB.REVIEW05,tiers:[null,{codes:7}]}}
  ]){
    const result=adjudicateReview0205({tradeDay:DAY,publicSupplyById:{...PUB,...changes}});
    assert.ok(!result.candidates.includes('REVIEW05'));
    assert.ok(result.candidates.includes('REVIEW03'));
  }
});
