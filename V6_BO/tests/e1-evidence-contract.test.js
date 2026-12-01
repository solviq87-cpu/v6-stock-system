'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {resolveEvidenceUpstream,resolveUpstream}=require('../src/core/data-source-lineage');
const {assessEvidence,matchEvidenceSupply}=require('../src/core/evidence-contract');
const asOf=Date.parse('2026-12-01T06:00:00Z');
const demand={schemaVersion:1,market:'CN',dataClass:'a-share-quote',subject:'600000.SH',factKey:'close',scope:'2026-12-01',unit:'CNY',maxAgeMs:15000,minimumGroups:2};
// All inputs here are test doubles. The verifier is a test stand-in for the
// trusted archive and cannot attest any real provider, market or permission.
const row=(sourceId='eastmoney',extra={})=>({schemaVersion:1,recordType:'observed',sourceId,market:'CN',dataClass:'a-share-quote',subject:'600000.SH',factKey:'close',scope:'2026-12-01',unit:'CNY',value:10,
 rawSha256:(sourceId==='eastmoney'?'a':sourceId==='tencent'?'b':'c').repeat(64),receiptId:'receipt-'+sourceId,revision:'r1',
 observedAt:asOf-2000,knownAt:asOf-1500,receivedAt:asOf-1000,validUntil:asOf+1000,...extra});
const review=(rows,verifyReceipt=()=>true,d=demand)=>assessEvidence(d,rows,{asOf,verifyReceipt});
test('strict upstream prevents native overrides and unregistered or unresolved wrappers',()=>{
 assert.equal(resolveUpstream('eastmoney','fake-vendor').group,'fake-vendor');
 assert.equal(resolveEvidenceUpstream('eastmoney','fake-vendor').ok,false);
 for(const id of ['unregistered-vendor','ashare','tickflow'])assert.equal(resolveEvidenceUpstream(id).ok,false);
 assert.equal(resolveEvidenceUpstream('easyquotation-sina').group,'sina');
});
test('two distinct catalogue groups and verified fixture receipts are still research only',()=>{
 const x=review([row(),row('tencent')]);
 assert.equal(x.status,'catalogue-corroborated');assert.equal(x.catalogueGroupCount,2);assert.equal(x.value,10);
 for(const key of ['canTrade','canNotify','canTrain','independentlyVerified','verifiedIndependent','productionWeightsChanged','accountMutated'])assert.equal(x[key],false);
 assert.equal(x.counterSearchStatus,'unknown');assert.ok(x.gapReasons.includes('COUNTER_SEARCH_NOT_ATTESTED'));
});
test('same upstream and same raw bytes across labels cannot produce extra votes',()=>{
 const x=review([row('sina'),row('easyquotation-sina',{rawSha256:'d'.repeat(64)}),row('tencent',{rawSha256:'c'.repeat(64)})]);
 assert.equal(x.catalogueGroupCount,1);assert.equal(x.status,'insufficient-independent-groups');
 const y=review([row('tencent',{rawSha256:'c'.repeat(64)}),row('easyquotation-sina',{rawSha256:'d'.repeat(64)}),row('sina')]);
 assert.equal(y.catalogueGroupCount,x.catalogueGroupCount);
});
test('receipt alias also collapses otherwise distinct catalogue identities',()=>{
 assert.equal(review([row(),row('tencent',{receiptId:'receipt-eastmoney'})]).catalogueGroupCount,1);
});
test('minority contradiction is not outvoted, and invalid scope never contaminates a fact',()=>{
 const x=review([row(),row('tencent'),row('sina',{value:11})]);
 assert.equal(x.status,'conflict');assert.equal(x.value,null);assert.ok(x.gapReasons.includes('CONTRADICTORY_VALUES'));
 const y=review([row(),row('tencent',{subject:'000001.SZ',value:11}),row('sina',{unit:'USD',value:12})]);
 assert.equal(y.value,10);assert.equal(y.rejections.FACT_SCOPE_MISMATCH,2);
});
test('missing, throwing or asynchronous receipt verification fails closed',()=>{
 for(const verifyReceipt of [null,()=>false,()=>{throw Error('archive unavailable');},()=>Promise.resolve(true)]){
  const x=review([row('eastmoney',{verified:true})],verifyReceipt);assert.equal(x.status,'missing');assert.equal(x.rejections.RECEIPT_NOT_VERIFIED,1);
 }
});
test('future, late, reversed, missing and expiry boundary times cannot be freshened by receipt time',()=>{
 const x=review([row('eastmoney',{knownAt:asOf+1}),row('eastmoney',{receivedAt:asOf+1}),row('eastmoney',{observedAt:null}),row('eastmoney',{validUntil:asOf}),row('eastmoney',{observedAt:asOf-15001})]);
 assert.equal(x.admittedCount,0);assert.equal(x.rejections.INVALID_OR_FUTURE_TIME,3);assert.equal(x.rejections.EXPIRED,2);
 assert.equal(review([row('eastmoney',{observedAt:asOf-15000})]).admittedCount,1);
});
test('fixture, withdrawal, revoked, spoofed and unknown source records never become evidence',()=>{
 const x=review([row('eastmoney',{recordType:'fixture'}),row('eastmoney',{synthetic:true}),row('eastmoney',{retractedAt:asOf}),row('eastmoney',{quoteMode:'mock'}),row('eastmoney',{sourceGroup:'tencent'}),row('unregistered'),row('ashare')]);
 assert.equal(x.admittedCount,0);assert.equal(x.rejections.NON_OBSERVED_OR_INVALIDATED,4);assert.equal(x.rejections.UPSTREAM_MISMATCH,1);assert.equal(x.rejections.UNRESOLVED_UPSTREAM,2);
});
test('null is unknown; explicitly observed zero is preserved without authorizing action',()=>{
 assert.equal(review([row('eastmoney',{value:null})]).value,null);
 assert.equal(review([row('eastmoney',{value:0})]).value,0);
});
test('registered supply matching is scoped and cannot activate any route',()=>{
 const x=matchEvidenceSupply(demand);
 assert.ok(x.candidates.some(i=>i.sourceId==='eastmoney'));
 assert.ok(x.candidates.some(i=>i.sourceId==='tencent'));
 assert.ok(x.candidates.every(i=>i.dispatchAllowed===false&&i.permissionVerified===false));
 assert.ok(!x.candidates.some(i=>i.sourceId==='sec-edgar'));
 assert.equal(x.canTrade,false);
});
test('invalid demands and oversized batches fail instead of silently truncating',()=>{
 assert.throws(()=>review([],()=>true,{...demand,minimumGroups:1}),/demand invalid/);
 assert.throws(()=>review([],()=>true,{...demand,maxAgeMs:Infinity}),/demand invalid/);
 assert.throws(()=>review(Array(5001).fill(row())),/bounded input invalid/);
 assert.throws(()=>assessEvidence(demand,[],{asOf:NaN}),/cutoff/);
});
