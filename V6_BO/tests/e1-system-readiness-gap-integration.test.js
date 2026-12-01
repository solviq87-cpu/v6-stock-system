'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {buildSystemReadiness}=require('../src/core/system-readiness');
const now=Date.parse('2026-12-01T06:00:00Z');
test('original readiness entry exposes the same gap reasons and times, not simulated completion',()=>{
 const input={now,replica:true,taskRows:{trendScan:{ok:false,done:'fail',lastAttemptAt:now-10,lastSuccessAt:now-100,error:'private error'},bigmoney:{ok:true,done:'yield',lastAttemptAt:now-20,lastSuccessAt:now-20}}};
 const result=buildSystemReadiness(input),ledger=result.evidenceGapLedger;
 assert.equal(ledger.asOf,result.asOf);assert.equal(ledger.componentCount,result.components.length);assert.equal(ledger.dependencyCount,result.dependencies.length);
 const failed=ledger.rows.find(x=>x.componentId==='task/trendScan');
 assert.equal(failed.kind,'recovery-needed');assert.equal(failed.lastAttemptAt,now-10);assert.equal(failed.lastSuccessAt,now-100);
 assert.equal(ledger.rows.some(x=>x.componentId==='task/bigmoney'),false);
 assert.equal(ledger.rows.find(x=>x.componentId==='risk-observation').kind,'not-owner');
 assert.equal(ledger.counts['external-acceptance'],result.dependencies.filter(x=>x.ready!==true).length);
 assert.equal(ledger.canTrade,false);assert.equal(ledger.canNotify,false);assert.equal(ledger.actualDispatch,false);
 assert.doesNotMatch(JSON.stringify(ledger),/private error/);
});
