// P1-B 研究复算38前半19条样本管线专项（合成数据，只验派生/防未来逻辑）
import test from 'node:test';
import assert from 'node:assert/strict';
import { P1B_RESEARCH38A_IDS, ingestResearch38aFullSet,
  research38aContract, runResearch38a, verifyResearch38aReadback }
  from '../public/nova/muse-p1b-research38a-pipeline.mjs';
import { buildSampleManifest }
  from '../public/nova/muse-p1b-manifest.mjs';

const DAYS = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04',
  '2026-12-07', '2026-12-08'];
const DEC_AT = Date.UTC(2026, 11, 2, 7, 30); // 2026-12-02 15:30 CST
const AS_OF = Date.UTC(2026, 11, 10, 0, 0);
// 价格表 code -> {date:[open,close]}；决策日12-02，后效进12-03开盘
// 出12-04收盘（horizonDays=2）：600000 +10%、000001 -5%、300750 +3%
const PRICES = {
  '600000': { '2026-12-01': [9, 9.5], '2026-12-02': [9.5, 10],
    '2026-12-03': [10, 10.5], '2026-12-04': [10.5, 11],
    '2026-12-07': [11, 11], '2026-12-08': [11, 11] },
  '000001': { '2026-12-01': [20, 20], '2026-12-02': [20, 20],
    '2026-12-03': [20, 19.5], '2026-12-04': [19.5, 19],
    '2026-12-07': [19, 19], '2026-12-08': [19, 19] },
  '300750': { '2026-12-01': [100, 100], '2026-12-02': [100, 100],
    '2026-12-03': [100, 101], '2026-12-04': [101, 103],
    '2026-12-07': [103, 103], '2026-12-08': [103, 103] },
  '600001': { '2026-12-01': [5, 5], '2026-12-02': [5, 5],
    '2026-12-03': [5, 5] }, // 12-03 后退市
};
const barsOf = (prices = PRICES) => Object.entries(prices)
  .flatMap(([code, byDay]) => Object.entries(byDay).map(
    ([tradeDate, [open, close]]) => ({ code, tradeDate, open, close,
      high: Math.max(open, close), low: Math.min(open, close),
      tier: 'native', source: 'free-chain-daily' })));
const benchBars = () => DAYS.map((tradeDate, i) => ({ tradeDate,
  open: [99, 99.5, 100, 101, 102, 102][i],
  close: [99.5, 100, 101, 102, 102, 102][i] })); // 后效基准 +2%
const roster = () => [
  { code: '600000', listedFrom: '2020-01-01', listedTo: null },
  { code: '000001', listedFrom: '2020-01-01', listedTo: null },
  { code: '300750', listedFrom: '2020-01-01', listedTo: null },
  { code: '600001', listedFrom: '2020-01-01',
    listedTo: '2026-12-03' }];
const dec = (sampleId, code, action, extra = {}) => ({ sampleId, code,
  action, decisionDate: '2026-12-02', decisionAt: DEC_AT,
  featureAt: DEC_AT - 3600e3, ...extra });
const stockPayload = decisions => ({ datasetId: 'study-a',
  source: 'free-chain-daily',
  window: { from: '2026-12-01', to: '2026-12-08' },
  roster: roster(), bars: barsOf(), benchmarkBars: benchBars(),
  decisions });
const TRUSTED = { minSamples: 2, horizonDays: 2, asOf: AS_OF,
  thresholds: { riseThresholdPct: 5, minEffectPct: 0.5 } };
const noRate = r => { assert.equal(r.ratePct, null, JSON.stringify(r));
  assert.equal(r.acceptance, 'not-formally-accepted');
  assert.equal(r.countsAsReal, false);
  assert.equal(r.formallyAcceptedNew, 0); };

test('注册表恰前半19条、后半与外部编号 out-of-scope 不冒充', () => {
  assert.equal(P1B_RESEARCH38A_IDS.length, 19);
  assert.equal(new Set(P1B_RESEARCH38A_IDS).size, 19);
  assert.deepEqual([...P1B_RESEARCH38A_IDS].slice(0, 4),
    ['09.a', '09.o', '09.p', '09.r']);
  assert.equal(P1B_RESEARCH38A_IDS.at(-1), '51.d');
  for (const id of ['53.e', '16.a', '12.a', 'R01', 'XX']) {
    const r = runResearch38a(id, {}, {});
    assert.equal(r.state, 'out-of-scope', id); noRate(r);
    assert.equal(research38aContract(id), null, id);
  }
  assert.equal(research38aContract('51.a').group, 'fair-rank');
  assert.deepEqual(research38aContract('48.c').trustedThresholds,
    ['minEffectPct']);
});

