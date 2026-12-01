'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {assessEvidence,planEvidenceFollowup,reviewEvidenceTransition}=require('../src/core/evidence-contract');
const now=Date.parse('2026-12-01T06:00:00Z');
const scope={market:'CN',dataClass:'a-share-quote',subject:'600000.SH',factKey:'last-price',scope:'2026-12-01/session',unit:'CNY'};
const demand={schemaVersion:1,...scope,maxAgeMs:15000,minimumGroups:2};
// Explicitly fixture-only inputs; stand-ins exercise the trusted-reader interface,
// not real sources or real archive authenticity.
const record=(sourceId='eastmoney',patch={})=>({schemaVersion:1,...scope,recordType:'observed',sourceId,
 value:10,rawSha256:(sourceId==='eastmoney'?'a':sourceId==='tencent'?'b':'c').repeat(64),receiptId:'r-'+sourceId,
 revision:'v1',observedAt:now-4000,knownAt:now-3500,receivedAt:now-3000,validUntil:now+1000,...patch});
const change=patch=>({schemaVersion:1,...scope,recordType:'change',kind:'retracted',sourceId:'eastmoney',
 changeId:'c1',rawSha256:'d'.repeat(64),knownAt:now-500,receivedAt:now-100,targetReceiptId:'r-eastmoney',
 targetRevision:'v1',targetRawSha256:'a'.repeat(64),...patch});
const counter=patch=>({schemaVersion:1,...scope,recordType:'counter-search',sourceId:'sina',receiptId:'cs1',
 rawSha256:'e'.repeat(64),startedAt:now-800,receivedAt:now-500,outcome:'none-in-scope',testedValue:10,searchScope:'registered-research-scope',...patch});
const run=(records,opts={})=>assessEvidence(demand,records,{asOf:now,verifyReceipt:()=>true,...opts});
test('verified withdrawal invalidates exact original receipt, keeps history and flags correction',()=>{
 const rows=[record(),record('tencent')],opts={asOf:now,previousAsOf:now-1000,verifyReceipt:()=>true,changes:[change()],verifyChange:()=>true};
 const r=reviewEvidenceTransition(demand,rows,opts);
 assert.equal(r.before.status,'catalogue-corroborated');assert.equal(r.after.status,'insufficient-independent-groups');
 assert.equal(r.after.invalidatedRefs.length,1);assert.equal(r.after.activeCount,1);
 assert.equal(r.reanalysisRequired,true);assert.equal(r.correctionRequired,true);
 assert.equal(r.originalConclusionPreserved,true);assert.equal(r.reanalysisExecuted,false);
 assert.equal(r.canTrade,false);
});
test('untrusted changes, wrong target, wrong security, forged source and old receipt do not erase original evidence',()=>{
 for(const patch of [{targetRawSha256:'f'.repeat(64)},{subject:'000001.SZ'},{sourceGroup:'tencent'},{knownAt:now-5000}]){
  const x=run([record(),record('tencent')],{changes:[change(patch)],verifyChange:()=>true});assert.equal(x.activeCount,2);assert.equal(x.invalidatedRefs.length,0);
 }
 const x=run([record()],{changes:[change()],verifyChange:()=>false});assert.equal(x.activeCount,1);assert.equal(x.changeRejections.CHANGE_RECEIPT_NOT_VERIFIED,1);
});
test('a verified replacement does not invent support, future changes cannot alter historical cutoff',()=>{
 const x=run([record()],{changes:[change({kind:'superseded'})],verifyChange:()=>true});
 assert.equal(x.status,'invalidated');assert.equal(x.value,null);assert.equal(x.grade,'G0-unavailable');
 const old=run([record()],{asOf:now-200,changes:[change()],verifyChange:()=>true});assert.equal(old.activeCount,1);
});
test('counter search requires trusted original receipt and exact fact and value',()=>{
 const rows=[record(),record('tencent')];
 assert.equal(run(rows,{counterSearch:[counter()]}).counterSearchStatus,'unknown');
 assert.equal(run(rows,{counterSearch:[counter({testedValue:11})],verifyCounterSearch:()=>true}).counterSearchStatus,'unknown');
 const x=run(rows,{counterSearch:[counter()],verifyCounterSearch:()=>true});
 assert.equal(x.counterSearchStatus,'searched-limited-scope');assert.equal(x.counterCoverageCertified,false);
 assert.equal(x.independentlyVerified,false);assert.equal(x.grade,'G2-catalogue-corroborated');
});
test('verified counterexample triggers conflict even when two sources agree',()=>{
 const x=run([record(),record('tencent')],{counterSearch:[counter({outcome:'opposition-found'})],verifyCounterSearch:()=>true});
 assert.equal(x.status,'conflict');assert.equal(x.value,null);assert.equal(x.grade,'quarantined');
 assert.equal(x.counterSearchStatus,'opposition-requires-review');
});
test('conflicting lifecycle IDs cannot silently restore old facts',()=>{
 const x=run([record(),record('tencent')],{changes:[change(),change({kind:'superseded'})],verifyChange:()=>true});
 assert.equal(x.status,'conflict');assert.equal(x.activeCount,1);assert.equal(x.changeRejections.CHANGE_ID_CONFLICT,1);
});
test('reuse archive evidence before requesting independent sources; obey budget and original retry receipt',()=>{
 const p=planEvidenceFollowup(demand,[record()],{asOf:now,verifyReceipt:()=>true,maxTasks:1,healthFor:id=>id==='sina'?{nextRetryAt:now+10000}:null});
 assert.equal(p.existingEvidenceReused,1);assert.equal(p.proposals.length,1);
 assert.notEqual(p.proposals[0].group,'eastmoney');assert.equal(p.proposals[0].dispatchAllowed,false);
 assert.equal(p.dispatchPerformed,false);
 const complete=planEvidenceFollowup(demand,[record(),record('tencent')],{asOf:now,verifyReceipt:()=>true,counterSearch:[counter()],verifyCounterSearch:()=>true});
 assert.equal(complete.proposals.length,0);assert.equal(complete.purpose,null);
});
test('expiry of prior support automatically produces correction requirement, without rewriting history',()=>{
 const r=reviewEvidenceTransition(demand,[record(),record('tencent')],{previousAsOf:now,asOf:now+1001,verifyReceipt:()=>true});
 assert.equal(r.before.status,'catalogue-corroborated');assert.equal(r.after.status,'expired');assert.equal(r.correctionRequired,true);
});
