// batch85:16组离线缺陷原反例回归(行情调度/时效复核/UI05流程)。
// 全部离线判定,不计签收;真实回包/正式入口/真机/盘中/飞书仍未验。
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCodes, chunkCodes, planFullMarket, freshness,
  mergeQuotes, createRateLimiter, tryAcquire, backoffMs,
  BatchFailoverScheduler } from '../public/nova/muse-source-batch-failover.mjs';
import { auditMarketTimeliness }
  from '../public/nova/muse-batch82-market-timeliness.mjs';
import { createFlowArchive, runMarketPoolStockFlow }
  from '../public/nova/muse-flow-market-pool-stock.mjs';

const T0 = Date.parse('2026-12-19T10:00:00+08:00');
const audit = (id, p) => auditMarketTimeliness(id, p,
  { now: T0, today: '2026-12-19' });

test('1 chunkCodes畸形batchSize/原型链源不死循环不产空分片', () => {
  for (const batchSize of [0, -5, NaN, 1.5]) {
    assert.throws(() => chunkCodes(['600000'], 'tencent',
      { tencent: { batchSize, minIntervalMs: 1000 } }), /invalid-limits/);
  }
  assert.throws(() => chunkCodes(['600000'], '__proto__'), /unknown-source/);
  assert.throws(() => chunkCodes(['600000'], 'constructor'), /unknown-source/);
  assert.equal(chunkCodes(['600000'], 'tencent').shards.length, 1);
});

test('2 normalizeCodes非数组不逐字拆/不抛错,同股异形去重', () => {
  assert.deepEqual(normalizeCodes('600000'),
    { valid: [], invalid: ['600000'] });
  assert.deepEqual(normalizeCodes(600000).valid, []);
  assert.deepEqual(normalizeCodes(['600000', 'sh600000', 'SH600000',
    'sz000001', '000001']).valid, ['600000', 'sz000001']);
  assert.deepEqual(normalizeCodes(null), { valid: [], invalid: [] });
});

test('3 planFullMarket畸形startAt/cycle不产假计划', () => {
  assert.throws(() => planFullMarket(['600000'], { startAt: 'x' }),
    /invalid-plan-params/);
  assert.throws(() => planFullMarket(['600000'], { cycleMs: NaN }),
    /invalid-plan-params/);
  assert.throws(() => planFullMarket(['600000'], { cycleMs: -1 }),
    /invalid-plan-params/);
  assert.equal(planFullMarket(['600000'], { startAt: T0 }).feasible, true);
});

test('4 freshness畸形maxAge古旧价不判新鲜', () => {
  for (const maxAgeMs of [NaN, Infinity, -1, '15000']) {
    const r = freshness(T0 - 86400000, T0, maxAgeMs);
    assert.equal(r.fresh, false, String(maxAgeMs));
    assert.equal(r.reason, 'invalid-max-age');
  }
  assert.equal(freshness(T0 - 1000, T0).fresh, true);
});

test('5 mergeQuotes同股异形一键/坏价拒绝/无时点存量可替换', () => {
  const r = mergeQuotes(new Map(), [
    { code: 'sh600000', price: 10, quoteAt: T0 },
    { code: '600000', price: 11, quoteAt: T0 + 1000 },
    { code: 'SH600000', price: 12, quoteAt: T0 + 2000 },
    { code: '000001', price: NaN, quoteAt: T0 },
    { code: '000002', price: -5, quoteAt: T0 },
    { code: '000003', price: 0, quoteAt: T0 }]);
  assert.deepEqual([...r.merged.keys()], ['sh600000']);
  assert.equal(r.merged.get('sh600000').price, 12);
  assert.equal(r.rejectedInvalid, 3);
  const r2 = mergeQuotes(new Map([['600000', { code: '600000', price: 10 }]]),
    [{ code: '600000', price: 9, quoteAt: T0 }]);
  assert.equal(r2.accepted, 1);
  assert.equal(mergeQuotes(new Map(), '600000').rejectedInvalid, 1);
});