test('09.o/41.d/42.b/45.a:后效逐行派生,决策日当日涨幅不计入', () => {
  // 600000 决策日收盘已涨至10,后效只算12-03开盘10→12-04收盘11=+10%
  const rej = [dec('S1', '600000', 'rejected', { gateKind: 'risk' }),
    dec('S2', '000001', 'rejected', { gateKind: 'strategy-gate' }),
    dec('S3', '300750', 'selected')];
  const r = runResearch38a('09.o', stockPayload(rej), TRUSTED);
  assert.equal(r.state, 'computed', JSON.stringify(r));
  assert.equal(r.denominator, 2); // selected 是宇宙上下文不进分母
  assert.equal(r.numerator, 1); // 仅 -5% < 基准+2% 为正确拒绝
  assert.equal(r.ratePct, 50);
  assert.ok(Math.abs(r.metrics.meanReturnPct - 2.5) < 1e-9);
  assert.ok(Math.abs(r.metrics.meanBenchmarkPct - 2) < 1e-9);
  assert.deepEqual(r.universeCounts, { rejected: 2, selected: 1 });
  const sel = [dec('S1', '600000', 'selected'),
    dec('S2', '300750', 'selected')];
  const r42 = runResearch38a('42.b', stockPayload(sel), TRUSTED);
  assert.equal(r42.numerator, 2); // +10% 与 +3% 均胜基准 +2%
  assert.equal(r42.denominator, 2);
  const exc = [dec('S1', '000001', 'excluded'),
    dec('S2', '600000', 'excluded')];
  const r41d = runResearch38a('41.d', stockPayload(exc), TRUSTED);
  assert.equal(r41d.numerator, 1);
  const r45a = runResearch38a('45.a', stockPayload(rej), TRUSTED);
  assert.equal(r45a.denominator, 2); assert.equal(r45a.numerator, 1);
  assert.ok(Math.abs(r45a.metrics.avgAvoidedLossPct - 5) < 1e-9);
});

test('41.c/44.a:未选中突出与漏选归因由派生后效+可信门槛定分母', () => {
  const rows = [dec('S1', '600000', 'unselected',
      { reason: 'gate-too-strict' }),
    dec('S2', '300750', 'unselected', { reason: 'data-missing' }),
    dec('S3', '000001', 'unselected')];
  const r = runResearch38a('41.c', stockPayload(rows), TRUSTED);
  assert.equal(r.state, 'computed', JSON.stringify(r));
  assert.equal(r.denominator, 3); assert.equal(r.numerator, 1); // 仅+10%>5%
  const r44 = runResearch38a('44.a', stockPayload(rows), TRUSTED);
  assert.equal(r44.state, 'computed', JSON.stringify(r44));
  assert.equal(r44.denominator, 1); // 明显上涨漏选仅600000
  assert.equal(r44.numerator, 1); // 且有归因
  assert.deepEqual(r44.metrics.reasons,
    [{ reason: 'gate-too-strict', count: 1 }]);
  // 载荷自报门槛剥离不用:无可信阈值判 insufficient 不发明口径
  const self = runResearch38a('41.c',
    { ...stockPayload(rows), thresholds: { riseThresholdPct: 1 },
      minSamples: 1 },
    { horizonDays: 2, asOf: AS_OF });
  assert.equal(self.state, 'insufficient-samples'); noRate(self);
  assert.deepEqual(self.strippedSelfReported.sort(),
    ['minSamples', 'thresholds']);
});

test('09.a:覆盖分母含退市股在市格子,缺格如实计入不缩小分母', () => {
  const p = stockPayload([]);
  delete p.decisions;
  const r = runResearch38a('09.a', p, TRUSTED);
  assert.equal(r.state, 'computed', JSON.stringify(r));
  // 3只全程6日=18 + 退市股12-01..12-03共3格 = 21,全有日线
  assert.equal(r.denominator, 21); assert.equal(r.numerator, 21);
  const p2 = stockPayload([]); delete p2.decisions;
  p2.bars = p2.bars.filter(b => !(b.code === '600000'
    && b.tradeDate === '2026-12-04'));
  const r2 = runResearch38a('09.a', p2, TRUSTED);
  assert.equal(r2.denominator, 21); assert.equal(r2.numerator, 20);
  assert.equal(r2.metrics.missingCells, 1);
  const early = runResearch38a('09.a',
    { ...p, window: { from: '2026-11-01', to: '2026-12-08' } },
    TRUSTED);
  assert.equal(early.state, 'rejected'); noRate(early);
});

