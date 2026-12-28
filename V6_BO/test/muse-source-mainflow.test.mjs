// 主力资金归一层测试：四档/主力恒等式/占比分母/粒度分离/冲突未判定。
// 全部为构造夹具，非真实行情，不得据此宣称真实资金流已接通。
import test from 'node:test'; import assert from 'node:assert/strict';
import {normalizeMainFlow, normalizeMainFlowBatch, aggregateMainFlow,
  fromSinaFundFlow, fromMinuteFundFlow, fromEastmoneyClistRow,
  fromEastmoneyFundFlowRow, fromTencentZljlrRow, MAIN_FLOW_SOURCES}
  from '../public/nova/muse-source-mainflow.mjs';
import {parseSinaFundFlow} from '../public/nova/muse-fund-flow.mjs';
import {parseMinuteFundFlow} from '../public/nova/muse-minute-fund-flow.mjs';

// 东财日级四档：成交额 5 亿，主力 3000 万 = 超大 2000 万 + 大 1000 万
const emDaily = (over = {}) => ({source: 'eastmoney', code: '600000',
  granularity: 'daily', date: '2026-12-18', time: null, unit: 'yuan',
  turnoverYuan: 500_000_000, mainNet: 30_000_000, mainRatio: 0.06,
  tiers: {xlarge: {net: 20_000_000, ratio: 0.04}, large: {net: 10_000_000, ratio: 0.02},
    medium: {net: -12_000_000, ratio: -0.024}, small: {net: -18_000_000, ratio: -0.036}},
  ...over});

test('东财四档齐全: ok,主力复算/平衡/分母/占比合计全过,厂商计算标注', () => {
  const r = normalizeMainFlow(emDaily());
  assert.equal(r.status, 'ok'); assert.equal(r.usable, true);
  assert.equal(r.main.netYuan, 30_000_000);
  assert.equal(r.main.kind, 'vendor-calculated-checked');
  assert.equal(r.kind, 'vendor-calculated');
  assert.deepEqual(r.checks, {mainSumOk: true, balanceOk: true,
    ratioDenominatorOk: true, ratioSumOk: true});
  assert.deepEqual(r.missingTiers, []);
  assert.equal(r.denominator.source, 'declared');
});

test('主力恒等式冲突: 厂商主力≠超大+大 -> undecided,不挑赢家两值并列', () => {
  const r = normalizeMainFlow(emDaily({mainNet: 45_000_000, mainRatio: 0.09}));
  assert.equal(r.status, 'undecided'); assert.equal(r.usable, false);
  assert.equal(r.checks.mainSumOk, false);
  assert.equal(r.main.netYuan, null);
  assert.equal(r.main.vendorNetYuan, 45_000_000);
  assert.equal(r.main.derivedNetYuan, 30_000_000);
  assert.ok(r.issues.includes('main-sum-conflict'));
});

test('无厂商主力: 主力=超大+大派生并标注,不冒充厂商值', () => {
  const rec = emDaily(); delete rec.mainNet; delete rec.mainRatio;
  const r = normalizeMainFlow(rec);
  assert.equal(r.status, 'ok');
  assert.equal(r.main.netYuan, 30_000_000);
  assert.equal(r.main.kind, 'derived-xlarge-plus-large');
  assert.equal(r.main.ratio, 0.06);
  assert.equal(r.checks.mainSumOk, null);
});

test('占比分母冲突: ratio 与 net/成交额不符 -> undecided', () => {
  const rec = emDaily();
  rec.tiers.xlarge.ratio = 0.10; // 2000万/5亿=4%,给 10%
  const r = normalizeMainFlow(rec);
  assert.equal(r.checks.ratioDenominatorOk, false);
  assert.equal(r.status, 'undecided'); assert.equal(r.usable, false);
});

test('无成交额: 各档反推分母互洽则 implied 校验通过', () => {
  const rec = emDaily(); delete rec.turnoverYuan;
  const r = normalizeMainFlow(rec);
  assert.equal(r.denominator.source, 'implied-from-ratios');
  assert.equal(r.denominator.impliedYuan, 500_000_000);
  assert.equal(r.checks.ratioDenominatorOk, true);
  assert.equal(r.status, 'ok');
});

