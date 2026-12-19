// 红队 17 再下一波高 3 组整改回归（fayo-red17-latest-20261219）：
// H1 风控快照门绑本股+时点不可回拨；H2 漏斗缓存 put 恒拒+
// 参数键含红旗/stage；H3 历史库 restore 验 OHLC 域。
import test from 'node:test';
import assert from 'node:assert/strict';
import { preTradeRiskCheck }
  from '../public/nova/muse-distill15-backtest-risk.mjs';
import { runSupplyScan }
  from '../public/nova/muse-distill13-supply-scan.mjs';
import { MaterializedCache, ColumnarHistoryStore, fingerprint }
  from '../public/nova/muse-storage-snapshot.mjs';

test('H1: 别股/无绑定/偏离价快照不放行，绑本股新鲜快照放行', () => {
  const now = Date.now();
  const order = { code: '600000', side: 'buy', qty: 100,
    price: 999, at: now };
  const acct = { cash: 1e9 };
  // 原反例：000001 新鲜快照放行 600000 以 999 元买入
  assert.equal(preTradeRiskCheck(order, acct, {}, {
    snapshot: { code: '000001', price: 10, source: 'tencent',
      asOfMs: now - 1000 }, nowMs: now }).reason,
    'quote-snapshot-cross-stock');
  // 无 code / 无 price 绑定：未判定不放行
  assert.equal(preTradeRiskCheck({ ...order, price: 10 }, acct, {}, {
    snapshot: { price: 10, source: 'tencent', asOfMs: now - 1000 },
    nowMs: now }).verdict, 'undetermined');
  assert.equal(preTradeRiskCheck({ ...order, price: 10 }, acct, {}, {
    snapshot: { code: '600000', source: 'tencent',
      asOfMs: now - 1000 }, nowMs: now }).verdict, 'undetermined');
  // 本股但订单价偏离报价 99 倍：未判定
  assert.equal(preTradeRiskCheck(order, acct, {}, {
    snapshot: { code: 'sh600000', price: 10, source: 'tencent',
      asOfMs: now - 1000 }, nowMs: now }).verdict, 'undetermined');
  // 绑本股+价一致+新鲜：放行
  assert.equal(preTradeRiskCheck({ ...order, price: 10 }, acct, {}, {
    snapshot: { code: 'sh600000', price: 10, source: 'tencent',
      asOfMs: now - 1000 }, nowMs: now }).ok, true);
});

test('H1: nowMs 回拨一天/maxAgeMs 放大不能让旧快照放行', () => {
  const now = Date.now();
  const order = { code: '600000', side: 'buy', qty: 100,
    price: 10, at: now };
  const acct = { cash: 1e9 };
  const oldSnap = { code: '600000', price: 10, source: 'tencent',
    asOfMs: now - 86_400_000 };
  // 原反例一：ctx.nowMs 回拨到旧快照时点
  assert.equal(preTradeRiskCheck(order, acct, {}, {
    snapshot: oldSnap,
    nowMs: now - 86_400_000 + 1000 }).verdict, 'undetermined');
  // 原反例二：ctx.maxAgeMs=1e12 放大容忍度（钳到定版 15 秒）
  assert.equal(preTradeRiskCheck(order, acct, {}, {
    snapshot: oldSnap, nowMs: now,
    maxAgeMs: 1e12 }).reason, 'quote-not-fresh:stale');
  // maxAgeMs 只能收紧：5 秒容忍下 10 秒旧快照 stale
  assert.equal(preTradeRiskCheck(order, acct, {}, {
    snapshot: { ...oldSnap, asOfMs: now - 10_000 }, nowMs: now,
    maxAgeMs: 5000 }).reason, 'quote-not-fresh:stale');
});

const NOW = Date.parse('2026-12-18T10:00:00+08:00');
const profile = { id: 'p1', family: 'f1',
  hardFilters: [{ field: 'price', op: '>=', value: 5 }],
  factors: [{ field: 'turnoverPct', weight: 1,
    curve: [[0, 0], [10, 100]] }],
  redFlagCap: { cap: 10, severities: ['major'] }, topN: 5 };
const batch = { requested: 1, rows: [{ code: '600000', price: 10,
  turnoverPct: 8, source: 'tencent', at: NOW - 1000 }] };

