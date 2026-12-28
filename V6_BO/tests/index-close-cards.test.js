'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const report=require('../../docs/validation/fayo-1149-indices.json');

test('original index close is bound to a closed scan and original retrieval time',async()=>{
 const {checkedIndexClose}=await import('../public/nova/reference-index-read.mjs');
 const {wire08Rows}=await import('../public/nova/muse-p2a-complex52.mjs');
 const {date:day,clock:now,rows:indices,snapshotId}=report;
 const d={historicalOnly:true,decisionUsable:false,canTrade:false,canNotify:false,liveCertified:false,
   snapshotDay:day,snapshotId,indices,indexObservedAt:now};
 const state={dashboard:d,reviewDashboard:d,closeScan:{snapshotId},localCloseBreadth:{day},
   marketClock:{trading:false,day:new Date(now+28800000).toISOString().slice(0,10)}};
 const verify=s=>wire08Rows({'/api/state':s},{tradeDay:day,now}).get('FD138').state;
 assert.equal(verify(state),'consumed');
 for(const change of [s=>s.dashboard.indices.pop(),s=>s.dashboard.indices[0].price++,
     s=>s.marketClock.trading=true,s=>s.closeScan.snapshotId+='a',s=>s.localCloseBreadth.day='2026-12-17',
     s=>s.dashboard.indices[1].originalTiming.statusAtReceipt='live',s=>s.dashboard.indices[2].receivedAt++,
     s=>s.dashboard.decisionUsable=true,s=>s.dashboard.indices.reverse(),s=>s.dashboard.indexObservedAt++]){
   const bad=structuredClone(state);
   change(bad);
   assert.equal(checkedIndexClose(bad,day,now),null);
   assert.notEqual(verify(bad),'consumed');
 }
});
