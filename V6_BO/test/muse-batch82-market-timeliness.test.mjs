// batch82：每组先以原反例证明旧 dispatchBinding 假正常（executed），
// 再断言新严格复核拒绝/未完成；合法载荷新复核 pass（不误杀）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchBinding } from '../public/nova/muse-wiring-runtime.mjs';
import { auditMarketTimeliness, BATCH82_IDS }
  from '../public/nova/muse-batch82-market-timeliness.mjs';

const now = Date.parse('2026-12-18T02:00:00Z'); // 上海 10:00
const opts = { now, today: '2026-12-18' };
const audit = (id, p) => auditMarketTimeliness(id, p, opts);
const oldExecuted = (id, p) =>
  assert.equal(dispatchBinding(id, structuredClone(p)).state, 'executed',
    `${id} 原反例应先证明旧判定 executed`);

test('batch82 覆盖 16 编号，未知编号不冒充通过', () => {
  assert.equal(BATCH82_IDS.length, 16);
  assert.equal(audit('MD15', {}).state, 'missing');
  assert.equal(audit('MD99', {}).ok, false);
});

test('MD01 额度超限/重复源旧判 executed，新复核拒绝；合法 pass', () => {
  const bad = { sources: [
    { id: 'a', cost: 'free', license: 'explicit', quotaUsed: 999, quotaLimit: 10 },
    { id: 'a', cost: 'free', license: 'explicit', quotaUsed: 0, quotaLimit: 10 }] };
  oldExecuted('MD01', bad);
  assert.equal(audit('MD01', bad).state, 'rejected');
  assert.equal(audit('MD01', { sources: [{ id: ' ', cost: 'free',
    license: 'explicit', quotaUsed: 0, quotaLimit: 10 }] }).state, 'rejected');
  assert.equal(audit('MD01', { sources: [{ id: 'a', cost: 'free',
    license: 'explicit', quotaUsed: 1, quotaLimit: 10 }] }).state, 'pass');
});

test('MD02 空字符串覆盖旧判 executed，新复核拒绝；合法 pass', () => {
  const bad = { sources: [{ id: 'a', markets: [''], exchanges: [' '],
    fields: ['price'], symbols: ['600000'] }] };
  oldExecuted('MD02', bad);
  assert.equal(audit('MD02', bad).state, 'rejected');
  assert.equal(audit('MD02', { sources: [{ id: 'a', markets: ['A股'],
    exchanges: ['SSE'], fields: ['price'], symbols: ['600000'] }] }).state, 'pass');
});

test('MD03 连续故障999/无样本分母旧判 executed，新复核拒绝；合法 pass', () => {
  const bad = { sources: [{ id: 'a', freqMs: 86400000, successRate: 1,
    consecutiveFailures: 999 }] };
  oldExecuted('MD03', bad);
  assert.equal(audit('MD03', bad).state, 'rejected');
  assert.equal(audit('MD03', { sources: [{ id: 'a', freqMs: 5000,
    successRate: 0.99, consecutiveFailures: 0, samples: 100 }] }).state, 'pass');
});

test('MD04 总耗时一年旧判 executed，新复核拒绝；合法 pass', () => {
  const bad = { t0: 0, t1: 1, t2: 2, t3: 31536000000 };
  oldExecuted('MD04', bad);
  assert.equal(audit('MD04', bad).state, 'rejected');
  assert.equal(audit('MD04', { t0: 0, t1: 10, t2: 20, t3: 30 }).state, 'pass');
});

test('MD06 重复源/小数样本源头+新复核双拒绝；合法 pass', () => {
  const bad = { sources: [
    { id: 'a', successRate: 1, staleRate: 0, conflictRate: 0, samples: 30.5 },
    { id: 'a', successRate: 1, staleRate: 0, conflictRate: 0, samples: 30.5 }] };
  // batch89: rankSources 源头已修,旧判定不再 executed(原前提失效)
  assert.notEqual(dispatchBinding('MD06', structuredClone(bad)).state,
    'executed');
  assert.equal(audit('MD06', bad).state, 'rejected');
  assert.equal(audit('MD06', { sources: [{ id: 'a', successRate: 0.9,
    staleRate: 0.1, conflictRate: 0, samples: 100 }] }).state, 'pass');
});

