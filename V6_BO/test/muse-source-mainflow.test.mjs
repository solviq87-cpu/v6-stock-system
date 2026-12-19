// 主力资金归一层测试：四档/主力恒等式/占比分母/粒度分离/冲突未判定。
// 全部为构造夹具，非真实行情，不得据此宣称真实资金流已接通。
import test from 'node:test'; import assert from 'node:assert/strict';
import {normalizeMainFlow, normalizeMainFlowBatch,
  fromSinaFundFlow, fromMinuteFundFlow, MAIN_FLOW_SOURCES}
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
  assert.equal(r.tiers.large.kind, 'derived-main-minus-xlarge');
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

test('批次跨源一致: 只给区间共识不造合并值;异刻分钟不可比不报冲突', () => {
  const tdx = {source: 'tdx', code: '600000', granularity: 'daily',
    date: '2026-12-18', time: null, unit: 'yuan', mainNet: 32_000_000,
    tiers: {xlarge: {net: 21_000_000}, large: {net: 11_000_000},
      medium: {net: -14_000_000}, small: {net: -18_000_000}}};
  const batch = normalizeMainFlowBatch([emDaily(), tdx],
    {code: '600000', date: '2026-12-18'});
  assert.equal(batch.groups.daily.agreement, 'agree');
  assert.deepEqual(batch.groups.daily.mainRangeYuan.minYuan, 30_000_000);
  assert.equal(batch.groups.daily.mainRangeYuan.maxYuan, 32_000_000);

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