test('09.r:异常漏选命中由日线证据派生,无证据声称异常拒绝', () => {
  const p = stockPayload([dec('S1', '600001', 'missed',
      { decisionDate: '2026-12-04' }), // 退市后无日线? 名册外先拒
    ]);
  assert.equal(runResearch38a('09.r', p, TRUSTED).state, 'rejected');
  const p2 = stockPayload([
    dec('S1', '600000', 'missed', { anomalyKind: 'missing' })]);
  p2.bars = p2.bars.filter(b => !(b.code === '600000'
    && b.tradeDate === '2026-12-02'));
  const r = runResearch38a('09.r', p2, TRUSTED);
  assert.equal(r.state, 'computed', JSON.stringify(r));
  assert.equal(r.denominator, 1); assert.equal(r.numerator, 1);
  assert.deepEqual(r.metrics.derivedAnomalyKinds, { missing: 1 });
  // 日线齐全却声称异常:证据不符整批拒绝
  const p3 = stockPayload([
    dec('S1', '600000', 'missed', { anomalyKind: 'missing' })]);
  const r3 = runResearch38a('09.r', p3, TRUSTED);
  assert.equal(r3.state, 'rejected'); noRate(r3);
});

test('防未来三招:特征晚于决策/日线回填修订/结果未可知', () => {
  const base = [dec('S1', '600000', 'selected'),
    dec('S2', '000001', 'selected')];
  const look = stockPayload([dec('S1', '600000', 'selected',
    { featureAt: DEC_AT + 1 }), base[1]]);
  assert.equal(runResearch38a('42.b', look, TRUSTED).state, 'rejected');
  const backfill = stockPayload(base);
  backfill.bars = backfill.bars.map(b => b.code === '600000'
    && b.tradeDate === '2026-12-02'
    ? { ...b, availableAt: DEC_AT + 86400e3 } : b);
  const rb = runResearch38a('42.b', backfill, TRUSTED);
  assert.equal(rb.state, 'rejected', JSON.stringify(rb)); noRate(rb);
  const future = stockPayload(base);
  future.bars = future.bars.map(b => b.tradeDate === '2026-12-04'
    ? { ...b, availableAt: AS_OF + 86400e3 } : b);
  const rf = runResearch38a('42.b', future, TRUSTED);
  assert.equal(rf.state, 'incomplete-denominator');
  assert.equal(rf.denominator, null); noRate(rf);
});

test('幸存者/串股/缺结果:退市后决策拒绝,结果未成熟分母停显不缩小', () => {
  const delisted = stockPayload([
    dec('S1', '600001', 'selected', { decisionDate: '2026-12-04' }),
    dec('S2', '600000', 'selected')]);
  const rd = runResearch38a('42.b', delisted, TRUSTED);
  assert.equal(rd.state, 'rejected'); noRate(rd);
  const unknown = stockPayload([dec('S1', '999999', 'selected'),
    dec('S2', '600000', 'selected')]);
  assert.equal(runResearch38a('42.b', unknown, TRUSTED).state,
    'rejected');
  // horizon 拉长到结果未成熟:整批 incomplete,不剔除该行凑分母
  const immature = runResearch38a('42.b',
    stockPayload([dec('S1', '600000', 'selected'),
      dec('S2', '000001', 'selected')]),
    { ...TRUSTED, horizonDays: 10 });
  assert.equal(immature.state, 'incomplete-denominator');
  assert.equal(immature.denominator, null); noRate(immature);
  // 停牌进出同样 incomplete,不填零
  const susp = stockPayload([dec('S1', '600000', 'selected'),
    dec('S2', '000001', 'selected')]);
  susp.bars = susp.bars.map(b => b.code === '600000'
    && b.tradeDate === '2026-12-03'
    ? { code: b.code, tradeDate: b.tradeDate, tier: 'native',
        suspended: true } : b);
  assert.equal(runResearch38a('42.b', susp, TRUSTED).state,
    'incomplete-denominator');
});

test('声称不算证据:claimedHit/收益/聚合与派生不符拒绝或 mismatch', () => {
  const rows = [dec('S1', '600000', 'selected',
      { claimedHit: false, claimedReturnPct: 10 }),
    dec('S2', '000001', 'selected')];
  assert.equal(runResearch38a('42.b', stockPayload(rows), TRUSTED)
    .state, 'rejected');
  const rows2 = [dec('S1', '600000', 'selected',
      { claimedHit: true, claimedReturnPct: 99 }),
    dec('S2', '000001', 'selected')];
  assert.equal(runResearch38a('42.b', stockPayload(rows2), TRUSTED)
    .state, 'rejected');
  const ok = [dec('S1', '600000', 'selected'), dec('S2', '000001',
    'selected')];
  const p = { ...stockPayload(ok),
    claimed: { denominator: 2, numerator: 2, ratePct: 100,
      mysteryKey: 1 } };
  const rm = runResearch38a('42.b', p, TRUSTED);
  assert.equal(rm.state, 'mismatch'); noRate(rm);
  assert.deepEqual(rm.uncomparedClaimedKeys, ['mysteryKey']);
  const p2 = { ...stockPayload(ok),
    claimed: { denominator: 2, numerator: 1, ratePct: 50 } };
  assert.equal(runResearch38a('42.b', p2, TRUSTED).state,
    'computed-claimed-verified');
});