test('无成交额且反推分母互斥: 冲突未判定', () => {
  const rec = emDaily(); delete rec.turnoverYuan;
  rec.tiers.small.ratio = -0.09; // 反推 2 亿,与其余 5 亿互斥
  const r = normalizeMainFlow(rec);
  assert.equal(r.checks.ratioDenominatorOk, false);
  assert.equal(r.status, 'undecided');
});

test('新浪型: 仅超大+主力,大单派生标注,中/小 missing 不填零,partial', () => {
  const r = normalizeMainFlow({source: 'sina', code: '600000', granularity: 'daily',
    date: '2026-12-18', time: null, unit: 'yuan',
    mainNet: 30_000_000, mainRatio: 0.06,
    tiers: {xlarge: {net: 20_000_000, ratio: 0.04}}});
  assert.equal(r.status, 'partial'); assert.equal(r.usable, true);
  assert.equal(r.tiers.large.netYuan, 10_000_000);
  // 余项是否纯大单未证实（net=r0+r1+r2 并存），标残差不贴大单
  assert.equal(r.tiers.large.kind, 'derived-main-minus-r0-residual');
  assert.equal(r.caliber, 'sina-moneyflow-daily'); assert.equal(r.market, 'sh');
  assert.equal(r.tiers.medium.netYuan, null);
  assert.equal(r.tiers.small.missing, true);
  assert.deepEqual(r.missingTiers, ['medium', 'small']);
  assert.equal(r.checks.balanceOk, null); // 档不全不冒充平衡已核
  assert.equal(r.denominator.source, 'implied-from-ratios');
});

test('富途 in/out: net 派生标注 derived-in-minus-out', () => {
  const r = normalizeMainFlow({source: 'futu', code: '600000', granularity: 'realtime',
    date: '2026-12-18', time: '14:30', unit: 'yuan',
    tiers: {xlarge: {in: 50_000_000, out: 30_000_000},
      large: {in: 40_000_000, out: 30_000_000},
      medium: {in: 20_000_000, out: 32_000_000},
      small: {in: 10_000_000, out: 28_000_000}}});
  assert.equal(r.status, 'ok');
  assert.equal(r.tiers.xlarge.kind, 'derived-in-minus-out');
  assert.equal(r.main.netYuan, 30_000_000);
  assert.equal(r.semantics, 'snapshot');
});

test('通达信万元单位: 显式 wan-yuan 换算;未声明单位 invalid(防万倍误差)', () => {
  const base = {source: 'tdx', code: '600000', granularity: 'daily',
    date: '2026-12-18', time: null, mainNet: 3000,
    tiers: {xlarge: {net: 2000}, large: {net: 1000}}};
  const ok = normalizeMainFlow({...base, unit: 'wan-yuan'});
  assert.equal(ok.main.netYuan, 30_000_000); assert.equal(ok.status, 'partial');
  const bad = normalizeMainFlow(base);
  assert.equal(bad.status, 'invalid'); assert.ok(bad.issues.includes('unit-undeclared'));
});

test('粒度冒充全 invalid: 日级带时刻/分钟无时刻/午休时刻/日级非daily-total', () => {
  assert.equal(normalizeMainFlow(emDaily({time: '14:30'})).status, 'invalid');
  assert.equal(normalizeMainFlow(emDaily({granularity: 'minute', time: null})).status, 'invalid');
  assert.equal(normalizeMainFlow(emDaily({granularity: 'realtime', time: '12:00'})).status, 'invalid');
  assert.equal(normalizeMainFlow(emDaily({semantics: 'cumulative'})).status, 'invalid');
});

