'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const page=fs.readFileSync(require.resolve('../public/nova/tianshu.html'),'utf8');
const extract=(start,end)=>{
 const i=page.indexOf('  function '+start+'('),j=page.indexOf('  function '+end+'(',i);
 assert(i>0&&j>i);return page.slice(i,j);
};
const now=Date.parse('2026-12-29T10:00:00+08:00');
const {missingMarket,callbackDeadlineRows,cadenceRetryRows,producerClockRows}=vm.runInNewContext(
 extract('missingMarket','candidateKpi')+extract('producerClockRows','learningNewOutcomeRow')+
 ';({missingMarket,callbackDeadlineRows,cadenceRetryRows,producerClockRows})',{
  marketEvidence:{missingLocalMarket:()=>null},sourceAtOf:()=>null,timeText:String,
  envelope:(data,status,error)=>({data,status,error}),
  Date:class extends Date{static now(){return now;}}
 });
const c={scope:'existing-process-cadence-only',sourceHealthCertified:false,completeSourceCoverage:false,canTrade:false,
 rows:[{key:'limit-up-clock',nextRetryAt:now+21000,status:'callback-rejected',evidenceVerified:false,canTrade:false,headers:'private-header'}]};
const ready={asOf:now,credentials:'private-key',sourceCadenceHealth:c,components:[{id:'market-storage',status:'unknown',path:'private-file'}],
 callbackDeadlines:[{layer:'focus',lastStartedAt:now-1000,nextDueAt:now+4000,businessSuccessCertified:false,status:'callback-returned',raw:'private-log'}]};
const state={authenticated:true,sessionRole:'edit',snapshotSchemaVersion:1,systemReadiness:ready};
const read=(patch={})=>missingMarket({...state,...patch},'no quote').stateReceipt;
test('MD36 authenticated gap retains independent callback and retry clocks without certifying quotes',()=>{
 const r=read();
 assert.equal(r.systemReadiness?.asOf,now);
 assert.match(callbackDeadlineRows(r,now)[0][1],/10:00:04.*不代表已采集/);
 assert.match(cadenceRetryRows(r)[0][1],new RegExp(String(now+21000)));
 assert.match(cadenceRetryRows(r)[0][1],/原回调失败/);
 assert.equal(producerClockRows(r,now).length,0);
 assert.doesNotMatch(JSON.stringify(r),/private-/);
 assert.equal(missingMarket(state,'no quote').status,'error');
 assert.equal(callbackDeadlineRows(r,now+15001).length,0);
 assert.equal(callbackDeadlineRows(r,now-1).length,0);
});
test('MD36 diagnostics never follow a locked, unverified or stale response into a current retry time',()=>{
 for(const patch of [{authenticated:false},{sessionRole:'view'},{sessionRole:null},{locked:true},{readOnly:true},
   {denied:true},{needPassword:true},{snapshotSchemaVersion:0}]){
  const r=read(patch);assert.equal(r.systemReadiness,undefined);
  assert.equal(callbackDeadlineRows(r,now).length,0);
  assert.match(cadenceRetryRows(r)[0][1],/未判定/);
 }
 for(const asOf of [null,0,now-15001,now+1]){
  const r=read({systemReadiness:{...ready,asOf}});
  assert.match(cadenceRetryRows(r)[0][1],/未判定/);
  assert.equal(callbackDeadlineRows(r,now).length,0);
 }
 const bad=read({systemReadiness:{...ready,sourceCadenceHealth:{...c,canTrade:true},callbackDeadlines:[{...ready.callbackDeadlines[0],businessSuccessCertified:true}]}});
 assert.match(cadenceRetryRows(bad)[0][1],/未判定/);
 assert.equal(callbackDeadlineRows(bad,now).length,0);
});
