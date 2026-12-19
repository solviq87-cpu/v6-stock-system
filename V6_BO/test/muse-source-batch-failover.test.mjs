import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SOURCE_LIMITS, FULL_MARKET_CYCLE_MS, DECISION_FRESH_MS,
  normalizeCodes, chunkCodes, planFullMarket, clampFocusInterval,
  freshness, isFreshForDecision, annotateResult, mergeQuotes,
  createRateLimiter, tryAcquire, backoffMs, BatchFailoverScheduler
} from '../public/nova/muse-source-batch-failover.mjs';

const T0 = Date.parse('2026-12-21T09:30:00+08:00');
const codes = n => Array.from({ length: n }, (_, i) =>
  `${i % 2 ? 'sz' : 'sh'}${String(600000 + i)}`);

test('分片: 腾讯/新浪均200只, 去重保序, 畸形代码如实收集', () => {
  for (const source of ['tencent', 'sina']) {
    const r = chunkCodes([...codes(450), codes(1)[0], 'BAD', ''], source);
    assert.equal(SOURCE_LIMITS[source].batchSize, 200);
    assert.deepEqual(r.shards.map(s => s.length), [200, 200, 50]);
    assert.equal(r.total, 450);
    assert.deepEqual(r.invalid, ['BAD']);
  }
  assert.deepEqual(normalizeCodes([' SH600000 ', 'sh600000', '000001']).valid,
    ['sh600000', '000001']);
  assert.throws(() => chunkCodes(codes(1), 'eastmoney'), /unknown-source/);
});

test('全市场规划: 5582只28片均匀排入10分钟且可行; 超限频如实不可行', () => {
  const plan = planFullMarket(codes(5582), { source: 'tencent', startAt: T0 });
  assert.equal(plan.shardCount, 28);
  assert.equal(plan.cycleMs, FULL_MARKET_CYCLE_MS);
  assert.equal(plan.deadlineAt - T0, 600000);
  assert.equal(plan.feasible, true);
  assert.ok(plan.shards.at(-1).scheduledAt < plan.deadlineAt);
  assert.ok(plan.intervalMs >= SOURCE_LIMITS.tencent.minIntervalMs);
  // 周期压到 10 秒装 28 片: 间隔 < 限频间隔, 不硬塞
  const tight = planFullMarket(codes(5582), { startAt: T0, cycleMs: 10000 });
  assert.equal(tight.feasible, false);
  assert.equal(tight.requiredCycleMs, 28 * 1000);
});

test('重点间隔钳制5-10秒并如实报告', () => {
  assert.deepEqual(clampFocusInterval(3000),
    { intervalMs: 5000, clamped: true, requestedMs: 3000 });
  assert.deepEqual(clampFocusInterval(7000),
    { intervalMs: 7000, clamped: false, requestedMs: 7000 });
  assert.equal(clampFocusInterval(60000).intervalMs, 10000);
  assert.equal(clampFocusInterval(NaN).intervalMs, 5000);
});

test('决策15秒新鲜度: 边界/过期/未来/无时点', () => {
  assert.equal(DECISION_FRESH_MS, 15000);
  assert.equal(isFreshForDecision(T0 - 15000, T0), true);
  assert.equal(isFreshForDecision(T0 - 15001, T0), false);
  assert.equal(freshness(T0 - 60000, T0).reason, 'stale');
  assert.equal(freshness(T0 + 10000, T0).reason, 'future-timestamp');
  assert.equal(freshness(null, T0).reason, 'no-timestamp');
  assert.equal(freshness(T0 + 1000, T0).fresh, true); // 时钟偏差内
});

test('来源标注: 备源明确isBackup, 新鲜度随行', () => {
  const row = annotateResult({ code: 'sh600000', quoteAt: T0 - 3000 },
    { source: 'sina', role: 'backup', fetchedAt: T0, now: T0 });
  assert.equal(row.sourceLabel, 'sina-free');
  assert.equal(row.isBackup, true);
  assert.equal(row.freshForDecision, true);
  assert.equal(row.ageMs, 3000);
  const stale = annotateResult({ code: 'sh600000', quoteAt: T0 - 99999 },
    { source: 'tencent', role: 'primary', fetchedAt: T0, now: T0 });
  assert.equal(stale.isBackup, false);
  assert.equal(stale.freshForDecision, false);
});

