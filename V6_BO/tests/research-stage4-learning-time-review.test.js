'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {feedbackFixture}=require('./helpers/intelligence-feedback-fixture');
async function pending(){
 const {state}=await feedbackFixture(),L=await import('../public/nova/shortline/learning.mjs');
 const candidate=L.learningAction(state,'learn:candidate');return {state,candidate,L,asOf:Date.now()};
}
test('S4-E05-001 actual unapproved original candidate can be reviewed without inventing decision time',async()=>{
 const {state,candidate,L,asOf}=await pending(),before=JSON.stringify(state),view=L.learningGovernanceReview(state,asOf),row=view.rows.find(x=>x.candidateId===candidate.id);
 assert.ok(row);assert.equal(row.decisionAt,null);assert.equal(row.approvedVersion,null);assert.equal(row.approvalAuthorizedByThisView,false);
 assert.equal(row.stage,row.allFivePassed?'awaiting-manual-review':'five-gates-incomplete');assert.equal(view.activeVersion,1);assert.equal(state.versions.length,1);assert.equal(JSON.stringify(state),before);
});
test('missing candidate timestamps and empty decision fields cannot acquire current-minute authority',async()=>{
 const {state,candidate,L,asOf}=await pending();
 for(const value of [undefined,null,'','   ']){
  const missing=structuredClone(state);missing.candidates[0].createdAt=value;assert.equal(L.learningGovernanceReview(missing,asOf).candidateTotal,0,String(value));
  const undecided=structuredClone(state);undecided.candidates[0].decision={at:value};const row=L.learningGovernanceReview(undecided,asOf).rows.find(x=>x.candidateId===candidate.id);assert.equal(row.decisionAt,null,String(value));assert.equal(row.approvedVersion,null);
 }
});
test('existing explicit ISO and integer timestamps retain read compatibility without approving a version',async()=>{
 const {state,candidate,L,asOf}=await pending();
 for(const value of [asOf-1,new Date(asOf-1).toISOString()]){
  const copy=structuredClone(state);copy.candidates[0].decision={at:value};const row=L.learningGovernanceReview(copy,asOf).rows.find(x=>x.candidateId===candidate.id);assert.equal(row.decisionAt,asOf-1);assert.equal(row.approvedVersion,null);assert.equal(copy.versions.length,1);
 }
});
