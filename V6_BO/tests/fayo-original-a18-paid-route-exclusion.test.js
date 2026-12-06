'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const cfg=require('../config/intelligence-skills.json');
const {validateInventory,inventoryReport}=require('../scripts/skills-manager');
const {registeredSourceRows,sourceLineage}=require('../src/core/data-source-lineage');
const {assessExternalProposal}=require('../src/core/skill-zero-cost-gate');
const scripts=require('../package.json').scripts;
const routes=registeredSourceRows(),candidate=cfg.candidates[17];
const billing=['requiresPayment','requiresPoints','requiresSubscription','requiresBillingAccount','requiresPaymentMethod','trial','autoCharge','usesPaidQuota','quotaExhausted','mayOverage'];
const zero={feeCny:0,...Object.fromEntries(billing.map(k=>[k,false])),licenseVerified:true,dataAccessVerified:true,permissions:['read-public-evidence','local-research']};
function denied(d){
 for(const k of ['allowed','networkAllowed','installAllowed','productionEnableAllowed','canTrade','canNotify'])assert.equal(d[k],false,k);
}
test('A18 actual Tushare registry keeps unverified credential-dependent routes disabled in every original preview mode',()=>{
 assert.equal(candidate.number,18);assert.equal(candidate.id,'tushare-data');
 assert.equal(candidate.policy,'source-pending');
 assert.equal(candidate.externalServicePolicy,'EXCLUDE_PAID_POINTS_AND_UNVERIFIED_ROUTES');
 assert.deepEqual(candidate.routeIds,['tushare']);
 const source=sourceLineage('tushare');
 assert.equal(source.known,true);assert.equal(source.access,'credentials-required');assert.equal(source.adapter,'candidate');
 assert.equal(source.active,false);assert.equal(source.canTrade,false);
 for(const mode of ['status','plan','verify','all']){
  const r=inventoryReport(cfg,routes,scripts,()=>false,mode),c=r.candidates[17];
  assert.equal(r.candidateCount,51);assert.equal(r.maxNewExternalFeeCny,0);
  assert.deepEqual(r.plannedExternalCalls,[]);assert.deepEqual(r.plannedInstalls,[]);assert.deepEqual(r.plannedEnables,[]);
  assert.equal(c.status,'LICENSE_OR_ACCESS_PENDING');assert.equal(c.paidComponentsExcluded,true);
  assert.equal(c.externalCostVerified,false);assert.equal(c.dataEntitlementVerified,false);assert.equal(c.externalCallAllowed,false);
  assert.equal(c.sourceRoutes.length,1);assert.equal(c.sourceRoutes[0].exactRouteAuthorization,'not-verified');
  denied(c.externalProposalDecision);
 }
});
test('A18 actual Tushare candidate rejects payment, points, trial, billing and self-certified free entitlement before any external action',()=>{
 for(const action of ['install','update','run','enable']){
  for(const key of billing){const d=assessExternalProposal(candidate,{...zero,action,[key]:true});denied(d);assert.equal(d.status,'EXCLUDED_PAID');}
  for(const patch of [{feeCny:1},{feeCny:null},{requiresPoints:undefined},{dataAccessVerified:false},{}])denied(assessExternalProposal(candidate,{...zero,action,...patch}));
 }
});
test('B11 seven repeated project names share canonical IDs and existing quote routes are registered once without claiming runtime deduplication',()=>{
 const aliases=validateInventory(cfg,routes),norm=x=>x.toLowerCase().replace(/[^a-z0-9]/g,'');
 for(const [name,id] of [['TradingAgents','trading-agents'],['OpenBB','openbb'],['daily-stock-analysis','daily-stock-analysis'],['Qlib','qlib'],['VeighNa','vnpy'],['Vibe Trading','vibe-trading'],['FinceptTerminal','fincept-terminal']])assert.equal(aliases.get(norm(name)),id);
 const r=inventoryReport(cfg,routes,scripts,()=>false);
 for(const id of ['eastmoney','tencent','sina']){
  const rows=r.sourceRouteReview.routes.filter(x=>x.id===id);
  assert.equal(rows.length,1);
  for(const n of [20,39,44])assert.ok(rows[0].candidateIds.includes(cfg.candidates[n-1].id));
  assert.equal(rows[0].actualCallVerified,false);
 }
 assert.equal(r.sourceRouteReview.externalDispatchAllowed,false);
});