test('旧结果不覆盖: 迟到旧包/同时点低seq拒绝, 更新与高seq接受, 入参不改', () => {
  const existing = new Map([['sh600000',
    { code: 'sh600000', quoteAt: T0, seq: 5, price: 10, source: 'tencent' }]]);
  const r = mergeQuotes(existing, [
    { code: 'sh600000', quoteAt: T0 - 5000, seq: 99, price: 9 }, // 旧时点
    { code: 'sh600000', quoteAt: T0, seq: 5, price: 9.5 }, // 同时点同seq
    { code: 'sz000001', quoteAt: T0, price: 20 }, // 新代码
    { code: 'sz000002', price: 1 }, // 无时点
    { quoteAt: T0 } // 无代码
  ]);
  assert.deepEqual([r.accepted, r.rejectedOld, r.rejectedInvalid], [1, 2, 2]);
  assert.equal(r.merged.get('sh600000').price, 10);
  assert.equal(existing.get('sh600000').price, 10);
  const r2 = mergeQuotes(r.merged, [
    { code: 'sh600000', quoteAt: T0, seq: 6, price: 10.2 }]);
  assert.equal(r2.merged.get('sh600000').price, 10.2);
  const r3 = mergeQuotes(r2.merged, [
    { code: 'sh600000', quoteAt: T0 + 1000, seq: 1, price: 10.5 }]);
  assert.equal(r3.merged.get('sh600000').price, 10.5);
});

test('限频令牌桶与指数退避(含Retry-After取大)', () => {
  let lim = createRateLimiter({ capacity: 2, refillMs: 1000 });
  let a = tryAcquire(lim, T0); lim = a.limiter;
  assert.equal(a.allowed, true);
  a = tryAcquire(lim, T0); lim = a.limiter;
  a = tryAcquire(lim, T0);
  assert.equal(a.allowed, false); assert.equal(a.retryAfterMs, 1000);
  a = tryAcquire(a.limiter, T0 + 1000);
  assert.equal(a.allowed, true);
  assert.equal(backoffMs(1), 1000);
  assert.equal(backoffMs(3), 4000);
  assert.equal(backoffMs(99), 60000); // 封顶
  assert.equal(backoffMs(1, { retryAfterMs: 30000 }), 30000);
});

test('调度: 重点插队全市场, 源限频间隔生效, 全市场覆盖进度', () => {
  const s = new BatchFailoverScheduler({ focusIntervalMs: 7000 });
  const { plan } = s.enqueueFullMarket(codes(400), T0);
  assert.equal(plan.shardCount, 2);
  s.enqueueFocus(['sh600000'], T0);
  const first = s.nextTask(T0);
  assert.equal(first.task.kind, 'focus'); // 插队
  assert.equal(first.task.source, 'tencent');
  assert.equal(first.task.sourceRole, 'primary');
  // 同源 1 秒限频内不派发全市场片
  const blocked = s.nextTask(T0 + 100);
  assert.equal(blocked.task, null); assert.equal(blocked.reason, 'rate-limited');
  assert.equal(blocked.retryAt, T0 + 1000);
  s.reportResult(first.task.id, { ok: true }, T0 + 200);
  const shard = s.nextTask(T0 + 1000);
  assert.equal(shard.task.kind, 'full'); assert.equal(shard.task.shardIndex, 0);
  s.reportResult(shard.task.id, { ok: true }, T0 + 1100);
  const st = s.cycleStatus(T0 + 1100);
  assert.deepEqual([st.doneShards, st.totalShards, st.coveragePct], [1, 2, 50]);
  assert.equal(st.complete, false); assert.equal(st.overdue, false);
  assert.equal(s.cycleStatus(T0 + FULL_MARKET_CYCLE_MS + 1).overdue, true);
});

test('重点限频: 间隔内重复请求排队到nextFocusAt不丢弃', () => {
  const s = new BatchFailoverScheduler({ focusIntervalMs: 5000 });
  const a = s.enqueueFocus(['sh600000'], T0);
  assert.equal(a.throttled, false);
  const b = s.enqueueFocus(['sh600000'], T0 + 1000);
  assert.equal(b.throttled, true);
  assert.equal(b.scheduledAt, T0 + 5000);
  const c = s.enqueueFocus(['sh600000'], T0 + 20000, { intervalMs: 1000 });
  assert.equal(c.intervalMs, 5000); assert.equal(c.intervalClamped, true);
});