test('MD07 主备同时点异价旧判 executed，新复核拒绝；合法 pass', () => {
  const bad = { primary: { code: '600000', quoteAt: now - 1000, price: 10 },
    backup: { code: '600000', quoteAt: now - 1000, price: 99 },
    now, maxAgeMs: 15000 };
  oldExecuted('MD07', bad);
  assert.equal(audit('MD07', bad).state, 'rejected');
  assert.equal(audit('MD07', { primary: { code: '600000',
    quoteAt: now - 1000, price: 10 }, backup: { code: '600000',
    quoteAt: now - 2000, price: 10 }, now }).state, 'pass');
});

test('MD10 attempt 负数旧判 executed，新复核拒绝；合法 pass', () => {
  const bad = { used: 1, limit: 10, attempt: -5 };
  oldExecuted('MD10', bad);
  assert.equal(audit('MD10', bad).state, 'rejected');
  assert.equal(audit('MD10', { used: 1, limit: 10, attempt: 0 }).state, 'pass');
});

test('MD11 同键异价/垃圾时点旧判 executed，新复核拒绝；合法 pass', () => {
  const bad = { snapshots: [
    { code: '600000', day: '2026-12-18', quoteAt: now - 1000, price: 10 },
    { code: '600000', day: '2026-12-18', quoteAt: now - 1000, price: 99 }] };
  oldExecuted('MD11', bad);
  assert.equal(audit('MD11', bad).state, 'rejected');
  const garbage = { snapshots: [
    { code: '600000', day: '2026-12-18', quoteAt: 'x', price: 10 },
    { code: '600000', day: '2026-12-18', quoteAt: 'x', price: 10 }] };
  oldExecuted('MD11', garbage);
  assert.equal(audit('MD11', garbage).state, 'rejected');
  const good = { snapshots: [
    { code: '600000', day: '2026-12-18', quoteAt: now - 1000, price: 10 },
    { code: '600000', day: '2026-12-18', quoteAt: now - 1000, price: 10 }] };
  assert.equal(audit('MD11', good).state, 'pass');
});

test('MD12 NaN/null 价格行旧判 executed，新复核拒绝；合法 pass', () => {
  const bad = { rows: [{ code: '600000', price: NaN },
    { code: '600000', price: null }] };
  // NaN 经 structuredClone 保留；旧判定把两行同键去重 kept
  assert.equal(dispatchBinding('MD12', bad).state, 'executed');
  assert.equal(audit('MD12', bad).state, 'rejected');
  assert.equal(audit('MD12', { rows: [{ code: '600000', price: 10 },
    { code: '600000', price: 10 }] }).state, 'pass');
});

test('MD13 过期/未来上轮满覆盖旧判 executed，新复核拒绝；合法 pass', () => {
  const stale = { lastAt: now - 86400000, now, rosterCount: 5582,
    coveredCount: 5582 };
  oldExecuted('MD13', stale);
  assert.equal(audit('MD13', stale).state, 'rejected');
  const future = { lastAt: now + 3600000, now, rosterCount: 10, coveredCount: 10 };
  oldExecuted('MD13', future);
  assert.equal(audit('MD13', future).state, 'rejected');
  assert.equal(audit('MD13', { lastAt: now - 60000, now, rosterCount: 10,
    coveredCount: 10 }).state, 'pass');
  assert.equal(audit('MD13', { lastAt: now - 60000, now, rosterCount: 10,
    coveredCount: 9 }).state, 'incomplete');
});