test('6 限频/退避畸形参数不铸令牌不失效', () => {
  const lim = createRateLimiter({ capacity: 1, refillMs: 1000 });
  assert.equal(tryAcquire(lim, T0, -5).allowed, false);
  assert.equal(tryAcquire(lim, T0, NaN).allowed, false);
  assert.equal(tryAcquire(lim, NaN).allowed, false);
  assert.equal(tryAcquire(lim, T0, -5).limiter.tokens, 1);
  assert.equal(createRateLimiter({ capacity: NaN, refillMs: 0 }).capacity, 1);
  assert.equal(backoffMs(NaN), 1000);
  assert.equal(backoffMs(2, { baseMs: NaN, maxMs: -1 }), 2000);
  assert.ok(backoffMs(-3) > 0);
});

test('7 调度器原型链源拒绝/畸形阈值归一/ok非布尔不计成功', () => {
  assert.throws(() => new BatchFailoverScheduler(
    { primary: '__proto__', backup: 'sina' }), /known distinct/);
  assert.throws(() => new BatchFailoverScheduler(
    { primary: 'constructor', backup: 'sina' }), /known distinct/);
  const s = new BatchFailoverScheduler({ breakerThreshold: NaN,
    breakerCooldownMs: -999999, maxAttempts: NaN });
  assert.equal(s.breakerThreshold, 3);
  assert.equal(s.breakerCooldownMs, 30000);
  assert.equal(s.maxAttempts, 3);
  s.enqueueFocus(['600000'], T0);
  const t = s.nextTask(T0).task;
  const r = s.reportResult(t.id, { ok: 'false' }, T0);
  assert.equal(r.status, 'failed');
  assert.equal(s.health.tencent.totalOk, 0);
});

test('8 调度器空重点入队不占限频槽/NaN时钟如实拒绝', () => {
  const s = new BatchFailoverScheduler();
  assert.deepEqual(s.enqueueFocus(['bad'], T0).taskIds, []);
  const b = s.enqueueFocus(['600000'], T0 + 1000);
  assert.equal(b.scheduledAt, T0 + 1000);
  assert.equal(b.throttled, false);
  assert.throws(() => s.enqueueFocus(['600000'], NaN), /invalid-now/);
  assert.equal(s.nextTask(NaN).reason, 'invalid-now');
  assert.equal(s.pickSource(NaN).reason, 'invalid-now');
  const t = s.nextTask(T0 + 1000).task;
  assert.equal(s.reportResult(t.id, { ok: true }, NaN).status, 'invalid-now');
  assert.equal(s.reportResult(t.id, { ok: true }, T0 + 1000).status, 'ok');
});

test('9 MD07主备古旧报价不pass,maxAge只能收紧', () => {
  assert.equal(audit('MD07', { primary:
    { code: '600000', quoteAt: 0, price: 10 } }).state, 'rejected');
  assert.equal(audit('MD07', {
    primary: { code: '600000', quoteAt: T0 - 3600000, price: 10 },
    backup: { code: '600000', quoteAt: T0 - 3600000, price: 10 },
    maxAgeMs: 999999999 }).state, 'rejected');
  assert.equal(audit('MD07', {
    primary: { code: '600000', quoteAt: T0 - 1000, price: 10 },
    backup: { code: '600000', quoteAt: T0 - 1000, price: 10 } }).state, 'pass');
});

test('10 MD13载荷自带now不自证新鲜', () => {
  assert.equal(audit('MD13', { lastAt: 0, now: 0,
    rosterCount: 10, coveredCount: 10 }).state, 'rejected');
  assert.equal(audit('MD13', { lastAt: T0 - 60000, now: 0,
    rosterCount: 10, coveredCount: 10 }).state, 'pass');
});

