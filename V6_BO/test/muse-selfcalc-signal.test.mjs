// 自算信号证据层（离线合成序列，非真实回包/盘中验收）
import test from 'node:test';
import assert from 'node:assert/strict';
import {SELFCALC_FORMULA_CATALOG, separateNativeCalculated,
  assessSealEvidence, evaluateBreakoutHoldPullback,
  evaluateSelfCalcSignal}
  from '../public/nova/muse-selfcalc-signal.mjs';

const T = (h, m, s = 0) => Date.UTC(2026, 11, 18, h - 8, m, s);
const minute = (h, m, price, vol = 1000, over = {}) => ({
  code: '600000', price, at: T(h, m), vol, source: 'tencent',
  granularity: 'minute', ...over});
// 关口10：突破10:00→站稳至10:02→回踩10:03(10.02)→重新站上10:04
const STRUCTURE = () => [
  minute(9, 55, 9.90, 1000), minute(9, 56, 9.95, 1100),
  minute(9, 57, 9.98, 1200), minute(9, 58, 9.99, 1300),
  minute(9, 59, 10.00, 1400), minute(10, 0, 10.10, 1800),
  minute(10, 1, 10.12, 2000), minute(10, 2, 10.11, 2200),
  minute(10, 3, 10.02, 2300), minute(10, 4, 10.08, 2600)];
const OPTS = {level: 10, levelSource: 'calculated:prior-high-test',
  now: T(10, 4, 20)};

test('公式目录：涨速/放量/板块/封单/结构公式窗口来源齐全', () => {
  const ids = SELFCALC_FORMULA_CATALOG.map(c => c.id);
  for (const id of ['speed-1m/3m/5m', 'volume-surge',
    'sector-changePct', 'sector-riseSpeed', 'seal-amount',
    'seal-change', 'breakout-hold-pullback'])
    assert.ok(ids.includes(id), id);
  for (const c of SELFCALC_FORMULA_CATALOG)
    assert.ok(c.formula && c.window && c.source && c.invalidWhen, c.id);
  // 板块涨速窗口未明示如实标未判定，不与自算涨速混排
  assert.equal(SELFCALC_FORMULA_CATALOG
    .find(c => c.id === 'sector-riseSpeed').kind, 'undetermined-window');
});

test('原生/自算分离：自报无来源/无公式降级未判定，估算不升级', () => {
  const r = separateNativeCalculated([
    {id: 'limitUp', kind: 'native', value: 11, source: 'tencent-free', at: T(10, 4)},
    {id: 'fake-native', kind: 'native', value: 11},
    {id: 'speed', kind: 'calculated', value: 1.2,
      formula: '(a/b-1)*100', window: '60000ms', source: 'tencent', at: T(10, 4)},
    {id: 'fake-calc', kind: 'calculated', value: 1.2},
    {id: 'est', kind: 'estimated', value: 5, source: 'x', at: T(10, 4)},
    {id: 'mystery', kind: 'vendor', value: 5, source: 'x', at: T(10, 4)},
    {id: 'gone', kind: 'missing', value: null, reason: 'no-source'},
  ]);
  assert.deepEqual(r.native.map(x => x.id), ['limitUp']);
  assert.deepEqual(r.calculated.map(x => x.id), ['speed']);
  assert.deepEqual(r.estimated.map(x => x.id), ['est']);
  assert.deepEqual(r.missing.map(x => x.id), ['gone']);
  assert.deepEqual(r.undetermined.map(x => x.id).sort(),
    ['fake-calc', 'fake-native', 'mystery']);
});

test('封单：原生盘口核验金额，自报/过期/串股/单位不明未判定', () => {
  const book = {code: '600000', at: T(10, 4, 10), source: 'tencent-free',
    bids: [{price: 11, vol: 500}, {price: 10.99, vol: 100}],
    asks: [{price: 11, vol: 0}]};
  const ok = assessSealEvidence({code: '600000', book, limitUp: 11,
    limitUpSource: 'tencent-free', now: T(10, 4, 20)});
  assert.equal(ok.status, 'sealed');
  assert.equal(ok.verified, true);
  assert.equal(ok.sealHands, 500);
  assert.equal(ok.sealAmountYuan, 11 * 500 * 100);
  assert.equal(ok.kind, 'calculated-from-native');
  // 买一低于涨停：已判定未封单（与未判定不同）
  const open = assessSealEvidence({code: '600000',
    book: {...book, bids: [{price: 10.9, vol: 500}]},
    limitUp: 11, limitUpSource: 'tencent-free', now: T(10, 4, 20)});
  assert.equal(open.status, 'not-sealed');
  assert.equal(open.determined, true);
  // 自报封单金额无盘口：未判定，永不核验
  const self = assessSealEvidence({code: '600000',
    sealedAmount: 550000, sealSource: 'native-orderbook',
    now: T(10, 4, 20)});
  assert.equal(self.status, 'undetermined');
  assert.equal(self.verified, false);
  assert.equal(self.selfReported.verified, false);
  // 过期盘口/串股/量单位不明/涨停价无来源：未判定不冒充未封单
  for (const [input, reason] of [
    [{book, now: T(10, 5)}, 'book-stale'],
    [{book: {...book, code: '000001'}, now: T(10, 4, 20)}, 'book-cross-stock'],
    [{book: {...book, source: 'other-feed'}, now: T(10, 4, 20)},
      'book-volume-unit-unknown'],
  ]) {
    const r = assessSealEvidence({code: '600000', limitUp: 11,
      limitUpSource: 'tencent-free', ...input});
    assert.equal(r.status, 'undetermined', reason);
    assert.equal(r.reasons[0], reason);
  }
  const noLimitSrc = assessSealEvidence({code: '600000', book,
    limitUp: 11, now: T(10, 4, 20)});
  assert.equal(noLimitSrc.status, 'undetermined');
});

