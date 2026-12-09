import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {projectReadinessDiagnostics} from '../public/nova/readiness-diagnostics.mjs';
const require=createRequire(import.meta.url),M=require('../scripts/skills-manager');
const R=require('../src/core/system-readiness');
test('original readiness exposes selected-file groups without turning them into accepted tasks',()=>{
 const now=Date.now(),r=R.buildSystemReadiness({now}),report=M.run(['status']),s=r.localWorkflowReceipts;
 assert.ok(s);assert.equal(s.recordedGroups,report.localWorkflowReviewRecordedCount);
 assert.equal(s.matchingGroups,report.localWorkflowReviewFileMatchCount);
 assert.equal(s.pendingGroups,s.recordedGroups-s.matchingGroups);
 const pending=report.candidates.filter(c=>c.localWorkflowReview&&c.localWorkflowEvidence.status!=='workflow-files-match').map(c=>c.number).sort((a,b)=>a-b);
 assert.deepEqual(s.pendingCandidateNumbers,pending);
 for(const k of ['complete','currentTreeTested','productionCertified'])assert.equal(s[k],false);
 assert.equal(r.requirementMapping.completionRate,null);
 s.pendingCandidateNumbers.push(51);
 assert.deepEqual(R.buildSystemReadiness({now:Date.now()}).localWorkflowReceipts.pendingCandidateNumbers,pending);
 assert.equal(R.buildSystemReadiness({now:1}).localWorkflowReceipts,null,'current observations cannot leak into an earlier cutoff');
});
test('old, incoherent or authority-claiming manager receipts remain unknown',()=>{
 const report=M.run(['status']),observedAt=Date.now();
 for(const mutate of [r=>delete r.localWorkflowReviewRecordedCount,r=>r.localWorkflowReviewFileMatchCount=52,
  r=>r.candidates.find(c=>c.localWorkflowReview).localWorkflowEvidence.complete=true,
  r=>r.candidates.find(c=>c.localWorkflowReview).localWorkflowEvidence.currentTreeTested=true,
  r=>r.candidates.find(c=>c.localWorkflowReview).localWorkflowEvidence.matchingFiles=999,
  r=>r.candidates[1].number=r.candidates[0].number]){
  const copy=structuredClone(report);mutate(copy);
  assert.equal(R.projectLocalWorkflowReceipts(copy,{observedAt}),null);
 }
});
test('private diagnostics reject forged group counts and copy no source paths or private fields',()=>{
 const now=Date.now(),raw=R.buildSystemReadiness({now,version:'test'}),summary=raw.localWorkflowReceipts;
 const p=projectReadinessDiagnostics(raw,{now});assert.ok(p.localWorkflowReceipts);
 assert.deepEqual(p.localWorkflowReceipts.pendingCandidateNumbers,summary.pendingCandidateNumbers);
 for(const mutate of [s=>s.matchingGroups=52,s=>s.pendingGroups++,s=>s.pendingCandidateNumbers.push(99),
  s=>s.pendingCandidateNumbers.push(s.pendingCandidateNumbers[0]),s=>s.productionCertified=true,s=>s.complete=true,
  s=>s.currentTreeTested=true,s=>s.observedAt=now+1,
  s=>{s.pendingGroups=1;s.matchingGroups=s.recordedGroups-1;s.pendingCandidateNumbers=new Array(1);}]){
  const copy=structuredClone(raw);mutate(copy.localWorkflowReceipts);
  const result=projectReadinessDiagnostics(copy,{now});assert.equal(result.status,'observed');assert.equal(result.localWorkflowReceipts,null);
 }
 const copy=structuredClone(raw);copy.localWorkflowReceipts.token='private-value-not-for-ui';copy.localWorkflowReceipts.files=['/private/account'];
 const safe=projectReadinessDiagnostics(copy,{now});assert.doesNotMatch(JSON.stringify(safe),/private-value-not-for-ui|private\/account/);
 const old=structuredClone(raw);delete old.localWorkflowReceipts;assert.equal(projectReadinessDiagnostics(old,{now}).localWorkflowReceipts,null);
});
