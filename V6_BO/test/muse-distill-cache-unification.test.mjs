// 重叠裁决3:供数/扫描缓存统一16号 MaterializedCache,
// core cacheKey 字段折入 params 指纹;唯一参数缓存有界 legacy。
import test from 'node:test';
import assert from 'node:assert/strict';
import { MaterializedCache, materializedCacheParams }
  from '../public/nova/muse-storage-snapshot.mjs';
import { cacheKey, cacheParams, CACHE_KEY_LEGACY,
  createUniqueParamCache, UNIQUE_PARAM_CACHE_LEGACY }
  from '../public/nova/muse-distill-core.mjs';
import { runSupplyScan }
  from '../public/nova/muse-distill13-supply-scan.mjs';
import { ScanExecutor }
  from '../public/nova/muse-market-scheduling.mjs';

const NOW = Date.parse('2026-12-18T10:00:00+08:00');

test('cacheKey五字段折入指纹:任一版本变旧值永不命中', () => {
  const c = new MaterializedCache();
  const base = cacheParams({ params: { scenario: 'full-market-10m' } });
  assert.deepEqual(base, materializedCacheParams(
    { params: { scenario: 'full-market-10m' } }));
  assert.equal(c.put('quote-batch', 'snap1', base,
    { rows: 2 }, NOW).status, 'ok');
  assert.equal(c.get('quote-batch', 'snap1', base,
    { nowMs: NOW + 1000, maxAgeMs: 600000 }).status, 'ok');
  for (const change of [{ schema: 2 }, { adjust: 'qfq' },
      { factorVersion: 1 }, { indicatorVersion: 2 },
      { poolVersion: 1 },
      { params: { scenario: 'focus-5-10s' } }]) {
    const p = cacheParams({ params: { scenario: 'full-market-10m' },
      ...change });
    assert.notEqual(c.key('quote-batch', 'snap1', p),
      c.key('quote-batch', 'snap1', base), JSON.stringify(change));
    assert.equal(c.get('quote-batch', 'snap1', p,
      { nowMs: NOW + 1000, maxAgeMs: 600000 }).status, 'missing');
  }
  // 快照版本变同样不命中;畸形 params 不丢版本字段
  assert.equal(c.get('quote-batch', 'snap2', base,
    { nowMs: NOW }).status, 'missing');
  assert.equal(cacheParams({ poolVersion: 3, params: 'bogus' })
    .poolVersion, 3);
  assert.deepEqual(cacheParams({ params: [1] }).params, {});
});

test('core cacheKey/唯一参数缓存标legacy,后者有界LRU', () => {
  assert.equal(CACHE_KEY_LEGACY.legacy, true);
  assert.equal(CACHE_KEY_LEGACY.formalEntryAllowed, false);
  assert.notEqual(cacheKey({ snapshotId: 's', poolVersion: 1 }),
    cacheKey({ snapshotId: 's', poolVersion: 2 })); // 兼容既有测试
  let n = 0;
  const c = createUniqueParamCache(x => { n++; return x * 2; },
    { maxEntries: 2 });
  assert.equal(c.get(['a'], 1), 2);
  assert.equal(c.get(['b'], 2), 4);
  assert.equal(c.get(['a'], 1), 2); // LRU 刷新 a
  assert.equal(c.get(['c'], 3), 6); // 淘汰 b
  assert.equal(c.stats().size, 2);
  assert.equal(c.get(['b'], 2), 4); // b 已淘汰重算
  assert.equal(n, 4);
  assert.equal(c.stats().legacy, true);
  assert.equal(c.stats().formalEntryAllowed, false);
  assert.equal(UNIQUE_PARAM_CACHE_LEGACY.replacement,
    'muse-storage-snapshot.MaterializedCache');
  const bad = createUniqueParamCache(x => x, { maxEntries: 0 });
  assert.equal(bad.stats().maxEntries, 512); // 畸形容量降默认不无界
});

test('扫描缓存:cacheVersions任一变不吃旧结果,同版本命中', () => {
  const cache = new MaterializedCache();
  const batch = { requested: 1, rows: [{ code: '600000', price: 10,
    turnoverPct: 8, source: 'tencent', at: NOW - 1000 }] };
  const a = runSupplyScan({ batch, nowMs: NOW, cache,
    cacheVersions: { poolVersion: 1 } });
  assert.equal(a.cache.status, 'miss');
  const b = runSupplyScan({ batch, nowMs: NOW + 1000, cache,
    cacheVersions: { poolVersion: 1 } });
  assert.equal(b.cache.status, 'hit');
  const d = runSupplyScan({ batch, nowMs: NOW + 2000, cache,
    cacheVersions: { poolVersion: 2 } });
  assert.equal(d.cache.status, 'miss'); // 池版本变,旧扫描不命中
  assert.equal(d.snapshot.version, a.snapshot.version);
});

test('ScanExecutor默认自建16号缓存,伪造缓存不采信', async () => {
  let t = NOW;
  const mk = extra => new ScanExecutor({ nowFn: () => t,
    sleepFn: async () => {}, // 时钟冻结:同内容快照版本稳定
    fetchBatch: async ({ codes }) => codes.map(code =>
      ({ code, price: 10, turnoverPct: 8, quoteAt: t })), ...extra });
  const ex = mk();
  assert.ok(ex.scanCache instanceof MaterializedCache);
  const fake = mk({ scanCache: { get: () => ({ status: 'ok' }) } });
  assert.ok(fake.scanCache instanceof MaterializedCache);
  const r1 = await ex.runFullRound(['600000']);
  assert.equal(r1.scan.cache.status, 'miss');
  assert.ok(ex.scanCache.size >= 1); // 默认缓存真写入,非 not-used
  // 同内容快照+同参数经同一默认缓存命中,不重跑漏斗
  const again = runSupplyScan({ nowMs: t, cache: ex.scanCache,
    batch: { requested: 1, rows: r1.rows } });
  assert.equal(again.cache.status, 'hit');
  assert.equal(again.signal, false);
});
