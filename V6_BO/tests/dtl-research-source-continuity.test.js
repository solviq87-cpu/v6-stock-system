'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {execFileSync}=require('node:child_process');

test('DTL research checkpoint binds each original audit and rejects altered source, predecessor and archive',()=>{
 const controls=path.resolve(__dirname,'../docs/validation/digital-twin-20261211/source-continuity-1151-research/check-research-bindings.py');
 const receipt=execFileSync(process.env.V6_NATIVE_PYTHON||'python3',['-I','-B',controls],{encoding:'utf8',timeout:30000});
 assert.deepEqual(JSON.parse(receipt),{files:4,verifiedBindings:5,tamperControls:43,marketRuns:0});
});
