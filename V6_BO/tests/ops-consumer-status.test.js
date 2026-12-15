'use strict';
// Batch40 #15: consumer status of two formerly test-only-looking modules,
// locked so neither half can silently change.
//  - operational-health-failures: WIRED into server.js _pushHealthTick.
//  - evidence-followup-executor: RESEARCH-ISOLATED (no production owner
//    can supply its trusted bindings yet); wiring it requires updating
//    the module's isolation block and this test together.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..');

function productionSources() {
  const files = [path.join(root, 'server.js')];
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(?:js|mjs|cjs)$/.test(entry.name)) files.push(full);
    }
  };
  walk(path.join(root, 'src'));
  for (const entry of fs.readdirSync(path.join(root, 'scripts'), { withFileTypes: true })) {
    if (entry.isFile() && /\.(?:js|mjs|cjs)$/.test(entry.name) && !/\.test\./.test(entry.name)) {
      files.push(path.join(root, 'scripts', entry.name));
    }
  }
  return files;
}

test('operational-health-failures has a real production consumer in the health tick', () => {
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  assert.match(server, /require\('\.\/src\/core\/operational-health-failures'\)\.operationalHealthFailures/);
  // All four fault families reach distinct alert keys; none is decorative.
  for (const call of ['health({tasks:_taskState', 'health({lastPush:_pushLast',
    'health({fundsSupplement:', 'health({news:']) {
    assert.ok(server.includes(call), 'health tick must keep calling: ' + call);
  }
  for (const key of ["_healthAlert('delivery'", "_healthAlert('operational'",
    "_healthAlert('funds'", "_healthAlert('news-source'"]) {
    assert.ok(server.includes(key), 'health tick must keep alerting: ' + key);
  }
  const mod = fs.readFileSync(path.join(root, 'src/core/operational-health-failures.js'), 'utf8');
  assert.match(mod, /Consumer status \(batch40 #15, verified\): WIRED/);
});

test('evidence-followup-executor is explicitly research-isolated, not a silent orphan', () => {
  const { EVIDENCE_FOLLOWUP_ISOLATION } = require('../src/core/evidence-followup-executor');
  assert.equal(EVIDENCE_FOLLOWUP_ISOLATION.status, 'research-isolated');
  assert.equal(EVIDENCE_FOLLOWUP_ISOLATION.productionConsumer, null);
  assert.equal(EVIDENCE_FOLLOWUP_ISOLATION.researchOnly, true);
  for (const flag of ['canTrade', 'canNotify', 'canTrain', 'accountMutated',
    'productionWeightsChanged', 'independentlyVerified']) {
    assert.equal(EVIDENCE_FOLLOWUP_ISOLATION[flag], false, flag);
  }
  assert.ok(EVIDENCE_FOLLOWUP_ISOLATION.activationRequirements.length >= 4);
  assert.ok(Object.isFrozen(EVIDENCE_FOLLOWUP_ISOLATION));
  const mod = fs.readFileSync(path.join(root, 'src/core/evidence-followup-executor.js'), 'utf8');
  assert.match(mod, /Consumer status \(batch40 #15, verified\): RESEARCH-ISOLATED/);
});

test('no production source references the isolated evidence executor', () => {
  const offenders = productionSources()
    .filter(file => !file.endsWith(path.join('src/core/evidence-followup-executor.js')))
    .filter(file => /evidence-followup-executor|runEvidenceFollowup/.test(fs.readFileSync(file, 'utf8')))
    .map(file => path.relative(root, file));
  assert.deepEqual(offenders, [],
    'wiring the executor requires a named owner plus updating its isolation block and this test');
});
