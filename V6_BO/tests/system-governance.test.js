'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {assessExternalProposal}=require('../src/core/skill-zero-cost-gate');
const {buildReport,localBaseline,run}=require('../scripts/system-governance');
const {run:skillsRun}=require('../scripts/skills-manager');
const config=require('../config/system-governance.json');
const inventory=require('../config/intelligence-skills.json');
const candidate=inventory.candidates.find(c=>c.id==='yfinance');
const billing=['requiresPayment','requiresPoints','requiresSubscription','requiresBillingAccount','requiresPaymentMethod','trial','autoCharge','usesPaidQuota','quotaExhausted','mayOverage'];
const zero={action:'run',feeCny:0,...Object.fromEntries(billing.map(k=>[k,false])),licenseVerified:true,dataAccessVerified:true,permissions:['local-research']};
test('paid, trial, quota and payment-method risks are refused before requests',()=>{
 for(const p of [{...zero,feeCny:0.01},...billing.map(k=>({...zero,[k]:true}))]){
  const d=assessExternalProposal(candidate,p);assert.equal(d.status,'EXCLUDED_PAID');assert.equal(d.allowed,false);assert.equal(d.networkAllowed,false);
 }
});
test('unknown, expired or self-asserted approval cannot allow execution',()=>{
 for(const p of [{action:'run'},{...zero,feeCny:'0'},{...zero,trial:undefined},{...zero,dataAccessVerified:false},{...zero,approved:true,expiresAt:0},zero]){
  const d=assessExternalProposal(candidate,p);assert.equal(d.allowed,false);assert.equal(d.installAllowed,false);assert.equal(d.productionEnableAllowed,false);
 }
 assert.equal(assessExternalProposal(candidate,{...zero,dataAccessVerified:false}).status,'LICENSE_OR_ACCESS_PENDING');
 assert.equal(assessExternalProposal(candidate,zero).status,'REVIEW_REQUIRED');
});
test('unsafe execution, private-data transfer and privilege escalation are blocked',()=>{
 for(const p of [{...zero,permissions:['production-write']},{...zero,permissions:['credentials-read']},{...zero,permissions:['feishu-send']},{...zero,remoteScript:true},{...zero,unreviewedExecutable:true},{...zero,externalDataTransfer:true}]){
  const d=assessExternalProposal(candidate,p);assert.equal(d.status,'REJECTED_SECURITY');assert.equal(d.networkAllowed,false);assert.equal(d.canNotify,false);
 }
});
test('reference and local-only candidates do not obtain execution rights',()=>{
 const cue=inventory.candidates.find(c=>c.id==='cue-hotspot-tracker');
 const nt=inventory.candidates.find(c=>c.id==='nautilus-trader');
 assert.equal(assessExternalProposal(cue,zero).status,'EXCLUDED_PAID');
 assert.equal(assessExternalProposal(nt,zero).status,'REFERENCE_ONLY');
 assert.equal(assessExternalProposal(candidate).status,'LICENSE_OR_ACCESS_PENDING');
});
test('real registry resolves 51 skills, 50 governance items and 20 health dimensions without health claims',()=>{
 const r=run(['status']);assert.equal(r.candidateCount,51);assert.equal(r.governanceCount,50);assert.equal(r.healthCount,20);
 assert.equal(r.runtimeVerifiedCount,0);assert.equal(r.productionVerifiedCount,0);
 assert.match(r.health.find(x=>x.id===12).title,/已停用.*历史回执/);
 assert.match(r.health.find(x=>x.id===13).title,/本人私密飞书.*绑定/);
 assert.ok(r.items.every(x=>!x.productionVerified));assert.ok(r.health.every(x=>x.observedAt===null));assert.deepEqual(r.externalActions,[]);
 const s=skillsRun(['all']);assert.deepEqual(s.plannedInstalls,[]);assert.deepEqual(s.plannedExternalCalls,[]);assert.deepEqual(s.plannedEnables,[]);
 assert.ok(s.candidates.every(x=>x.externalProposalDecision.allowed===false));
});
test('missing evidence and invalid governance references never produce verified verdicts',()=>{
 const s=skillsRun(['status']);const r=buildReport(config,s,()=>false);assert.ok(r.items.every(x=>x.status==='SOURCE_GAP_OR_REVIEW_REQUIRED'));
 for(const change of [c=>c.items[0].id=2,c=>c.items[0].files=['../../secret'],c=>c.health[0].governanceIds=[51],c=>c.maxNewExternalFeeCny=1]){
  const c=structuredClone(config);change(c);assert.throws(()=>buildReport(c,s,()=>true));
 }
});
test('local baseline reports actual point sample but no service performance claims',()=>{
 const b=localBaseline();assert.ok(b.hostMemory.totalBytes>0);assert.ok(b.diagnosticProcess.rssBytes>0);
 assert.equal(b.serviceMetrics.apiP95Ms,null);assert.equal(b.serviceMetrics.cpuUtilization,null);
 assert.throws(()=>run(['install']));assert.throws(()=>skillsRun(['enable']));
});

test('shared evidence paths are checked only once, and unrelated root files are refused',()=>{
 const s=skillsRun(['status']),checked=[];
 const r=buildReport(config,s,p=>{checked.push(p);return true;});
 assert.equal(checked.length,new Set(checked).size);
 assert.equal(r.uniquePathsChecked,checked.length);
 assert.equal(r.sourceReferencesPresent,50);
 assert.equal(r.productionVerifiedCount,0);
 const invalid=structuredClone(config);invalid.items[0].files=['access.json'];
 assert.throws(()=>buildReport(invalid,s,()=>true));
});

test('V3 scope maps all 32 requested modules to existing IDs without inventing completion',()=>{
 const r=run(['status']),v=r.v3ScopeMapping;
 assert.equal(v.moduleCount,32);assert.equal(v.effectiveTaskDenominator,null);assert.equal(v.completionRate,null);
 assert.equal(v.originalManagementDenominatorChanged,false);assert.equal(r.governanceCount,50);
 assert.ok(v.modules.every(m=>m.status==='ACCEPTANCE_NOT_ESTABLISHED'&&m.productionVerified===false&&m.developmentComplete===null));
 assert.ok(v.modules.every(m=>m.sourceReferences.every(x=>r.items.some(item=>item.id===x.governanceId))));
});
test('V3 mapping refuses invalid references, duplicated IDs and invented verified status',()=>{
 const skills=skillsRun(['status']);
 for(const mutate of [c=>c.v3ScopeMapping.modules[0].governanceIds=[51],c=>c.v3ScopeMapping.modules[0].linkageIds=['L41'],c=>c.v3ScopeMapping.modules[1].id='V3-M01',c=>c.v3ScopeMapping.modules[0].productionVerified=true,c=>c.v3ScopeMapping.effectiveTaskDenominator=32]){
  const c=structuredClone(config);mutate(c);assert.throws(()=>buildReport(c,skills,()=>true));
 }
 const legacy=structuredClone(config);delete legacy.v3ScopeMapping;assert.equal(buildReport(legacy,skills,()=>true).v3ScopeMapping,null);
});
