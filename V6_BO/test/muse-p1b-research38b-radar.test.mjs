// P1-B 研究复算38后半19条+雷达样本专项（合成数据，只验隔离逻辑）
import test from 'node:test';
import assert from 'node:assert/strict';
import { P1B_RESEARCH38B_IDS, P1B_RADAR_SAMPLE_IDS,
  P1B_RESEARCH38B_SPECS, recalcResearch38b, auditRadarSamples }
  from '../public/nova/muse-p1b-research38b-radar.mjs';
import { P1B82_RESEARCH_IDS }
  from '../public/nova/muse-p1b82-isolation.mjs';

test('注册表恰后半19条、雷达7条为其子集、前半不冒充', () => {
  assert.equal(P1B_RESEARCH38B_IDS.length, 19);
  assert.equal(new Set(P1B_RESEARCH38B_IDS).size, 19);
  // 38 顺序后半：与 p1b82 注册表尾部 19 条逐一对齐（防漂移）
  assert.deepEqual([...P1B_RESEARCH38B_IDS],
    P1B82_RESEARCH_IDS.slice(19));
  for (const id of P1B_RADAR_SAMPLE_IDS) {
    assert.ok(P1B_RESEARCH38B_IDS.includes(id), id);
    assert.equal(P1B_RESEARCH38B_SPECS[id].radar, true, id);
  }
  for (const id of ['09.a', '51.d', '42.b', 'R11'])
    assert.equal(recalcResearch38b(id, {}, {}).state, 'out-of-scope', id);
});

// ---- 行工厂：原始数值与派生命中对齐（命中/非命中各同步翻转）----
const BASE_ROW = { code: '600000', tradeDate: '2026-06-30',
  tier: 'native', featureAt: 1000, decisionAt: 2000, outcomeAt: 3000,
  strategyId: 'strat-a', baselinePct: 5, recentPct: 1, regime: 'range',
  regimeControlled: true, auctionPct: 4, openPct: -1, minutesToWeak: 5,
  validWindowMin: 10, observedAgeMin: 5, failureFeature: 'volume-fade',
  sector: 'tech', switchCount: 3, fundMigrationPct: 2, segment: 'small',
  segmentReturnPct: 3, benchmarkPct: 1, outcomePct: 2, volumeRatio: 0.6,
  returnPct: 1, regimeLabel: 'weak-rebound', breadthPct: 55,
  intradayHighPct: 6, closePct: 0.5, fundFlowPct: -2,
  extremeRegime: 'crash', strategyKind: 'formal', patternId: 'pat1',
  tradable: true, fillRatePct: 80, resonanceCount: 3, singlePct: 1,
  resonancePct: 3, sourceId: 'src1', license: 'free',
  officialDocChecked: true, sampleRows: 100, prevTradeDate: '2026-06-29',
  hasDailyBar: true, recommendCount: 5, daysRecommended: 20,
  limitDownDays: 3, turnoverPct: 0.2, exitable: false };
const MISS = { // 非命中行原始数值（派生须为 false）
  '53.e': { recentPct: 4.5 }, '16.a': { openPct: 3.5 },
  '16.b': { observedAgeMin: 15 }, '20.a': { switchCount: 1 },
  '21.a': { segmentReturnPct: 1.2 }, '21.b': { outcomePct: -1 },
  '22.b': { regimeLabel: 'true-reversal' },
  '25.a': { regimeLabel: 'bull', breadthPct: 30 },
  '17.a': { closePct: 5.5 }, '27.a': { outcomePct: -1 },
  '28.a': { outcomePct: -8 }, '31.a': { outcomePct: 0 },
  '31.b': { outcomePct: 0 }, '32.j': { fillRatePct: 30 },
  STR05: { resonancePct: 0.5 }, MD17: { license: 'proprietary' },
  MD18: { hasDailyBar: false }, '14.b': { outcomePct: 2 },
  '12.a': { exitable: true } };
const HIT_ADJ = { '25.a': { regimeLabel: 'range' },
  '31.b': { strategyKind: 'research' }, '14.b': { outcomePct: -1 } };
