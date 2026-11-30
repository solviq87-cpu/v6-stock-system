'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  SCHEMA_VERSION, RULE_SET_VERSION, evaluatePushRules, getRuleCatalog
} = require('../src/core/push-rules');
const { fixture } = require('./helpers/push-rule-fixture');

// All inputs and authoritative records below are isolated synthetic fixtures.
// Each case calls the real decision module; no publisher or live resolver runs.
const catalog = getRuleCatalog();
const moduleCounts = {
  A01: 7, A02: 7, A03: 6, A04: 9, A05: 10, A06: 6, A07: 8, A08: 10,
  B01: 7, B02: 9, B03: 10, B04: 10, B05: 7,
  C01: 10, C02: 8, C03: 10, C04: 8, D: 11, E: 4
};
const opportunityIds = Array.from({ length: 9 }, (_, i) => 'A04.' + String(i + 1).padStart(2, '0'));
const expectedFields = [
  'id', 'category', 'moduleId', 'title', 'trigger', 'factKey', 'dataRequirements',
  'freshnessProfile', 'relevance', 'privacy', 'allowReason', 'denyReason',
  'insufficientReason', 'digestReason', 'round'
].sort();
const evaluate = state => evaluatePushRules(state.input, state.options);
const reason = (result, ruleId, code) => result.reasons.find(row => row.ruleId === ruleId && row.code === code);

test('scope catalog has all 157 unique rules, 19 modules and the 79/78 round split', () => {
  const expectedIds = Object.entries(moduleCounts).flatMap(([moduleId, count]) =>
    Array.from({ length: count }, (_, i) => moduleId + (moduleId.length === 1 ? '' : '.') + String(i + 1).padStart(2, '0')));
  assert.equal(catalog.length, 157);
  assert.equal(new Set(catalog.map(row => row.id)).size, 157);
  assert.equal(new Set(catalog.map(row => row.moduleId)).size, 19);
  assert.deepEqual(catalog.map(row => row.id).sort(), expectedIds.sort());
  assert.equal(catalog.filter(row => ['A', 'B', 'C'].includes(row.category)).length, 142);
  assert.equal(catalog.filter(row => row.round === 1).length, 79);
  assert.equal(catalog.filter(row => row.round === 2).length, 78);
  const secondRoundModules = new Set(['A01', 'A02', 'A03', 'A04', 'A06', 'B01', 'B02', 'B03', 'B04', 'B05']);
  for (const [moduleId, count] of Object.entries(moduleCounts)) {
    const rows = catalog.filter(row => row.moduleId === moduleId);
    assert.equal(rows.length, count, moduleId);
    for (const row of rows) {
      assert.deepEqual(Object.keys(row).sort(), expectedFields, row.id);
      assert.equal(row.category, moduleId === 'D' ? 'workflow' : moduleId === 'E' ? 'priority' : moduleId[0], row.id);
      assert.equal(row.factKey, row.id, row.id);
      assert.equal(row.round, secondRoundModules.has(moduleId) ? 2 : 1, row.id);
      assert.equal(row.privacy, 'private', row.id);
      for (const field of expectedFields.filter(key => !['round', 'dataRequirements'].includes(key))) {
        assert.ok(typeof row[field] === 'string' && row[field].trim(), row.id + ':' + field);
      }
      assert.ok(Array.isArray(row.dataRequirements) && row.dataRequirements.length > 0, row.id);
      assert.ok(row.dataRequirements.every(value => typeof value === 'string' && value.trim()), row.id);
    }
  }
});

test('getRuleCatalog returns a deep clone that cannot mutate the real catalog', () => {
  const original = getRuleCatalog();
  const changed = getRuleCatalog();
  assert.notStrictEqual(changed, original);
  for (let i = 0; i < changed.length; i++) {
    assert.notStrictEqual(changed[i], original[i]);
    assert.notStrictEqual(changed[i].dataRequirements, original[i].dataRequirements);
    changed[i].title = 'changed synthetic title';
    changed[i].denyReason = 'changed synthetic reason';
    changed[i].dataRequirements[0] = 'changed nested requirement';
    changed[i].dataRequirements.push('synthetic extra requirement');
  }
  changed[0].id = 'mutated-id';
  changed.pop();
  assert.deepEqual(getRuleCatalog(), original);
  assert.equal(evaluate(fixture('A05.01')).decision, 'allow');
});