test('主备切换: 主源连续失败熔断后切备源并标注, 冷却探活成功切回', () => {
  const s = new BatchFailoverScheduler({ breakerThreshold: 3,
    breakerCooldownMs: 30000, backoffBaseMs: 1000, maxAttempts: 5 });
  s.enqueueFocus(codes(3), T0);
  // 第1次失败: 退避1s, 未熔断
  let t = s.nextTask(T0).task;
  let r = s.reportResult(t.id, { ok: false, kind: 'timeout' }, T0);
  assert.deepEqual([r.circuitOpened, r.backoffMs, r.requeued], [false, 1000, true]);
  // 退避期内主源不可用 -> 直接切备源派发重入队任务
  t = s.nextTask(T0 + 500).task;
  assert.equal(t.source, 'sina'); assert.equal(t.sourceRole, 'backup');
  assert.equal(t.isBackup, true); assert.match(t.pickReason, /^primary-/);
  s.reportResult(t.id, { ok: true }, T0 + 600);
  // 备源成功不清主源连败计数: 主源连败2仍未熔断, 退避期继续切备源
  s.enqueueFocus(codes(2), T0 + 10000);
  t = s.nextTask(T0 + 10000).task;
  assert.equal(t.source, 'tencent');
  r = s.reportResult(t.id, { ok: false, kind: 'timeout' }, T0 + 10000);
  assert.deepEqual([r.consecutiveFailures, r.circuitOpened, r.backoffMs],
    [2, false, 2000]);
  t = s.nextTask(T0 + 10500).task;
  assert.equal(t.source, 'sina');
  s.reportResult(t.id, { ok: true }, T0 + 10600);
  // 连败3达阈值 -> 熔断
  s.enqueueFocus(codes(2), T0 + 20000);
  t = s.nextTask(T0 + 20000).task;
  assert.equal(t.source, 'tencent');
  r = s.reportResult(t.id, { ok: false, kind: 'http-500' }, T0 + 20000);
  assert.equal(r.circuitOpened, true);
  assert.equal(r.consecutiveFailures, 3);
  assert.equal(s.pickSource(T0 + 22000).source, 'sina');
  // 冷却到期: half-open 探活派发主源, 成功后闭合并切回主源
  const probeAt = r.openUntil;
  s.enqueueFocus(codes(2), probeAt);
  t = s.nextTask(probeAt).task;
  assert.equal(t.source, 'tencent'); assert.equal(t.pickReason, 'half-open-probe');
  s.reportResult(t.id, { ok: true }, probeAt + 100);
  assert.equal(s.snapshot(probeAt + 100).health.tencent.state, 'closed');
  assert.equal(s.pickSource(probeAt + 100).role, 'primary');
});

test('429立即熔断; 双源全挂如实all-down; 超重试进deadLetter', () => {
  const s = new BatchFailoverScheduler({ maxAttempts: 1 });
  s.enqueueFocus(codes(2), T0);
  let t = s.nextTask(T0).task;
  let r = s.reportResult(t.id,
    { ok: false, kind: 'rate-limited', retryAfterMs: 45000 }, T0);
  assert.equal(r.circuitOpened, true);
  assert.equal(r.backoffMs, 45000);
  assert.equal(r.requeued, false); // maxAttempts=1
  assert.equal(s.snapshot(T0).queue.deadLetter, 1);
  s.enqueueFocus(codes(2), T0 + 7000); // 重点间隔到期
  t = s.nextTask(T0 + 7000).task;
  assert.equal(t.source, 'sina'); // 主源熔断切备
  s.reportResult(t.id, { ok: false, kind: 'rate-limited' }, T0 + 7000);
  const pick = s.pickSource(T0 + 8000);
  assert.equal(pick.source, null); assert.equal(pick.reason, 'all-sources-down');
  assert.ok(Number.isFinite(pick.retryAt));
  s.enqueueFocus(codes(1), T0 + 14000);
  const none = s.nextTask(T0 + 14000);
  assert.equal(none.task, null); assert.equal(none.reason, 'all-sources-down');
  assert.equal(s.reportResult('nope', { ok: true }, T0).status, 'unknown-task');
  assert.equal(s.nextTask(T0 + 14000).reason, 'all-sources-down'); // 任务留队未丢
});

test('空队列/未到期如实返回; 构造参数校验', () => {
  const s = new BatchFailoverScheduler();
  assert.deepEqual(s.nextTask(T0), { task: null, reason: 'queue-empty', retryAt: null });
  s.enqueueFullMarket(codes(400), T0); // 第2片排在 +5分钟
  const t = s.nextTask(T0).task;
  s.reportResult(t.id, { ok: true }, T0);
  const wait = s.nextTask(T0 + 2000);
  assert.equal(wait.reason, 'not-due');
  assert.equal(wait.retryAt, T0 + FULL_MARKET_CYCLE_MS / 2);
  assert.throws(() => new BatchFailoverScheduler({ primary: 'sina', backup: 'sina' }));
  assert.throws(() => new BatchFailoverScheduler({ primary: 'eastmoney' }));
});