function rowFor(id, i, hit) {
  const spec = P1B_RESEARCH38B_SPECS[id];
  const r = { ...BASE_ROW, sampleId: `S-${id}-${i}`, ...HIT_ADJ[id],
    ...(hit ? {} : MISS[id]) };
  r[spec.hitField] = hit;
  return r;
}
const payloadFor = (id, n = 4) => ({ rows: Array.from({ length: n },
  (_, i) => rowFor(id, i, i % 2 === 0)), datasetId: 'ds1',
  source: 'free-chain', window: { from: '2026-01-01', to: '2026-12-31' } });
const trusted = { expectedDatasetId: 'ds1', expectedSource: 'free-chain',
  minSamples: 4, allowedLicenses: ['free', 'public'],
  thresholds: { degradationDropPct: 2, auctionStrongPct: 3,
    openFadePct: 3, weakWithinMin: 10, minSwitches: 2,
    minMigrationPct: 1, divergencePct: 1.5, adaptedMinPct: 0.5,
    reversalVolumeRatio: 1.5, bullBreadthPct: 60, bearBreadthPct: 40,
    breakoutPct: 5, fadePct: 3, survivalFloorPct: -5,
    validationMinPct: 0.5, minFillRatePct: 50, minSampleRows: 50,
    maxCalendarGapDays: 4, minDaysRecommended: 10, decayOutcomePct: 0,
    minLimitDownDays: 2, maxTurnoverPct: 0.5 } };

test('后半19条逐条：派生命中复算 2/4=50%，声称与派生一致', () => {
  for (const id of P1B_RESEARCH38B_IDS) {
    const r = recalcResearch38b(id, payloadFor(id), trusted);
    assert.equal(r.state, 'computed', `${id}: ${JSON.stringify(r.errors)}`);
    assert.equal(r.denominator, 4, id); assert.equal(r.numerator, 2, id);
    assert.equal(r.claimedNumerator, 2, id);
    assert.equal(r.mismatchCount, 0, id); assert.equal(r.ratePct, 50, id);
    assert.equal(r.countsAsReal, false, id);
    assert.equal(r.formallyAcceptedNew, 0, id);
    assert.equal(r.acceptance, 'not-formally-accepted', id);
    assert.ok(!JSON.stringify(r).includes('S-'), `${id} 不回显 sampleId`);
  }
});

test('声称命中与派生不符整批拒绝、比率停显（声称不算证据）', () => {
  for (const id of P1B_RESEARCH38B_IDS) {
    const p = payloadFor(id);
    const f = P1B_RESEARCH38B_SPECS[id].hitField;
    p.rows[1][f] = true; // 非命中行谎报命中
    // 管线层行检先拒的条目（53.e/32.j/STR05/MD17/MD18）同样 rejected
    const r = recalcResearch38b(id, p, trusted);
    assert.equal(r.state, 'rejected', `${id}: ${JSON.stringify(r.errors)}`);
    assert.equal(r.ratePct, null, id);
  }
});

test('阈值只认可信注入：自报剥离、缺可信阈值 insufficient 不派生', () => {
  const p = { ...payloadFor('53.e'), thresholds: { degradationDropPct: 0 },
    minSamples: 1 };
  const noThr = { ...trusted, thresholds: {} };
  const r = recalcResearch38b('53.e', p, noThr);
  assert.equal(r.state, 'insufficient-samples');
  assert.equal(r.numerator, null); assert.equal(r.ratePct, null);
  assert.equal(r.claimedNumerator, 2); // 声称单列，不冒充复算
  assert.ok(r.strippedSelfReported.includes('thresholds'));
  assert.ok(r.strippedSelfReported.includes('minSamples'));
  assert.ok(r.errors.some(e => e.includes('degradationDropPct')));
  // MD17 白名单同样只认可信注入
  const m = recalcResearch38b('MD17', payloadFor('MD17'),
    { ...trusted, allowedLicenses: undefined });
  assert.equal(m.state, 'insufficient-samples');
});

