// 样本取自通达信官方文档 get_market_snapshot_batch / get_more_info_batch 数据样本（2026-12-19核）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSnapshot, normalizeSnapshotBatch, normalizeMoreInfo, normalizeSectorList,
         chunkCodes, estimatePoints, assertNoError, TDX_META } from '../public/nova/muse-source-tdx.mjs';

const SNAP = { Amount:'46996.94', Average:'9.08', Before5MinNow:'9.09', Buyp:['9.07','9.06','9.05','9.04','9.03'],
  Buyv:['4467','11048','7788','5161','4586'], DownHome:'0', InOutFlag:'2', Inside:'247892', ItemNum:'3716',
  LastClose:'9.06', Max:'9.15', Min:'9.00', Now:'9.07', NowVol:'53978', Open:'9.05', Outside:'269701',
  RefreshTime:'153058', Sellp:['9.08','9.09','9.10','9.11','9.12'], Sellv:['2564','1316','2574','5680','6306'],
  TickDiff:'0.00', UpHome:'0', Volume:'517592', XsFlag:'2', ZAFPre3:'1.01', Zangsu:'-0.22' };
const MORE = { HqDate:'20260918', Ltsz:'3020.84', Wtb:'28.37', ZAF:'0.11', ZAFPre5:'0.78',
  Zjl:'3385.66', Zjl_HB:'-1130.75', Zsz:'3020.84', ZTPrice:'9.97', DTPrice:'8.15', fHSL:'0.16', fLianB:'0.74' };

test('snapshot: 单位归一 手->股 万元->元 涨速百分点', () => {
  const r = normalizeSnapshot('600000.SH', SNAP, { tradeDate: '2026-09-18' });
  assert.equal(r.price, 9.07); assert.equal(r.volumeLots, 517592);
  assert.equal(r.volumeShares, 51759200); assert.equal(r.amountYuan, 469969400);
  assert.equal(r.insideLots + r.outsideLots, 517593); // ≈Volume，佐证手
  assert.equal(r.riseSpeedPct, -0.22);
  assert.ok(Math.abs((r.price - r.price5MinAgo) / r.price5MinAgo * 100 - r.riseSpeedPct) < 0.01);
  assert.equal(r.bids[0].price, 9.07); assert.equal(r.asks[4].volumeLots, 6306);
  assert.equal(r.quoteTime, '2026-09-18T15:30:58+08:00');
});

test('snapshot: 无tradeDate不编造时点；缺失null不填零', () => {
  const r = normalizeSnapshot('000001.SZ', { Now: '10.00', RefreshTime: '093001' });
  assert.equal(r.quoteTime, null); assert.ok(r.missing.includes('quoteTime'));
  assert.equal(r.volumeLots, null); assert.ok(r.missing.includes('Volume'));
  assert.equal(r.amountYuan, null);
});

test('snapshot: 指数Inside/Outside是涨跌停家数不冒充内外盘', () => {
  const r = normalizeSnapshot('880001.SH', { Now:'1000', Inside:'12', Outside:'85', UpHome:'3000', DownHome:'2000' });
  assert.equal(r.insideLots, null); assert.equal(r.limitDownCount, 12); assert.equal(r.limitUpCount, 85);
});

test('batch: 空记录登记emptyCodes不造记录；顺序保留', () => {
  const { records, emptyCodes } = normalizeSnapshotBatch({ '600000.SH': SNAP, '999999.SH': {}, '688318.SH': { Now:'80.52' } });
  assert.deepEqual(records.map(r => r.fullCode), ['600000.SH', '688318.SH']);
  assert.deepEqual(emptyCodes, ['999999.SH']);
});

test('moreInfo: 主力/主买/封单 万元->元，市值亿->元，厂商计算标注', () => {
  const r = normalizeMoreInfo('600000.SH', { ...MORE, FCAmo: '12345.6', FCb: '2.5' });
  assert.equal(r.mainNetInflowYuan, -11307500); assert.equal(r.mainBuyNetYuan, 33856600);
  assert.equal(r.sealAmountYuan, 123456000); assert.equal(r.sealSide, 'limit-up');
  assert.equal(r.totalMarketCapYuan, 302084000000); assert.equal(r.hqDate, '20260918');
  assert.ok(r.quality.vendorComputed.includes('mainNetInflowYuan'));
  const d = normalizeMoreInfo('600000.SH', { ...MORE, FCAmo: '-100' });
  assert.equal(d.sealSide, 'limit-down');
  const z = normalizeMoreInfo('600000.SH', MORE); // FCAmo缺失
  assert.equal(z.sealAmountYuan, null); assert.equal(z.sealSide, null); assert.ok(z.missing.includes('FCAmo'));
});

test('chunk: 去重/非法码/分批，上限非官方明示', () => {
  const codes = Array.from({ length: 450 }, (_, i) => `${String(600000 + i)}.SH`);
  const { chunks, invalid, chunkSizeIsOfficialLimit } = chunkCodes([...codes, '600000.SH', 'bad', '000001']);
  assert.deepEqual(chunks.map(c => c.length), [200, 200, 50]);
  assert.deepEqual(invalid, ['bad', '000001']); assert.equal(chunkSizeIsOfficialLimit, false);
  assert.equal(TDX_META.batchLimitOfficial, null);
  assert.equal(TDX_META.channels.tqcenter.clientBound, true);
  assert.equal(TDX_META.channels.tdxaidata.clientBound, false);
});

test('ErrorId显式判错(13三义)；积分估算非官方', () => {
  assert.throws(() => assertNoError({ ErrorId: 13 }), /ambiguous/);
  assert.equal(assertNoError({ ErrorId: 0 }).ErrorId, 0);
  const e = estimatePoints({ nonKlineCalls: 59, klineBars: 19920 });
  assert.equal(e.points, 59 + 29); assert.equal(e.isOfficial, false); // 对齐第三方实测 19920根=29分
});

test('sector: 容错归一保留raw', () => {
  const s = normalizeSectorList([{ Code: '880081.SH', Name: '示例板块' }, '880001.SH', { BlockCode: 'GN001', BlockName: '概念' }]);
  assert.equal(s[0].sectorCode, '880081.SH'); assert.equal(s[1].name, null); assert.equal(s[2].sectorCode, 'GN001');
});
