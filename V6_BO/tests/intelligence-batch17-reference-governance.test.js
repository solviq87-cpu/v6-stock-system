'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {validateInventory,inventoryReport}=require('../scripts/skills-manager');
const {assessExternalProposal}=require('../src/core/skill-zero-cost-gate');
const {buildReport}=require('../scripts/system-governance');
const cfg=require('../config/intelligence-skills.json'),governance=require('../config/system-governance.json');
const {registeredSourceRows}=require('../src/core/data-source-lineage');
const routes=registeredSourceRows(),scripts=require('../package.json').scripts;
const copy=x=>structuredClone(x);
const report=()=>inventoryReport(cfg,routes,scripts,()=>true);
const ids=[1,2,9,10,11,12,14,15,16];
test('all first sixteen project references are fixed observations, not install approvals',()=>{
 const r=report();assert.equal(r.candidateCount,51);assert.ok(r.pinnedReferenceCount>=23);assert.ok(r.observedLicenseFileCount>=20);assert.equal(r.pinnedReferenceCount,cfg.candidates.filter(c=>c.publicUpstreamObservation?.observedCommit).length);assert.equal(r.observedLicenseFileCount,cfg.candidates.filter(c=>c.publicUpstreamObservation?.licenseEvidence).length);
 assert.equal(r.candidates.slice(0,16).filter(c=>c.upstreamReferenceObserved).length,16);
 for(const n of ids){const c=r.candidates[n-1];assert.equal(c.status,'REFERENCE_ONLY');assert.equal(c.upstreamLicenseFileObserved,true);assert.match(c.publicUpstreamObservation.observedCommit,/^[a-f0-9]{40}$/);}
 assert.ok(r.candidates.every(c=>!c.modelWeightsVerified&&!c.dataEntitlementVerified&&!c.dependencyChainVerified&&!c.externalProposalDecision.allowed));
});
test('duplicate repository casing and repeated source keys are refused',()=>{
 const a=copy(cfg);a.candidates[1].upstreamHint=a.candidates[0].upstreamHint.toUpperCase().replace('HTTPS://GITHUB.COM','https://github.com');assert.throws(()=>validateInventory(a,routes));
 assert.throws(()=>validateInventory(cfg,[...routes,routes[0]]));
 const b=copy(cfg);b.candidates[0].routeIds.push(b.candidates[0].routeIds[0]);assert.throws(()=>validateInventory(b,routes));
});
test('only observed documentation can be recorded in the unapproved inventory',()=>{
 for(const [k,v]of [['upstreamVersion','a'.repeat(40)],['licenseAtPinnedVersion','MIT'],['integritySha256','b'.repeat(64)],['upstreamAudit','verified'],['productionEnableAllowed',true]]){
  const c=copy(cfg);c.candidates[0][k]=v;assert.throws(()=>validateInventory(c,routes));
 }
 const a=copy(cfg);delete a.candidates[0].publicUpstreamObservation.observedCommit;assert.throws(()=>validateInventory(a,routes));
 const b=copy(cfg);b.candidates[0].publicUpstreamObservation.readmeEvidence.canTrade=true;assert.throws(()=>validateInventory(b,routes));
});
test('inventory and gate reject executable metadata without reading getters',()=>{
 let calls=0;const c=copy(cfg);Object.defineProperty(c.candidates[0],'name',{enumerable:true,get(){calls++;return 'name';}});
 assert.throws(()=>validateInventory(c,routes));assert.equal(calls,0);
 const p=new Proxy(cfg.candidates[0],{get(){calls++;throw Error('not data');}});
 assert.equal(assessExternalProposal(p).allowed,false);assert.equal(calls,0);
 const x={id:'fixture',get policy(){calls++;return 'reference';}};
 assert.equal(assessExternalProposal(x).allowed,false);assert.equal(calls,0);
 assert.throws(()=>validateInventory(new Proxy(cfg,{get(){calls++;throw Error('not data');}}),routes));assert.equal(calls,0);
});
test('unified report cannot convert candidate receipts into execution permissions',()=>{
 for(const mutate of [s=>s.plannedExternalCalls.push('fixture'),s=>s.candidates[0].dataEntitlementVerified=true,s=>s.candidates[0].productionEnableAllowed=true,s=>s.candidates[0].externalProposalDecision.allowed=true]){
  const s=copy(report());mutate(s);assert.throws(()=>buildReport(governance,s,()=>true));
 }
});
test('unified report rejects duplicate evidence identities and self-certified runtime state',()=>{
 for(const mutate of [g=>g.autoEnable=true,g=>g.items[0].files.push(g.items[0].files[0]),g=>g.health[0].governanceIds.push(g.health[0].governanceIds[0]),g=>g.items[0].productionVerified=true]){
  const g=copy(governance);mutate(g);assert.throws(()=>buildReport(g,report(),()=>true));
 }
 const g=buildReport(governance,report(),()=>true);assert.equal(g.governanceCount,50);assert.equal(g.healthCount,20);assert.equal(g.productionVerifiedCount,0);
});
