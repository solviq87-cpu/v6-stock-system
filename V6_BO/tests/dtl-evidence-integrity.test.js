'use strict';
// Original73: the existing full-regression discovery must exercise the saved
// DTL evidence checker. This does not repeat any market/strategy/pressure study.
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
test('DTL original80 saved evidence remains verifiable through the full regression entry',{timeout:65000},()=>{
 const env={...process.env};delete env.V6_OPTIONAL_RESEARCH_FILE;
 const child=spawnSync(process.env.V6_NATIVE_PYTHON||'python3',[
  path.join(__dirname,'helpers/deny-network-connect.py'),process.env.V6_NATIVE_PYTHON||'python3',
  'V6_BO/docs/validation/digital-twin-20261211/check_acceptance_80.py','--check'
 ],{cwd:root,env,encoding:'utf8',timeout:60000,killSignal:'SIGKILL',maxBuffer:128*1024});
 assert.equal(child.error,undefined,child.error?.message);assert.equal(child.signal,null);
 assert.equal(child.status,0,child.stderr);
 const receipt=JSON.parse(child.stdout);
 assert.equal(receipt.originalItems,80);assert.equal(receipt.explicitConditions,452);
 assert.equal(receipt.projectionConsistent,true);
 assert.equal(receipt.marketComputationsExecutedByThisValidator,0);
});
