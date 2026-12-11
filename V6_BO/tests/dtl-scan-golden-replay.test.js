'use strict';
// DTL original72/73: replay small, already archived synthetic business samples.
// Expected projections come from preserved evidence, never the current output.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),evidence=path.join(root,'V6_BO/docs/validation/digital-twin-20261211');
for(const id of ['up-100','down-100','strict-up-100'])test('DTL archived scan projection survives a version change: '+id,{timeout:30000},()=>{
 const baseline=JSON.parse(fs.readFileSync(path.join(evidence,'scan-pressure-baseline-'+id+'.json'),'utf8'));
 assert.equal(baseline.classification,'synthetic-data-not-historical-market');
 const env={...process.env};delete env.V6_OPTIONAL_RESEARCH_FILE;
 const child=spawnSync(process.env.V6_NATIVE_PYTHON||'python3',[
  path.join(__dirname,'helpers/deny-network-connect.py'),process.execPath,'--max-old-space-size=512',
  path.join(evidence,'scan-pressure.cjs'),'--case-child',id
 ],{cwd:root,env,encoding:'utf8',timeout:20000,killSignal:'SIGKILL',maxBuffer:1024*1024});
 assert.equal(child.error,undefined,child.error?.message);assert.equal(child.signal,null);
 assert.equal(child.status,0,child.stderr);
 const actual=JSON.parse(child.stdout);
 assert.deepEqual(actual.case,baseline.case);
 assert.equal(actual.inputFingerprint,baseline.inputFingerprint,'fixture identity changed; do not silently replace the archived denominator');
 assert.equal(actual.projectionFingerprint,baseline.projectionFingerprint,'business result changed; investigate and retain the original evidence');
 assert.deepEqual(actual.counts,baseline.counts);
 assert.deepEqual(actual.inputIdentity,baseline.inputIdentity);
 assert.equal(actual.optionalResearchFileUnset,true);assert.equal(actual.canTrade,false);assert.equal(actual.canNotify,false);
 // Timing and sampled RSS are intentionally excluded from semantic regression.
});