test('样本门槛/估算降级/重复冲突/身份钉住', () => {
  const rows = [dec('S1', '600000', 'selected'),
    dec('S2', '000001', 'selected')];
  const few = runResearch38a('42.b', stockPayload(rows),
    { ...TRUSTED, minSamples: 30 });
  assert.equal(few.state, 'insufficient-samples'); noRate(few);
  assert.equal(few.denominator, 2);
  const est = stockPayload(rows);
  est.bars = est.bars.map(b => b.tradeDate >= '2026-12-03'
    ? { ...b, tier: 'estimated' } : b);
  const re = runResearch38a('42.b', est, TRUSTED);
  assert.equal(re.state, 'computed');
  assert.equal(re.conclusionScope,
    'given-raw-inputs-including-estimated');
  const dup = stockPayload([rows[0],
    dec('S1', '000001', 'selected')]);
  assert.equal(runResearch38a('42.b', dup, TRUSTED).state, 'rejected');
  const pin = runResearch38a('42.b', stockPayload(rows),
    { ...TRUSTED, expectedDatasetId: 'other' });
  assert.equal(pin.state, 'rejected'); noRate(pin);
  assert.ok(!JSON.stringify(pin).includes('S1'),
    '不得回显 sampleId');
});

// ---- 配对组工厂 ----
const pairedRow = (sampleId, extra = {}) => ({ sampleId,
  universeFingerprint: 'uni-1', windowFrom: '2026-01-01',
  windowTo: '2026-06-30', featureAt: DEC_AT - 3600e3,
  decisionAt: DEC_AT, outcomeAt: DEC_AT + 86400e3 * 5, ...extra });
const pairedPayload = rows => ({ datasetId: 'study-p',
  source: 'paired-runs', rows });

test('45.b/48.c/48.e:双臂差派生命中,混因子/混宇宙拒绝', () => {
  const rows = [pairedRow('S1', { filterId: 'f1',
      withFilterPct: 3, withoutFilterPct: 1 }),
    pairedRow('S2', { filterId: 'f1', withFilterPct: 1.2,
      withoutFilterPct: 1 })];
  const r = runResearch38a('45.b', pairedPayload(rows), TRUSTED);
  assert.equal(r.state, 'computed', JSON.stringify(r));
  assert.equal(r.numerator, 1); // 差2>0.5 命中,差0.2 不命中
  assert.ok(Math.abs(r.metrics.meanDeltaPct - 1.1) < 1e-9);
  const abl = [pairedRow('S1', { factorId: 'fac1', withPct: 3,
      withoutPct: 1 }),
    pairedRow('S2', { factorId: 'fac1', withPct: 2.8,
      withoutPct: 1 })];
  assert.equal(runResearch38a('48.c', pairedPayload(abl), TRUSTED)
    .numerator, 2);
  assert.equal(runResearch38a('48.e', pairedPayload(abl), TRUSTED)
    .numerator, 0);
  const mixed = [abl[0], pairedRow('S2', { factorId: 'fac2',
    withPct: 3, withoutPct: 1 })];
  assert.equal(runResearch38a('48.c', pairedPayload(mixed), TRUSTED)
    .state, 'rejected');
  const mixedUni = [abl[0], pairedRow('S2', { factorId: 'fac1',
    withPct: 3, withoutPct: 1, universeFingerprint: 'uni-2' })];
  assert.equal(runResearch38a('48.c', pairedPayload(mixedUni), TRUSTED)
    .state, 'rejected');
  const claimedBad = [pairedRow('S1', { factorId: 'fac1', withPct: 3,
      withoutPct: 1, claimedHit: false }), abl[1]];
  assert.equal(runResearch38a('48.c', pairedPayload(claimedBad),
    TRUSTED).state, 'rejected');
});