test('样本不足 insufficient 且比率停显；未来函数整批拒绝', () => {
  const few = recalcResearch38b('27.a', payloadFor('27.a', 2), trusted);
  assert.equal(few.state, 'insufficient-samples');
  assert.equal(few.ratePct, null); assert.equal(few.numerator, 1);
  const p = payloadFor('27.a'); p.rows[0].featureAt = 9999;
  const look = recalcResearch38b('27.a', p, trusted);
  assert.equal(look.state, 'rejected'); assert.equal(look.ratePct, null);
});

test('16.b 缺观测年龄不可复算拒绝（只有自报窗宽不算）', () => {
  const p = payloadFor('16.b');
  delete p.rows[0].observedAgeMin;
  const r = recalcResearch38b('16.b', p, trusted);
  assert.equal(r.state, 'rejected');
  assert.ok(r.errors.some(e => e.includes('recalc-domain-invalid')));
});

test('增量型条目附派生增量均值（给定行口径）', () => {
  const r = recalcResearch38b('STR05', payloadFor('STR05'), trusted);
  // 命中行增量 2、非命中 -0.5，均值 0.75
  assert.equal(r.meanDeltaPct, 0.75);
});

// ---- 雷达样本 ----
const radarRow = (i, over = {}) => ({ sampleId: `R-${i}`,
  code: `60000${i}`, tradeDate: '2026-06-30', eventType: 'speed',
  featureAt: 1000, eventAt: 1500, decisionAt: 2000, outcomeAt: 3000,
  tier: 'computed', severity: 'research', source: 'free-chain', ...over });
const radarPayload = (n = 4) => ({ rows: Array.from({ length: n },
  (_, i) => radarRow(i)) });
const radarTrusted = { expectedSource: 'free-chain', minSamples: 4,
  universeSize: 8 };

test('雷达样本：达标 computed，覆盖率只对可信全集算', () => {
  const r = auditRadarSamples(radarPayload(), radarTrusted);
  assert.equal(r.state, 'computed', JSON.stringify(r.errors));
  assert.equal(r.eventCount, 4); assert.equal(r.distinctCodes, 4);
  assert.equal(r.coveragePct, 50);
  assert.equal(r.countsAsReal, false); assert.equal(r.formallyAcceptedNew, 0);
  assert.ok(!JSON.stringify(r).includes('R-0'));
  // 自报 universeSize 剥离不用，无可信全集不编覆盖率
  const self = auditRadarSamples(
    { ...radarPayload(), universeSize: 4, minSamples: 1 },
    { expectedSource: 'free-chain', minSamples: 4 });
  assert.equal(self.state, 'computed');
  assert.equal(self.coveragePct, null);
  assert.ok(self.strippedSelfReported.includes('universeSize'));
});

test('雷达样本：实时声称/非research/未来事件/冲突重复全拒', () => {
  const cases = [{ realtimeClaim: true }, { severity: 'signal' },
    { eventAt: 2500 }, { tier: 'missing' }, { eventType: 'unknown' },
    { source: 'other' }];
  for (const over of cases) {
    const p = radarPayload(); Object.assign(p.rows[0], over);
    const r = auditRadarSamples(p, radarTrusted);
    assert.equal(r.state, 'rejected', JSON.stringify(over));
    assert.equal(r.eventCount, null);
  }
  const dup = radarPayload();
  dup.rows.push(radarRow(9, { code: '600000', eventAt: 1600 }));
  assert.equal(auditRadarSamples(dup, radarTrusted).state, 'rejected');
  const same = radarPayload(); same.rows.push({ ...same.rows[0],
    sampleId: 'R-dup' });
  const ok = auditRadarSamples(same, radarTrusted);
  assert.equal(ok.state, 'computed'); assert.equal(ok.duplicateCount, 1);
  assert.equal(ok.eventCount, 4);
});

test('雷达样本：不足/无可信门槛 insufficient，不给覆盖结论', () => {
  const few = auditRadarSamples(radarPayload(2), radarTrusted);
  assert.equal(few.state, 'insufficient-samples');
  assert.equal(few.coveragePct, null);
  const noMin = auditRadarSamples(radarPayload(),
    { expectedSource: 'free-chain', universeSize: 8 });
  assert.equal(noMin.state, 'insufficient-samples');
  assert.equal(noMin.coveragePct, null);
});
