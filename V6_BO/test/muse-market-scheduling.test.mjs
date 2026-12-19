import test from 'node:test';
import assert from 'node:assert/strict';
import { MarketScheduler, decisionGate, gateAndRequeue, KlineCache }
  from '../public/nova/muse-market-scheduling.mjs';

const roster = n => Array.from({ length: n }, (_, i) => String(600000 + i));
const rows = (codes, quoteAt) => codes.map(code => ({ code, price: 10, quoteAt }));

test('全市场10分钟:5582只28片均匀排入周期,覆盖逐码对账缺码不complete', () => {
  const s = new MarketScheduler();
  const { plan } = s.enqueueFullMarket(roster(5582), 0);
  assert.equal(plan.shardCount, 28); assert.equal(plan.cycleMs, 600000);
  assert.equal(plan.feasible, true);
  assert.ok(plan.shards[27].scheduledAt < 600000);
  const v = s.verifyCoverage(roster(5582), rows(roster(5581), 0), 0);
  assert.equal(v.complete, false); assert.deepEqual(v.missing, ['605581']);
  assert.equal(s.verifyCoverage(roster(3), rows(roster(3), 0), 0).complete, true);
});

test('重点5-10秒:请求1秒钳到5秒,间隔内排队不丢弃', () => {
  const s = new MarketScheduler({ focusIntervalMs: 1000 });
  assert.equal(s.focus.intervalMs, 5000); assert.equal(s.focus.clamped, true);
  s.enqueueFocus(['000001'], 0);
  const second = s.enqueueFocus(['000002'], 1000);
  assert.equal(second.throttled, true); assert.equal(second.scheduledAt, 5000);
  const s2 = new MarketScheduler({ focusIntervalMs: 60000 });
  assert.equal(s2.focus.intervalMs, 10000);
});

test('异动插队:anomaly>focus>full,无因拒绝,重复异动去重,不受重点节流', () => {
  const s = new MarketScheduler();
  s.enqueueFullMarket(roster(400), 0);
  s.enqueueFocus(['000001'], 0);
  assert.equal(s.enqueueAnomaly(['000002'], 0, {}).rejected, 'reason-required');
  const a = s.enqueueAnomaly(['000002', 'sz000002'], 0, { reason: '急拉' });
  assert.equal(a.taskIds.length, 1); assert.equal(a.deduped, 0);
  assert.equal(s.enqueueAnomaly(['000002'], 0, { reason: '急拉' }).deduped, 1);
  assert.equal(s.nextTask(0).task.kind, 'anomaly');
  assert.equal(s.nextTask(1000).task.kind, 'focus');
  assert.equal(s.nextTask(2000).task.kind, 'full');
});

test('防饿死:异动洪水连续优先达上限后先派全市场分片', () => {
  const s = new MarketScheduler({ maxConsecutivePriority: 3 });
  s.enqueueFullMarket(roster(200), 0);
  for (let i = 0; i < 5; i++)
    s.enqueueAnomaly([String(1000 + i).padStart(6, '0')], 0, { reason: '异动' });
  const kinds = [];
  for (let t = 0; t < 5; t++) kinds.push(s.nextTask(t * 1000).task.kind);
  assert.deepEqual(kinds, ['anomaly', 'anomaly', 'anomaly', 'full', 'anomaly']);
});

test('15秒即时未判定:边界新鲜可判定,过期/无时点/未来一律未判定非否定', () => {
  assert.equal(decisionGate({ code: '600000', price: 10.41, quoteAt: 0 }, 15000).canSignal, true);
  for (const [row, now] of [[{ code: '600000', quoteAt: 0 }, 15001],
      [{ code: '600000' }, 0], [{ code: '600000', quoteAt: 99999 }, 0]]) {
    const g = decisionGate(row, now);
    assert.equal(g.verdict, '未判定'); assert.equal(g.canSignal, false);
    assert.equal(g.state, 'undetermined');
  }
  // 判定真源：时点新鲜但回包拒绝/锁定/错误，一律未判定不产信号。
  for (const row of [{ code: '600000', quoteAt: 100000, ok: false },
      { code: '600000', quoteAt: 100000, locked: 'locked' },
      { code: '600000', quoteAt: 100000, status: 500 }]) {
    const g = decisionGate(row, 100000);
    assert.equal(g.canSignal, false); assert.equal(g.verdict, '未判定');
    assert.match(g.reason, /^rejected:/);
  }
  const s = new MarketScheduler();
  const out = gateAndRequeue(s,
    [{ code: '600000', price: 10.41, quoteAt: 100000 }, { code: '000001', price: 11.7, quoteAt: 0 }], 100000);
  assert.equal(out.eligible.length, 1); assert.equal(out.undetermined.length, 1);
  assert.deepEqual(out.requeuedCodes, ['000001']);
  assert.equal(s.snapshot(100000).queue.focus, 1);
});