test('封单异动：已核验两次快照算变化，开板使封单证据失效', () => {
  const prev = {code: '600000', verified: true, at: T(10, 0),
    sealAmountYuan: 11 * 1000 * 100};
  const book = {code: '600000', at: T(10, 4, 10), source: 'tencent-free',
    bids: [{price: 11, vol: 400}], asks: [{price: 11, vol: 0}]};
  const shrink = assessSealEvidence({code: '600000', book, limitUp: 11,
    limitUpSource: 'tencent-free', previousSeal: prev, now: T(10, 4, 20)});
  assert.equal(shrink.anomaly.type, 'seal-shrink');
  assert.ok(Math.abs(shrink.anomaly.changePct + 60) < 1e-9);
  assert.equal(shrink.anomaly.windowMs, T(10, 4, 10) - T(10, 0));
  const opened = assessSealEvidence({code: '600000',
    book: {...book, bids: [{price: 10.8, vol: 400}]}, limitUp: 11,
    limitUpSource: 'tencent-free', previousSeal: prev, now: T(10, 4, 20)});
  assert.equal(opened.anomaly.type, 'seal-opened');
  assert.equal(opened.anomaly.evidenceInvalidated, true);
  // 此前未核验：变化未判定，不算异动
  const unver = assessSealEvidence({code: '600000', book, limitUp: 11,
    limitUpSource: 'tencent-free', now: T(10, 4, 20),
    previousSeal: {...prev, verified: false}});
  assert.equal(unver.anomaly, null);
  assert.match(unver.reasons[0], /change-undetermined/);
});

test('突破站稳回踩：完整序列才提示，单突破/站稳中不提示', () => {
  const full = evaluateBreakoutHoldPullback(STRUCTURE(), OPTS);
  assert.equal(full.state, 'pullback-held');
  assert.equal(full.promptEligible, true);
  assert.equal(full.prompt.type, 'breakout-hold-pullback-prompt');
  assert.equal(full.prompt.notOrder, true);
  assert.equal(full.breakoutAt, T(10, 0));
  assert.equal(full.holdAchievedAt, T(10, 2));
  assert.equal(full.pullbackAt, T(10, 3));
  assert.equal(full.reclaimAt, T(10, 4));
  // 只到突破点：异动可发现，信号未判定站稳，无提示
  const onlyBreak = evaluateBreakoutHoldPullback(
    STRUCTURE().slice(0, 6), {...OPTS, now: T(10, 0, 20)});
  assert.equal(onlyBreak.state, 'breakout');
  assert.equal(onlyBreak.promptEligible, false);
  // 站稳但未回踩
  const holding = evaluateBreakoutHoldPullback(
    STRUCTURE().slice(0, 8), {...OPTS, now: T(10, 2, 20)});
  assert.equal(holding.state, 'holding');
  assert.equal(holding.promptEligible, false);
  // 回踩中未重新站上
  const pullback = evaluateBreakoutHoldPullback(
    STRUCTURE().slice(0, 9), {...OPTS, now: T(10, 3, 20)});
  assert.equal(pullback.state, 'pullback');
  assert.equal(pullback.promptEligible, false);
  // 未突破且新鲜：已判定 below-level，不是未判定
  const below = evaluateBreakoutHoldPullback(
    STRUCTURE().slice(0, 5), {...OPTS, now: T(9, 59, 20)});
  assert.equal(below.state, 'below-level');
  assert.equal(below.determined, true);
});

