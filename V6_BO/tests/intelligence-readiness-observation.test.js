'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { createScheduledTrace, createRuntimeTrace } = require('../src/core/runtime-trace');

// Exercise the same function called by the protected readiness route and both dashboards.
// The isolated dependencies expose process-local observations and never start the server.
const serverPath = require.resolve('../server.js');
const serverSource = fs.readFileSync(serverPath, 'utf8');
const start = serverSource.indexOf('function systemReadinessFor(');
const end = serverSource.indexOf('function sharedMarketRead(', start);
assert.ok(start !== -1 && end > start);
const requireFromServer = createRequire(serverPath);

function fixture({ rollBack = false } = {}) {
  let now = 1780000000000;
  const clock = () => now;
  const trace = createRuntimeTrace({ clock });
  const schedule = createScheduledTrace({ clock, monotonic: clock });
  schedule.expect([{ id: 'market', intervalMs: 5000, maxRunMs: 10000 }]);
  schedule.wrap('market', () => 1, 5000)();
  const context = {
    Date: { now: clock }, APP_VER: 'test', privReady: () => false, isReplica: () => false,
    marketDisplaySession: () => ({ trading: false }), S: { stocks: [] }, taskState: () => ({}),
    _stocksSnapshotRuntime: null, _riskWorkbenchRuntime: null, _decisionBackground: null,
    _decisionFeedbackRuntime: null, _approvedFactorCache: null,
    decisionEvidenceRuntime: { status() { throw new Error('private-account-fixture'); } },
    _scheduleTrace: { report() { const receipt = schedule.report(); if (rollBack) now--; return receipt; } },
    require(name) {
      if (name === './src/server/worker-admission-budget') return { stats() { now += 5; return null; } };
      if (name === './src/core/runtime-trace') return trace;
      return requireFromServer(name);
    }
  };
  const read = vm.runInNewContext(serverSource.slice(start, end) + '\nsystemReadinessFor', context);
  return { now, read };
}

test('protected readiness projection accepts a real callback observed during receipt collection', () => {
  const f = fixture();
  const output = f.read();
  assert.equal(output.scheduleTrace.status, 'callbacks-observed');
  assert.equal(output.scheduleTrace.tasks[0].lastReturnedAt, f.now);
  assert.equal(output.scheduleTrace.observedAt, f.now + 5);
  assert.equal(output.asOf, f.now + 5);
  assert.equal(output.canTrade, false);
  assert.equal(output.canNotify, false);
  assert.equal(output.scheduleTrace.businessSuccessCertified, false);
  assert.doesNotMatch(JSON.stringify(output), /private-account-fixture/);
});

test('an explicit historical asOf cannot admit receipts first collected later', () => {
  const f = fixture();
  const output = f.read(f.now);
  assert.equal(output.asOf, f.now);
  assert.equal(output.scheduleTrace.status, 'invalid-evidence');
  assert.deepEqual(output.scheduleTrace.tasks, []);
});

test('clock rollback after collection still rejects the future callback report', () => {
  const output = fixture({ rollBack: true }).read();
  assert.equal(output.scheduleTrace.status, 'invalid-evidence');
  assert.deepEqual(output.scheduleTrace.tasks, []);
});
