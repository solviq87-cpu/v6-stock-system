// 13号下一波:validateSnapshot/cascadeScreen 真接供数扫描链回归。
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSupplySnapshot, runSupplyScan }
  from '../public/nova/muse-distill13-supply-scan.mjs';
import { ManifestWatermark } from '../public/nova/muse-distill-core.mjs';
import { MaterializedCache } from '../public/nova/muse-storage-snapshot.mjs';
import { ScanExecutor } from '../public/nova/muse-market-scheduling.mjs';
import { createMarketSupply } from '../public/nova/muse-source-supply.mjs';

const NOW = Date.parse('2026-12-18T10:00:00+08:00');
const row = (code, ageMs, extra = {}) => ({ code, price: 10,
  source: 'tencent', at: NOW - ageMs, ...extra });
const profile = { id: 'p1', family: 'f1',
  hardFilters: [{ field: 'price', op: '>=', value: 5 }],
  factors: [{ field: 'turnoverPct', weight: 1,
    curve: [[0, 0], [10, 100]] }], topN: 5 };

test('统一快照:版本戳同内容稳定、任一行变版本必变,重复股不双计', () => {
  const batch = { requested: 3, rows: [row('600000', 1000),
    row('000001', 2000), row('600000', 500, { price: 11 })] };
  const a = buildSupplySnapshot(batch, { nowMs: NOW });
  const b = buildSupplySnapshot(batch, { nowMs: NOW + 999 });
  assert.equal(a.version, b.version);
  assert.equal(a.rowCount, 2); assert.equal(a.freshCount, 2);
  assert.equal(a.rows.find(r => r.code === '600000').price, 11);
  assert.ok(a.undetermined.some(u => u.state === 'duplicate-superseded'));
  const c = buildSupplySnapshot({ requested: 2, rows:
    [row('600000', 500, { price: 12 }), row('000001', 2000)] },
    { nowMs: NOW });
  assert.notEqual(c.version, a.version);
  assert.equal(a.signal, false);
});

test('场景分档:60秒行全市场10分钟新鲜、即时15秒未判定,不混档', () => {
  const batch = { requested: 1, rows: [row('600000', 60_000)] };
  assert.equal(buildSupplySnapshot(batch,
    { nowMs: NOW, scenario: 'full-market-10m' }).freshCount, 1);
  const d = buildSupplySnapshot(batch,
    { nowMs: NOW, scenario: 'decision-15s' });
  assert.equal(d.freshCount, 0); assert.equal(d.state, 'undetermined');
  assert.equal(d.undetermined[0].state, 'stale');
  assert.equal(buildSupplySnapshot(batch,
    { nowMs: NOW, scenario: 'bogus' }).ok, false);
});

test('陈旧/未来/缺价/无来源行未判定不进筛选,全陈旧不跑漏斗', () => {
  const batch = { requested: 4, rows: [row('600000', 700_000),
    row('000001', -1000), row('000002', 1000, { price: null }),
    { code: '000003', price: 10, at: NOW - 1000 }] };
  const r = runSupplyScan({ batch, profile, nowMs: NOW });
  assert.equal(r.ok, false); assert.equal(r.funnel, null);
  assert.equal(r.signal, false);
  assert.deepEqual(r.snapshot.undetermined.map(u => u.state).sort(),
    ['future', 'missing', 'missing', 'stale']);
  const rej = runSupplyScan({ batch: { ok: false, rows: [row('600000', 0)] },
    nowMs: NOW });
  assert.equal(rej.ok, false); assert.equal(rej.state, 'rejected');
});

test('级联漏斗+筛选:缺失保留未判定、false淘汰、入选非信号', () => {
  const batch = { requested: 3, rows: [
    row('600000', 1000, { turnoverPct: 8 }),
    row('000001', 1000),                       // 缺因子
    row('000002', 1000, { turnoverPct: 8, price: 1 })] };
  const stages = [{ id: 'cheap-price',
    test: r => r.price == null ? null : r.price >= 5 }];
  const r = runSupplyScan({ batch, profile, stages, nowMs: NOW });
  assert.equal(r.ok, true); assert.equal(r.signal, false);
  assert.deepEqual(r.cascade.funnel,
    [{ stage: 'cheap-price', in: 3, out: 2, eliminated: 1 }]);
  assert.deepEqual(r.funnel.selected.map(s => s.code), ['600000']);
  assert.deepEqual(r.funnel.undecided.map(s => s.code), ['000001']);
  assert.equal(r.funnel.signal, false);
  assert.equal(r.funnel.snapshot.snapshotId, r.snapshot.version);
});

test('缓存失效:同版本命中、版本变旧结果永不命中、水位幂等', () => {
  const cache = new MaterializedCache();
  const watermark = new ManifestWatermark();
  const mk = price => ({ requested: 1, rows:
    [row('600000', 1000, { price, turnoverPct: 8 })] });
  const a = runSupplyScan({ batch: mk(10), profile, nowMs: NOW,
    cache, watermark });
  assert.equal(a.cache.status, 'miss');
  assert.equal(a.watermark.changed, true);
  const b = runSupplyScan({ batch: mk(10), profile, nowMs: NOW + 1000,
    cache, watermark });
  assert.equal(b.cache.status, 'hit');
  assert.equal(b.snapshot.version, a.snapshot.version);
  const c = runSupplyScan({ batch: mk(11), profile, nowMs: NOW + 2000,
    cache, watermark });
  assert.equal(c.cache.status, 'miss');       // 版本变,不吃旧缓存
  assert.notEqual(c.snapshot.version, a.snapshot.version);
  assert.equal(c.watermark.changed, true);
});

test('生产链接入:ScanExecutor全市场轮次自带scan快照与漏斗', async () => {
  let t = NOW;
  const ex = new ScanExecutor({ nowFn: () => t,
    sleepFn: async ms => { t += ms; }, screenProfile: profile,
    fetchBatch: async ({ codes }) => codes.map(code =>
      ({ code, price: 10, turnoverPct: 8, quoteAt: t })) });
  const round = await ex.runFullRound(['600000', '000001']);
  assert.equal(round.complete, true);
  assert.equal(round.scan.ok, true);
  assert.equal(round.scan.snapshot.freshCount, 2);
  assert.ok(round.scan.snapshot.version);
  assert.deepEqual(round.scan.snapshot.sourceIds.length >= 1, true);
  assert.equal(round.scan.funnel.selected.length, 2);
  assert.equal(round.scan.signal, false);
  const focus = await ex.runFocusRound(['600000']);
  assert.equal(focus.scan.snapshot.scenario, 'focus-5-10s');
  assert.equal(focus.rows[0].source, focus.records[0].source);
});

test('生产链接入:quoteBatch回包自带统一快照摘要', async () => {
  const s = createMarketSupply({ now: () => NOW, sleep: async () => {},
    fetchImpl: async () => { throw new Error('all-down'); } });
  const r = await s.quoteBatch(['sh600519'], { targetDay: '2026-12-18' });
  assert.equal(r.status, 'missing');
  assert.equal(r.snapshot.state, 'undetermined');
  assert.equal(r.snapshot.freshCount, 0);
  assert.ok(r.snapshot.version);
  assert.equal(r.snapshot.signal, false);
});
