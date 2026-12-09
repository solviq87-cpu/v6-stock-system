'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { validateInventory, inventoryReport } = require('../scripts/skills-manager');
const build = () => ({ schemaVersion: 1, profile: 'zero-cost', maxNewExternalFeeCny: 0, autoEnable: false, groups: { reuse: { scripts: ['data:sources:readiness'], files: ['src/core/example.js'] } }, candidates: Array.from({length:51},(_,i)=>({number:i+1,id:'skill-'+(i+1),name:'Skill '+(i+1),aliases:[],group:'reuse',policy:i===50?'source-pending':'reference',routeIds:i===50?['yfinance']:[]})) });
const routes = [{id:'yfinance',upstreamGroup:'yahoo-finance',access:'permission-review'}];
test('51 candidates are counted once and route entitlement is not implied',()=>{const c=build();c.candidates[0].aliases=['Skill_1'];const r=inventoryReport(c,routes,{'data:sources:readiness':'node x'},()=>true);assert.equal(r.candidateCount,51);assert.equal(r.reuseGroupCount,1);assert.equal(r.candidates[50].status,'LICENSE_OR_ACCESS_PENDING');assert.equal(r.candidates[50].sourceRoutes[0].upstreamGroup,'yahoo-finance');assert.equal(r.groups.reuse.scriptDeclarations[0].present,true);assert.deepEqual(r.plannedExternalCalls,[]);assert.ok(r.candidates.every(x=>!x.externalInstallAllowed&&!x.productionEnableAllowed&&!x.externalCostVerified&&!x.runtimeVerified));});
test('duplicate aliases and missing candidates are rejected',()=>{const c=build();c.candidates[1].aliases=['skill_1'];assert.throws(()=>validateInventory(c,routes),/Duplicate/);c.candidates.pop();assert.throws(()=>validateInventory(c,routes));});
test('fees, auto-enable, unknown routes and unsafe evidence paths are rejected',()=>{for(const mutate of [c=>c.maxNewExternalFeeCny=1,c=>c.autoEnable=true,c=>c.candidates[0].routeIds=['unknown'],c=>c.groups.reuse.files=['src/../../secret']]){const c=build();mutate(c);assert.throws(()=>validateInventory(c,routes));}});
test('mutating modes are rejected; absence remains absence',()=>{assert.throws(()=>inventoryReport(build(),routes,{},()=>false,'install'));const r=inventoryReport(build(),routes,{},()=>false,'verify');assert.equal(r.groups.reuse.sourceFiles[0].present,false);assert.equal(r.groups.reuse.scriptDeclarations[0].present,false);assert.deepEqual(r.plannedInstalls,[]);});

const pin = (license=true) => ({date:'2026-12-05',observedCommit:'a'.repeat(40),readmeEvidence:{path:'README.md',blobSha:'b'.repeat(40)},license:license?'MIT':null,licenseEvidence:license?{path:'LICENSE',blobSha:'c'.repeat(40)}:null,scope:'Documentation only'});
function referenced(){const c=build();Object.assign(c.candidates[0],{upstreamHint:'https://github.com/example/research',publicUpstreamObservation:pin()});Object.assign(c.candidates[49],{id:'awesome-quant',upstreamHint:'https://github.com/wilsonfreitas/awesome-quant',publicUpstreamObservation:pin(false),resourceIndex:[{candidateId:'skill-1',url:'https://github.com/example/research',purpose:'Reference method',referenceOnly:true}]});return c;}
test('fixed documentation and license observations do not imply approved versions or entitlement',()=>{const r=inventoryReport(referenced(),routes,{},()=>false);assert.equal(r.pinnedReferenceCount,2);assert.equal(r.observedLicenseFileCount,1);assert.equal(r.resourceReferenceCount,1);assert.equal(r.candidates[0].upstreamReferenceObserved,true);assert.equal(r.candidates[0].upstreamLicenseFileObserved,true);assert.equal(r.candidates[49].upstreamLicenseFileObserved,false);assert.ok(r.candidates.every(x=>!x.upstreamVersionVerified&&!x.externalCallAllowed&&!x.productionEnableAllowed&&!x.externalCostVerified));});
test('invalid pins, fabricated license labels, escaping paths and duplicate or unrelated resource links are refused',()=>{for(const mutate of [c=>c.candidates[0].publicUpstreamObservation.observedCommit='main',c=>c.candidates[0].publicUpstreamObservation.readmeEvidence.path='../README.md',c=>c.candidates[0].publicUpstreamObservation.date='2026-02-30',c=>c.candidates[0].upstreamHint='https://example.com/project',c=>c.candidates[0].publicUpstreamObservation.licenseEvidence=null,c=>c.candidates[49].resourceIndex.push({...c.candidates[49].resourceIndex[0]}),c=>c.candidates[49].resourceIndex[0].url='https://github.com/another/project',c=>c.candidates[49].resourceIndex[0].referenceOnly=false,c=>c.candidates[49].resourceIndex[0].candidateId='unknown']){const c=referenced();mutate(c);assert.throws(()=>validateInventory(c,routes));}});

