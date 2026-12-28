// 马上雷达/zzshare 分字段隔离测试: 全部构造夹具, 非真实回包验收.
// 两源 pending-intraday: 解析成功也不得 usableForDecision.
import test from 'node:test'; import assert from 'node:assert/strict';
import { RADAR_LIMITS, ZZSHARE_LIMITS, RADAR_ZZSHARE_FIELDS,
  planRadarZzshareField, normalizeRadarZzshareCode, guardRadarQuota,
  guardZzshareAccess, normalizeRadarQuote, normalizeRadarSectorFlow,
  normalizeRadarScreenRow, normalizeZzshareRtK,
  normalizeZzshareMoneyflow, normalizeZzsharePlateRank, guardZzshareHeat }
  from '../public/nova/muse-source-radar-zzshare.mjs';

const NOW = Date.parse('2026-12-21T10:00:00+08:00');
const TS = NOW - 60 * 1000;

test('分字段登记: 全pending无primary, 板块主力同源, 涨速仅zzshare候选', () => {
  for (const [field, caps] of Object.entries(RADAR_ZZSHARE_FIELDS)) {
    const plan = planRadarZzshareField(field);
    assert.equal(plan.status, 'pending-only', field);
    assert.equal(plan.primary, null, field);
    for (const c of caps) {
      assert.equal(c.readiness, 'pending-intraday');
      assert.equal(c.verifiedLive, false);
      assert.equal(c.usableForDecision, false);
    }
  }
  const sectorMain = RADAR_ZZSHARE_FIELDS.sectorMainForce
    .find(c => c.via === 'get_sector_fund_flow');
  assert.equal(sectorMain.independence, 'same-as-eastmoney-ths');
  assert.deepEqual(RADAR_ZZSHARE_FIELDS.riseSpeed.map(c => c.source),
    ['zzshare']);
  assert.equal(RADAR_ZZSHARE_FIELDS.stockAnomaly[0].kind,
    'vendor-screen-not-native-anomaly');
  assert.equal(planRadarZzshareField('orderBook').status, 'undetermined');
});

test('代码归一: 前后缀/冲突/北交所920不猜', () => {
  assert.equal(normalizeRadarZzshareCode('600519.SH').key, 'sh600519');
  assert.equal(normalizeRadarZzshareCode('sz000001').key, 'sz000001');
  assert.equal(normalizeRadarZzshareCode('SH000001.SZ'), null);
  assert.equal(normalizeRadarZzshareCode('920002'), null);
  assert.equal(normalizeRadarZzshareCode('920002.BJ').key, 'bj920002');
  assert.equal(normalizeRadarZzshareCode('bad'), null);
});

test('马上雷达额度: 匿名15/免费300/批量上限/会员拒绝/免费选股上限不猜', () => {
  assert.equal(RADAR_LIMITS.guest.callsPerDay, 15);
  assert.equal(RADAR_LIMITS.free.callsPerDay, 300);
  assert.equal(guardRadarQuota('guest', { callsToday: 14 }).remaining, 1);
  assert.equal(guardRadarQuota('guest', { callsToday: 15 }).status,
    'quota-exhausted');
  assert.equal(guardRadarQuota('guest',
    { callsToday: 0, batchSize: 6 }).status, 'invalid');
  assert.equal(guardRadarQuota('free',
    { callsToday: 0, batchSize: 20 }).status, 'pending-intraday');
  assert.equal(guardRadarQuota('free',
    { callsToday: 0, batchSize: 10, kind: 'screen' }).status,
    'undetermined');
  assert.equal(guardRadarQuota('member', { callsToday: 0 }).status,
    'undetermined');
  assert.equal(guardRadarQuota('guest', {}).status, 'undetermined');
});

test('zzshare守卫: rt_k须Token+20/分, 匿名限频不报无限额, 拒收凭据本体', () => {
  assert.equal(ZZSHARE_LIMITS.rtK.callsPerMinute, 20);
  assert.equal(guardZzshareAccess('rt_k').note,
    'zzshare-rt-k-token-required');
  assert.equal(guardZzshareAccess('rt_k',
    { hasToken: true, callsLastMinute: 20 }).status, 'quota-exhausted');
  const anon = guardZzshareAccess('stock_moneyflow');
  assert.equal(anon.status, 'pending-intraday');
  assert.equal(anon.ratePerMinute, null);
  assert.equal(guardZzshareAccess('rt_k',
    { hasToken: true, token: 'x' }).status, 'invalid');
});

