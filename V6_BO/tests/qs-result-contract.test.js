'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process'),path=require('node:path');
test('QS offline result contract binds all fields and arithmetic receipt without plotting dependencies',()=>{
 const script=path.resolve(__dirname,'../../docs/research/qs-statistical-completeness-20261211/test-result-contract.py');
 const result=spawnSync('python3',[script],{encoding:'utf8',timeout:30000});
 assert.equal(result.status,0,(result.stdout||'')+(result.stderr||'')+(result.error||''));
 assert.match(result.stderr,/Ran 14 tests/);assert.match(result.stderr,/\bOK\b/);
});