test('百分值误入/符号矛盾/串股代码/未知源 invalid 或未判定', () => {
  const rec = emDaily(); rec.tiers.large.ratio = 2; // 2% 写成 2
  assert.equal(normalizeMainFlow(rec).status, 'invalid');
  const sign = emDaily(); sign.tiers.large.ratio = -0.02;
  const rs = normalizeMainFlow(sign);
  assert.equal(rs.usable, false);
  assert.equal(normalizeMainFlow(emDaily({code: '60000'})).status, 'invalid');
  assert.equal(normalizeMainFlow(emDaily({source: 'unknown'})).status, 'invalid');
  assert.equal(normalizeMainFlow(null).status, 'missing');
  assert.equal(normalizeMainFlow(null).verdict, 'undecided');
});

test('主力不可判定: 只有中/小单 -> undecided 不填零', () => {
  const r = normalizeMainFlow({source: 'tdx', code: '600000', granularity: 'daily',
    date: '2026-12-18', time: null, unit: 'yuan',
    tiers: {medium: {net: -1_000_000}, small: {net: -2_000_000}}});
  assert.equal(r.status, 'undecided'); assert.equal(r.main.netYuan, null);
  assert.ok(r.issues.includes('main-undeterminable'));
});

test('桥接既有解析器: 新浪日级与东财分钟输出可直接归一且粒度不混', () => {
  const sina = parseSinaFundFlow(JSON.stringify([{opendate: '2026-12-18',
    trade: '10.00', netamount: '30000000', ratioamount: '0.06',
    r0_net: '20000000', r0_ratio: '0.04'}]),
    {code: '600000', expectedDate: '2026-12-18', expectedClose: 10,
     expectedAmountYuan: 500_000_000});
  assert.equal(sina.status, 'ok');
  const rs = normalizeMainFlow(fromSinaFundFlow(sina));
  assert.equal(rs.granularity, 'daily'); assert.equal(rs.status, 'partial');
  assert.equal(rs.main.netYuan, 30_000_000);

  const minute = parseMinuteFundFlow({data: {code: '600000', klines: [
    '2026-12-18 14:30,30000000,-18000000,-12000000,10000000,20000000']}},
    '600000', '2026-12-18');
  assert.equal(minute.status, 'ok');
  const rm = normalizeMainFlow(fromMinuteFundFlow(minute));
  assert.equal(rm.granularity, 'minute'); assert.equal(rm.time, '14:30');
  assert.equal(rm.semantics, 'cumulative'); assert.equal(rm.status, 'ok');
  assert.equal(fromSinaFundFlow({status: 'stale'}), null);
});

test('批次: 日级/分钟/实时分组隔离,跨粒度不互证不合并', () => {
  const minute = {...emDaily(), granularity: 'minute', time: '14:30',
    semantics: 'cumulative'};
  const batch = normalizeMainFlowBatch([emDaily(), minute],
    {code: '600000', date: '2026-12-18',
     expectedSources: ['eastmoney', 'futu', 'tdx', 'sina']});
  assert.equal(batch.groups.daily.records.length, 1);
  assert.equal(batch.groups.minute.records.length, 1);
  assert.equal(batch.groups.realtime.records.length, 0);
  // 同源不同粒度不构成共识,单源未互证如实标注
  assert.equal(batch.groups.daily.agreement, 'single-source-unverified');
  assert.deepEqual(batch.groups.daily.missingSources, ['futu', 'tdx', 'sina']);
  assert.equal(batch.status, 'ok');
});

test('批次跨源冲突: 同粒度主力符号相反 -> 全组未判定,不挑赢家', () => {
  const futuNeg = {source: 'futu', code: '600000', granularity: 'daily',
    date: '2026-12-18', time: null, unit: 'yuan', mainNet: -25_000_000,
    tiers: {xlarge: {net: -15_000_000}, large: {net: -10_000_000},
      medium: {net: 10_000_000}, small: {net: 15_000_000}}};
  const batch = normalizeMainFlowBatch([emDaily(), futuNeg],
    {code: '600000', date: '2026-12-18'});
  assert.equal(batch.status, 'undecided');
  assert.equal(batch.groups.daily.agreement, 'conflict');
  assert.equal(batch.groups.daily.conflicts[0].type, 'main-sign-conflict');
  assert.ok(batch.groups.daily.records.every(r => !r.usable));
});

