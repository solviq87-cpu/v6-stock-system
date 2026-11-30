'use strict';
// Read-only local contract demonstration. No network, queues or account writes.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const engine = require('../../src/core/push-rules');
const suite = JSON.parse(fs.readFileSync(path.join(__dirname, 'acceptance-examples.v1.json'), 'utf8'));
assert.equal(suite.fixtureOnly, true);
assert.equal(suite.schemaVersion, engine.SCHEMA_VERSION);
assert.equal(suite.ruleSetVersion, engine.RULE_SET_VERSION);
assert.equal(new Set(suite.examples.map(row => row.id)).size, suite.examples.length);
const totals = { fixtureOnly: true, examples: suite.examples.length, passed: 0, failed: 0,
  decisions: { allow: 0, deny: 0, insufficient: 0, digest: 0 } };
for (const example of suite.examples) {
  try {
    assert.equal(example.fixtureOnly, true); assert.equal(example.input.fixtureOnly, true);
    const input = structuredClone(example.input), records = structuredClone(example.evidenceRecords);
    assert.ok(records.every(row => row.fixtureOnly === true));
    const map = new Map(records.map(row => [row.id, row])); assert.equal(map.size, records.length);
    const options = { ...structuredClone(example.options), resolveEvidence: id => map.get(id) };
    const before = JSON.stringify([input, records, options.timingPolicies]);
    const result = engine.evaluatePushRules(input, options);
    assert.equal(result.decision, example.expected.decision); assert.equal(result.priority, example.expected.priority);
    for (const code of example.expected.reasonCodes) assert.ok(result.reasons.some(row => row.code === code));
    assert.deepEqual(result, example.exampleOutput);
    assert.equal(result.canExecute, false); assert.equal(result.deliveryVerified, false);
    assert.equal(result.requiresFinalRecheck, true);
    assert.ok(result.requiredActions.every(row => row.status === 'pending-integration'));
    assert.equal(JSON.stringify([input, records, options.timingPolicies]), before);
    totals.passed++; totals.decisions[result.decision]++;
    process.stdout.write('PASS ' + example.id + ' ' + result.decision + ' ' + (result.priority || '-') + '\n');
  } catch {
    totals.failed++; process.stderr.write('FAIL ' + example.id + ': contract assertion failed\n');
  }
}
process.stdout.write(JSON.stringify(totals, null, 2) + '\n');
if (totals.failed) process.exitCode = 1;
