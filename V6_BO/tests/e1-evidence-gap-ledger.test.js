'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {buildEvidenceGapLedger}=require('../src/core/evidence-gap-ledger');
const asOf=Date.parse('2026-12-01T06:00:00Z');
const input=(components,dependencies=[],replica=false)=>({components,dependencies,asOf,replica});
const row=(id,status,reasonCodes,extra={})=>({id,status,reasonCodes,lastAttemptAt:asOf-10,lastSuccessAt:asOf-20,...extra});
test('original readiness failures, conflicts, missing evidence and external acceptance remain separate',()=>{
 const data=input([row('quotes','missing-data',['QUOTE_SOURCE_CONFLICT']),row('task/trendScan','failed',['RUN_FAILED']),row('history-financial','missing-data',['DATA_GAP']),row('notification','unverified',['DELIVERY_NOT_VERIFIED']),row('worker-budget','normal',['OBSERVED'])],[{id:'actual-notification-delivery',ready:false}]);
 const r=buildEvidenceGapLedger(data);
 assert.equal(r.componentCount,5);assert.equal(r.observedNormal,1);assert.equal(r.gapCount,5);
 for(const kind of ['conflict','recovery-needed','evidence-needed','verification-needed','external-acceptance'])assert.equal(r.counts[kind],1);
 assert.equal(r.completeSystemCoverage,false);assert.ok(r.rows.every(x=>x.dispatchAllowed===false));
});
test('replica delegation and historical observations never become dispatch or production failures',()=>{
 const r=buildEvidenceGapLedger(input([row('risk-observation','unconfigured',['NOT_CONFIGURED']),row('notification','unconfigured',['NOT_CONFIGURED']),row('quotes','historical-snapshot',['HISTORICAL_ONLY'])],[],true));
 assert.equal(r.counts['not-owner'],1);assert.equal(r.counts['configuration-required'],1);assert.equal(r.counts['historical-only'],1);
 assert.equal(r.actualDispatch,false);assert.equal(r.productionCertified,false);
});
test('gap identity is stable, order independent and reason codes are deduplicated',()=>{
 const a=row('quotes','missing-data',['B','A','B']),b=row('task/kbf','unverified',['NO_VERIFIED_RECEIPT']);
 const x=buildEvidenceGapLedger(input([a,b])),y=buildEvidenceGapLedger(input([b,a]));
 assert.deepEqual(x.rows,y.rows);assert.equal(x.gapCount,3);
 assert.equal(x.rows[0].gapId,'component:quotes:A');
});
test('private values, arbitrary errors and future writer timestamps do not cross the ledger boundary',()=>{
 const r=buildEvidenceGapLedger(input([row('quotes','unverified',['private token=abc'],{error:'secret /private/path',lastAttemptAt:asOf+1,lastSuccessAt:null})]));
 assert.equal(r.rows[0].reasonCode,'REASON_UNAVAILABLE');assert.equal(r.rows[0].lastAttemptAt,null);assert.equal(r.rows[0].lastSuccessAt,null);
 assert.doesNotMatch(JSON.stringify(r),/private|secret|token=abc/);
 assert.equal(r.historyPersisted,false);assert.equal(r.canTrade,false);assert.equal(r.canTrain,false);assert.equal(r.canNotify,false);
});
test('invalid identity, duplicate readiness components and oversized scope fail closed',()=>{
 assert.throws(()=>buildEvidenceGapLedger(input([row('quotes','unverified',[]),row('quotes','normal',[])])),/duplicate/);
 assert.throws(()=>buildEvidenceGapLedger(input([row('secret token','unverified',[])])),/identity/);
 assert.throws(()=>buildEvidenceGapLedger(input(Array(129).fill(row('quotes','unverified',[])))),/scope/);
});