test('11 MD04负/未来时点与MD10小数额度不pass', () => {
  assert.equal(audit('MD04',
    { t0: -100000, t1: -90000, t2: -80000, t3: -70000 }).state, 'rejected');
  assert.equal(audit('MD04', { t0: T0 + 1e9, t1: T0 + 1e9,
    t2: T0 + 1e9, t3: T0 + 1e9 }).state, 'rejected');
  assert.equal(audit('MD04',
    { t0: T0 - 3000, t1: T0 - 2900, t2: T0 - 500, t3: T0 }).state, 'pass');
  assert.equal(audit('MD10',
    { used: 0.5, limit: 1.5, attempt: 0 }).state, 'rejected');
  assert.equal(audit('MD10',
    { used: 1, limit: 10, attempt: 0 }).state, 'pass');
});

test('12 MD03成功率/样本/连续故障自相矛盾不pass', () => {
  const src = over => ({ sources: [{ id: 'a', freqMs: 1000,
    successRate: 0.9, samples: 100, consecutiveFailures: 0, ...over }] });
  assert.equal(audit('MD03', src(
    { samples: 1, consecutiveFailures: 4, successRate: 0 })).state, 'rejected');
  assert.equal(audit('MD03', src({ successRate: 0 })).state, 'rejected');
  assert.equal(audit('MD03', src({})).state, 'pass');
});

test('13 MD14巨型expectedTotal不失控/MD27空外部依赖不pass', () => {
  const r = audit('MD14', { pages: [1], expectedTotal: 1000000000 });
  assert.equal(r.state, 'incomplete');
  assert.equal(r.computed.missingCount, 999999999);
  assert.ok(r.computed.missingPages.length <= 100);
  assert.equal(audit('MD27', { indicators: [{ id: 'A', deps: ['ext:'],
    interface: 'i', calc: 'c', impact: 'x' }] }).state, 'rejected');
  assert.equal(audit('MD27', { indicators: [{ id: 'A', deps: ['ext:bars'],
    interface: 'i', calc: 'c', impact: 'x' }] }).state, 'pass');
});

test('14 流程归档畸形/未来at不入档,嵌套改写不污染', () => {
  const a = createFlowArchive();
  for (const at of [NaN, '9999999999999', Date.now() + 3600000, undefined]) {
    assert.equal(a.put({ code: '600000', day: '2026-12-19', at }).accepted,
      false, String(at));
  }
  const r = { code: '600000', day: '2026-12-19', at: 1000,
    steps: [{ state: 'undecided' }] };
  assert.equal(a.put(r).accepted, true);
  r.steps[0].state = 'ready';
  assert.equal(a.get('600000', '2026-12-19').steps[0].state, 'undecided');
  assert.throws(() => { a.get('600000', '2026-12-19').steps[0].state = 'x'; });
});

test('15 UI05市场步负零点位/重复/异日不ready', () => {
  const step = market => runMarketPoolStockFlow(
    { market, code: '600000', day: '2026-12-19' }).steps[0];
  assert.equal(step({ indices: [{ name: '上证', price: -100 }] }).state,
    'undecided');
  assert.equal(step({ indices: [{ name: '上证', price: 0 }] }).state,
    'undecided');
  assert.equal(step({ date: '2020-01-01',
    indices: [{ name: '上证', price: 3400 }] }).state, 'undecided');
  assert.equal(step({ date: '2999-01-01',
    indices: [{ name: '上证', price: 3400 }] }).state, 'undecided');
  const dup = step({ indices: [{ code: '000001', price: 3400 },
    { code: '000001', price: 3400 }] });
  assert.equal(dup.state, 'ready');
  assert.equal(dup.evidence, 1);
});

test('16 UI05流程at畸形/未来归一可信时点', () => {
  for (const at of [NaN, 'x', Date.now() + 3600000, -5]) {
    const r = runMarketPoolStockFlow({ code: '600000', day: '2026-12-19', at });
    assert.ok(Number.isFinite(r.at) && r.at <= Date.now() + 2000, String(at));
  }
  const ok = runMarketPoolStockFlow(
    { code: '600000', day: '2026-12-19', at: T0 });
  assert.equal(ok.at, T0);
});