test('49.b/e/g:数据可知时点防未来,财报披露/经验截止逐行核', () => {
  const mk = (id, extra) => [pairedRow('S1', { withPct: 3,
      withoutPct: 1, dataAvailableAt: DEC_AT - 1000, ...extra }),
    pairedRow('S2', { withPct: 1.1, withoutPct: 1,
      dataAvailableAt: DEC_AT - 1000, ...extra })];
  const rb = runResearch38a('49.b',
    pairedPayload(mk('49.b', { dataKind: 'capital' })), TRUSTED);
  assert.equal(rb.state, 'computed', JSON.stringify(rb));
  assert.equal(rb.numerator, 1);
  const re = runResearch38a('49.e', pairedPayload(mk('49.e',
    { dataKind: 'fundamental', reportPeriod: '2026Q3' })),
    { ...TRUSTED, reportPeriod: '2026Q3' });
  assert.equal(re.state, 'computed', JSON.stringify(re));
  // 财报在决策后才披露:未来函数整批拒绝
  const leak = mk('49.e', { dataKind: 'fundamental',
    reportPeriod: '2026Q3' });
  leak[0] = { ...leak[0], dataAvailableAt: DEC_AT + 1 };
  assert.equal(runResearch38a('49.e', pairedPayload(leak), TRUSTED)
    .state, 'rejected');
  const rg = runResearch38a('49.g', pairedPayload(mk('49.g',
    { dataKind: 'history', experienceDate: '2026-11-01',
      decisionDate: '2026-12-02' })),
    { ...TRUSTED, experienceCutoffDay: '2026-11-30' });
  assert.equal(rg.state, 'computed', JSON.stringify(rg));
  const rgBad = runResearch38a('49.g', pairedPayload(mk('49.g',
    { dataKind: 'history', experienceDate: '2026-12-02',
      decisionDate: '2026-12-02' })), TRUSTED);
  assert.equal(rgBad.state, 'rejected');
  // 串数据类别拒绝
  assert.equal(runResearch38a('49.b', pairedPayload(mk('49.b',
    { dataKind: 'fundamental' })), TRUSTED).state, 'rejected');
});

test('09.p:基线/近期双期复算,基线结果与近期决策重叠拒绝', () => {
  const rows = [
    pairedRow('B1', { strategyId: 'st1', period: 'baseline',
      outcomePct: 4, decisionAt: DEC_AT - 86400e3 * 60,
      featureAt: DEC_AT - 86400e3 * 61,
      outcomeAt: DEC_AT - 86400e3 * 30 }),
    pairedRow('B2', { strategyId: 'st1', period: 'baseline',
      outcomePct: 6, decisionAt: DEC_AT - 86400e3 * 60,
      featureAt: DEC_AT - 86400e3 * 61,
      outcomeAt: DEC_AT - 86400e3 * 30 }),
    pairedRow('R1', { strategyId: 'st1', period: 'recent',
      outcomePct: 1 }),
    pairedRow('R2', { strategyId: 'st1', period: 'recent',
      outcomePct: 7 })];
  const r = runResearch38a('09.p', pairedPayload(rows), TRUSTED);
  assert.equal(r.state, 'computed', JSON.stringify(r));
  assert.equal(r.denominator, 2); assert.equal(r.numerator, 1);
  assert.equal(r.metrics.baselineExpectancyPct, 5);
  assert.equal(r.metrics.recentExpectancyPct, 4);
  assert.equal(r.metrics.degraded, true);
  const overlap = rows.map(x => x.period === 'baseline'
    ? { ...x, outcomeAt: DEC_AT + 1 } : x);
  assert.equal(runResearch38a('09.p', pairedPayload(overlap), TRUSTED)
    .state, 'rejected');
});

// ---- 公平排名组 ----
const strat = (strategyId, extra = {}) => ({ strategyId, score: 1.5,
  ...extra });
const fairPayload = strategies => ({ datasetId: 'study-f',
  source: 'fair-rank', strategies });

test('51.a:样本集指纹重算比对,自报同哈希但实际样本不同必抓', () => {
  const same = [strat('a', { sampleIds: ['x', 'y', 'z'],
      dataHash: 'f'.repeat(64) }),
    strat('b', { sampleIds: ['z', 'y', 'x'],
      dataHash: 'f'.repeat(64) })];
  const r = runResearch38a('51.a', fairPayload(same), TRUSTED);
  assert.equal(r.state, 'computed', JSON.stringify(r));
  assert.equal(r.denominator, 2); assert.equal(r.numerator, 2);
  const diff = [same[0], strat('b', { sampleIds: ['x', 'y', 'w'],
    dataHash: 'f'.repeat(64) })];
  const rd = runResearch38a('51.a', fairPayload(diff), TRUSTED);
  assert.equal(rd.state, 'rejected'); noRate(rd);
  assert.equal(rd.metrics.distinctConditionGroups, 2);
  const dup = [strat('a', { sampleIds: ['x', 'x'] }),
    strat('b', { sampleIds: ['x', 'x'] })];
  assert.equal(runResearch38a('51.a', fairPayload(dup), TRUSTED)
    .state, 'rejected');
});

