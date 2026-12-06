'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process'),path=require('node:path');
const {readResourceIndex,projectResourceIndex}=require('../src/core/quant-resource-index');
const {run}=require('../scripts/skills-manager');
test('A50 reads actual 51-candidate registry, returns deduplicated pinned resource references without granting authority',()=>{
 const r=readResourceIndex(),config=require('../config/intelligence-skills.json'),refs=config.candidates.find(c=>c.id==='awesome-quant').resourceIndex;
 assert.equal(r.registeredCount,refs.length);assert.equal(r.matchedCount,refs.length);
 assert.equal(r.catalog.observation.licenseFile,null);
 assert.equal(new Set(r.entries.map(e=>e.candidateId)).size,refs.length);
 assert.equal(new Set(r.entries.map(e=>e.url.toLowerCase())).size,refs.length);
 for(const e of r.entries){
  const c=config.candidates.find(x=>x.id===e.candidateId);
  assert.equal(e.observation.commit,c.publicUpstreamObservation.observedCommit);
  assert.equal(e.observation.licenseFile.blobSha,c.publicUpstreamObservation.licenseEvidence.blobSha);
  for(const flag of ['softwareLicenseVerified','dataEntitlementVerified','externalCostVerified','externalInstallAllowed','externalCallAllowed','productionEnableAllowed'])assert.equal(e[flag],false);
 }
 assert.equal(r.canTrade,false);assert.equal(r.canNotify,false);assert.equal(r.externalDispatchAllowed,false);
 assert.equal(r.maxNewExternalFeeCny,0);
});
test('A50 query searches literal text and keeps blocked data entitlement explicit',()=>{
 const a=readResourceIndex({query:'YFINANCE'});assert.equal(a.matchedCount,1);
 assert.equal(a.entries[0].candidateId,'yfinance');assert.equal(a.entries[0].dataEntitlementVerified,false);
 assert.equal(readResourceIndex({query:'样本外'}).entries[0].candidateId,'qlib');
 assert.equal(readResourceIndex({query:'[not-a-regexp]'}).matchedCount,0);
});
test('A50 historical cutoff does not use same-day observations or undated CI receipts',()=>{
 const r=readResourceIndex(),day=r.catalog.observation.date;
 assert.equal(readResourceIndex({asOfDate:day}).catalog,null);
 assert.equal(readResourceIndex({asOfDate:day}).matchedCount,0);
 const next=new Date(Date.parse(day)+86400000).toISOString().slice(0,10);
 const historical=readResourceIndex({asOfDate:next});
 assert.ok(historical.matchedCount>0);assert.ok(historical.entries.every(e=>e.localReview===null));
 for(const date of ['2026-02-30','2026-2-01','2026-12-05T00:00:00Z'])assert.throws(()=>readResourceIndex({asOfDate:date}));
});
test('A50 rejects duplicate resources and does not mutate manager results',()=>{
 const r=run(['status']),before=JSON.stringify(r);projectResourceIndex(r,{query:'回测'});assert.equal(JSON.stringify(r),before);
 const c=r.candidates.find(x=>x.id==='awesome-quant');c.resourceIndex=[...c.resourceIndex,c.resourceIndex[0]];
 assert.throws(()=>projectResourceIndex(r),/invalid resource link/);
});
test('A50 existing learning CLI invokes real local resource reader without model probe',()=>{
 const cli=path.join(__dirname,'../scripts/learning-runtime-preflight.js');
 const result=spawnSync(process.execPath,[cli,'--resources','yfinance'],{encoding:'utf8',timeout:15000});
 assert.equal(result.status,0,result.stderr);const r=JSON.parse(result.stdout);
 assert.equal(r.mode,'fayo-local-quant-resource-index');assert.equal(r.matchedCount,1);
 assert.equal(r.entries[0].candidateId,'yfinance');assert.equal(r.externalDispatchAllowed,false);
 const bad=spawnSync(process.execPath,[cli,'--resources','x','--probe-model'],{encoding:'utf8',timeout:15000});
 assert.equal(bad.status,1);assert.equal(JSON.parse(bad.stdout).status,'invalid-request');
});
