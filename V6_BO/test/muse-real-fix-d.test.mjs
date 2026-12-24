// 任务D真实注入缺陷修复回归（2026-12-19）
// 样本为 2026-12-19 实抓新浪免费报价回包（交易日 2026-12-18
// 收盘，周六取数），原文逐行嵌入，不改数值。
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSinaQuote } from '../public/nova/muse-closure-batch4.mjs';
import { unboxPolicyPrimitive, normalizeConfusableText }
  from '../public/nova/muse-wiring-state.mjs';
import { isSensitiveKey } from '../public/nova/muse-wiring-sensitive.mjs';
import { dispatchIntegrated }
  from '../public/nova/muse-integration-hub.mjs';
import { dispatchBatchD, dispatchBatchDAsync }
  from '../public/nova/muse-dispatch-cache-d.mjs';

const REAL = [
  'var hq_str_sh600000="浦发银行,10.500,10.510,10.410,10.570,10.360,10.400,10.410,49476486,516867852.000,141400,10.400,80500,10.390,92400,10.380,171500,10.370,276100,10.360,261848,10.410,93600,10.420,73400,10.430,223900,10.440,137500,10.450,2026-12-18,15:34:58,00,D|2600|27066.00";',
  'var hq_str_sz000001="平安银行,11.750,11.780,11.700,11.800,11.700,11.690,11.700,144276738,1694614986.060,709900,11.690,1194200,11.680,352300,11.670,799600,11.660,820800,11.650,1240726,11.700,36500,11.710,11100,11.720,58300,11.730,49000,11.740,2026-12-18,16:30:00,00,D|25100|293670.000";',
  'var hq_str_sz300750="宁德时代,209.000,206.730,205.300,210.830,205.250,205.290,205.300,33635577,6974402496.030,6800,205.290,2600,205.280,100,205.270,1000,205.260,4600,205.250,29788,205.300,4500,205.310,400,205.320,3100,205.330,300,205.340,2026-12-18,16:29:30,00,D|32800|6733840.000";',
  'var hq_str_sh000001="上证指数,3625.9458,3616.0424,3619.7400,3641.2367,3603.7343,0,0,423009350,620427172292,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2026-12-18,15:43:57,00,";',
  'var hq_str_sz399001="深证成指,10909.466,10813.229,10722.548,10917.909,10692.828,0.000,0.000,52137751434,726216304894.857,0,0.000,0,0.000,0,0.000,0,0.000,0,0.000,0,0.000,0,0.000,0,0.000,0,0.000,0,0.000,2026-12-18,15:00:03,00";',
  'var hq_str_sz399006="创业板指,2397.660,2366.471,2338.389,2397.760,2330.015,0.000,0.000,14750071103,332871281152.130,0,0.000,0,0.000,0,0.000,0,0.000,0,0.000,0,0.000,0,0.000,0,0.000,0,0.000,0,0.000,2026-12-18,15:00:03,00";',
].join('\n');

test('D1 真实回包:名称保留,指数不再误判invalid', () => {
  const q = parseSinaQuote(REAL, '2026-12-18');
  assert.deepEqual(
    Object.entries(q).map(([k, v]) => [k, v.status, v.name, v.isIndex]),
    [['sh600000', 'ok', '浦发银行', false],
     ['sz000001', 'ok', '平安银行', false],
     ['sz300750', 'ok', '宁德时代', false],
     ['sh000001', 'ok', '上证指数', true],
     ['sz399001', 'ok', '深证成指', true],
     ['sz399006', 'ok', '创业板指', true]]);
  assert.equal(q.sh000001.price, 3619.74);
  // 旧日期仍 stale,不因指数放宽时效
  assert.equal(parseSinaQuote(REAL, '2026-12-19').sh000001.status, 'stale');
});

