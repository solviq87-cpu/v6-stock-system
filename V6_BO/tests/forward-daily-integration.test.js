'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {captureDailyCohort} = require('../src/core/forward-daily-intake');
const {publishRollup} = require('../src/core/forward-daily-rollup');
const {runOnce, readSnapshot} = require('../src/core/forward-tracking-store');
const {freezeCohort} = require('../src/core/forward-signal-observer');

const dates = ['2026-11-16','2026-11-17','2026-11-18','2026-11-19','2026-11-20',
  '2026-11-23','2026-11-24','2026-11-25','2026-11-26','2026-11-27'];
const at = day => Date.parse(day + 'T16:30:00+08:00');
const feed = {source: 'imported', provider: 'synthetic-operator-import', datasetId: 'isolated-daily-review', priceBasis: 'unadjusted'};
function market(index = 9) {
  return {schemaVersion: 1, feed: {...feed}, asOf: dates[index], observedAt: at(dates[index]), calendar: dates,
    stocks: [{symbol: '600000', corporateActions: [], bars: dates.slice(0, index + 1).map((date, i) =>
      ({date, close: 10 + i, volume: 1000, suspended: false}))}]};
}
function input(index = 0) {
  const now = at(dates[index]);
  return {now, market: market(index), scan: {asOf: now - 1000, feed: {...feed}, simulated: 0, items: [{
    symbol: '600000', patternDate: dates[index],
    quality: {usable: true, fresh: true, simulated: false, source: 'imported', timestamp: now - 2000},
    patterns: {matched: [{id: 'bounded-range', side: 'bullish', status: 'matched'}]},
    rationale: {selection: {watchEligible: true, rules: [{id: 'pattern:bounded-range', type: 'research-pattern', status: 'matched'}]}}
  }]}};
}
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-daily-integration-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const full = market(), snapshots = [];
  for (let i = 0; i < 2; i++) {
    const cohort = captureDailyCohort(input(i)).cohort;
    // 原归档按目录隔离历史revision；不同批次与汇总各用独立目录，不能让revision1相互争用。
    const file = path.join(root, 'day-' + i, 'report.json');
    runOnce({cohort, market: full, stateFile: file, now: full.observedAt});
    snapshots.push(file);
  }
  fs.mkdirSync(path.join(root, 'rollup'));
  return {root, snapshots, stateFile: path.join(root, 'rollup', 'report.json')};
}

test('received daily intake freezes a distinct research cohort without attributing it to the four original strategies', () => {
  const original = input(), before = JSON.stringify(original), result = captureDailyCohort(original);
  assert.equal(result.signals, 1);
  assert.equal(result.cohort.signals[0].system, 'research');
  assert.equal(result.cohort.signals[0].signalDate, dates[0]);
  assert.equal(result.cohort.canTrade, false);
  assert.equal(result.cohort.prospectiveCertified, false);
  assert.equal(JSON.stringify(original), before);
  const manual = freezeCohort({schemaVersion: 1, feed, signals: [{...result.cohort.signals[0], system: 'manual'}]}, {now: original.now});
  assert.equal(manual.signals[0].system, 'manual');
});

test('received daily intake refuses historical replay, duplicate identity and missing original quality', () => {
  const replay = input(); replay.now += 86400000;
  assert.throws(() => captureDailyCohort(replay), /历史补跑/);
  const duplicate = input(); duplicate.scan.items.push(structuredClone(duplicate.scan.items[0]));
  assert.throws(() => captureDailyCohort(duplicate), /重复股票/);
  for (const field of ['timestamp','source','usable']) {
    const unknown = input(); delete unknown.scan.items[0].quality[field];
    assert.equal(captureDailyCohort(unknown).cohort, null);
  }
  const otherFeed = input(); otherFeed.market.feed.source = 'fixture';
  assert.throws(() => captureDailyCohort(otherFeed), /可核验/);
});

test('received rollup uses the current validated writer and keeps correlated, immature and gross-price results explicit', t => {
  const h = fixture(t), sourceBytes = h.snapshots.map(file => fs.readFileSync(file));
  const result = publishRollup(h);
  assert.equal(result.changed, true); assert.equal(result.signals, 2);
  assert.equal(result.canTrade, false); assert.equal(result.canNotify, false);
  const snapshot = readSnapshot(h.stateFile);
  assert.equal(snapshot.audit.schemaVersion, 2);
  assert.equal(snapshot.audit.groups[0].distinctSymbols, 1, 'two correlated dates do not become two independent securities');
  assert.equal(snapshot.audit.groups[0].windows[0].status, 'insufficient-matured-sample');
  assert.equal(snapshot.report.returnBasis, 'signal-day-close-to-future-session-close-unadjusted-gross');
  for (const row of snapshot.report.records) {
    assert.equal(row.windows[2].status, 'calendar-incomplete');
    assert.equal(row.windows[2].priceReturnPct, null);
  }
  assert.equal(publishRollup(h).changed, false);
  assert.equal(readSnapshot(h.stateFile).revision, 1);
  h.snapshots.forEach((file, i) => assert.deepEqual(fs.readFileSync(file), sourceBytes[i]));
  assert.equal(fs.statSync(h.stateFile).mode & 0o777, 0o600);
});

