'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../scripts/skills-manager'),G=require('../scripts/system-governance');
const config=require('../config/intelligence-skills.json');
const {registeredSourceRows}=require('../src/core/data-source-lineage');
const selected=[19,22,24,25,26,29,30,31,32,34,35,36,37,38,41,42,43,46,47,48],rows=registeredSourceRows();
const clone=()=>JSON.parse(JSON.stringify(config)),picked=()=>config.candidates.filter(c=>c.localWorkflowReview);
test('20 existing local workflows retain exact candidate IDs and independently checked file receipts',()=>{
 const report=M.run(['verify']);assert.equal(report.candidateCount,51);
 assert.deepEqual(picked().map(c=>c.number),selected);
 assert.equal(report.localWorkflowReviewRecordedCount,selected.length);
 const root=require('node:path').resolve(__dirname,'..'),hashes=new Map();
 for(const c of picked())for(const f of c.localWorkflowReview.files)if(!hashes.has(f.path))hashes.set(f.path,M.readReferenceBlob(root,f.path));
 for(const c of report.candidates.filter(c=>c.localWorkflowReview)){
  const r=c.localWorkflowReview,v=c.localWorkflowEvidence,matched=r.files.filter(f=>hashes.get(f.path)===f.blobSha).length;
  assert.equal(v.matchingFiles,matched);assert.equal(v.status,matched===r.files.length?'workflow-files-match':'workflow-files-changed-or-unavailable');
  assert.equal(v.remaining,r.remaining);assert.equal(c.status,'REUSE_OR_LOCAL_REVIEW_PENDING');
  for(const k of ['complete','productionVerified','currentTreeTested','externalApproved'])assert.equal(v[k],false,k);
  for(const k of ['runtimeVerified','productionEnableAllowed','externalInstallAllowed','externalCallAllowed','dataEntitlementVerified','dependencyChainVerified'])assert.equal(c[k],false,k);
 }
 assert.deepEqual(report.plannedInstalls,[]);assert.deepEqual(report.plannedExternalCalls,[]);assert.deepEqual(report.plannedEnables,[]);
});
test('changed shared evidence invalidates each dependent workflow and missing readers fail closed',()=>{
 const hashes=new Map(picked().flatMap(c=>c.localWorkflowReview.files).map(f=>[f.path,f.blobSha]));
 assert.equal(M.inventoryReport(config,rows,{},()=>true,'verify',p=>hashes.get(p)).localWorkflowReviewFileMatchCount,selected.length);
 const p='src/core/decision-evidence.js',affected=picked().filter(c=>c.localWorkflowReview.files.some(f=>f.path===p)).length;
 assert.ok(affected>1);
 assert.equal(M.inventoryReport(config,rows,{},()=>true,'verify',x=>x===p?'0'.repeat(40):hashes.get(x)).localWorkflowReviewFileMatchCount,selected.length-affected);
 assert.equal(M.inventoryReport(config,rows,{},()=>true).localWorkflowReviewFileMatchCount,0);
 assert.equal(M.inventoryReport(config,rows,{},()=>true,'verify',()=>{throw Error('unavailable')}).localWorkflowReviewFileMatchCount,0);
});
test('workflow evidence cannot confer rights, change policies, use unsafe paths or hide remaining gates',()=>{
 for(const mutate of [c=>c.policy='reference',c=>c.policy='source-pending',c=>delete c.localWorkflowReview.remaining,
 c=>c.localWorkflowReview.remaining='',c=>c.localWorkflowReview.complete=true,c=>c.localWorkflowReview.productionVerified=true,
 c=>c.localWorkflowReview.files[0].path='config.json',c=>c.localWorkflowReview.files[0].path='src/core/../../secret.js',
 c=>c.localWorkflowReview.checks[0].title+=' # TODO',c=>c.localWorkflowReview.checks[0].number=-1,
 c=>c.localWorkflowReview.files.push({...c.localWorkflowReview.files[0]}),c=>c.localWorkflowReview.checks[0].testPath='tests/unrelated.test.js',c=>c.localWorkflowReview.ciHead='dev']){
 const x=clone();mutate(x.candidates.find(c=>c.localWorkflowReview));assert.throws(()=>M.validateInventory(x,rows),/Invalid local workflow/);}
});
test('original governance consumes the expanded inventory without asserting runtime or production acceptance',()=>{
 const r=G.run(['status']);assert.equal(r.candidateCount,51);assert.equal(r.governanceCount,50);assert.equal(r.healthCount,20);
 assert.equal(r.runtimeVerifiedCount,0);assert.equal(r.productionVerifiedCount,0);assert.equal(r.skills.localWorkflowReviewRecordedCount,selected.length);
 assert.deepEqual(r.externalActions,[]);assert.deepEqual(r.productionWrites,[]);
});
