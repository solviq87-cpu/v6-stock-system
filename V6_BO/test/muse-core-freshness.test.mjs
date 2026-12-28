// 核心链 C5：pools/matches 新鲜度生产者。
// 原反例：deriveCoreInputs 对无时点旧 poolsView/matchesPayload 照常
// 组装进链；新生产者须把旧/缺证据状态挡在 gated 之外（未判定不冒充
// 空池/无命中），新鲜证据才放行。离线夹具不冒充真实回包/签收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { produceCoreFreshness, classifyFreshness,
  CORE_FRESHNESS_MAX_AGE_MS } from '../public/nova/muse-core-freshness.mjs';
import { deriveCoreInputs } from '../public/nova/muse-core-chain.mjs';
import { FRESH } from '../public/nova/takeover-03.mjs';

const now = Date.parse('2026-12-18T02:00:00Z'); // 上海 10:00
const day = '2026-12-18';
const pool = (over = {}) => ({ pool: '量化发现', state: 'ready',
  tradeDate: day, rows: [{ code: '600000', date: day }], ...over });
const matches = (over = {}) => ({ tradeDate: day,
  rows: [{ code: '600000', pattern: '箱体突破', reason: '放量突破' }], ...over });
const run = (over = {}) => produceCoreFreshness(
  { now, tradeDay: day, ...over });

test('阈值复用 FRESH.fullMarketMs（全市场10分钟），非15秒决策口径', () => {
  assert.equal(CORE_FRESHNESS_MAX_AGE_MS, FRESH.fullMarketMs);
  assert.equal(CORE_FRESHNESS_MAX_AGE_MS, 600000);
});

test('原反例：旧状态无时点 derive 照常进链，新生产者未判定且不放行', () => {
  const poolsView = [pool()], matchesPayload = matches();
  const old = deriveCoreInputs({ code: '600000', poolsView, matchesPayload });
  assert.ok(old.pools && old.patterns, '旧链应先证明无时点核对');
  const r = run({ poolsView, matchesPayload });
  assert.equal(r.status, 'undecided');
  assert.equal(r.perPool[0].status, 'undecided');
  assert.equal(r.perPool[0].ageMs, null); // 缺数据不填零
  assert.equal(r.matches.status, 'undecided');
  assert.deepEqual(r.gated.poolsView, []);
  assert.equal(r.gated.matchesPayload, null);
  const gated = deriveCoreInputs({ code: '600000',
    poolsView: r.gated.poolsView, matchesPayload: r.gated.matchesPayload });
  assert.equal(gated.pools, null);
  assert.equal(gated.patterns, null);
});

test('取数时点新鲜+交易日一致放行，gated 进 derive 正常组装', () => {
  const poolsView = [pool()], matchesPayload = matches();
  const r = run({ poolsView, poolsFetchedAt: now - 60000,
    matchesPayload, matchesFetchedAt: now - 30000 });
  assert.equal(r.status, 'fresh');
  assert.equal(r.perPool[0].basis, 'fetched-only');
  assert.equal(r.perPool[0].ageMs, 60000);
  assert.equal(r.gated.poolsView[0], poolsView[0]);
  assert.equal(r.gated.matchesPayload, matchesPayload);
  const d = deriveCoreInputs({ code: '600000',
    poolsView: r.gated.poolsView, matchesPayload: r.gated.matchesPayload });
  assert.ok(d.pools && d.patterns);
});

test('旧页面状态：取数超10分钟 stale；恰10分钟 fresh，超1ms stale', () => {
  const stale = run({ poolsView: [pool()], poolsFetchedAt: now - 3600000,
    matchesPayload: matches(), matchesFetchedAt: now - 3600000 });
  assert.equal(stale.status, 'stale');
  assert.equal(stale.gated.matchesPayload, null);
  assert.equal(classifyFreshness({ fetchedAt: now - 600000, dataDay: day,
    expectDay: day, now }).status, 'fresh');
  assert.equal(classifyFreshness({ fetchedAt: now - 600001, dataDay: day,
    expectDay: day, now }).status, 'stale');
});

test('刚取到的旧快照：生成时点旧/数据日跨日不得以取数新冒充数据新', () => {
  const snap = run({ poolsView: [pool({ meta: { generatedAt: now - 7200000 } })],
    poolsFetchedAt: now - 1000,
    matchesPayload: matches({ generatedAt: now - 7200000 }),
    matchesFetchedAt: now - 1000 });
  assert.equal(snap.perPool[0].status, 'stale');
  assert.equal(snap.perPool[0].basis, 'generated+fetched');
  assert.equal(snap.matches.status, 'stale');
  const crossDay = run({ poolsView: [pool({ tradeDate: '2026-12-17' })],
    poolsFetchedAt: now - 1000,
    matchesPayload: matches({ tradeDate: '20261217' }),
    matchesFetchedAt: now - 1000 });
  assert.equal(crossDay.perPool[0].status, 'stale');
  assert.equal(crossDay.matches.status, 'stale'); // YYYYMMDD 归一后核对
});