test('51.b/c/d:窗口交易日集/基准序列/可成交条件逐项重算比对', () => {
  const win = { from: '2026-01-01', to: '2026-06-30' };
  const p51b = { ...fairPayload([strat('a', { window: win }),
    strat('b', { window: { ...win } })]),
    calendar: ['2026-01-05', '2026-02-02', '2026-07-01'] };
  const rb = runResearch38a('51.b', p51b, TRUSTED);
  assert.equal(rb.state, 'computed', JSON.stringify(rb));
  assert.equal(rb.metrics.calendarChecked, true);
  const rbBad = runResearch38a('51.b', fairPayload([
    strat('a', { window: win }),
    strat('b', { window: { from: '2026-02-01', to: '2026-06-30' } })]),
    TRUSTED);
  assert.equal(rbBad.state, 'rejected'); noRate(rbBad);
  const bench = [{ tradeDate: '2026-01-05', close: 100 },
    { tradeDate: '2026-01-06', close: 101 }];
  const rc = runResearch38a('51.c', fairPayload([
    strat('a', { benchmarkId: 'idx1', benchmarkBars: bench }),
    strat('b', { benchmarkId: 'idx1',
      benchmarkBars: [...bench].reverse() })]), TRUSTED);
  assert.equal(rc.state, 'computed', JSON.stringify(rc));
  const rcBad = runResearch38a('51.c', fairPayload([
    strat('a', { benchmarkId: 'idx1', benchmarkBars: bench }),
    strat('b', { benchmarkId: 'idx1',
      benchmarkBars: [{ tradeDate: '2026-01-05', close: 999 },
        bench[1]] })]), TRUSTED);
  assert.equal(rcBad.state, 'rejected'); // 同基准名不同序列=串基准
  const terms = { fillRule: 'next-open', costPct: 0.1,
    limitHandling: 'no-fill-at-limit-up',
    suspensionHandling: 'defer-to-resume' };
  const rd = runResearch38a('51.d', fairPayload([
    strat('a', terms), strat('b', { ...terms })]), TRUSTED);
  assert.equal(rd.state, 'computed', JSON.stringify(rd));
  const rdBad = runResearch38a('51.d', fairPayload([
    strat('a', terms), strat('b', { ...terms, costPct: 0 })]), TRUSTED);
  assert.equal(rdBad.state, 'rejected'); noRate(rdBad);
  const rdMiss = runResearch38a('51.d', fairPayload([
    strat('a', { fillRule: 'next-open', costPct: 0.1 }),
    strat('b', terms)]), TRUSTED);
  assert.equal(rdMiss.state, 'rejected');
});

test('manifest 分母核对:清单与决策行集不符拒绝,可信要求缺失 incomplete', () => {
  const rows = [dec('S1', '600000', 'selected'),
    dec('S2', '000001', 'selected')];
  const built = buildSampleManifest(rows,
    { datasetId: 'study-a', source: 'free-chain-daily',
      exportRevision: 1 });
  assert.equal(built.ok, true, JSON.stringify(built));
  const ok = runResearch38a('42.b',
    { ...stockPayload(rows), manifest: built.manifest }, TRUSTED);
  assert.equal(ok.state, 'computed', JSON.stringify(ok));
  assert.equal(ok.manifestDenominator, 2);
  const tampered = runResearch38a('42.b',
    { ...stockPayload(rows.slice(0, 1)), manifest: built.manifest },
    TRUSTED);
  assert.equal(tampered.state, 'rejected'); noRate(tampered);
  const missing = runResearch38a('42.b', stockPayload(rows),
    { ...TRUSTED, requireManifest: true });
  assert.equal(missing.state, 'incomplete-denominator');
  assert.equal(missing.denominator, null); noRate(missing);
});

