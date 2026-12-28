// 04闭环(MD30/SYS38):正式入口共享 MaterializedCache 实例注入
// 供数日级/K线计划/扫描三消费面,同实例同失效口径;编号证据:
// MD30 排名缓存10分钟同交易段、信号须复取15秒内;SYS38 后台
// 版本变化缓存不得复用。326 转完整不由本测试自报,中央裁决。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MaterializedCache }
  from '../public/nova/muse-storage-snapshot.mjs';
import { KlineCache, MarketScheduler }
  from '../public/nova/muse-market-scheduling.mjs';
import { createMarketSupply }
  from '../public/nova/muse-source-supply.mjs';
import { createScanCoreBridge }
  from '../public/nova/muse-scan-core-bridge.mjs';
import { MOD060302_SPECS }
  from '../public/nova/muse-semantics-mod060302.mjs';

const NOW = Date.parse('2026-12-18T10:00:00+08:00');
const live = readFileSync(new URL(
  '../public/nova/muse-live.html', import.meta.url), 'utf8');

test('正式入口:一个共享实例注入三消费面(静态接线)', () => {
  assert.match(live,
    /const coreSharedCache = new MaterializedCache\(\{maxEntries: 8192\}\)/);
  assert.match(live, /planCache: coreSharedCache/);
  assert.match(live, /materializedCache: coreSharedCache/);
  assert.match(live, /scanCache: coreSharedCache/);
  assert.match(live, /__FAYO_CACHE_STATUS__/);
  // 不再有三面各自默认自建的正式入口构造
  assert.doesNotMatch(live,
    /new KlineCache\(\{historyStore: coreHistoryStore\}\)/);
});

test('共享实例实际执行:三面写入同一实例,版本变不命中', async () => {
  const shared = new MaterializedCache({ maxEntries: 8192 });
  const supply = createMarketSupply({
    fetchImpl: async () => { throw new Error('offline'); },
    now: () => NOW, materializedCache: shared });
  const kline = new KlineCache({ planCache: shared });
  const bridge = createScanCoreBridge({ supply,
    fetchImpl: async () => { throw new Error('offline'); },
    scheduler: new MarketScheduler(), nowFn: () => NOW,
    scanCache: shared });
  // 扫描面:执行器持有同一实例,snapshot 证据如实
  assert.equal(bridge.executor.scanCache, shared);
  assert.deepEqual(bridge.snapshot({ now: NOW }).cache,
    { sharedInjected: true, size: 0 });
  // K线计划面:plan 写入共享实例,同参二次命中
  const p1 = kline.plan(['600000'],
    { now: '2026-12-18T10:00:00+08:00' });
  assert.ok(Array.isArray(p1.plan));
  assert.equal(shared.size, 1);
  const p2 = kline.plan(['600000'],
    { now: '2026-12-18T10:00:00+08:00' });
  assert.equal(p2.cacheHit, true);
  // 供数日级面:materializedCacheSize 读同一实例
  assert.equal(supply.materializedCacheSize(), shared.size);
  // SYS38:版本变化旧值永不命中(后台版本已变化不得复用)
  shared.put('daily-mainforce', '2026-12-18', { code: '600000' },
    { net: 1 }, NOW, { trusted: true });
  assert.equal(shared.get('daily-mainforce', '2026-12-18',
    { code: '600000' }, { nowMs: NOW + 1000 }).status, 'ok');
  assert.equal(shared.get('daily-mainforce', '2026-12-19',
    { code: '600000' }, { nowMs: NOW + 1000 }).status, 'missing');
  // stale 只标记不冒充新鲜
  const stale = shared.get('daily-mainforce', '2026-12-18',
    { code: '600000' }, { nowMs: NOW + 700000, maxAgeMs: 600000 });
  assert.equal(stale.status, 'stale');
});

test('MD30编号证据:排名10分钟同段可用,信号须复取15秒内', () => {
  const check = MOD060302_SPECS.MD30.check;
  const ranking = check({ id: 'MD30' }, { now: NOW,
    segment: 'morning', purpose: 'ranking', claimedUsable: true,
    cache: { code: '600000', quoteAt: NOW - 500000,
      segment: 'morning' } });
  assert.notEqual(ranking.state, 'rejected', JSON.stringify(ranking));
  // 跨交易段排名缓存不可用,声称可用被拒
  const cross = check({ id: 'MD30' }, { now: NOW,
    segment: 'afternoon', purpose: 'ranking', claimedUsable: true,
    cache: { code: '600000', quoteAt: NOW - 500000,
      segment: 'morning' } });
  assert.equal(cross.state, 'rejected');
  // 信号用途无复取时点:missing,不拿排名缓存冒充
  const signal = check({ id: 'MD30' }, { now: NOW,
    segment: 'morning', purpose: 'signal', claimedUsable: true,
    cache: { code: '600000', quoteAt: NOW - 5000,
      segment: 'morning' } });
  assert.equal(signal.state, 'missing');
  // 复取15秒内同段:可用
  const refetched = check({ id: 'MD30' }, { now: NOW,
    segment: 'morning', purpose: 'signal', claimedUsable: true,
    refetchedAt: NOW - 10000,
    cache: { code: '600000', quoteAt: NOW - 500000,
      segment: 'morning' } });
  assert.notEqual(refetched.state, 'rejected',
    JSON.stringify(refetched));
});

test('候选页:同法共享实例注入供数面(静态+实际执行)', () => {
  const cand = readFileSync(new URL(
    '../public/nova/muse-candidate.html', import.meta.url), 'utf8');
  assert.match(cand,
    /const coreSharedCache = new MaterializedCache\(\{maxEntries: 8192\}\)/);
  assert.match(cand, /materializedCache: coreSharedCache/);
  assert.match(cand, /__FAYO_CACHE_STATUS__/);
  assert.doesNotMatch(cand,
    /createMarketSupply\(\{ fetchImpl: \(u, o\) => fetch\(u, o\) \}\)/);
  // 实际执行:供数面读同一实例,版本变不命中(SYS38)
  const shared = new MaterializedCache({ maxEntries: 8192 });
  const supply = createMarketSupply({
    fetchImpl: async () => { throw new Error('offline'); },
    now: () => NOW, materializedCache: shared });
  shared.put('daily-mainforce', '2026-12-18', { code: '600000' },
    { net: 1 }, NOW, { trusted: true });
  assert.equal(supply.materializedCacheSize(), 1);
  assert.equal(shared.get('daily-mainforce', '2026-12-19',
    { code: '600000' }, { nowMs: NOW + 1000 }).status, 'missing');
});
