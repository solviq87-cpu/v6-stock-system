// 03再下一波:高覆盖缺码只补缺码语义。
// 49/50 缺1只:整批计成功不整轮失败,只补缺码(已收49只不重复打源),
// 逐码登记原因;补缺有界,耗尽如实登记不冒充 complete。
import test from 'node:test';
import assert from 'node:assert/strict';
import { MarketScheduler, ScanExecutor }
  from '../public/nova/muse-market-scheduling.mjs';

const roster = n => Array.from({ length: n }, (_, i) => String(600000 + i));
const rows = (codes, quoteAt) => codes.map(code => ({ code, price: 10, quoteAt }));
const fakeClock = (t0 = 1000000) => { let t = t0; return {
  nowFn: () => t, sleepFn: async ms => { t += ms; }, get t() { return t; } }; };

test('49/50缺1:只补缺码一轮补回,整轮complete,已收49只不重复打源', async () => {
  const clock = fakeClock(); const calls = [];
  const ex = new ScanExecutor({ ...clock,
    fetchBatch: async ({ source, codes }) => {
      calls.push({ source, codes: [...codes] });
      const give = calls.length === 1 ? codes.slice(0, 49) : codes;
      return rows(give, clock.t);
    } });
  const round = await ex.runFullRound(roster(50));
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].codes, ['600049']); // 只补缺码
  assert.equal(round.scanned, 50); assert.equal(round.complete, true);
  assert.deepEqual(round.missing, []);
  assert.deepEqual(round.publishes.map(p => p.scannedSoFar), [49, 50]);
  assert.equal(round.shards[0].outcomeStatus, 'ok'); // 不整轮失败
  assert.equal(round.shards[0].coverage, 0.98);
  assert.deepEqual(round.shards[0].missingDetails,
    [{ code: '600049', reason: 'missing-in-shard', sourceAt: null, ageMs: null }]);
  assert.equal(round.shards[0].missingFill.requeued, true);
  assert.deepEqual(round.missingFill.filledCodes, ['600049']);
  assert.equal(round.missingFill.fillDispatches, 1);
});

test('49/50永不返回:补缺有界切备源,耗尽登记原因不冒充complete', async () => {
  const clock = fakeClock(); const calls = [];
  const ex = new ScanExecutor({ ...clock,
    fetchBatch: async ({ source, codes }) => {
      calls.push({ source, codes: [...codes] });
      return rows(codes.filter(c => c !== '600049'), clock.t);
    } });
  const round = await ex.runFullRound(roster(50));
  assert.equal(round.scanned, 49); assert.equal(round.complete, false);
  assert.equal(round.stopReason, 'done'); // 有界结束,不无限补
  assert.ok(calls.length <= 3);
  assert.ok(calls.slice(1).every(c => c.codes.length === 1 &&
    c.codes[0] === '600049')); // 每次只补缺码
  assert.ok(calls.some(c => c.source === 'sina')); // 空补切备源
  assert.deepEqual(round.missing, [{ code: '600049',
    reason: 'missing-in-shard', fillAttempts: 2, fillExhausted: true }]);
  assert.deepEqual(round.missingFill.exhaustedCodes, ['600049']);
  assert.equal(round.shards[0].outcomeStatus, 'ok');
});