// ---- wave09 样本全集 ingest + 执行回读（合成夹具，只验全集语义）----
const fullSetBundle = () => {
  const idn = p => ({ ...p, datasetId: 'study-full',
    source: 'research-export' });
  const stock = ds => idn(stockPayload(ds));
  const rej = [dec('S1', '600000', 'rejected', { gateKind: 'risk' }),
    dec('S2', '000001', 'rejected', { gateKind: 'strategy-gate' })];
  const unsel = [dec('S1', '600000', 'unselected',
      { reason: 'gate-too-strict' }),
    dec('S2', '300750', 'unselected', { reason: 'data-missing' }),
    dec('S3', '000001', 'unselected')];
  const paired = rows => idn(pairedPayload(rows));
  const arm = extra => [pairedRow('S1', { withPct: 3, withoutPct: 1,
      ...extra }),
    pairedRow('S2', { withPct: 2.8, withoutPct: 1, ...extra })];
  const fair = ss => idn(fairPayload(ss));
  const noDec = stock([]); delete noDec.decisions;
  const missed = stock([dec('S1', '600000', 'missed',
    { anomalyKind: 'missing' })]);
  missed.bars = missed.bars.filter(b => !(b.code === '600000'
    && b.tradeDate === '2026-12-02'));
  const terms = { fillRule: 'next-open', costPct: 0.1,
    limitHandling: 'no-fill-at-limit-up',
    suspensionHandling: 'defer-to-resume' };
  const win = { from: '2026-01-01', to: '2026-06-30' };
  const bench = [{ tradeDate: '2026-01-05', close: 100 },
    { tradeDate: '2026-01-06', close: 101 }];
  return { entries: {
    '09.a': noDec, '09.o': stock(rej),
    '09.p': paired([
      pairedRow('B1', { strategyId: 'st1', period: 'baseline',
        outcomePct: 4, decisionAt: DEC_AT - 86400e3 * 60,
        featureAt: DEC_AT - 86400e3 * 61,
        outcomeAt: DEC_AT - 86400e3 * 30 }),
      pairedRow('B2', { strategyId: 'st1', period: 'baseline',
        outcomePct: 6, decisionAt: DEC_AT - 86400e3 * 60,
        featureAt: DEC_AT - 86400e3 * 61,
        outcomeAt: DEC_AT - 86400e3 * 30 }),
      pairedRow('R1', { strategyId: 'st1', period: 'recent',
        outcomePct: 1 }),
      pairedRow('R2', { strategyId: 'st1', period: 'recent',
        outcomePct: 7 })]),
    '09.r': missed, '41.c': stock(unsel),
    '41.d': stock([dec('S1', '000001', 'excluded'),
      dec('S2', '600000', 'excluded')]),
    '42.b': stock([dec('S1', '600000', 'selected'),
      dec('S2', '300750', 'selected')]),
    '44.a': stock(unsel), '45.a': stock(rej),
    '45.b': paired([pairedRow('S1', { filterId: 'f1',
        withFilterPct: 3, withoutFilterPct: 1 }),
      pairedRow('S2', { filterId: 'f1', withFilterPct: 1.2,
        withoutFilterPct: 1 })]),
    '48.c': paired(arm({ factorId: 'fac1' })),
    '48.e': paired(arm({ factorId: 'fac1' })),
    '49.b': paired(arm({ dataKind: 'capital',
      dataAvailableAt: DEC_AT - 1000 })),
    '49.e': paired(arm({ dataKind: 'fundamental',
      reportPeriod: '2026Q3', dataAvailableAt: DEC_AT - 1000 })),
    '49.g': paired(arm({ dataKind: 'history',
      experienceDate: '2026-11-01', decisionDate: '2026-12-02',
      dataAvailableAt: DEC_AT - 1000 })),
    '51.a': fair([strat('a', { sampleIds: ['x', 'y', 'z'] }),
      strat('b', { sampleIds: ['z', 'y', 'x'] })]),
    '51.b': { ...fair([strat('a', { window: win }),
      strat('b', { window: { ...win } })]),
      calendar: ['2026-01-05', '2026-02-02'] },
    '51.c': fair([strat('a', { benchmarkId: 'idx1',
        benchmarkBars: bench }),
      strat('b', { benchmarkId: 'idx1',
        benchmarkBars: [...bench].reverse() })]),
    '51.d': fair([strat('a', terms), strat('b', { ...terms })]),
  } };
};
const FULL_TRUSTED = { common: { ...TRUSTED,
  expectedDatasetId: 'study-full', expectedSource: 'research-export',
  reportPeriod: '2026Q3', experienceCutoffDay: '2026-11-30' } };

test('全集19条 ingest+复算+回读:齐全/钉真源/双跑指纹一致才 full-set', () => {
  const bundle = fullSetBundle();
  const snapshot = JSON.stringify(bundle);
  const r = ingestResearch38aFullSet(bundle, FULL_TRUSTED);
  assert.equal(r.state, 'full-set-computed', JSON.stringify(r, null, 1));
  assert.equal(r.expectedCount, 19); assert.equal(r.presentCount, 19);
  assert.equal(r.computedCount, 19);
  assert.equal(r.sourcePinnedCount, 19);
  assert.equal(r.readbackMatchedCount, 19);
  assert.deepEqual(r.missingIds, []); assert.deepEqual(r.extraIds, []);
  assert.deepEqual(r.results.map(x => x.id), [...P1B_RESEARCH38A_IDS]);
  assert.ok(r.results.every(x => x.receiptFingerprint
    && x.readbackMatched && x.sourcePinned));
  assert.ok(r.ingestedRows > 0);
  assert.equal(JSON.stringify(bundle), snapshot, '执行不得改动输入样本');
  assert.equal(r.countsAsReal, false);
  assert.equal(r.formallyAcceptedNew, 0);
  assert.equal(r.acceptance, 'not-formally-accepted');
});