test('批次跨口径一致: 只比方向不给区间;异刻分钟不可比不报冲突', () => {
  const tdx = {source: 'tdx', code: '600000', granularity: 'daily',
    date: '2026-12-18', time: null, unit: 'yuan', mainNet: 32_000_000,
    tiers: {xlarge: {net: 21_000_000}, large: {net: 11_000_000},
      medium: {net: -14_000_000}, small: {net: -18_000_000}}};
  const batch = normalizeMainFlowBatch([emDaily(), tdx],
    {code: '600000', date: '2026-12-18'});
  // 东财/通达信阈值不同：方向一致、量级差登记口径差，不造共识区间
  assert.equal(batch.groups.daily.agreement, 'agree-direction-only');
  assert.equal(batch.groups.daily.mainRangeYuan, null);
  assert.equal(batch.groups.daily.caliberDifferences.length, 1);
  assert.equal(batch.status, 'ok');

  const m1 = {...emDaily(), granularity: 'minute', time: '10:00'};
  const m2 = {...tdx, granularity: 'minute', time: '14:30', mainNet: -32_000_000,
    tiers: {xlarge: {net: -21_000_000}, large: {net: -11_000_000},
      medium: {net: 14_000_000}, small: {net: 18_000_000}}};
  const bm = normalizeMainFlowBatch([m1, m2], {code: '600000', date: '2026-12-18'});
  assert.equal(bm.groups.minute.conflicts.length, 0); // 异刻快照不可比
  assert.equal(bm.groups.minute.agreement, 'single-source-unverified');
});

test('批次: 串股/异日/invalid 进 rejected;同源重复即冲突;空批次 missing', () => {
  const batch = normalizeMainFlowBatch(
    [emDaily(), emDaily({code: '000001'}), emDaily({date: '2026-12-17'}),
     emDaily({unit: undefined})],
    {code: '600000', date: '2026-12-18'});
  assert.equal(batch.groups.daily.records.length, 1);
  assert.equal(batch.rejected.length, 3);
  const dup = normalizeMainFlowBatch([emDaily(), emDaily()],
    {code: '600000', date: '2026-12-18'});
  assert.equal(dup.groups.daily.conflicts[0].type, 'duplicate-source');
  assert.equal(dup.status, 'undecided');
  assert.equal(normalizeMainFlowBatch([], {}).status, 'missing');
  assert.ok(MAIN_FLOW_SOURCES.sina.tiers.length === 1);
});

// ---- 2026-12-19 三源整合：东财四档/腾讯 zljlr/新浪日级 ----
const txRow = (over = {}) => fromTencentZljlrRow(
  {code: '600000', zljlr: 3000, ...over.row},
  {date: '2026-12-18', time: '14:30', ...over.opts});

test('腾讯 zljlr: 万元换算、只有合计四档 missing、partial 口径标注', () => {
  const r = normalizeMainFlow(txRow());
  assert.equal(r.status, 'partial'); assert.equal(r.usable, true);
  assert.equal(r.main.netYuan, 30_000_000); // 3000 万元
  assert.equal(r.caliber, 'tencent-zljlr-total');
  assert.deepEqual(r.missingTiers, ['xlarge', 'large', 'medium', 'small']);
  assert.equal(r.semantics, 'cumulative');
  // 无逐行时刻（分页非同刻）不得冒充同刻快照
  assert.equal(normalizeMainFlow(txRow({opts: {time: null}})).status, 'invalid');
  // zljlr 塞四档（hsfundtab 另一口径）拒绝混入
  const mixed = {...txRow(), tiers: {xlarge: {net: 1}}};
  assert.equal(normalizeMainFlow(mixed).status, 'invalid');
  // 沪市真 0 是合法值，不与北交所恒 0 混淆
  const zero = normalizeMainFlow(txRow({row: {zljlr: 0}}));
  assert.equal(zero.usable, true); assert.equal(zero.main.netYuan, 0);
});

