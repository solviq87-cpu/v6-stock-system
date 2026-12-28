// 12再下一波：116审计 missing103 逐项分类 + 公开14条
// 真取供数。假 fetch 夹具只验取数/审计接线与防假绿，
// 真实公开值实测见凭据 fayo-12-public-supply103。
import test from 'node:test';
import assert from 'node:assert/strict';
import { auditP1aRealPayloads }
  from '../public/nova/muse-p1a-closeout.mjs';
import { deriveP1aLiveSupply }
  from '../public/nova/muse-p1a-live-supply.mjs';
import { classifyP1aMissing103, fetchP1aPublicSupply,
  P1A_MISSING103_CLASSIFICATION }
  from '../public/nova/muse-p1a-public-supply.mjs';

const D = '2026-12-18';
const NOW = Date.parse('2026-12-19T22:45:00+08:00');
// 上一波审计基线（真实公开值）：missing103/partial7/rejected6
const baseline = {
  '/api/state': { snapshotDay: D, marketClock: { day: D },
    dashboard: { totalStocks: 5582, rows: [
      { code: '600000', name: '浦发银行', day: D }] },
    closeSession: { tradeDate: D, cards: { ranked:
      { tradeDate: D, rows: [{ code: '600000', day: D }] } } } },
  '/api/v6/matches': { day: D, totalStocks: 5582,
    totalScanned: 5582, count: 1, page: 1, pageSize: 50,
    items: [{ code: '600000', day: D }] },
  '/api/quant-picks': { day: D, totalScanned: 5582, count: 1,
    items: [{ code: '600000', day: D }] },
  '/api/reference-indexes': { day: D, indices: [
    { code: '000001', value: 3619.74, day: D },
    { code: '399001', value: 10722.548, day: D },
    { code: '399006', value: 2338.389, day: D }] },
};
const auditWith = supplyById => {
  const s = deriveP1aLiveSupply(baseline, { tradeDay: D });
  return auditP1aRealPayloads({ routeTable: baseline,
    poolDenominators: s.poolDenominators,
    payloadById: supplyById, sourceKind: 'fetched' },
    { tradeDay: D, role: 'edit' });
};

const jsonRes = obj => ({ ok: true, status: 200,
  arrayBuffer: async () =>
    new TextEncoder().encode(JSON.stringify(obj)).buffer,
  json: async () => obj });
const textRes = (text, enc = 'utf-8') => ({ ok: true,
  status: 200,
  arrayBuffer: async () => enc === 'gbk'
    ? new TextEncoder().encode(text).buffer
    : new TextEncoder().encode(text).buffer });
const pool = rows => ({ data: { tc: rows.length, pool: rows } });
const ztRows = [
  { c: '002045', n: '国光电器', p: 13460, zdp: 9.97,
    hybk: '消费电子', lbc: 3 },
  { c: '600000', n: '浦发银行', p: 10410, zdp: 9.99,
    hybk: '银行', lbc: 1 },
  { c: '000001', n: '平安银行', p: 11000, zdp: 10.01,
    hybk: '银行', lbc: 2 },
];
function fakeFetch({ failZt = false } = {}) {
  return async (url) => {
    const u = String(url);
    if (u.includes('getHQNodeStockCount')) return jsonRes(5);
    if (u.includes('getHQNodeData')) return jsonRes([
      { symbol: 'sh600000', code: '600000', name: '浦发银行', trade: '10.41', changepercent: -0.95 },
      { symbol: 'sz000001', code: '000001', name: '平安银行', trade: '11', changepercent: 1.2 },
      { symbol: 'sz300750', code: '300750', name: '宁德时代', trade: '380', changepercent: 0 },
      { symbol: 'sh688001', code: '688001', name: '华兴源创', trade: '30', changepercent: 2.1 },
      { symbol: 'bj920002', code: '920002', name: '万达轴承', trade: '20', changepercent: -1.1 }]);
    if (u.includes('getBoardRankList')) {
      const offset = Number(/offset=(\d+)/.exec(u)[1]);
      const all = [
        { code: 'sh600000', name: '浦发银行', zxj: 10.41,
          zdf: -0.95 },
        { code: 'sz000001', name: '平安银行', zxj: 11,
          zdf: 1.2 },
        { code: 'sz300750', name: '宁德时代', zxj: 380,
          zdf: 0 },
      ];
      return jsonRes({ code: 0, data: { total: 3,
        rank_list: offset === 0 ? all : [] } });
    }
    if (u.includes('hq.sinajs.cn')) return textRes(
      'var hq_str_sh600000="浦发银行,10.5,10.51,10.41,10.57,'
      + '10.36,10.4,10.41,49476486,516867852,0,0,0,0,0,0,0,0,'
      + '0,0,0,0,0,0,0,0,0,0,0,0,2026-12-18,15:00:00,00";\n'
      + 'var hq_str_sh000001="上证指数,0,0,3619.74,0,0,0,0,0,0,'
      + '0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,'
      + '2026-12-18,15:00:00,00";\n'
      + 'var hq_str_sz399001="深证成指,0,0,10722.548,0,0,0,0,'
      + '0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,'
      + '2026-12-18,15:00:00,00";\n'
      + 'var hq_str_sz399006="创业板指,0,0,2338.389,0,0,0,0,'
      + '0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,'
      + '2026-12-18,15:00:00,00";');
    if (u.includes('getTopicZTPool'))
      return failZt ? { ok: false, status: 502 }
        : jsonRes(pool(ztRows));
    if (u.includes('getTopicZBPool')) return jsonRes(pool([
      { c: '002045', n: '国光电器', p: 13000, zdp: 6.1,
        hybk: '消费电子', zbc: 1 }]));
    if (u.includes('getTopicDTPool')) return jsonRes(pool([
      { c: '000002', n: '万科A', p: 5000, zdp: -10,
        hybk: '房地产' }]));
    if (u.includes('smartbox')) return textRes(
      'v_hint="sh~600000~浦发银行~pfyh~GP-A"');
    if (u.includes('scale=240')) return jsonRes([
      { day: '2026-12-17', open: '10.4', high: '10.6',
        low: '10.3', close: '10.51', volume: '40000000' },
      { day: D, open: '10.5', high: '10.57', low: '10.36',
        close: '10.41', volume: '49476486' }]);
    if (u.includes('scale=5')) return jsonRes([
      { day: `${D} 09:35:00`, open: '10.5', high: '10.5',
        low: '10.4', close: '10.45', volume: '100000' },
      { day: `${D} 15:00:00`, open: '10.4', high: '10.42',
        low: '10.4', close: '10.41', volume: '200000' }]);
    if (u.includes('MoneyFlow')) return jsonRes([
      { opendate: D, netamount: '25520048' }]);
    if (u.includes('cninfo')) return jsonRes({
      totalAnnouncement: 1, announcements: [{
        secCode: '600000', secName: '浦发银行',
        announcementId: '1225730638',
        announcementTitle: '关于绿色金融债券发行完毕的公告',
        announcementTime: Date.parse('2026-12-17T00:00:00+08:00'),
        adjunctUrl: 'finalpage/2026-12-17/1225730638.PDF' }] });
    throw new Error(`unexpected ${u}`);
  };
}