test('生成时点新鲜可独立放行；无数据日靠生成上海日核对', () => {
  const r = run({ poolsView: [pool({ tradeDate: null,
      meta: { generatedAt: new Date(now - 60000).toISOString() } })],
    matchesPayload: matches({ tradeDate: undefined, generatedAt: now - 60000 }) });
  assert.equal(r.status, 'fresh');
  assert.equal(r.matches.basis, 'generated');
  const yesterdayGen = classifyFreshness(
    { generatedAt: now - 86400000 + 60000, expectDay: day, now });
  assert.equal(yesterdayGen.status, 'stale'); // 年龄亦超阈值
});

test('缺数据未判定：未取数/无池/now缺失/仅取数无交易日证据', () => {
  const r = run({});
  assert.equal(r.status, 'undecided');
  assert.equal(r.matches.status, 'undecided');
  assert.deepEqual(r.counts, { pools: 0, fresh: 0, stale: 0,
    undecided: 0, rejected: 0, notReady: 0 });
  assert.equal(produceCoreFreshness({ poolsView: [pool()],
    poolsFetchedAt: now }).perPool[0].status, 'undecided'); // now 缺失
  // 仅取数时点、无期望交易日：副本新不等于数据新
  assert.equal(produceCoreFreshness({ poolsView: [pool()],
    poolsFetchedAt: now - 1000, now }).perPool[0].status, 'undecided');
  // 生成日与数据日不一致且无期望日：不猜休市/快照，未判定
  assert.equal(classifyFreshness({ generatedAt: now - 60000,
    dataDay: '2026-12-17', now }).status, 'undecided');
});

test('证据损坏 rejected：未来时点/秒级/垃圾时点/非法数据日/模拟拒绝', () => {
  for (const bad of [now + 60000, Math.floor(now / 1000), 'garbage',
      '2026-12-18', Number.NaN]) {
    const v = classifyFreshness({ generatedAt: bad, dataDay: day,
      expectDay: day, now });
    assert.equal(v.status, 'rejected', String(bad));
  }
  assert.equal(classifyFreshness({ fetchedAt: now - 1000,
    dataDay: '2026-02-30', expectDay: day, now }).status, 'rejected');
  const sim = run({ poolsView: [pool({ simulated: true })],
    poolsFetchedAt: now, matchesPayload: { simulated: true, rows: [] },
    matchesFetchedAt: now });
  assert.equal(sim.perPool[0].status, 'rejected');
  assert.equal(sim.matches.status, 'rejected');
  const rej = run({ matchesPayload: { ok: false, rows: [] },
    matchesFetchedAt: now });
  assert.equal(rej.matches.status, 'rejected');
});

test('逐池分级：非ready未判定不升级、重复池拒绝、部分新鲜 partial', () => {
  const r = run({ poolsView: [
      pool(),
      pool({ pool: '竞价引力', state: 'missing', rows: null }),
      pool({ pool: '盘中动量', tradeDate: '2026-12-17' }),
      pool()], // 与首池重名
    poolsFetchedAt: now - 1000,
    matchesPayload: matches(), matchesFetchedAt: now - 1000 });
  assert.equal(r.status, 'partial');
  assert.deepEqual(r.perPool.map(p => p.status),
    ['fresh', 'undecided', 'stale', 'rejected']);
  assert.equal(r.gated.poolsView.length, 1);
  assert.equal(r.counts.notReady, 1);
  assert.equal(r.acceptance, 'not-formally-accepted');
});

test('maxAgeMs 只许收紧：超全市场周期封顶，非法回退并登记', () => {
  const capped = classifyFreshness({ fetchedAt: now - 900000, dataDay: day,
    expectDay: day, now, maxAgeMs: 3600000 });
  assert.equal(capped.status, 'stale');
  assert.equal(capped.maxAgeMs, 600000);
  assert.ok(capped.reasons.some(s => s.includes('封顶')));
  const tight = classifyFreshness({ fetchedAt: now - 120000, dataDay: day,
    expectDay: day, now, maxAgeMs: 60000 });
  assert.equal(tight.status, 'stale');
  const invalid = classifyFreshness({ fetchedAt: now - 1000, dataDay: day,
    expectDay: day, now, maxAgeMs: -1 });
  assert.equal(invalid.status, 'fresh');
  assert.ok(invalid.reasons.some(s => s.includes('回退')));
});

test('不修改输入：冻结入参可判定，gated 引用原对象', () => {
  const poolsView = Object.freeze([Object.freeze(pool())]);
  const matchesPayload = Object.freeze(matches());
  const r = run({ poolsView, poolsFetchedAt: now - 1000,
    matchesPayload, matchesFetchedAt: now - 1000 });
  assert.equal(r.status, 'fresh');
  assert.equal(r.gated.poolsView[0], poolsView[0]);
});