test('北交所三源守卫: 腾讯恒0/东财四档/新浪日级一律置空未判定不混算', () => {
  const tx = normalizeMainFlow(fromTencentZljlrRow(
    {code: '920002', zljlr: 0, board_code: 'bjs'},
    {date: '2026-12-18', time: '14:30'}));
  assert.equal(tx.status, 'undecided'); assert.equal(tx.usable, false);
  assert.equal(tx.market, 'bj'); assert.equal(tx.main.netYuan, null);
  assert.equal(tx.main.vendorNetYuan, null); // 不留可被求和的 0
  assert.equal(tx.rawExcluded.mainNetYuan, 0);
  assert.ok(tx.issues.includes('bse-tencent-zljlr-constant-zero-excluded'));
  // 北交所非零同样未判定（覆盖未实测，防串股/新口径误认）
  const txNz = normalizeMainFlow(fromTencentZljlrRow(
    {code: '920002', zljlr: 500, board_code: 'bjs'},
    {date: '2026-12-18', time: '14:30'}));
  assert.equal(txNz.usable, false); assert.equal(txNz.main.netYuan, null);
  assert.equal(txNz.rawExcluded.mainNetYuan, 5_000_000);
  // 东财四档北交所（fs 不含/secid 未核）与新浪日级北交所同守卫
  const em = normalizeMainFlow({...emDaily(), code: '920002'});
  assert.equal(em.usable, false); assert.equal(em.main.netYuan, null);
  assert.equal(em.tiers.xlarge.netYuan, null);
  const sina = normalizeMainFlow({source: 'sina', code: '430047',
    granularity: 'daily', date: '2026-12-18', time: null, unit: 'yuan',
    mainNet: 1_000_000, tiers: {xlarge: {net: 600_000}}});
  assert.equal(sina.market, 'bj'); assert.equal(sina.legacyBse, true);
  assert.equal(sina.usable, false);
  // 覆盖实测后显式放行才可用
  const verified = normalizeMainFlow({...emDaily(), code: '920002',
    coverageVerified: true});
  assert.equal(verified.usable, true);
  assert.equal(verified.main.netYuan, 30_000_000);
});

test('市场双证: 显式市场与代码段冲突 invalid,未知段未判定', () => {
  assert.equal(normalizeMainFlow({...emDaily(), market: 'bj'}).status,
    'invalid');
  const unknown = normalizeMainFlow({...emDaily(), code: '123456'});
  assert.equal(unknown.status, 'undecided');
  assert.equal(unknown.market, null); assert.equal(unknown.main.netYuan, null);
  assert.ok(unknown.issues.includes('market-unknown-not-mixable'));
});

test('东财桥接: clist % 转小数+成交额分母;fflow 日/分钟粒度由行内时点定', () => {
  const clist = normalizeMainFlow(fromEastmoneyClistRow(
    {code: '600000', amountYuan: 500_000_000, mainNetYuan: 30_000_000,
     mainNetPct: 6, superLargeNetYuan: 20_000_000, superLargeNetPct: 4,
     largeNetYuan: 10_000_000, largeNetPct: 2,
     mediumNetYuan: -12_000_000, mediumNetPct: -2.4,
     smallNetYuan: -18_000_000, smallNetPct: -3.6},
    {date: '2026-12-18', time: '14:30'}));
  assert.equal(clist.status, 'ok'); assert.equal(clist.main.ratio, 0.06);
  assert.equal(clist.checks.ratioDenominatorOk, true);
  assert.equal(clist.caliber, 'eastmoney-4tier');
  // clist 无时刻不得冒充日级/实时
  assert.equal(normalizeMainFlow(fromEastmoneyClistRow(
    {code: '600000', mainNetYuan: 1}, {date: '2026-12-18'})).status,
    'invalid');
  const daily = normalizeMainFlow(fromEastmoneyFundFlowRow(
    {time: '2026-12-18', mainNetYuan: 30_000_000, mainNetPct: 6,
     superLargeNetYuan: 20_000_000, superLargeNetPct: 4,
     largeNetYuan: 10_000_000, largeNetPct: 2,
     mediumNetYuan: -12_000_000, mediumNetPct: -2.4,
     smallNetYuan: -18_000_000, smallNetPct: -3.6}, '600000'));
  assert.equal(daily.granularity, 'daily'); assert.equal(daily.status, 'ok');
  const minute = normalizeMainFlow(fromEastmoneyFundFlowRow(
    {time: '2026-12-18 14:30', mainNetYuan: 30_000_000,
     superLargeNetYuan: 20_000_000, largeNetYuan: 10_000_000,
     mediumNetYuan: -12_000_000, smallNetYuan: -18_000_000}, '600000'));
  assert.equal(minute.granularity, 'minute'); assert.equal(minute.time, '14:30');
});

