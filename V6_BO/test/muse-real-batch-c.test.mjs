// batch-c 离线回归：合成夹具只验扫描汇总/富集口径，不冒充真实
// 供数；真实结果见 validation 凭据 fayo-326-real-batch-c。
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBoardRankPage, summarizeScan, crossCheckPools,
  enrichRouteTableC } from '../public/nova/muse-real-batch-c.mjs';

const page = { code: 0, data: { total: 3, rank_list: [
  { code: 'sh600000', name: '浦发银行', zxj: '10.41', zdf: '-0.95' },
  { code: 'sz000001', name: '平安银行', zxj: '11.70', zdf: '0.00' },
  { code: 'sz300750', name: '宁德时代', zxj: '205.30', zdf: '1.20' }] } };

test('parseBoardRankPage 形状/拒绝信封整页不收', () => {
  assert.equal(parseBoardRankPage(page).rows.length, 3);
  assert.equal(parseBoardRankPage({ code: 0, ok: false,
    data: page.data }), null);
  assert.equal(parseBoardRankPage({ code: 0, data: { total: 1,
    rank_list: [{ code: 'xx', name: 'x', zxj: '1', zdf: '0' }] } }), null);
  assert.equal(parseBoardRankPage(null), null);
});

test('summarizeScan 去重对账+广度复算，不完整不 complete', () => {
  const rows = parseBoardRankPage(page).rows;
  const s = summarizeScan([...rows, rows[0]], 3);
  assert.equal(s.complete, true);
  assert.deepEqual([s.upCount, s.downCount, s.flatCount], [1, 1, 1]);
  assert.equal(s.upRatio, 33.3333);
  assert.equal(summarizeScan(rows.slice(0, 2), 3).complete, false);
});

test('crossCheckPools 名称/价格/范围外如实', () => {
  const scan = parseBoardRankPage(page).rows;
  const c = crossCheckPools(scan, { zt: [
    { c: '600000', n: '浦发银行', p: 10410 },
    { c: '688210', n: '科创样本', p: 10000 }] });
  assert.deepEqual(c.zt, { total: 2, inScan: 1, nameOk: 1,
    priceOk: 1, outside: ['688210'] });
});

test('enrich 只在扫描完整时供广度/coverage，completeForScope 恒 false', () => {
  const scan = summarizeScan(parseBoardRankPage(page).rows, 3);
  const table = { '/api/state': { dashboard: {} },
    '/api/v6/matches': { items: [{ code: '600000' }], totalSignals: 1 },
    '/api/kline': { rows: [{ amount: null, amountMethod: null },
      { amount: 100, amountMethod: 'reported' }], dataQuality: {} },
    '/api/analyze': { code: '600000' } };
  const out = enrichRouteTableC(table, { scan, flowWhy: 'x', quoteAt: 123 });
  assert.equal(out['/api/state'].dashboard.mood.upRatio, 33.3333);
  assert.equal(out['/api/state'].dashboard.breadth.sampleSize, 3);
  assert.equal(out['/api/v6/matches'].totalScanned, 3);
  assert.equal(out['/api/v6/matches'].completeForScope, false);
  assert.equal(out['/api/v6/matches'].liveCertified, false);
  assert.equal(out['/api/kline'].dataQuality.amountMethod, 'reported');
  assert.equal(out['/api/kline'].dataQuality.learningEligible, false);
  assert.equal(out['/api/analyze'].flowWhy, 'x');
  // 不改入参；扫描不完整不供
  assert.equal(table['/api/state'].dashboard.mood, undefined);
  const bad = enrichRouteTableC(table,
    { scan: summarizeScan(scan.rows.slice(0, 1), 3) });
  assert.equal(bad['/api/state'].dashboard.mood, undefined);
  assert.equal(bad['/api/v6/matches'].totalScanned, undefined);
});
