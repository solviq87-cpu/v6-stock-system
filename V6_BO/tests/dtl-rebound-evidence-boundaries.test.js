'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {projectReboundDeclineClassification:project}=require('../src/core/observed-market-regime');
const qs={weakReboundMaxPct:3,trendRepairMinPct:5,trueReversalMinPct:10,
 shrinkVolumeRatioMax:0.7,expandVolumeRatioMin:1.5,riskReleaseDeclinePct:-5,
 confirmationSessions:3,breadthConfirmRatioMin:0.6};
const asOf=Date.parse('2026-12-04T16:00:00+08:00');
const sessions=[{tradeDate:'2026-12-01',indexChangePct:-4,amount:200},
 {tradeDate:'2026-12-02',indexChangePct:-2,amount:200},
 {tradeDate:'2026-12-03',indexChangePct:1,amount:80}];
test('22.b conflicting same-day originals cannot select a verdict by input order',()=>{
 const conflict={...sessions[2],indexChangePct:20};
 for(const input of [[...sessions,conflict],[conflict,...sessions]]){
  const r=project({sessions:input,qs,asOf});
  assert.equal(r.classification,'unknown');
  assert.deepEqual(r.duplicateDays,['2026-12-03']);
  assert.equal(r.reason,'session-evidence-invalid-or-duplicate');
 }
});
test('22.b invalid row cannot silently bridge the supplied history into a classification',()=>{
 const r=project({sessions:[...sessions,{tradeDate:'2026-12-04',indexChangePct:NaN}],qs,asOf});
 assert.equal(r.classification,'unknown');assert.equal(r.invalidRows,1);
 assert.equal(r.reason,'session-evidence-invalid-or-duplicate');
});
test('22.b future trade date without receipt time is not historical evidence',()=>{
 const r=project({sessions:sessions.map((r,i)=>({...r,tradeDate:`2026-12-${11+i}`})),qs,asOf});
 assert.equal(r.classification,'unknown');assert.equal(r.sessions,0);assert.equal(r.invalidRows,3);
});
test('22.b first-known clock before its session cannot establish daily evidence',()=>{
 const r=project({sessions:sessions.map(r=>({...r,firstKnownAt:Date.parse('2026-11-30T16:00:00+08:00')})),qs,asOf});
 assert.equal(r.classification,'unknown');assert.equal(r.invalidRows,3);
});
test('22.b clean past measurements retain original classification and research boundary',()=>{
 const r=project({sessions,qs,asOf});assert.equal(r.classification,'weak-rebound');
 assert.equal(r.canTrade,false);assert.equal(r.acceptanceRegistered,false);
});