test('缺样本真源如实:缺条目/后半编号/未钉真源都不凑全集', () => {
  const empty = ingestResearch38aFullSet({}, FULL_TRUSTED);
  assert.equal(empty.state, 'incomplete-full-set');
  assert.equal(empty.presentCount, 0); assert.equal(empty.computedCount, 0);
  assert.equal(empty.missingIds.length, 19);
  assert.ok(empty.results.every(x =>
    x.state === 'missing-sample-source' && x.ratePct === null));
  const bundle = fullSetBundle();
  delete bundle.entries['49.e']; delete bundle.entries['51.d'];
  bundle.entries['53.e'] = bundle.entries['42.b']; // 后半编号不执行
  const part = ingestResearch38aFullSet(bundle, FULL_TRUSTED);
  assert.equal(part.state, 'incomplete-full-set');
  assert.deepEqual(part.missingIds, ['49.e', '51.d']);
  assert.deepEqual(part.extraIds, ['53.e']);
  assert.equal(part.computedCount, 17);
  // 载荷自报身份不算真源:无可信钉住时算得出也不报全集
  const unpinned = ingestResearch38aFullSet(fullSetBundle(),
    { common: { ...TRUSTED, reportPeriod: '2026Q3',
      experienceCutoffDay: '2026-11-30' } });
  assert.equal(unpinned.computedCount, 19);
  assert.equal(unpinned.sourcePinnedCount, 0);
  assert.equal(unpinned.state, 'incomplete-full-set');
  assert.ok(unpinned.results.every(x => x.errors
    .includes('sample-truth-source-not-pinned')));
  // 钉住但与载荷不一致:单条拒绝,全集不完整
  const wrongPin = ingestResearch38aFullSet(fullSetBundle(),
    { common: { ...FULL_TRUSTED.common,
      expectedDatasetId: 'other-export' } });
  assert.equal(wrongPin.state, 'incomplete-full-set');
  assert.equal(wrongPin.computedCount, 0);
});

test('数组 ingest 重复条目:同载荷去重计数,异载荷整集拒绝', () => {
  const bundle = fullSetBundle();
  const list = Object.entries(bundle.entries)
    .map(([id, payload]) => ({ id, payload }));
  const dupSame = ingestResearch38aFullSet(
    { entries: [...list, list[0]] }, FULL_TRUSTED);
  assert.equal(dupSame.state, 'full-set-computed');
  assert.equal(dupSame.duplicateEntries, 1);
  assert.equal(dupSame.presentCount, 19);
  const conflict = ingestResearch38aFullSet({ entries: [...list,
    { id: '42.b', payload: { ...bundle.entries['42.b'],
      datasetId: 'tampered' } }] }, FULL_TRUSTED);
  assert.equal(conflict.state, 'rejected');
  assert.ok(conflict.errors
    .includes('duplicate-entry-conflict:42.b'));
});

test('回执回读:原回执复跑 matched,篡改分子/比率/指纹必 mismatch', () => {
  const bundle = fullSetBundle();
  const full = ingestResearch38aFullSet(bundle, FULL_TRUSTED);
  const entry = full.results.find(x => x.id === '42.b');
  const receipt = { id: '42.b', state: entry.state,
    denominator: entry.denominator, numerator: entry.numerator,
    ratePct: entry.ratePct,
    receiptFingerprint: entry.receiptFingerprint };
  const ok = verifyResearch38aReadback('42.b',
    bundle.entries['42.b'], FULL_TRUSTED.common, receipt);
  assert.equal(ok.matched, true, JSON.stringify(ok));
  assert.equal(ok.state, 'readback-matched');
  for (const tamper of [{ numerator: 99 }, { ratePct: 50 },
    { receiptFingerprint: 'deadbeef' }, { denominator: 1 }]) {
    const bad = verifyResearch38aReadback('42.b',
      bundle.entries['42.b'], FULL_TRUSTED.common,
      { ...receipt, ...tamper });
    assert.equal(bad.matched, false, JSON.stringify(tamper));
    assert.equal(bad.state, 'mismatch');
  }
  // 样本被换掉后旧回执不再匹配(指纹绑定输入)
  const swapped = verifyResearch38aReadback('42.b',
    bundle.entries['09.o'], FULL_TRUSTED.common, receipt);
  assert.equal(swapped.matched, false);
  assert.equal(verifyResearch38aReadback('53.e', {}, {}, receipt)
    .state, 'out-of-scope');
  assert.equal(verifyResearch38aReadback('42.b',
    bundle.entries['42.b'], FULL_TRUSTED.common, null).matched,
    false);
});

test('全集内单条未来函数:该条拒绝/回读仍确定,全集不报 computed', () => {
  const bundle = fullSetBundle();
  bundle.entries['49.e'] = { ...bundle.entries['49.e'],
    rows: bundle.entries['49.e'].rows.map((r, i) => i === 0
      ? { ...r, dataAvailableAt: DEC_AT + 1 } : r) };
  const r = ingestResearch38aFullSet(bundle, FULL_TRUSTED);
  assert.equal(r.state, 'incomplete-full-set');
  assert.equal(r.computedCount, 18);
  const bad = r.results.find(x => x.id === '49.e');
  assert.equal(bad.state, 'rejected'); assert.equal(bad.ratePct, null);
  assert.equal(bad.readbackMatched, true);
  assert.equal(r.readbackMatchedCount, 19);
});