test('H2: 缓存 put 真写入并命中，put 结果登记不静默', () => {
  const cache = new MaterializedCache();
  const a = runSupplyScan({ batch, profile, nowMs: NOW, cache });
  assert.equal(a.cache.status, 'miss');
  assert.equal(a.cache.putStatus, 'ok');
  assert.equal(cache.size, 1);
  const b = runSupplyScan({ batch, profile, nowMs: NOW + 1000, cache });
  assert.equal(b.cache.status, 'hit');
  // 内部拒绝登记形状（funnel ok:false）也不再 put 恒拒，
  // 且命中后拒绝态原样保留不洗绿
  const cache2 = new MaterializedCache();
  const bad = runSupplyScan({ batch, profile: { id: 'x' },
    nowMs: NOW, cache: cache2 });
  assert.equal(bad.funnel.ok, false);
  assert.equal(bad.cache.putStatus, 'ok');
  assert.equal(cache2.size, 1);
  const badHit = runSupplyScan({ batch, profile: { id: 'x' },
    nowMs: NOW + 1000, cache: cache2 });
  assert.equal(badHit.cache.status, 'hit');
  assert.equal(badHit.funnel.ok, false);
  assert.equal(badHit.watchPool.state, 'funnel-rejected');
});

test('H2: 换红旗/换 stage 谓词不误命中旧漏斗结果', () => {
  const cache = new MaterializedCache();
  const a = runSupplyScan({ batch, profile, nowMs: NOW, cache,
    redFlagsByCode: {} });
  assert.equal(a.funnel.selected[0].score, 80);
  assert.equal(a.funnel.selected[0].capped, false);
  // 同版本同 profile，只加重大利空红旗：必须重算并封顶
  const b = runSupplyScan({ batch, profile, nowMs: NOW + 1000, cache,
    redFlagsByCode: { '600000': [{ severity: 'major',
      source: 'cninfo', asOf: '2026-12-18' }] } });
  assert.equal(b.cache.status, 'miss');
  assert.equal(b.funnel.selected[0].score, 10);
  assert.equal(b.funnel.selected[0].capped, true);
  // 同 stage id 换谓词（声明字段+test 源码入键）：不误命中
  const cache3 = new MaterializedCache();
  const s1 = [{ id: 'cheap', fields: ['price'],
    test: r => r.price >= 5 }];
  const s2 = [{ id: 'cheap', fields: ['price'],
    test: r => r.price >= 50 }];
  const c1 = runSupplyScan({ batch, nowMs: NOW, cache: cache3,
    stages: s1 });
  assert.deepEqual(c1.cascade.survivorCodes, ['600000']);
  const c2 = runSupplyScan({ batch, nowMs: NOW + 1000, cache: cache3,
    stages: s2 });
  assert.equal(c2.cache.status, 'miss');
  assert.deepEqual(c2.cascade.survivorCodes, []);
});

test('H3: restore 验 OHLC 域，不可能 K 线分区隔离、好分区保留', () => {
  const good = { code: ['000001'], open: [10], high: [11],
    low: [9], close: [10.5], volume: [100] };
  // 原反例：自算校验和的 open:0/high:1/low:999/close:500
  const bad = { code: ['600000'], open: [0], high: [1],
    low: [999], close: [500], volume: [100] };
  const doc = JSON.stringify({ v: 1, partitions: [
    { date: '2026-12-18', cols: bad, checksum: fingerprint(bad) },
    { date: '2026-12-17', cols: good, checksum: fingerprint(good) },
  ] });
  const r = ColumnarHistoryStore.restore(doc);
  assert.equal(r.status, 'partial');
  assert.deepEqual(r.quarantined, ['2026-12-18']);
  assert.equal(r.store.query({ code: '600000',
    from: '2026-12-18', to: '2026-12-18' }).status, 'missing');
  assert.equal(r.store.query({ code: '000001',
    from: '2026-12-17', to: '2026-12-17' }).status, 'ok');
  // 变体：low>open、close>high、负量、空分区均隔离
  for (const cols of [
    { code: ['600000'], open: [10], high: [11], low: [10.5],
      close: [10.2], volume: [1] },
    { code: ['600000'], open: [10], high: [11], low: [9],
      close: [12], volume: [1] },
    { code: ['600000'], open: [10], high: [11], low: [9],
      close: [10], volume: [-1] },
    { code: [], open: [], high: [], low: [], close: [], volume: [] },
  ]) {
    const rr = ColumnarHistoryStore.restore(JSON.stringify(
      { v: 1, partitions: [{ date: '2026-12-18', cols,
        checksum: fingerprint(cols) }] }));
    assert.equal(rr.status, 'partial');
    assert.deepEqual(rr.quarantined, ['2026-12-18']);
  }
});