test('三源同日: 日级东财/新浪只比方向,腾讯实时不与日级互证', () => {
  const sinaDaily = {source: 'sina', code: '600000', granularity: 'daily',
    date: '2026-12-18', time: null, unit: 'yuan', mainNet: 55_000_000,
    mainRatio: 0.11, tiers: {xlarge: {net: 40_000_000, ratio: 0.08}}};
  // 量级差近一倍但方向同：跨口径登记差异，不判冲突
  const batch = normalizeMainFlowBatch([emDaily(), sinaDaily, txRow()],
    {code: '600000', date: '2026-12-18'});
  assert.equal(batch.groups.daily.agreement, 'agree-direction-only');
  assert.equal(batch.groups.daily.caliberDifferences.length, 1);
  assert.equal(batch.groups.realtime.agreement, 'single-source-unverified');
  assert.equal(batch.status, 'ok');
  // 跨口径方向相反仍冲突未判定
  const flipped = {...sinaDaily, mainNet: -55_000_000, mainRatio: -0.11,
    tiers: {xlarge: {net: -40_000_000, ratio: -0.08}}};
  const bad = normalizeMainFlowBatch([emDaily(), flipped],
    {code: '600000', date: '2026-12-18'});
  assert.equal(bad.status, 'undecided');
  assert.equal(bad.groups.daily.conflicts[0].type, 'main-sign-conflict');
});

test('聚合不混算: 按口径分组无总和,北交所排除计数,覆盖不全标 partial', () => {
  const em2 = {...emDaily(), code: '000001'};
  const tx2 = fromTencentZljlrRow({code: '000001', zljlr: 1000},
    {date: '2026-12-18', time: '14:30', granularity: 'daily'});
  const txDaily = fromTencentZljlrRow({code: '600000', zljlr: 3000},
    {date: '2026-12-18', granularity: 'daily'});
  const bseTx = fromTencentZljlrRow(
    {code: '920002', zljlr: 0, board_code: 'bjs'},
    {date: '2026-12-18', granularity: 'daily'});
  const agg = aggregateMainFlow([emDaily(), em2, txDaily, tx2, bseTx],
    {granularity: 'daily', date: '2026-12-18',
     expectedCodes: ['600000', '000001', '920002']});
  assert.equal(agg.grandTotalYuan, null); // 跨口径永不混加
  assert.equal(agg.groups.length, 2);
  const em = agg.groups.find(g => g.caliber === 'eastmoney-4tier');
  const tx = agg.groups.find(g => g.caliber === 'tencent-zljlr-total');
  assert.equal(em.totalMainNetYuan, 60_000_000);
  assert.equal(tx.totalMainNetYuan, 40_000_000); // 北交所 0 未计入
  assert.deepEqual(agg.excluded.bse, ['920002']);
  assert.equal(em.complete, false);
  assert.deepEqual(em.missingCodes, ['920002']);
  assert.ok(em.coverageNote.includes('partial-coverage'));
  assert.equal(em.byMarket.sh.mainNetYuan, 30_000_000);
  assert.equal(em.byMarket.sz.mainNetYuan, 30_000_000);
  // 同口径重复股全部排除；未给 expectedCodes 不冒充全市场
  const dup = aggregateMainFlow([emDaily(), emDaily()],
    {granularity: 'daily', date: '2026-12-18'});
  assert.equal(dup.groups[0].count, 0);
  assert.deepEqual(dup.excluded.duplicate, ['600000']);
  assert.equal(dup.groups[0].complete, null);
});
