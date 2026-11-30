'use strict';
// Keep the historical .2 acceptance artifact and runner byte-for-byte intact.
// This is a distinct .3 regression, not a rewrite of the historical receipt.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),crypto=require('node:crypto');
const engine=require('../src/core/push-rules');
const originalPath=require.resolve('../docs/push-rules/acceptance-examples.v1.json');
const suite=JSON.parse(fs.readFileSync(originalPath,'utf8'));
test('integrated .3 example replay is bound to the unchanged historical .2 artifact',()=>{
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(originalPath)).digest('hex'),'191bfeb3c2b7571ba234f79280109ab984cd3d54ea1279108c90f206e27f8fe1');
  assert.equal(suite.fixtureOnly,true);
  assert.equal(suite.schemaVersion,engine.SCHEMA_VERSION);
  assert.equal(suite.ruleSetVersion,'2026-11-30.2');
  assert.equal(engine.RULE_SET_VERSION,'2026-11-30.3');
  assert.equal(suite.examples.length,24);
  assert.equal(new Set(suite.examples.map(row=>row.id)).size,24);
});
for(const example of suite.examples){
  test('integrated .3 preserves original example '+example.id,()=>{
    assert.equal(engine.RULE_SET_VERSION,'2026-11-30.3');
    assert.equal(example.fixtureOnly,true);assert.equal(example.input.fixtureOnly,true);
    const input=structuredClone(example.input),records=structuredClone(example.evidenceRecords);
    assert.ok(records.every(row=>row.fixtureOnly===true));
    const map=new Map(records.map(row=>[row.id,row]));assert.equal(map.size,records.length);
    const options={...structuredClone(example.options),resolveEvidence:id=>map.get(id)};
    const before=JSON.stringify([input,records,options.timingPolicies]);
    const result=engine.evaluatePushRules(input,options);
    assert.equal(result.decision,example.expected.decision);
    assert.equal(result.priority,example.expected.priority);
    for(const code of example.expected.reasonCodes)assert.ok(result.reasons.some(row=>row.code===code));
    assert.equal(example.exampleOutput.ruleSetVersion,'2026-11-30.2');
    assert.deepEqual(result,{...example.exampleOutput,ruleSetVersion:'2026-11-30.3'});
    assert.equal(result.canExecute,false);assert.equal(result.deliveryVerified,false);
    assert.equal(result.requiresFinalRecheck,true);
    assert.ok(result.requiredActions.every(row=>row.status==='pending-integration'));
    assert.equal(JSON.stringify([input,records,options.timingPolicies]),before);
  });
}