test('C1 missing103逐项分类与审计基线逐号对账', () => {
  const base = auditWith({});
  assert.deepEqual(base.byState,
    { missing: 108, retired: 1, partial: 7 });
  assert.deepEqual(base.retired, ['FN072']);
  // Six pools denied to the old viewer are eligible for an owner read.
  // There is still no data for them in this fixture. Preserve the original 103.
  const notSupplied = ['POOL05','POOL06','POOL07','POOL20','POOL21','POOL22'];
  assert.deepEqual(base.items.filter(i => notSupplied.includes(i.id) && i.state === 'missing')
    .map(i => i.id).sort(), notSupplied);
  const historicalIds = base.items.filter(i => (i.state === 'missing' && !notSupplied.includes(i.id))
    || i.state === 'retired').map(i => i.id).sort();
  assert.deepEqual(
    Object.keys(P1A_MISSING103_CLASSIFICATION).sort(),
    historicalIds);
  const c = classifyP1aMissing103();
  assert.equal(c.total, 103);
  assert.deepEqual(c.retiredIds, ['FN072']);
  assert.deepEqual(c.byCategory, { 'public-fetch': 14,
    'public-partial': 31, 'login-backend': 31, retired: 1,
    'internal-ledger': 22, 'view-device': 4 });
  for (const it of c.items) {
    assert.ok(it.need && it.unlock, it.id);
  }
});

test('C2 公开14条真取供数后审计历史103中退役1、missing108→94 verified7→21', async () => {
  const r = await fetchP1aPublicSupply({ fetchFn: fakeFetch(),
    tradeDay: D, code: '600000', now: NOW });
  assert.deepEqual(r.errors, []);
  assert.equal(r.suppliedIds.length, 14);
  assert.deepEqual(r.suppliedIds,
    classifyP1aMissing103().publicFetchIds.sort());
  // 来源/范围/口径标注，不冒充后端回包/题材/全市场
  assert.match(r.supplyById.REVIEW01.scope, /含科创板\/北交所/);
  assert.equal(r.supplyById.REVIEW01.sampleTotal, 5);
  assert.equal(r.supplyById.REVIEW01.upCount, 2);
  assert.equal(r.supplyById.REVIEW01.downCount, 2);
  assert.equal(r.supplyById.C02.sampleTotal, 5);
  assert.equal(r.supplyById.REVIEW06.caliber, 'industry');
  assert.equal(r.supplyById.REVIEW06.claimedTheme, false);
  assert.match(r.supplyById.FN084.source, /cninfo/);
  const a = auditWith(r.supplyById);
  assert.deepEqual(a.retired, ['FN072']);
  assert.equal(a.byState.missing, 94);
  assert.equal(a.realPayloadVerified, 21);
  assert.equal(a.formallyAcceptedNew, 0);
  for (const id of r.suppliedIds)
    assert.ok(a.verifiedIds.includes(id), id);
});

test('C3 源失败逐源隔离：涨停池挂则相关5条保持missing不填零', async () => {
  const r = await fetchP1aPublicSupply({
    fetchFn: fakeFetch({ failZt: true }),
    tradeDay: D, code: '600000', now: NOW });
  assert.equal(r.errors.length, 1);
  assert.equal(r.errors[0].source, 'eastmoney-zt-pool');
  for (const id of ['REVIEW02', 'REVIEW05', 'REVIEW06',
    'REVIEW07'])
    assert.equal(r.supplyById[id], undefined, id);
  assert.ok(r.supplyById.REVIEW03 && r.supplyById.REVIEW01);
  const a = auditWith(r.supplyById);
  assert.deepEqual(a.retired, ['FN072']);
  assert.equal(a.byState.missing, 108 - 10);
});