test('主备动态:空行永不计成功,重排切备源并标注isBackup', () => {
  const s = new MarketScheduler();
  s.enqueueFocus(['600000'], 0);
  const t = s.nextTask(0).task; assert.equal(t.source, 'tencent');
  const r = s.reportOutcome(t.id, { ok: true, rows: [], latencyMs: 100 }, 100);
  assert.equal(r.status, 'failed'); assert.equal(r.failKind, 'empty-rows');
  assert.equal(r.requeued, true);
  const t2 = s.nextTask(200).task;
  assert.equal(t2.source, 'sina'); assert.equal(t2.isBackup, true);
  const ok = s.reportOutcome(t2.id,
    { ok: true, rows: rows(['600000'], 200), latencyMs: 50 }, 300);
  assert.equal(ok.status, 'ok'); assert.equal(ok.coverage, 1);
});

test('主备动态:低覆盖只重排缺失代码;慢响应连续2次主动熔断切备,探活切回', () => {
  const s = new MarketScheduler();
  s.enqueueFocus(roster(10), 0);
  const t = s.nextTask(0).task;
  const r = s.reportOutcome(t.id,
    { ok: true, rows: rows(roster(2), 0), latencyMs: 100 }, 100);
  assert.equal(r.failKind, 'low-coverage'); assert.equal(r.missing.length, 8);
  const t2 = s.nextTask(200).task;
  assert.equal(t2.codes.length, 8); assert.equal(t2.source, 'sina');

  const s2 = new MarketScheduler({ breakerCooldownMs: 30000 });
  for (let i = 0; i < 2; i++) {
    s2.enqueueFocus(['600000'], i * 10000);
    const task = s2.nextTask(i * 10000).task;
    const out = s2.reportOutcome(task.id,
      { ok: true, rows: rows(['600000'], i * 10000), latencyMs: 20000 },
      i * 10000 + 100);
    assert.equal(out.degraded, true);
    if (i === 1) { assert.equal(out.switched, true);
      assert.equal(out.nextPick.source, 'sina'); }
  }
  // 冷却到期后主源半开探活,成功切回
  s2.enqueueFocus(['600000'], 50000);
  const probe = s2.nextTask(50000).task;
  assert.equal(probe.source, 'tencent');
  s2.reportOutcome(probe.id,
    { ok: true, rows: rows(['600000'], 50000), latencyMs: 100 }, 50100);
  assert.equal(s2.pickSource(50200).source, 'tencent');
  assert.equal(s2.degradedStreak.tencent, 0);
});

test('双源全挂如实all-down不假装有源;无rows回报标coverageUnverified', () => {
  const s = new MarketScheduler({ breakerThreshold: 1, maxAttempts: 5 });
  s.enqueueFocus(['600000'], 0);
  let t = s.nextTask(0).task;
  const r = s.reportOutcome(t.id, { ok: true }, 100);
  assert.equal(r.coverageUnverified, true);
  s.enqueueFocus(['600000'], 10000);
  t = s.nextTask(10000).task;
  s.reportOutcome(t.id, { ok: false, kind: 'rate-limited' }, 10100);
  t = s.nextTask(10200).task; assert.equal(t.source, 'sina');
  s.reportOutcome(t.id, { ok: false, kind: 'rate-limited' }, 10300);
  const none = s.nextTask(10400);
  assert.equal(none.task, null); assert.equal(none.reason, 'all-sources-down');
  assert.ok(none.retryAt > 10400);
});

const bar = (time, close, barState = 'closed', scale = 5) => ({
  code: '600000', scale, time, barEnd: `${time}:00`, open: close,
  high: close, low: close, close, volumeShares: 1000, barState });

test('K线缓存增量:命中只拉增量根数,重复/畸形码不入计划,周月当日命中', () => {
  const cache = new KlineCache();
  cache.merge('600000', 5, [bar('2026-12-19 09:35', 10),
    bar('2026-12-19 09:40', 10.1)], { fetchedAt: 1, now: '2026-12-19 09:41' });
  cache.merge('600000', 1200, [bar('2026-12-14', 10, 'closed', 1200)],
    { fetchedAt: 1, now: '2026-12-19 09:41' });
  const { plan, invalid } = cache.plan(['600000', 'sh600000', 'bad'],
    { focus: new Set(['600000']), now: '2026-12-19 10:41' });
  assert.deepEqual(invalid, ['bad']);
  const five = plan.filter(p => p.scale === 5);
  assert.equal(five.length, 1);
  assert.equal(five[0].mode, 'incremental');
  assert.ok(five[0].datalen < 240 && five[0].datalen >= 3);
  assert.equal(plan.some(p => p.scale === 1200), false);
  // 非重点只日K
  const plain = cache.plan(['000001'], { now: '2026-12-19 10:41' }).plan;
  assert.deepEqual(plain.map(p => p.scale), [240]);
});

