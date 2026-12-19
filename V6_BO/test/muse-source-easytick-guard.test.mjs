import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guardEasyTickQuota, normalizeEasyTickQuote } from '../public/nova/muse-source-easytick-guard.mjs';
const NOW = Date.parse('2026-12-19T15:30:00+08:00');
test('整篮子10次/24h内可用且报剩余', () => {
  const r = guardEasyTickQuota([NOW - 3600e3, NOW - 7200e3], 'basket', { now: NOW });
  assert.equal(r.status, 'ok'); assert.equal(r.remaining, 8);
});
test('整篮子满10次额度耗尽并给重试等待', () => {
  const calls = Array.from({ length: 10 }, (_, i) => NOW - (i + 1) * 3600e3);
  const r = guardEasyTickQuota(calls, 'basket', { now: NOW });
  assert.equal(r.status, 'quota-exhausted'); assert.equal(r.usable, false);
  assert.ok(r.retryAfterMs > 0);
});
test('超24h旧调用不占额度(滚动窗口)', () => {
  const calls = Array.from({ length: 10 }, () => NOW - 25 * 3600e3);
  assert.equal(guardEasyTickQuota(calls, 'basket', { now: NOW }).status, 'ok');
});
test('新鲜快照行归一且标上游未公开', () => {
  const r = normalizeEasyTickQuote(
    { symbol: '600519.SH', last: 1400, volume: 100, amount: 140000, quoteTs: NOW - 60e3 },
    { now: NOW });
  assert.equal(r.status, 'ok'); assert.equal(r.upstream, 'undisclosed-not-independent');
});
test('主力字段出现即拒绝(本源无资金流)', () => {
  const r = normalizeEasyTickQuote(
    { symbol: '600519.SH', last: 1400, mainForceNet: 1e8, quoteTs: NOW }, { now: NOW });
  assert.equal(r.status, 'invalid');
});
test('过期/无时刻/价格缺失一律未判定不填零', () => {
  assert.equal(normalizeEasyTickQuote({ symbol: '600519.SH', last: 1, quoteTs: NOW - 3600e3 }, { now: NOW }).status, 'undetermined');
  assert.equal(normalizeEasyTickQuote({ symbol: '600519.SH', last: 1 }, { now: NOW }).status, 'undetermined');
  assert.equal(normalizeEasyTickQuote({ symbol: '600519.SH', quoteTs: NOW }, { now: NOW }).status, 'undetermined');
});
