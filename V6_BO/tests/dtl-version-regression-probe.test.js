'use strict';
// Existing full-regression tests/*.test.js discovery. All faults are isolated
// in-memory implementations, explicitly noncandidate, with real original APIs.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {observe,N}=require('../docs/validation/digital-twin-20261211/version-regression-probe.cjs');
const fault=process.env.DTL_SYNTHETIC_REGRESSION_FAULT||'none';
const golden=path.resolve(__dirname,'../docs/validation/digital-twin-20261211/version-regression-normal-golden.json');
test('DTL74 scan range and normal historical fixture stay at their frozen business projection',t=>{
 const r=observe('normal',fault);t.diagnostic(JSON.stringify({caseId:r.caseId,inputFingerprint:r.inputFingerprint,implementation:r.implementation,total:r.output.counts.total}));
 assert.equal(r.output.counts.total,N,'SCAN_RANGE_REDUCED');assert.equal(r.output.counts.usable,N,'NORMAL_SOURCE_NOT_USABLE');
 assert.equal(r.output.projection.items.length,N,'SCAN_RANGE_REDUCED');
 // Compare the same JSON projection that the golden persists. The original
 // project includes optional undefined properties (e.g. ladder.reason).
 const business=JSON.parse(JSON.stringify({inputFingerprint:r.inputFingerprint,...r.output}));
 if(process.env.DTL_CAPTURE_NORMAL_GOLDEN==='1'){
  assert.equal(fault,'none');assert.equal(fs.existsSync(golden),false,'original golden cannot be overwritten');
  fs.writeFileSync(golden,JSON.stringify(business,null,2)+'\n',{flag:'wx'});
 }else assert.deepEqual(business,JSON.parse(fs.readFileSync(golden)),'NORMAL_BUSINESS_REGRESSION');
});
test('DTL74 original positive native strategy keeps its passing synthetic cohort',t=>{
 const r=observe('strategy',fault);t.diagnostic(JSON.stringify({caseId:r.caseId,inputFingerprint:r.inputFingerprint,implementation:r.implementation,passes:r.output.count}));
 assert.equal(r.output.all.length,N);assert.equal(r.output.defaultMinHits,6);assert.ok(r.output.all.every(x=>x.hits===11&&x.known===14&&x.unknown===0));
 assert.equal(r.output.count,N,'STRATEGY_PASS_COHORT_LOST');assert.ok(r.output.all.every(x=>x.pass&&x.verdict==='pass'));
});
test('DTL74 original notification queue accounts for every submitted synthetic message',t=>{
 const r=observe('notification',fault);t.diagnostic(JSON.stringify({caseId:r.caseId,inputFingerprint:r.inputFingerprint,implementation:r.implementation,attempts:r.output.attempts.length,callbacks:r.output.receipts.length}));
 assert.equal(r.output.final.queued,0);assert.equal(r.output.final.running,false);assert.equal(r.output.final.dropped,0);
 assert.equal(r.output.attempts.length,N,'NOTIFICATION_OMITTED');assert.equal(r.output.receipts.length,N,'NOTIFICATION_RECEIPT_OMITTED');
 assert.equal(new Set(r.output.receipts.map(x=>x.text)).size,N);assert.ok(r.output.receipts.every(x=>x.ok===true));
 assert.ok(r.output.attempts.slice(1).every((x,i)=>x.at-r.output.attempts[i].at>=1200));assert.equal(r.output.externalDeliveryConfirmed,false);
});