test('received rollup rejects corrupt source, repeated cohort, private-path escape and a competing original writer', t => {
  const h = fixture(t);
  assert.throws(() => publishRollup({...h, snapshots: [h.snapshots[0], h.snapshots[0]]}), /重复信号/);
  assert.throws(() => publishRollup({...h, stateFile: path.join(h.root, 'public', 'rollup.json')}), /公开目录/);
  fs.writeFileSync(h.stateFile + '.lock', 'synthetic-current-writer', {mode: 0o600});
  assert.throws(() => publishRollup(h), /禁止并发/);
  assert.equal(fs.existsSync(h.stateFile), false);
  fs.unlinkSync(h.stateFile + '.lock');
  const corrupted = JSON.parse(fs.readFileSync(h.snapshots[1]));
  corrupted.report.records[0].baselineClose = 999;
  fs.writeFileSync(h.snapshots[1], JSON.stringify(corrupted));
  assert.throws(() => publishRollup(h), /完整性/);
  assert.equal(fs.existsSync(h.stateFile), false);
});


// A bounded UI projection must not act as a deletion or identity-rewrite permission.
function capFixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-rollup-cap-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const full = market();
  full.stocks.push({...structuredClone(full.stocks[0]), symbol: '600001'});
  const stateFile = path.join(root, 'rollup', 'report.json');
  let sequence = 0;
  const archive = signals => {
    const cohort = freezeCohort({schemaVersion: 1, feed, signals}, {now: Math.max(...signals.map(s => s.signalAt))});
    const file = path.join(root, 'source-' + ++sequence, 'report.json');
    runOnce({cohort, market: full, stateFile: file, now: full.observedAt});
    return file;
  };
  return {stateFile, archive, publish: snapshots => publishRollup({stateFile, snapshots})};
}
function capSignal(signalId, index = 0, patch = {}) {
  return {signalId, symbol: '600000', system: 'research', cohort: 'bounded-review',
    provenance: 'synthetic-only', signalDate: dates[index], signalAt: at(dates[index]),
    baselineClose: 10 + index, ...patch};
}
function capSignals(index = 3) {
  return Array.from({length: 500}, (_, i) => capSignal('recent-' + String(i).padStart(4, '0'), index));
}
test('full display cannot conceal loss of a more recent frozen signal or an ambiguous same-day omission', t => {
  const h = capFixture(t), recent = capSignals();
  h.publish([h.archive(recent)]);
  const original = fs.readFileSync(h.stateFile);
  const incomplete = h.archive(recent.slice(1));
  for (const replacement of [capSignal('older-replacement', 0), capSignal('zz-same-day', 3)]) {
    const other = h.archive([replacement]);
    assert.throws(() => h.publish([incomplete, other]), /展示上限内历史冻结信号丢失/);
    assert.deepEqual(fs.readFileSync(h.stateFile), original);
  }
});
test('rollup rejects replacement of original security, strategy or signal time under the same signal ID', t => {
  const h = capFixture(t), originalSignal = capSignal('original', 0);
  h.publish([h.archive([originalSignal])]);
  const original = fs.readFileSync(h.stateFile);
  for (const patch of [{symbol:'600001'}, {system:'python'}, {signalAt: originalSignal.signalAt + 1000}]) {
    const replacement = h.archive([{...originalSignal, ...patch}]);
    assert.throws(() => h.publish([replacement]), /历史信号基准或规则被替换/);
    assert.deepEqual(fs.readFileSync(h.stateFile), original);
  }
});
test('rollup checks an old signal even when it is outside the 500 displayed records', t => {
  const h = capFixture(t), originalSignal = capSignal('original', 0);
  h.publish([h.archive([originalSignal])]);
  const original = fs.readFileSync(h.stateFile);
  const newer = h.archive(capSignals());
  const replacement = h.archive([{...originalSignal, system:'python'}]);
  assert.throws(() => h.publish([newer, replacement]), /历史信号基准或规则被替换/);
  assert.deepEqual(fs.readFileSync(h.stateFile), original);
  const unchanged = h.archive([originalSignal]);
  assert.equal(h.publish([newer, unchanged]).totalArchivedSignals, 501);
  const result = readSnapshot(h.stateFile);
  assert.equal(result.report.records.length, 500);
  assert.ok(result.report.records.every(r => r.signalId !== originalSignal.signalId));
  assert.equal(h.publish([unchanged, newer]).changed, false);
});
test('strictly older cohort may rotate outside a full display without rewriting archived evidence', t => {
  const h = capFixture(t), source = h.archive([capSignal('older', 0)]);
  h.publish([source]);
  const old = readSnapshot(h.stateFile), sourceBytes = fs.readFileSync(source);
  const result = h.publish([h.archive(capSignals())]);
  assert.equal(result.changed, true);
  assert.equal(result.signals, 500);
  assert.equal(result.canTrade, false);
  assert.equal(readSnapshot(h.stateFile).revision, old.revision + 1);
  assert.deepEqual(fs.readFileSync(source), sourceBytes);
  const archived = path.join(path.dirname(h.stateFile), 'forward-tracking-history',
    String(old.revision).padStart(8, '0') + '-' + old.report.asOf + '.json');
  assert.equal(readSnapshot(archived).integrity, old.integrity);
});