test('K线增量合并:forming可更新,闭合冲突不覆盖标needsFullRefetch,串股拒绝', () => {
  const cache = new KlineCache();
  cache.merge('600000', 5, [bar('2026-12-19 09:35', 10),
    bar('2026-12-19 09:40', 10.1, 'forming')], { now: '2026-12-19 09:41' });
  const r = cache.merge('600000', 5, [
    bar('2026-12-19 09:35', 99),               // 闭合冲突
    bar('2026-12-19 09:40', 10.2, 'forming'),  // forming 更新
    bar('2026-12-19 09:45', 10.3, 'forming'),  // 新增
    { ...bar('2026-12-19 09:50', 1, 'forming'), code: '000001' } // 串股
  ], { now: '2026-12-19 09:46' });
  assert.equal(r.status, 'conflict'); assert.equal(r.needsFullRefetch, true);
  assert.equal(r.accepted, 1); assert.equal(r.updatedForming, 1);
  assert.equal(r.conflicts.length, 2);
  const bars = cache.get('600000', 5).bars;
  assert.equal(bars[0].close, 10);
  assert.equal(bars[1].close, 10.2);
  assert.equal(bars.length, 3);
});

test('主备动态:全行旧时点计降级连续2次切备,单次不误切', () => {
  const s = new MarketScheduler();
  for (let i = 0; i < 2; i++) {
    s.enqueueFocus(['600000'], i * 10000);
    const task = s.nextTask(i * 10000).task;
    const out = s.reportOutcome(task.id,
      { ok: true, rows: rows(['600000'], i * 10000 - 60000), latencyMs: 100 },
      i * 10000 + 100);
    assert.equal(out.failKind, 'stale-rows'); assert.equal(out.staleRows, 1);
    assert.equal(out.switched, i === 1);
  }
  assert.equal(s.pickSource(20000).source, 'sina');
});

test('01供数:无价格新鲜行未判定,不产信号', () => {
  const g = decisionGate({ code: '600000', quoteAt: 100000 }, 100000);
  assert.equal(g.canSignal, false); assert.equal(g.verdict, '未判定');
  assert.equal(g.reason, 'price-domain-invalid');
});

import { ScanExecutor } from '../public/nova/muse-market-scheduling.mjs';
const fakeClock = (t0 = 0) => { let t = t0; return {
  nowFn: () => t, sleepFn: async ms => { t += ms; }, get t() { return t; } }; };

test('扫描执行器:全市场分片增量发布,空批只补缺码切备源,轮次记录齐', async () => {
  const clock = fakeClock(1000000); const published = []; const calls = [];
  let emptied = false;
  const ex = new ScanExecutor({ ...clock,
    onShard: rec => published.push(rec.rows.length),
    fetchBatch: async ({ source, codes }) => {
      calls.push({ source, n: codes.length });
      if (!emptied && codes.length === 200) { emptied = true; return []; }
      return codes.map(code => ({ code, price: 10, quoteAt: clock.t }));
    } });
  const round = await ex.runFullRound(roster(450));
  assert.equal(round.expected, 450); assert.equal(round.scanned, 450);
  assert.equal(round.complete, true); assert.deepEqual(round.missing, []);
  assert.ok(round.publishedAt <= round.deadlineAt);
  assert.ok(published.length >= 3); // 逐片发布不等凑齐
  assert.ok(calls.some(c => c.source === 'sina')); // 空批切备源补缺
});

test('扫描执行器:连续两轮按10分钟开轮,缺码原因留痕不冒充complete', async () => {
  const clock = fakeClock(0);
  const ex = new ScanExecutor({ ...clock,
    fetchBatch: async ({ codes }) => codes
      .filter(c => c !== '600001')
      .map(code => ({ code, price: 10, quoteAt: clock.t })) });
  const [r1, r2] = await ex.runFullRounds(roster(3), 2);
  assert.equal(r2.startedAt - r1.startedAt, 600000);
  for (const r of [r1, r2]) {
    assert.equal(r.complete, false); assert.equal(r.scanned, 2);
    assert.equal(r.missing[0].code, '600001');
    assert.ok(r.missing[0].reason);
  }
});

test('扫描执行器:异动插队先于全市场,同戳旧价不算刷新成功', async () => {
  const clock = fakeClock(5000); const order = [];
  const ex = new ScanExecutor({ ...clock,
    fetchBatch: async ({ codes, kind }) => { order.push(kind);
      return codes.map(code => ({ code, price: 10, quoteAt: 5000 })); } });
  ex.scheduler.enqueueFullMarket(roster(10), 5000);
  const a1 = await ex.runFocusRound(['600000'],
    { anomalyReason: 'speed-anomaly' });
  assert.equal(order[0], 'anomaly'); // 插队
  assert.deepEqual(a1.refreshedCodes, ['600000']);
  assert.equal(a1.rows[0].sourceAt, 5000);
  assert.ok(a1.rows[0].receivedAt >= 5000);
  const a2 = await ex.runFocusRound(['600000'],
    { anomalyReason: 'speed-anomaly-again' });
  assert.deepEqual(a2.refreshedCodes, []); // 同时间戳旧价
  assert.deepEqual(a2.staleRepeatCodes, ['600000']);
});
