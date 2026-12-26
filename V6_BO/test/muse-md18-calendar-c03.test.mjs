import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIndexDays, buildIndependentCalendar,
  auditStockVsCalendar, assembleMd18Denominator,
  validateC03SevenPools, C03_POOLS }
  from '../public/nova/muse-md18-calendar-c03.mjs';

const D = ['2026-12-16', '2026-12-17', '2026-12-18'];
test('独立日历:双源一致ready,不一致/畸形未判定', () => {
  const cal = buildIndependentCalendar({ sseDays: D, szseDays: [...D] });
  assert.equal(cal.state, 'ready');
  assert.equal(cal.tradingDays.length, 3);
  const bad = buildIndependentCalendar(
    { sseDays: D, szseDays: D.slice(0, 2) });
  assert.equal(bad.state, 'undecided');
  assert.deepEqual(bad.onlySse, ['2026-12-18']);
  assert.equal(parseIndexDays([{ day: '2026-02-30' }]), null);
  assert.equal(parseIndexDays([{ day: D[1] }, { day: D[0] }]), null);
});

test('逐股审计:连续/缺口登记/非交易日混入', () => {
  const cal = buildIndependentCalendar({ sseDays: D, szseDays: D });
  assert.equal(auditStockVsCalendar(cal, D).state, 'continuous');
  const gap = auditStockVsCalendar(cal, [D[0], D[2]]);
  assert.equal(gap.state, 'gaps-registered');
  assert.deepEqual(gap.gaps, [D[1]]);
  const extra = auditStockVsCalendar(cal, [...D, '2026-12-19']);
  assert.equal(extra.state, 'extra-non-trading-bars');
});

test('分母组装:5582×交易日上限+覆盖率,不冒充补齐', () => {
  const cal = buildIndependentCalendar({ sseDays: D, szseDays: D });
  const r = assembleMd18Denominator({
    mergedRoster: { rosterComplete: true,
      coverage: { expectedTotal: 5582, unique: 5582,
        segmentCounts: { 'sh-main': 1700 } } },
    calendar: cal,
    audited: [{ state: 'continuous' }, { state: 'gaps-registered' }] });
  assert.equal(r.state, 'assembled');
  assert.equal(assembleMd18Denominator({
    mergedRoster: { total: 5582, rosterComplete: true },
    calendar: cal, audited: [] }).state, 'assembled');
  assert.equal(r.expectedBarSlotsUpperBound, 5582 * 3);
  assert.equal(r.auditedContinuous, 1);
  assert.equal(r.countsAsReal, false);
  assert.equal(assembleMd18Denominator({}).state, 'undecided');
});

test('C03七池契约:缺池missing/畸形invalid/齐备ready', () => {
  assert.equal(C03_POOLS.length, 7);
  const empty = validateC03SevenPools({});
  assert.equal(empty.missing, 7);
  assert.equal(empty.ready, 0);
  const ok = { items: [{ code: '600000' }], count: 1,
    marketFrozen: true, snapshotDay: '20261218' };
  const full = Object.fromEntries(C03_POOLS.map(p => [p.route, ok]));
  assert.equal(validateC03SevenPools(full).ready, 7);
  const bad = validateC03SevenPools({ '/api/wash-trend':
    { items: [], count: 5, marketFrozen: 'yes', snapshotDay: 'x' } });
  const wash = bad.pools.find(p => p.pool === 'wash');
  assert.equal(wash.state, 'invalid');
  assert.ok(wash.issues.includes('marketFrozen-not-boolean'));
  assert.ok(wash.issues.includes('count-items-mismatch-no-pagination'));
});

test('MD18/C03 判定真源门：拒绝/模拟回包不 ready', async () => {
  const { validateC03SevenPools, C03_POOLS } =
    await import('../public/nova/muse-md18-calendar-c03.mjs');
  const good = { items:[], count:0, marketFrozen:true,
    snapshotDay:'20261218' };
  const all = Object.fromEntries(C03_POOLS.map(p=>[p.route, good]));
  assert.equal(validateC03SevenPools(all).ready, 7);
  const bad = { ...all, [C03_POOLS[0].route]: { ...good, ok:false } };
  const r = validateC03SevenPools(bad);
  assert.equal(r.ready, 6);
  assert.ok(r.pools[0].issues.some(i=>i.includes('判定真源')));
});