test('MD14 小数/负页码源头+新复核双拒绝；合法 pass', () => {
  const bad = { pages: [1.9, 2.1], expectedTotal: 2 };
  // batch89: pageGaps 源头已修,旧判定不再 executed(原前提失效)
  assert.notEqual(dispatchBinding('MD14', structuredClone(bad)).state,
    'executed');
  assert.equal(audit('MD14', bad).state, 'rejected');
  const neg = { pages: [0, -5, 1, 2], expectedTotal: 2 };
  assert.notEqual(dispatchBinding('MD14', structuredClone(neg)).state,
    'executed');
  assert.equal(audit('MD14', neg).state, 'rejected');
  assert.equal(audit('MD14', { pages: [1, 2], expectedTotal: 2 }).state, 'pass');
  assert.equal(audit('MD14', { pages: [1], expectedTotal: 2 }).state, 'incomplete');
});

test('MD17 javascript 文档链接旧判 executed，新复核拒绝；合法 pass', () => {
  const bad = { sources: [{ id: 'a', docUrl: 'javascript:alert(1)',
    license: 'explicit', cost: 'free', sampleSize: 1 }] };
  oldExecuted('MD17', bad);
  assert.equal(audit('MD17', bad).state, 'rejected');
  assert.equal(audit('MD17', { sources: [{ id: 'a',
    docUrl: 'https://example.com/docs', license: 'explicit',
    cost: 'free', sampleSize: 10 }] }).state, 'pass');
});

test('MD18 重复交易日/缺口旧判 executed，新复核拒绝/incomplete；合法 pass', () => {
  const bad = { tradingDays: ['2026-12-17', '2026-12-17', '2026-12-18'],
    barDays: ['2026-12-17'] };
  oldExecuted('MD18', bad);
  assert.equal(audit('MD18', bad).state, 'rejected');
  assert.equal(audit('MD18', { tradingDays: ['2026-12-17', '2026-12-18'],
    barDays: ['2026-12-17'] }).state, 'incomplete');
  assert.equal(audit('MD18', { tradingDays: ['2026-12-17', '2026-12-18'],
    barDays: ['2026-12-17', '2026-12-18'] }).state, 'pass');
});

test('MD27 自依赖/重复 id 旧判 executed，新复核拒绝；合法 pass', () => {
  const bad = { indicators: [
    { id: 'a', deps: ['a'], interface: 'x', calc: 'y', impact: 'z' },
    { id: 'a', deps: [], interface: 'x', calc: 'y', impact: 'z' }] };
  oldExecuted('MD27', bad);
  assert.equal(audit('MD27', bad).state, 'rejected');
  const cycle = { indicators: [
    { id: 'a', deps: ['b'], interface: 'x', calc: 'y', impact: 'z' },
    { id: 'b', deps: ['a'], interface: 'x', calc: 'y', impact: 'z' }] };
  assert.equal(audit('MD27', cycle).state, 'rejected');
  assert.equal(audit('MD27', { indicators: [
    { id: 'a', deps: ['ext:quote'], interface: 'x', calc: 'y', impact: 'z' },
    { id: 'b', deps: ['a'], interface: 'x', calc: 'y', impact: 'z' }] }).state,
    'pass');
});

test('SYS01 minutes 越界旧判 executed，新复核拒绝；合法 pass', () => {
  const bad = { isTradingDay: true, minutes: 9999 };
  oldExecuted('SYS01', bad);
  assert.equal(audit('SYS01', bad).state, 'rejected');
  assert.equal(audit('SYS01', { isTradingDay: true, minutes: 600 })
    .computed.phase, 'morning');
});

test('SYS02 垃圾同日旧判 executed 放行，新复核拒绝；合法 pass', () => {
  const bad = { dataDay: 'x', targetDay: 'x', isTradingDay: true };
  oldExecuted('SYS02', bad);
  assert.equal(audit('SYS02', bad).state, 'rejected');
  assert.equal(audit('SYS02', { dataDay: '2026-12-18',
    targetDay: '2026-12-18', isTradingDay: true }).state, 'pass');
});
