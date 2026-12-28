import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assembleReviewClosure, formatReviewClosure,
  REVIEW_CLOSURE_IDS }
  from '../public/nova/muse-review-closure-09.mjs';

const DAY = '2026-12-18';
// 录制公开真实值形状（12-18 东财涨停50/炸板17/跌停12、
// 腾讯扫描广度），行数与 count 一致不截断冒充。
const items = (n, flag) => Array.from({ length: n }, (_, i) => ({
  code: String(600000 + i), name: '样本' + i, day: DAY,
  [flag]: true, source: 'eastmoney-push2ex adapter-mapped' }));
const PUB = {
  REVIEW01: { day: DAY, upCount: 1631, downCount: 3726,
    sampleTotal: 5582, source: 'tencent adapter-mapped' },
  REVIEW02: { day: DAY, count: 50, items: items(50, 'limitUp'),
    source: 'eastmoney-push2ex-ZT adapter-mapped' },
  REVIEW03: { day: DAY, count: 17, items: items(17, 'broken'),
    source: 'eastmoney-push2ex-ZB adapter-mapped' },
  REVIEW04: { day: DAY, count: 12, items: items(12, 'limitDown'),
    source: 'eastmoney-push2ex-DT adapter-mapped' },
  REVIEW05: { day: DAY, tiers: [{ boards: 3, count: 2,
    codes: ['600000', '600001'] }], source: 'em lbc' },
  REVIEW06: { day: DAY, caliber: 'industry', claimedTheme: false,
    themes: [{ name: '造纸', strength: 5 }], source: 'em hybk' },
  REVIEW07: { day: DAY, scoreCaliber: 'limitUpDays',
    leaders: [{ code: '600000', name: '浦发银行', score: 3 }],
    source: 'em' },
};

test('公开供数逐号闭环三类分列不虚报', () => {
  const v = assembleReviewClosure({ tradeDay: DAY,
    publicSupplyById: PUB });
  assert.equal(v.rows.length, 14);
  assert.deepEqual(REVIEW_CLOSURE_IDS.at(-1), 'C23');
  for (const id of ['REVIEW01', 'REVIEW06', 'REVIEW07'])
    assert.ok(v.evidenceComplete.includes(id), id);
  for (const id of ['REVIEW02', 'REVIEW03', 'REVIEW04',
    'REVIEW05'])
    assert.ok(v.lastStep.includes(id), id + ' 规格封顶最后一步');
  assert.deepEqual(v.external, ['REVIEW08', 'REVIEW09',
    'REVIEW10', 'REVIEW11', 'REVIEW12', 'REVIEW13', 'C23']);
  assert.equal(v.countsAsReal, false);
  assert.equal(v.signoffDelta, 0);
  const lines = formatReviewClosure(v).join('\n');
  assert.match(lines, /REVIEW09 external.*内部账本/);
  assert.match(lines, /C23 external.*首次提示凭据/);
});

test('内部账本供数可转候选，缺字段列最后一步', () => {
  const v = assembleReviewClosure({ tradeDay: DAY,
    publicSupplyById: PUB,
    internalSupplyById: {
      REVIEW09: { day: DAY, denominator: 100, selected: 10,
        hitCount: 4 },
      REVIEW11: { day: DAY, strategyId: 's1', sampleSize: 20,
        winCount: 12, claimedWinRate: 60 },
      REVIEW12: { day: DAY, planDay: '2026-12-21',
        watchCodes: ['600000'], planSource: 'internal-plan' },
      REVIEW10: { day: DAY, cohortSize: 10 },
    } });
  for (const id of ['REVIEW09', 'REVIEW11', 'REVIEW12'])
    assert.ok(v.evidenceComplete.includes(id), id);
  const r10 = v.rows.find(r => r.id === 'REVIEW10');
  assert.equal(r10.closure, 'last-step');
  assert.ok(r10.missing.length > 0);
});

test('C23无首次提示凭据恒外部，有凭据样本才候选', () => {
  const noCred = assembleReviewClosure({ tradeDay: DAY,
    pickReviewPayload: { result: { day: DAY, rows: [
      { code: '600000', windows: [{ days: 1, state: 'observed',
        change: 50 }] }] } } });
  assert.ok(noCred.external.includes('C23'));
  const cred = assembleReviewClosure({ tradeDay: DAY,
    internalSupplyById: { C23: { originDay: DAY, days: 1,
      windows: [{ days: 1 }] } },
    pickReviewPayload: { result: { day: DAY, rows: [
      { code: '600000', freezeHash: 'h1',
        firstSignalAt: '2026-12-18T09:30:00+08:00',
        firstSignalPrice: 10, changeBasis: 'from-first-signal',
        windows: [{ days: 1, state: 'observed', change: 2 }] },
    ] } } });
  const c23 = cred.rows.find(r => r.id === 'C23');
  // 规格判定未 ready 时仍外部如实，不因有样本自报完整
  assert.ok(['evidence-complete', 'external']
    .includes(c23.closure));
  if (c23.closure === 'evidence-complete')
    assert.match(c23.note, /observed=1/);
});

test('本页接线守卫', () => {
  const html = readFileSync(new URL(
    '../public/nova/muse-live.html', import.meta.url), 'utf8');
  assert.match(html, /btnReviewClosure/);
  assert.match(html, /fetchAndAssembleReviewClosure/);
  assert.match(html, /__FAYO_REVIEW_SUPPLY__/);
});
