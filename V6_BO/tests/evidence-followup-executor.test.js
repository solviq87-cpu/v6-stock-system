'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {runEvidenceFollowup}=require('../src/core/evidence-followup-executor');
const {createMarketSourceCadence}=require('../src/core/market-source-cadence');
const demand={schemaVersion:1,market:'CN',dataClass:'a-share-daily',subject:'600000',factKey:'close',scope:'2026-11-30',unit:'CNY',maxAgeMs:10000,minimumGroups:2};
const record=(sourceId,n)=>({...demand,recordType:'observed',sourceId,value:10,rawSha256:String(n).repeat(64),receiptId:'r'+n,revision:'v1',observedAt:900,knownAt:950,receivedAt:1000,validUntil:10000});
function setup({records=[],collect,authorize=()=>true}={}){
 let time=1001,epoch=1;const rows=records.slice(),calls=[],queued=[];
 const cadence=createMarketSourceCadence(()=>time);
 const options={clock:()=>time,ownerEpoch:()=>epoch,authorize,verifyReceipt:()=>true,
  readExisting:async()=>({records:rows.slice()}),cadence,deadlineAt:10000,maxTasks:2,
  routeFor:c=>({key:c.sourceId,session:'session',minIntervalMs:500,collect:async ctx=>{
   calls.push(c.sourceId);if(collect)return collect({ctx,rows,time,changeEpoch:()=>epoch++,advance:()=>time++});
   rows.push(record(c.sourceId,c.sourceId==='baostock'?1:2));time++;
  }}),
  requestReanalysis:async input=>{assert.equal(input.guard(),true);queued.push(input);return {accepted:true};}};
 return {options,rows,calls,queued,changeEpoch:()=>epoch++,advance:()=>time++};
}
test('reuses existing archive then fills only one missing group and requests reanalysis',async()=>{
 const s=setup({records:[record('baostock',1)]});
 const r=await runEvidenceFollowup(demand,s.options);
 assert.deepEqual(s.calls,['eastmoney-public-history']);assert.equal(r.before.catalogueGroupCount,1);
 assert.equal(r.after.catalogueGroupCount,2);assert.equal(r.reanalysisRequested,true);assert.equal(s.queued.length,1);
 assert.equal(r.reanalysisExecuted,false);assert.equal(r.canTrade,false);
});
test('fulfilled collection without verified archive change never manufactures evidence or reanalysis',async()=>{
 const s=setup({collect:async()=>({verified:true,value:10})});
 const r=await runEvidenceFollowup(demand,s.options);
 assert.equal(s.calls.length,2);assert.equal(r.after.activeCount,0);
 assert.equal(r.reanalysisRequested,false);assert.equal(r.attempts.every(a=>a.transport==='fulfilled'),true);
});
test('authorization denies collection before cadence reservation',async()=>{
 const s=setup({authorize:x=>x.action!=='select-source'});
 const r=await runEvidenceFollowup(demand,s.options);
 assert.equal(r.status,'no-authorized-route');assert.equal(r.attempts.length,0);assert.equal(s.calls.length,0);
});
test('role epoch changed after callback cannot reread archive or request analysis',async()=>{
 const s=setup({collect:async({rows,changeEpoch})=>{rows.push(record('baostock',1));changeEpoch();}});
 const r=await runEvidenceFollowup(demand,s.options);
 assert.equal(r.status,'owner-or-budget-invalid');assert.equal(r.after.activeCount,0);
 assert.equal(r.reanalysisRequested,false);assert.equal(s.calls.length,1);
});
test('unverified archive stays missing and repeated invocations respect shared cooldown',async()=>{
 const s=setup();s.options.verifyReceipt=()=>false;
 const first=await runEvidenceFollowup(demand,s.options);
 assert.equal(first.after.activeCount,0);
 const second=await runEvidenceFollowup(demand,s.options);
 assert.equal(second.after.activeCount,0);assert.equal(s.calls.length,2);
 assert.equal(second.attempts.every(a=>a.reused&&!a.dispatched),true);
});
