'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {benchmark}=require('../scripts/benchmark-worker-admission');
test('B31 same original core HTTP and background workload retains native CPU receipts under fixed and adaptive admission',{
 skip:process.platform!=='linux'?'native /proc, CPU affinity and kernel egress isolation require Linux':false,timeout:90000
},async t=>{
 const result=await benchmark({rounds:1,jobs:4,repetitions:8,coreReads:16,advancedReads:3});
 assert.equal(result.samples.length,2);
 for(const sample of result.samples){
  assert.equal(sample.completedJobs,4);assert.equal(sample.requestFailures,0);assert.equal(sample.riskWorkersAdmitted,3);
  assert.ok(sample.processCpuMs.user+sample.processCpuMs.system>0);assert.ok(sample.rss.maximumSampledBytes>0);
 }
 t.diagnostic(JSON.stringify(result));
});
