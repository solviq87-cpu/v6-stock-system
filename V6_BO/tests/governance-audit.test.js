'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {governanceReport,validateGovernance}=require('../scripts/governance-audit');
const make=()=>({schemaVersion:1,profile:'zero-cost',maxNewExternalFeeCny:0,autoEnable:false,centers:['data','skills','research','verification','business','operations'],items:Array.from({length:50},(_,i)=>({number:i+1,group:'ABCDE'[Math.floor(i/10)],center:'data',requirement:'requirement '+i,acceptance:'runtime evidence required',evidencePaths:['src/core/shared.js',...(i===0?['src/core/missing.js']:[])]})),healthChecks:Array.from({length:20},(_,i)=>({number:i+1,name:'check '+i,items:[i+1]}))});
test('50 governance checks and 20 health references deduplicate local file probes without certifying runtime',()=>{
 const calls=[];const r=governanceReport(make(),p=>{calls.push(p);return !p.endsWith('missing.js');});
 assert.equal(r.itemCount,50);assert.equal(r.healthCheckCount,20);assert.equal(r.uniquePathsChecked,2);assert.equal(calls.length,2);assert.equal(r.sourceReferencesPresent,49);assert.equal(r.acceptedItems,0);assert.equal(r.items[0].status,'SOURCE_REVIEW_PENDING');assert.ok(r.items.every(x=>!x.runtimeVerified&&!x.productionVerified));assert.ok(r.healthChecks.every(x=>x.status==='RUNTIME_EVIDENCE_PENDING'&&!x.productionVerified));
});
test('rejects missing or duplicate IDs, external paths, paid configuration and invalid health references',()=>{
 for(const mutate of [c=>c.items.pop(),c=>c.items[1].number=1,c=>c.items[1].evidencePaths=['src/../config.json'],c=>c.items[1].evidencePaths=['https://vendor.example/paid'],c=>c.maxNewExternalFeeCny=1,c=>c.autoEnable=true,c=>c.healthChecks[0].items=[51],c=>c.healthChecks[0].items=[1,1]]){const c=make();mutate(c);assert.throws(()=>validateGovernance(c));}
});
