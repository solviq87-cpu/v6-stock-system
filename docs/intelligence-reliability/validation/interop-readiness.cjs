'use strict';
// Run from the assembled repository, with the same modules as its readiness URL.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {createRequire} = require('node:module');
const {test} = require('node:test');
const serverPath = path.resolve('V6_BO/server.js');
const load = createRequire(serverPath);
const source = fs.readFileSync(serverPath, 'utf8');
const start = source.indexOf('function systemReadinessFor(');
const end = source.indexOf('function sharedMarketRead(', start);
assert.ok(start >= 0 && end > start);

// Source receipts come from the native cadence implementation. Each invocation
// reads the current process state through the same server projection as the API.
test('readiness observes E1 source receipts against the final clock and an explicit cutoff', async () => {
  const before = Date.parse('2026-12-01T06:00:00Z');
  let now = before;
  const clock = () => now;
  const cadence = load('./src/core/market-source-cadence').createMarketSourceCadence(clock);
  const trace = load('./src/core/runtime-trace');
  const scheduled = trace.createScheduledTrace({clock, monotonic:clock});
  scheduled.expect([{id:'market', intervalMs:5000, maxRunMs:10000}]);
  await cadence('limit-up-clock', '20261201:session', 5000, () => {
    now += 5;
    return {privateValue:'never include supplier payload'};
  });
  const context = {
    Date:{now:clock}, APP_VER:'integration-test', privReady:() => false, isReplica:() => false,
    marketDisplaySession:() => ({}), S:{stocks:[]}, taskState:() => ({}),
    readMarketSource:cadence, _stocksSnapshotRuntime:null, _riskWorkbenchRuntime:null,
    decisionEvidenceRuntime:null, _decisionBackground:null, _decisionFeedbackRuntime:null,
    _approvedFactorCache:null, _scheduleTrace:scheduled,
    require(name) {
      if (name === './src/server/worker-admission-budget') return {stats() { now += 1; return null; }};
      if (name === './src/core/runtime-trace') return trace.createRuntimeTrace({clock});
      return load(name);
    },
  };
  const project = vm.runInNewContext(source.slice(start, end) + '\nsystemReadinessFor', context);
  const present = project();
  const row = report => report.sourceCadenceHealth.rows.find(entry => entry.key === 'limit-up-clock');
  assert.equal(present.asOf, before + 6);
  assert.equal(present.evidenceGapLedger.asOf, present.asOf);
  assert.equal(row(present).status, 'callback-fulfilled');
  assert.equal(row(present).finishedAt, before + 5);
  assert.equal(row(present).evidenceVerified, false);
  assert.equal(present.sourceCadenceHealth.sourceHealthCertified, false);
  const past = project(before);
  assert.equal(past.asOf, before);
  assert.equal(row(past).status, 'unverified');
  assert.equal(row(past).finishedAt, null);
  for (const result of [present, past]) {
    assert.equal(result.canTrade, false);
    assert.equal(result.canNotify, false);
    assert.equal(result.evidenceGapLedger.actualDispatch, false);
    assert.doesNotMatch(JSON.stringify(result), /never include supplier payload/);
  }
});