test('证据失效：跌破失效线/过期/缺口/关口无来源分别判定', () => {
  const broken = [...STRUCTURE().slice(0, 8), minute(10, 3, 9.95, 2300)];
  const inv = evaluateBreakoutHoldPullback(broken,
    {...OPTS, now: T(10, 3, 20)});
  assert.equal(inv.state, 'invalidated');
  assert.equal(inv.promptEligible, false);
  assert.equal(inv.reasons[0], 'price-below-invalidation-line');
  // 完整序列但证据已过期（now 距末点10分钟）：提示扣留
  const stale = evaluateBreakoutHoldPullback(STRUCTURE(),
    {...OPTS, now: T(10, 14)});
  assert.equal(stale.state, 'pullback-held');
  assert.equal(stale.promptEligible, false);
  assert.equal(stale.reasons[0], 'evidence-stale-prompt-withheld');
  // 突破后缺口：不能声称一直站稳，未判定
  const gapped = [...STRUCTURE().slice(0, 7), minute(10, 4, 10.08, 2600)];
  const gap = evaluateBreakoutHoldPullback(gapped, OPTS);
  assert.equal(gap.state, 'undetermined');
  assert.equal(gap.determined, false);
  assert.equal(gap.reasons[0], 'series-gap-after-breakout');
  // 关口无来源：未判定，不拿无来源关口发提示
  const noSrc = evaluateBreakoutHoldPullback(STRUCTURE(),
    {level: 10, now: T(10, 4, 20)});
  assert.equal(noSrc.state, 'undetermined');
  assert.equal(noSrc.reasons[0], 'level-source-missing');
  // 站稳后跌破关口再拉回：不追认提示
  const dipReclaim = [...STRUCTURE().slice(0, 8),
    minute(10, 3, 9.98, 2300), minute(10, 4, 10.08, 2600)];
  const dip = evaluateBreakoutHoldPullback(dipReclaim, OPTS);
  assert.equal(dip.state, 'pullback-below-level');
  assert.equal(dip.promptEligible, false);
  // 序列起点已在关口上方：未观测穿越，未判定
  const startsAbove = STRUCTURE().slice(5);
  const sa = evaluateBreakoutHoldPullback(startsAbove, OPTS);
  assert.equal(sa.state, 'undetermined');
  assert.equal(sa.reasons[0], 'breakout-crossing-not-observed');
  // 样本不足：未判定，不冒充无信号
  const short = evaluateBreakoutHoldPullback(
    [minute(10, 4, 10.08)], {now: T(10, 4, 20)});
  assert.equal(short.state, 'undetermined');
  assert.equal(short.determined, false);
});

test('汇总分离：异动≠信号，板块/封单不单独升级提示，未判定登记', () => {
  const sectorRecords = [
    {source: 'sina', name: '半导体', taxonomy: 'industry',
      changePct: 3.2, riseSpeed: 0.6, limitUpCount: 4, asOf: T(10, 4)},
    {source: 'eastmoney', name: '半导体', taxonomy: 'industry',
      changePct: 3.3, riseSpeed: 0.62, limitUpCount: 4, asOf: T(10, 4)},
  ];
  const book = {code: '600000', at: T(10, 4, 10), source: 'tencent-free',
    bids: [{price: 11, vol: 500}], asks: [{price: 11, vol: 0}]};
  const full = evaluateSelfCalcSignal({code: '600000',
    points: STRUCTURE(), sectorRecords, sectorName: '半导体',
    book, limitUp: 11, limitUpSource: 'tencent-free', ...OPTS});
  assert.equal(full.overall, 'signal-prompt');
  assert.equal(full.signalPrompt.notOrder, true);
  assert.equal(full.sector.groups[0].riseSpeedWindow,
    'undetermined-upstream');
  assert.ok(full.sector.events.some(e => e.type === 'surge'));
  assert.equal(full.seal.status, 'sealed');
  assert.ok(full.separated.native.some(x => x.id === 'limit-up'));
  assert.ok(full.separated.calculated.some(x => x.id === 'seal-amount'));
  assert.ok(full.separated.calculated.some(x => x.id === 'speed-1m'));
  // 只有异动（突破点）无完整结构：anomaly-only，无提示
  const anomalyOnly = evaluateSelfCalcSignal({code: '600000',
    points: STRUCTURE().slice(0, 6), ...OPTS, now: T(10, 0, 20)});
  assert.equal(anomalyOnly.anomaly.isAnomaly, true);
  assert.equal(anomalyOnly.overall, 'anomaly-only');
  assert.equal(anomalyOnly.signalPrompt, null);
  assert.ok(anomalyOnly.undeterminedReasons
    .includes('sector-records-missing'));
  assert.ok(anomalyOnly.undeterminedReasons
    .some(r => r.startsWith('seal-')));
  // 证据全缺：undetermined，不冒充无信号
  const empty = evaluateSelfCalcSignal({code: '600000', points: [],
    now: T(10, 4, 20)});
  assert.equal(empty.overall, 'undetermined');
  assert.equal(empty.anomaly.determined, false);
  assert.ok(empty.undeterminedReasons.length >= 3);
  // 结构失效优先登记
  const broken = [...STRUCTURE().slice(0, 8), minute(10, 3, 9.95, 2300)];
  const inv = evaluateSelfCalcSignal({code: '600000', points: broken,
    ...OPTS, now: T(10, 3, 20)});
  assert.equal(inv.overall, 'evidence-invalidated');
  assert.ok(inv.invalidations.some(r => r.startsWith('structure-')));
});
