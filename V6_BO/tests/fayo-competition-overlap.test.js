'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const ledger = require('../src/core/wb129-learning-ledger.cjs');
const root = path.resolve(__dirname, '../..');
const { c22, dates, lastRealDay, c22Evidence } = ledger.loadContext(root);
const replay = (signals, through = lastRealDay) =>
  ledger.competitionThrough({ c22Evidence, c22: { ...c22, signals }, dates }, through);

test('C22 原档五日标签有重复证券日和重叠持有期，不能报告组合收益/回撤', () => {
  const out = replay(c22.signals);
  assert.equal(out.netReturnPct, null);
  assert.equal(out.maxDrawdownPct, null);
  assert.equal(out.observations, null);
  assert.equal(out.portfolioStatus, 'not-evaluable');
  assert.equal(out.rankingAllowed, false);
  assert.equal(out.samples, 608);
  assert.deepEqual(out.overlap, { securityDays: 364, multiStrategySecurityDays: 185, extraStrategyRows: 244,
    targetDays: 54, overlappingAdjacentWindows: 53 });
  for (const group of out.ranking) {
    const source = c22.summary[group.strategy].horizons[5];
    assert.equal(group.samples, source.evaluated);
    assert.equal(group.meanNetReturnPct, source.meanNetPct);
  }
  const pair = c22.signals.filter(s => s.code === '600000' && s.signalDay === '2026-10-12');
  assert.deepEqual(pair.map(x => x.strategy).sort(), ['强势趋势', '老鸭头'].sort());
  assert.equal(pair[0].netReturnPctByHorizon[5], pair[1].netReturnPctByHorizon[5]);
  const combined = replay(pair);
  assert.equal(combined.samples, 2);
  assert.equal(combined.overlap.securityDays, 1);
  assert.equal(combined.overlap.multiStrategySecurityDays, 1);
  assert.equal(combined.overlap.overlappingAdjacentWindows, 0);
  assert.equal(combined.netReturnPct, null);
});

test('C22 空窗、未到期、单个非重叠窗口、重复投递及冲突行均不能产生虚构净值', () => {
  const s = c22.signals[0], i = dates.indexOf(s.entryDay);
  const early = replay([s], dates[i + 3]), mature = replay([s], dates[i + 4]);
  assert.deepEqual(early, replay([], dates[i + 3]));
  assert.equal(early.overlap.securityDays, 0);
  assert.equal(early.rankingAllowed, false);
  assert.equal(early.portfolioStatus, 'not-evaluable');
  assert.equal(mature.samples, 1);
  assert.equal(mature.overlap.overlappingAdjacentWindows, 0);
  assert.equal(mature.netReturnPct, null);
  assert.equal(mature.maxDrawdownPct, null);
  assert.equal(mature.ranking[0].meanNetReturnPct, s.netReturnPctByHorizon[5]);
  const repeated = replay([s, { ...s }]);
  assert.equal(repeated.samples, 1);
  assert.equal(repeated.excludedDuplicateRows, 1);
  const conflict = { ...s, entryOpen: s.entryOpen + 0.01 };
  const bad = replay([s, conflict]);
  assert.equal(bad.excludedConflictRows, 2);
  assert.equal(bad.samples, 0);
  assert.deepEqual(replay([conflict, s]), bad);
  assert.deepEqual(replay([s, conflict], dates[i + 3]), early);
});

test('C22 区分到期日和事后样本来源，连续信号不算独立事件', () => {
  const out = replay(c22.signals);
  assert.equal(out.archiveFetchedAt, '2026-12-19T17:44:56.159Z');
  assert.equal(out.rosterAsOfDay, '2026-12-20');
  assert.ok(out.lastEvidenceDay < out.rosterAsOfDay);
  assert.equal(out.sourceLabel, 'sina public daily, license-unverified');
  assert.equal(out.historicalReplayOnly, true);
  assert.equal(out.countsAsReal, false);
  assert.equal(out.survivorshipBias, c22.universe.survivorshipBias);
  assert.deepEqual(out.signalKinds, {eventRows:163, continuationRows:445, unknownRows:0});
  const first = c22.signals[0];
  assert.equal(replay([first, first]).signalKinds.eventRows, first.isEvent ? 1 : 0);
  const conflicting = replay([first, {...first, isEvent:!first.isEvent}]);
  assert.equal(conflicting.samples, 0);
  assert.equal(conflicting.excludedConflictRows, 2);
  for (const changed of [{strategy:'missing'}, {entryDay:first.signalDay}, {code:'000000'}]) {
    assert.equal(replay([{...first, ...changed}]).samples, 0);
  }
  const missing = ledger.competitionThrough({
    dates, c22Evidence, c22: {...c22, fetchedAt:null, sourceLabel:null, universe:null, countsAsReal:true}
  }, lastRealDay);
  assert.equal(missing.archiveFetchedAt, null);
  assert.equal(missing.sourceLabel, null);
  assert.equal(missing.rosterAsOfDay, null);
  assert.equal(missing.countsAsReal, false);
  assert.equal(missing.rankingAllowed, false);
});

test('C22 归档窗口、证券与费用须同源，单独更换已在名册的代码仍须拒绝', () => {
  const first = c22.signals[0];
  assert.equal(replay([first, null, {...first, strategy:[first.strategy]}]).samples, 1);
  for (const s of [{...first, code:'601318'}, {...first, entryOpen:first.entryOpen+0.01},
    {...first, netReturnPctByHorizon:{5:99}}]) {
    assert.equal(replay([s]).samples, 0);
  }
  const read = (patch, binding=c22Evidence) => ledger.competitionThrough({
    dates, c22Evidence:binding, c22:{...c22, signals:[first], ...patch}
  }, lastRealDay);
  assert.equal(read({perCode:[null,...c22.perCode]}).samples, 1);
  assert.equal(read({perCode:[{...c22.perCode[0], windowEnd:'not-a-date'}]}).samples, 0);
  for (const out of [read({fees:{...c22.fees,buyPct:9}}),read({partial:true}),read({},null)]) {
    assert.equal(out.samples, 0);
    assert.equal(out.archiveVerified, false);
    assert.equal(out.fees, null);
    assert.match(out.reason, /归档/);
  }
});

test('C22 五日到期必须绑定该归档使用的 60 个开市日', () => {
  const official = require('../config/research-calendar-2026.json').sessions
    .filter(x => x.open && x.date >= '2026-09-18' && x.date <= '2026-12-18').map(x => x.date);
  assert.equal(official.length, 60);
  assert.deepEqual(dates.filter(d => d >= official[0] && d <= official.at(-1)), official);
  const asOf = (calendar, day) => ledger.competitionThrough({
    c22Evidence, dates: calendar, c22: {...c22, signals:[c22.signals[0]]}
  }, day);
  assert.equal(asOf(dates, '2026-10-13').samples, 0);
  assert.equal(asOf(dates, '2026-10-14').samples, 1);
  for (const axis of [dates.concat('2026-10-10').sort(), dates.filter(d => d !== '2026-10-09')]) {
    const result = asOf(axis, '2026-10-15');
    assert.equal(result.archiveVerified, false);
    assert.equal(result.samples, 0);
    assert.equal(result.lastEvidenceDay, null);
  }
});
