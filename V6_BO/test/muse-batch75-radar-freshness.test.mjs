import test from 'node:test';
import assert from 'node:assert/strict';
import {computeRadarOffline} from '../public/nova/muse-radar-offline.mjs';

const T0 = Date.parse('2026-12-18T09:30:00+08:00');
const barsTo = (endDate, n = 30, lastClose = 10.5, lastVol = 3000) =>
  Array.from({length: n}, (_, i) => {
    const d = new Date(Date.parse(`${endDate}T00:00:00Z`) - (n - 1 - i) * 86400000);
    const c = i === n - 1 ? lastClose : 10;
    return {code: '600000', date: d.toISOString().slice(0, 10),
      open: c, high: c + 0.1, low: c - 0.1, close: c,
      volume: i === n - 1 ? lastVol : 1000};
  });

test('batch75 无expectedDate未来日线invalid', () => {
  const r = computeRadarOffline({code: '600000',
    bars: barsTo('2026-12-21'), now: T0});
  assert.equal(r.status, 'invalid');
  assert.equal(r.events.length, 0);
});

test('batch75 当日未收盘日线不产未来时点日级事件', () => {
  const only = computeRadarOffline({code: '600000',
    bars: barsTo('2026-12-18'), now: T0});
  assert.equal(only.status, 'stale');
  assert.equal(only.timeliness.dailyComplete, false);
  assert.equal(only.events.length, 0);
  const after = computeRadarOffline({code: '600000',
    bars: barsTo('2026-12-18'),
    now: Date.parse('2026-12-18T15:01:00+08:00')});
  assert.equal(after.status, 'ok');
  assert.ok(after.events.length > 0);
  assert.ok(after.events.every(e => e.at <=
    Date.parse('2026-12-18T15:01:00+08:00')));
});

test('batch75 分钟末点年龄超10分钟stale且年龄如实', () => {
  const s = Array.from({length: 31}, (_, i) => ({
    code: '600000', price: i === 30 ? 10.15 : 10, at: T0 + i * 60000}));
  const fresh = computeRadarOffline({code: '600000', series: s,
    expectedDate: '2026-12-18', now: T0 + 31 * 60000});
  assert.equal(fresh.status, 'ok');
  assert.equal(fresh.timeliness.minuteAgeMs, 60000);
  const old = computeRadarOffline({code: '600000', series: s,
    expectedDate: '2026-12-18', now: T0 + 60 * 60000});
  assert.equal(old.status, 'stale');
  assert.equal(old.timeliness.minuteAged, true);
  assert.equal(old.timeliness.minuteAgeMs, 30 * 60000);
  assert.ok(old.events.length > 0); // 研究证据保留,不冒充当前
});
