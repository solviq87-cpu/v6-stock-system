'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),cp=require('node:child_process'),path=require('node:path');
test('actual completion collector rejects stale scope, skipped full checks and unsafe report archives',()=>{
 const r=cp.spawnSync('python3',[path.resolve(__dirname,'../../scripts/ci/test_acceptance_index.py')],{encoding:'utf8',timeout:20000});assert.equal(r.status,0,r.stdout+r.stderr);assert.match(r.stderr,/Ran 5 tests/);
});