test('reportOutcome:49/50计成功不降级,补缺任务只含缺码且登记原因', () => {
  const s = new MarketScheduler();
  s.enqueueFocus(roster(50), 0);
  const t = s.nextTask(0).task;
  const r = s.reportOutcome(t.id, { ok: true,
    rows: rows(roster(49), 0), latencyMs: 10,
    missingReasons: { '600049': { reason: 'stale-quote', sourceAt: -700000, ageMs: 700100 } } }, 100);
  assert.equal(r.status, 'ok'); assert.equal(r.degraded, false);
  assert.equal(r.failKind, null); assert.equal(r.missingRequeued, true);
  assert.deepEqual(r.missingDetails, [{ code: '600049',
    reason: 'stale-quote', sourceAt: -700000, ageMs: 700100 }]);
  assert.equal(s.health.tencent.totalOk, 1);
  assert.equal(s.health.tencent.totalFail, 0);
  assert.equal(s.queue.length, 1);
  assert.deepEqual(s.queue[0].codes, ['600049']);
  assert.equal(s.queue[0].kind, 'focus');
  assert.equal(s.queue[0].missingFillRound, 1);
  const fill = s.nextTask(1000).task; // 受源限频1000ms
  const done = s.reportOutcome(fill.id,
    { ok: true, rows: rows(['600049'], 1000), latencyMs: 10 }, 1100);
  assert.equal(done.status, 'ok'); assert.deepEqual(done.missing, []);
  assert.equal(done.missingFill, null); assert.equal(s.queue.length, 0);
});

test('补缺轮次耗尽:仍部分缺码进deadLetter登记,整批仍计成功', () => {
  const s = new MarketScheduler({ maxMissingFillRounds: 1 });
  s.enqueueFocus(roster(20), 0);
  const t = s.nextTask(0).task;
  const r1 = s.reportOutcome(t.id,
    { ok: true, rows: rows(roster(18), 0), latencyMs: 10 }, 100);
  assert.equal(r1.missingRequeued, true);
  assert.deepEqual(s.queue[0].codes, ['600018', '600019']);
  const fill = s.nextTask(1000).task;
  const r2 = s.reportOutcome(fill.id,
    { ok: true, rows: rows(['600018'], 1000), latencyMs: 10 }, 1100);
  assert.equal(r2.status, 'ok'); // 已补回1只不整批失败
  assert.equal(r2.missingFill.exhausted, true);
  assert.equal(r2.missingRequeued, false);
  assert.deepEqual(r2.missing, ['600019']);
  assert.equal(s.queue.length, 0);
  assert.equal(s.deadLetter.length, 1);
  assert.equal(s.deadLetter[0].kind, 'partial-missing-exhausted');
  assert.deepEqual(s.deadLetter[0].codes, ['600019']);
  assert.equal(s.deadLetter[0].missingDetails[0].reason, 'missing-in-shard');
});

test('补缺在队期间分片不算done,补回后cycle complete', () => {
  const s = new MarketScheduler();
  s.enqueueFullMarket(roster(50), 0);
  const t = s.nextTask(0).task;
  s.reportOutcome(t.id, { ok: true, rows: rows(roster(49), 0), latencyMs: 10 }, 100);
  assert.equal(s.cycleStatus(100).complete, false);
  assert.deepEqual(s.missingByCycle.get(t.cycleId), ['600049']);
  const fill = s.nextTask(1000).task;
  assert.equal(fill.cycleId, t.cycleId); assert.equal(fill.shardIndex, t.shardIndex);
  s.reportOutcome(fill.id,
    { ok: true, rows: rows(['600049'], 1000), latencyMs: 10 }, 1100);
  assert.equal(s.cycleStatus(1100).complete, true);
  assert.deepEqual(s.missingByCycle.get(t.cycleId), []);
});

test('缺码因陈旧被拒:原因登记stale-quote,补缺新鲜行补回', async () => {
  const clock = fakeClock(); let first = true;
  const ex = new ScanExecutor({ ...clock,
    fetchBatch: async ({ codes }) => {
      if (first) { first = false;
        return [...rows(codes.slice(0, 49), clock.t),
          { code: '600049', price: 10, quoteAt: clock.t - 700000 }]; }
      return rows(codes, clock.t);
    } });
  const round = await ex.runFullRound(roster(50));
  assert.equal(round.complete, true); assert.equal(round.scanned, 50);
  assert.equal(round.shards[0].missingDetails[0].reason, 'stale-quote');
  assert.deepEqual(round.missingFill.filledCodes, ['600049']);
});