test('all catalog packages and all four decision results use schema 1 and rules 2026-11-30.2', () => {
  assert.equal(SCHEMA_VERSION, 1);
  assert.equal(RULE_SET_VERSION, '2026-11-30.2');
  for (const file of ['mandatory.v1.json', 'conditional-prohibited.v1.json', 'workflow-priority.v1.json']) {
    const data = require('../config/push-rules/' + file);
    assert.equal(data.schemaVersion, SCHEMA_VERSION, file);
    assert.equal(data.ruleSetVersion, RULE_SET_VERSION, file);
  }
  const allowed = fixture('A05.01');
  const missing = fixture('A05.01');
  delete missing.records[missing.input.factEvidence['A05.01'][0]];
  missing.seal();
  const rejected = fixture('A05.01');
  rejected.addFact('A05.01', { assertions: { 'A05.01': false } });
  rejected.seal();
  const digest = fixture('B03.01');
  digest.input.context.deliveryMode = 'direct';
  digest.seal();
  for (const [state, decision] of [[allowed, 'allow'], [missing, 'insufficient'], [rejected, 'deny'], [digest, 'digest']]) {
    const result = evaluate(state);
    assert.equal(result.decision, decision);
    assert.equal(result.schemaVersion, SCHEMA_VERSION);
    assert.equal(result.ruleSetVersion, RULE_SET_VERSION);
  }
});

for (const rule of catalog.filter(row => ['A', 'B'].includes(row.category))) {
  test(rule.id + ' consumes its own verified trigger, missing evidence and explicit false: ' + rule.title, () => {
    const valid = fixture(rule.id);
    const allowed = evaluate(valid);
    assert.equal(allowed.decision, 'allow', JSON.stringify(allowed.reasons));
    assert.equal(allowed.scopeCategory, rule.category);
    const expectedMatches = rule.moduleId === 'A04' ? opportunityIds : [rule.id];
    assert.deepEqual([...allowed.matchedRules].sort(), [...expectedMatches].sort());
    const allowedReason = reason(allowed, rule.id, 'RULE_ALLOWED');
    assert.ok(allowedReason, rule.id + ' must name its own allowed rule');
    assert.equal(allowedReason.message, rule.allowReason);
    assert.deepEqual(allowedReason.evidenceIds, valid.input.factEvidence[rule.id]);

    // Every A04 condition is checked through one requested entry. Deleting an
    // unrequested A04.02..09 condition must still block the joint opportunity.
    const requestedId = rule.moduleId === 'A04' ? 'A04.01' : rule.id;
    const missing = fixture(requestedId);
    delete missing.records[missing.input.factEvidence[rule.id][0]];
    missing.seal();
    const insufficient = evaluate(missing);
    assert.equal(insufficient.decision, 'insufficient', JSON.stringify(insufficient.reasons));
    assert.ok(rule.moduleId === 'A04'
      ? reason(insufficient, 'A04', 'OPPORTUNITY_CONDITIONS_INCOMPLETE')
      : reason(insufficient, 'D02', 'TRIGGER_EVIDENCE_REQUIRED'));

    const failed = fixture(requestedId);
    failed.addFact(rule.id, { assertions: { [rule.id]: false } });
    failed.seal();
    const denied = evaluate(failed);
    assert.equal(denied.decision, 'deny', JSON.stringify(denied.reasons));
    assert.ok(rule.moduleId === 'A04'
      ? reason(denied, 'A04', 'OPPORTUNITY_CONDITION_FAILED')
      : reason(denied, 'D06', 'NO_RULE_TRIGGER'));
  });
}

for (const rule of catalog.filter(row => row.category === 'C')) {
  test(rule.id + ' globally denies a true prohibition, permits false and blocks unknown evidence: ' + rule.title, () => {
    const prohibited = fixture('A05.01');
    prohibited.addFact(rule.id, { assertions: { [rule.id]: true } });
    prohibited.seal();
    assert.ok(!prohibited.input.message.ruleIds.includes(rule.id));
    const denied = evaluate(prohibited);
    assert.equal(denied.decision, 'deny', JSON.stringify(denied.reasons));
    assert.equal(denied.scopeCategory, 'C');
    assert.deepEqual(denied.matchedRules, [rule.id]);
    const prohibitedReason = reason(denied, rule.id, 'PROHIBITED_RULE_MATCH');
    assert.ok(prohibitedReason, rule.id + ' must identify the exact global prohibition');
    assert.equal(prohibitedReason.message, rule.denyReason);

    const cleared = fixture('A05.01');
    cleared.addFact(rule.id, { assertions: { [rule.id]: false } });
    cleared.seal();
    const allowed = evaluate(cleared);
    assert.equal(allowed.decision, 'allow', JSON.stringify(allowed.reasons));
    assert.equal(allowed.scopeCategory, 'A');
    assert.deepEqual(allowed.matchedRules, ['A05.01']);
    assert.ok(!reason(allowed, rule.id, 'PROHIBITED_RULE_MATCH'));

    const unknown = fixture('A05.01');
    unknown.input.factEvidence[rule.id] = ['unavailable-original-fact-' + rule.id];
    unknown.seal();
    const insufficient = evaluate(unknown);
    assert.equal(insufficient.decision, 'insufficient', JSON.stringify(insufficient.reasons));
    assert.ok(reason(insufficient, rule.id, 'PROHIBITION_EVIDENCE_UNRESOLVED'));
  });
}