test('original A17 A23 A28 A39 A44 A45 share registered routes and cannot activate unreviewed external candidates',()=>{
 const {run}=require('../scripts/skills-manager');
 const {assessExternalProposal}=require('../src/core/skill-zero-cost-gate');
 const cfg=require('../config/intelligence-skills.json');
 const expected={
  17:['akshare-em-daily','akshare-em-minute','akshare-sina-minute','akshare-sina-daily','akshare-tencent-daily'],
  23:['baostock'],
  28:['akshare-em-daily','eastmoney-public-history','yfinance','yfinance-hk','tencent-global','sina-global'],
  39:['eastmoney','tencent','sina','eastmoney-public-history','cninfo','eastmoney-financials','eastmoney-stock-flow'],
  44:['eastmoney','tencent','sina'],
  45:['yfinance','sec-edgar','ecb','tencent-global','sina-global']
 };
 const billing=['requiresPayment','requiresPoints','requiresSubscription','requiresBillingAccount','requiresPaymentMethod','trial','autoCharge','usesPaidQuota','quotaExhausted','mayOverage'];
 for(const mode of ['status','plan','verify','all']){
  const report=run([mode]);
  assert.equal(report.candidateCount,51);assert.equal(report.maxNewExternalFeeCny,0);
  assert.deepEqual(report.plannedInstalls,[]);assert.deepEqual(report.plannedExternalCalls,[]);assert.deepEqual(report.plannedEnables,[]);
  assert.equal(report.sourceRouteReview.externalDispatchAllowed,false);
  for(const [number,routeIds] of Object.entries(expected)){
   const c=report.candidates[Number(number)-1],raw=cfg.candidates[Number(number)-1];
   assert.equal(c.number,Number(number));assert.deepEqual(c.routeIds,routeIds);
   assert.equal(c.status,number==='23'?'REUSE_OR_LOCAL_REVIEW_PENDING':'LICENSE_OR_ACCESS_PENDING');
   assert.equal(c.externalProposalDecision.allowed,false);
   assert.equal(c.externalProposalDecision.reason,number==='23'?'NO_APPROVED_EXTERNAL_PROPOSAL':'EXACT_ROUTE_ENTITLEMENT_NOT_VERIFIED');
   assert.equal(c.externalInstallAllowed,false);assert.equal(c.externalCallAllowed,false);assert.equal(c.productionEnableAllowed,false);
   assert.equal(c.exactRouteReview.actualDispatchAllowed,false);assert.equal(c.dataEntitlementVerified,false);
   assert.ok(c.sourceRoutes.every(r=>r.exactRouteAuthorization==='not-verified'&&!r.feeVerified&&!r.actualCallVerified&&!r.productionEnableAllowed));
   for(const action of ['install','update','run','enable']){
    const unverified=assessExternalProposal(raw,{action});
    const claimed={action,feeCny:0,...Object.fromEntries(billing.map(k=>[k,false])),licenseVerified:true,dataAccessVerified:true,permissions:['local-research']};
    for(const proposal of [unverified,assessExternalProposal(raw,claimed),assessExternalProposal(raw,{...claimed,requiresPayment:true}),assessExternalProposal(raw,{...claimed,licenseVerified:false})]){
     assert.equal(proposal.allowed,false);assert.equal(proposal.networkAllowed,false);assert.equal(proposal.installAllowed,false);assert.equal(proposal.productionEnableAllowed,false);
    }
   }
  }
  for(const id of ['eastmoney','tencent','sina']){
   const routes=report.sourceRouteReview.routes.filter(r=>r.id===id);
   assert.equal(routes.length,1);assert.ok(routes[0].candidateIds.includes('a-shares-data')&&routes[0].candidateIds.includes('a-stock-data'));
  }
  const bao=report.candidates[22].sourceRoutes[0];
  assert.equal(bao.access,'guarded-research','do not disable or relabel the existing guarded adapter');
  const global=report.candidates[44].sourceRoutes;
  assert.deepEqual(global.map(r=>r.dataClass),['global-quote','us-disclosure','macro-rates','global-quote','global-index']);
  assert.equal(report.candidates[16].sourceRoutes.filter(r=>r.upstreamGroup==='eastmoney').length,2);
  assert.equal(report.candidates[27].sourceRoutes.filter(r=>r.upstreamGroup==='yahoo-finance').length,2);
  for(const [id,group] of [['tencent-global','tencent'],['sina-global','sina']]){
   const exact=report.sourceRouteReview.routes.filter(r=>r.id===id);
   assert.equal(exact.length,1);assert.equal(exact[0].upstreamGroup,group);assert.equal(exact[0].access,'permission-review');
   assert.deepEqual(exact[0].candidateIds,['alphaear-stock','global-stock-data']);
   assert.equal(exact[0].exactRouteAuthorization,'not-verified');assert.equal(exact[0].actualCallVerified,false);
   assert.equal(exact[0].canTrade,false);
  }
  assert.equal(report.sourceRouteReview.independentPublishersVerified,0);
 }
});

test('B11 repository clone suffix and case aliases cannot register a second candidate',()=>{
 const c=build();
 c.candidates[0].upstreamHint='https://github.com/Example/Research';
 c.candidates[1].upstreamHint='https://github.com/example/research.git';
 assert.throws(()=>validateInventory(c,routes),/Duplicate candidate repository/);
 c.candidates[1].upstreamHint='https://github.com/example/research-other.git';
 assert.doesNotThrow(()=>validateInventory(c,routes));
});
