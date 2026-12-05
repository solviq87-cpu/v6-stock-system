'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {assessCandidateEvidence}=require(process.env.FAYO_RISK_GATE_MODULE||'../src/core/research-risk-gate');
function assess({raw={},match={},candidate={},other=[]}={}){
 const snapshot={date:'2026-11-05',source:'public-source-declared',stocks:[{code:'000001',pctChange:1,...raw},...other]};
 const candidates=[{code:'000001',finalScore:75,...candidate}];
 const intersection={items:[{code:'000001',...match}]};
 const before=structuredClone({snapshot,candidates,intersection});
 const result=assessCandidateEvidence(snapshot,{usable:true},{usable:true},candidates,intersection);
 assert.deepEqual({snapshot,candidates,intersection},before);
 assert.equal(result.canTrade,false);assert.equal(result.canNotify,false);
 return result.items[0];
}
test('original quote hard risk cannot disappear when a strategy omits or denies it',()=>{
 for(const flag of ['suspended','halt','riskWarning','blocked','riskBlocked','excluded','bad','blacklisted','isST']){
  for(const candidate of [{},{[flag]:false}]){
   const row=assess({raw:{[flag]:true},candidate});
   assert.equal(row.riskStatus,'blocked',flag);assert.equal(row.evidenceReady,false);
  }
 }
 for(const raw of [{tradable:false},{canOpen:false},{currentSourceConfirmed:false},{riskScore:90},{cap:'空仓'},{decisionReview:{action:'sell'}}]){
  assert.equal(assess({raw}).riskStatus,'blocked');
 }
});
test('matched intersection retains its explicit hard-risk veto',()=>{
 for(const match of [{suspended:true},{tradable:false},{riskScore:90}]){
  const row=assess({match});assert.equal(row.riskStatus,'blocked');assert.equal(row.evidenceReady,false);
 }
});
test('declared unknown or malformed source risk fields cannot become complete research evidence',()=>{
 for(const field of ['raw','match'])for(const value of [{suspended:null},{tradable:'true'},{riskScore:NaN},{selectionEvidenceStatus:'partial'}]){
  const row=assess({[field]:value});assert.equal(row.riskStatus,'unknown');assert.equal(row.evidenceReady,false);
 }
});
test('a risky duplicate source quote cannot hide behind a clean first observation',()=>{
 const row=assess({other:[{code:'000001',pctChange:1,suspended:true}]});
 assert.equal(row.riskStatus,'blocked');assert.equal(row.evidenceReady,false);
});
test('unrelated source risk does not contaminate a candidate and ordinary research remains read-only',()=>{
 for(const options of [{},{raw:{suspended:false,tradable:true}},{other:[{code:'000002',pctChange:-1,suspended:true}]}]){
  const row=assess(options);assert.equal(row.riskStatus,'research-only');assert.equal(row.evidenceReady,true);
 }
});
test('declared malformed conflict flags use the existing shared conflict contract',()=>{
 for(const owner of ['raw','match','candidate'])for(const key of ['sourceConflict','quoteSourceConflict','conflict']){
  for(const value of [null,'false',0,{},undefined]){
   const row=assess({[owner]:{[key]:value}});
   assert.equal(row.riskStatus,'unknown');assert.equal(row.evidenceReady,false);
  }
  assert.equal(assess({[owner]:{[key]:false}}).evidenceReady,true);
 }
});