test('D1 反例:个股均价矛盾/指数天文量额/量额不一致仍invalid', () => {
  const mk = (key, over = {}) => {
    const p = Array(33).fill('0');
    p[0] = 'X'; p[1] = '10'; p[2] = '10'; p[3] = '10';
    p[4] = '10.5'; p[5] = '9.5'; p[8] = '10000'; p[9] = '100000';
    p[30] = '2026-12-18'; p[31] = '15:00:00';
    for (const [i, v] of Object.entries(over)) p[i] = v;
    return parseSinaQuote(`hq_str_${key}="${p.join(',')}"`,
      '2026-12-18')[key];
  };
  assert.equal(mk('sh600000', { 9: '300000' }).status, 'invalid');
  // 个股冒充指数名称不豁免个股均价检查(按代码号段判定)
  assert.equal(mk('sh600000', { 0: '上证指数', 9: '300000' }).status,
    'invalid');
  const idx = { 1: '3625', 2: '3616', 3: '3619', 4: '3641', 5: '3603',
    8: '423009350', 9: '620427172292' };
  assert.equal(mk('sh000001', idx).status, 'ok');
  assert.equal(mk('sh000001', { ...idx, 8: '100', 9: '999999999999999' })
    .status, 'invalid');
  assert.equal(mk('sz399001', { ...idx, 8: '0', 9: '1000' }).status,
    'invalid');
  assert.equal(mk('sh000001', { ...idx, 3: '9999' }).status, 'invalid');
  // 空名称如实 null 且不改既有 status 口径
  const noName = mk('sh600000', { 0: '' });
  assert.equal(noName.name, null);
  assert.equal(noName.status, 'ok');
});

test('D2 纯函数缓存语义不变:装箱/归一/敏感键', () => {
  const boxed = new Boolean(true);
  assert.equal(unboxPolicyPrimitive(boxed), true);
  assert.equal(unboxPolicyPrimitive(boxed), true); // 缓存命中同果
  assert.equal(unboxPolicyPrimitive(new String('rejected')), 'rejected');
  const plain = { ok: true };
  assert.equal(unboxPolicyPrimitive(plain), plain);
  plain.ok = false; // 字段被改不影响解包(恒返回自身)
  assert.equal(unboxPolicyPrimitive(plain), plain);
  assert.equal(normalizeConfusableText('ｔｏｋｅｎ'), 'token');
  assert.equal(normalizeConfusableText('ｔｏｋｅｎ'), 'token');
  assert.equal(isSensitiveKey('apiKey'), true);
  assert.equal(isSensitiveKey('apiKey'), true);
  assert.equal(isSensitiveKey('price'), false);
});

const CTX = { now: Date.parse('2026-12-19T12:00:00+08:00'),
  tradeDay: '2026-12-18', roster: ['600000'] };

test('D2 hub聚合缓存:真实指数FD138 consumed,改载荷不串旧判定', () => {
  const q = parseSinaQuote(REAL, '2026-12-18');
  const indices = ['sh000001', 'sz399001', 'sz399006'].map((k) => ({
    key: k, code: q[k].code, name: q[k].name, price: q[k].price,
    open: q[k].open, prevClose: q[k].prevClose, high: q[k].high,
    low: q[k].low, priceType: 'close', date: q[k].date,
    tradeDay: q[k].date,
    at: Date.parse(`${q[k].date}T${q[k].time}+08:00`),
    volume: q[k].volume, volumeUnit: 'shares',
    amount: q[k].amount, amountUnit: 'CNY',
  }));
  const table = { '/api/state': { dashboard: { indices, rows: [] },
    tradeDay: '2026-12-18' } };
  assert.equal(dispatchIntegrated('FD138', table, CTX).state, 'consumed');
  assert.equal(dispatchIntegrated('FD138', table, CTX).state, 'consumed');
  table['/api/state'].dashboard.indices =
    [{ key: 'sh000001', code: '000001', name: '上证指数', price: -5,
       tradeDay: '2026-12-18' }];
  assert.equal(dispatchIntegrated('FD138', table, CTX).state, 'invalid');
});

test('D2 批量入口:顺序/批内去重/异步分片', async () => {
  const table = { '/api/pool': { items: [{ code: '600000', price: 10.41,
    tradeDay: '2026-12-18' }], tradeDay: '2026-12-18' } };
  const ids = ['FD140', 'FD138', 'FD140', 'ACT01', 'FD140'];
  const r = dispatchBatchD(ids, table, CTX);
  assert.deepEqual(r.results.map((x) => x.id), ids);
  assert.equal(r.stats.total, 5);
  assert.equal(r.stats.unique, 3);
  assert.equal(r.stats.cacheHits, 2);
  assert.equal(r.results[0], r.results[2]);
  assert.equal(r.acceptance, 'not-formally-accepted');
  assert.equal(r.signoffDelta, 0);
  let yields = 0;
  const r2 = await dispatchBatchDAsync(ids, table, CTX,
    { chunkSize: 2, yieldFn: async () => { yields++; } });
  assert.deepEqual(r2.results.map((x) => x.id), ids);
  assert.equal(yields, 2);
});
