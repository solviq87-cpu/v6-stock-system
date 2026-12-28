import test from 'node:test';
import assert from 'node:assert/strict';
import {computeRadarOffline} from '../public/nova/muse-radar-offline.mjs';

const T0 = Date.parse('2026-12-18T09:30:00+08:00');
const series = (prices, vols) => prices.map((price, i) => ({
  code: '600000', price, at: T0 + i * 60000,
  ...(vols ? {vol: vols[i]} : {})}));
const bars = (n, lastClose = 10, lastVol = 1000) =>
  Array.from({length: n}, (_, i) => {
    const c = i === n - 1 ? lastClose : 10;
    return {code: '600000',
      date: new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10),
      open: c, high: c + 0.1, low: c - 0.1, close: c,
      volume: i === n - 1 ? lastVol : 1000};
  });

test('radar-offline: 分钟涨速/量能/近涨停为minute研究事件', () => {
  const s = series([...Array(30).fill(10), 10.15],
    Array.from({length: 31}, (_, i) => i < 26 ? i * 100 : 2500 + (i - 25) * 1000));
  const r = computeRadarOffline({code: '600000', series: s,
    expectedDate: '2026-12-18', now: T0 + 31 * 60000, limitUp: 10.2});
  assert.equal(r.status, 'ok');
  const types = r.events.map(e => e.type);
  assert.ok(types.includes('speed-up-3m'));
  assert.ok(types.includes('volume-burst-5m'));
  assert.ok(types.includes('near-limit-up'));
  assert.ok(r.events.every(e => e.tier === 'minute' &&
    e.severity === 'research' && e.kind === 'calculated'));
});

test('radar-offline: 日级突破/放量为daily,无事件不冒充正常', () => {
  const r = computeRadarOffline({code: '600000', bars: bars(30, 10.5, 3000)});
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.events.map(e => e.type).sort(),
    ['breakout-20d-high', 'daily-volume-surge']);
  assert.ok(r.events.every(e => e.tier === 'daily'));
  const quiet = computeRadarOffline({code: '600000', bars: bars(30)});
  assert.equal(quiet.status, 'ok');
  assert.equal(quiet.events.length, 0);
  assert.match(quiet.note, /not-realtime-signal/);
});

test('radar-offline: 串股/跨日/未来/模拟整组invalid,stale如实', () => {
  const s = series([10, 10.1, 10.2, 10.3]);
  assert.equal(computeRadarOffline({code: '600000',
    series: s.map((p, i) => i ? p : {...p, code: '000001'})}).status, 'invalid');
  assert.equal(computeRadarOffline({code: '600000',
    series: [...s, {code: '600000', price: 10.4, at: T0 + 86400000}]}).status,
    'invalid');
  assert.equal(computeRadarOffline({code: '600000', series: s,
    now: T0}).status, 'invalid');
  assert.equal(computeRadarOffline({code: '600000',
    series: s.map(p => ({...p, source: 'mock'}))}).status, 'invalid');
  assert.equal(computeRadarOffline({code: '600000', bars: bars(30),
    expectedDate: '2026-12-19'}).status, 'stale');
  assert.equal(computeRadarOffline({code: '600000'}).status, 'missing');
  assert.equal(computeRadarOffline({code: '600000', bars: bars(30, 10),
    limitUp: 9, limitDown: 11}).status, 'invalid');
  // 红方: 分钟/日线异日混拼、未来日线整组invalid
  assert.equal(computeRadarOffline({code: '600000', series: s,
    bars: bars(30)}).status, 'invalid');
  assert.equal(computeRadarOffline({code: '600000', bars: bars(30),
    expectedDate: '2026-11-01'}).status, 'invalid');
});