test('雷达个股: 分字段降级(主力单位未声明只降主力), 串股/过期/无价拒绝', () => {
  const row = { tool: 'get_a_share_realtime_quotes', code: '600519',
    price: 1500, changePct: 2, amount: 1e9, amountUnit: 'yuan',
    mainNet: 5000, themes: ['白酒'], asOf: TS };
  const r = normalizeRadarQuote(row, { now: NOW, expectedCode: '600519.SH' });
  assert.equal(r.status, 'pending-intraday');
  assert.equal(r.usableForDecision, false);
  assert.equal(r.row.amountYuan, 1e9);
  assert.equal(r.row.mainNetYuan, null);
  assert.deepEqual(r.degradedFields, ['mainNet:unit-undeclared']);
  const ok = normalizeRadarQuote(
    { ...row, mainNetUnit: 'yuan' }, { now: NOW });
  assert.equal(ok.row.mainNetYuan, 5000);
  assert.equal(ok.row.mainCaliberExplicit, false);
  assert.equal(normalizeRadarQuote(row,
    { now: NOW, expectedCode: '000001' }).status, 'invalid');
  assert.equal(normalizeRadarQuote({ ...row, asOf: NOW - 3600e3 },
    { now: NOW }).status, 'stale');
  assert.equal(normalizeRadarQuote({ ...row, price: null },
    { now: NOW }).status, 'undetermined');
  assert.equal(normalizeRadarQuote({ ...row, tool: 'x' },
    { now: NOW }).status, 'undetermined');
});

test('雷达板块主力: 口径来源必填且标同源, 单位缺失未判定', () => {
  const row = { tool: 'get_sector_fund_flow', sectorName: '半导体',
    mainNet: 3e8, mainNetUnit: 'yuan', caliberSource: 'eastmoney',
    asOf: TS };
  const r = normalizeRadarSectorFlow(row, { now: NOW });
  assert.equal(r.status, 'pending-intraday');
  assert.equal(r.row.independence, 'same-as-eastmoney');
  assert.equal(normalizeRadarSectorFlow(
    { ...row, caliberSource: undefined }, { now: NOW }).status,
    'undetermined');
  assert.equal(normalizeRadarSectorFlow(
    { ...row, mainNetUnit: 'wan' }, { now: NOW }).status, 'undetermined');
});

test('雷达筛选: 候选非异动, 无条件回显未判定, 涨速字段出现拒绝', () => {
  const row = { tool: 'screen_a_share_realtime_stocks', code: '300308',
    changePct: 5, amountYuan: 2e9, mainNetYuan: 8e7,
    filters: { minAmountYuan: 1e9, minMainNetYuan: 5e7,
      changePctMin: 3, changePctMax: 7 }, asOf: TS };
  const r = normalizeRadarScreenRow(row, { now: NOW });
  assert.equal(r.status, 'pending-intraday');
  assert.match(r.row.kind, /not-native-anomaly/);
  assert.equal(normalizeRadarScreenRow({ ...row, filters: null },
    { now: NOW }).status, 'undetermined');
  assert.equal(normalizeRadarScreenRow({ ...row, riseSpeed: 1 },
    { now: NOW }).status, 'invalid');
});

test('zzshare rt_k: 无观测时刻未判定, num=0哨兵转null, min5涨速候选标注', () => {
  const row = { ts_code: '000001.SZ', name: '平安银行', close: 11,
    pre_close: 10.8, vol: 1000, amount: 11000, num: 0,
    bid_price1: 10.99, ask_price1: 11.01, min5_chgpct: 0.8 };
  assert.equal(normalizeZzshareRtK(row, { now: NOW }).status,
    'undetermined');
  const r = normalizeZzshareRtK(row, { now: NOW, observedTs: TS,
    expectedCode: '000001' });
  assert.equal(r.status, 'pending-intraday');
  assert.equal(r.row.tradeCount, null);
  assert.equal(r.row.riseSpeed5mPct, 0.8);
  assert.equal(r.row.tsKind, 'caller-observed');
  assert.equal(normalizeZzshareRtK(row, { now: NOW, observedTs: TS,
    expectedCode: '600519' }).status, 'invalid');
  assert.equal(normalizeZzshareRtK({ ...row, close: 0 },
    { now: NOW, observedTs: TS }).status, 'undetermined');
});

test('zzshare主力: 口径未声明一律未判定, 声明后仍pending', () => {
  const row = { code: '600519', mainNet: 1e8, asOf: TS };
  const r = normalizeZzshareMoneyflow(row, { now: NOW });
  assert.equal(r.status, 'undetermined');
  assert.equal(r.note, 'zzshare-moneyflow-caliber-unpublished');
  assert.equal(r.missing.length, 3);
  const declared = normalizeZzshareMoneyflow(
    { ...row, unit: 'yuan', granularity: 'minute', tiersVerified: true },
    { now: NOW });
  assert.equal(declared.status, 'pending-intraday');
  assert.equal(declared.usableForDecision, false);
  assert.equal(normalizeZzshareMoneyflow(row,
    { api: 'daily', now: NOW }).status, 'undetermined');
});

test('zzshare板块/热度: 板块主力不采信, 热度冒充主力拒绝', () => {
  const r = normalizeZzsharePlateRank(
    { plateName: '半导体', rank: 1, changePct: 4, mainNet: 9e8, asOf: TS },
    { now: NOW });
  assert.equal(r.status, 'pending-intraday');
  assert.equal(r.row.mainNetYuan, null);
  assert.ok(r.row.mainNetRejected);
  assert.equal(guardZzshareHeat(
    { code: '600519', rank: 3, presentedAs: 'mainForce' }).status,
    'invalid');
  const heat = guardZzshareHeat({ code: '600519', rank: 3 });
  assert.equal(heat.status, 'pending-intraday');
  assert.equal(heat.row.marketData, false);
});
