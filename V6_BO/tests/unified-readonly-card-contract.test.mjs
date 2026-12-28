import test from 'node:test';
import assert from 'node:assert/strict';
import research from '../src/server/research-interaction-http.js';
import {cardReadIssue} from '../public/nova/card-read-integrity.mjs';
import {verifyCardWithTier} from '../public/nova/muse-card-tier-verify.mjs';
import {simulatedMarker} from '../public/nova/muse-wiring-state.mjs';

const route='/api/research/evidence-workbench';
function templateRead(){
 return {ok:true,result:{
  templates:[],removed:[],researchOnly:true,canTrade:false,canNotify:false,
  accountMutated:false,productionWeightsChanged:false,
  reverseEvidenceContract:research.reverseEvidenceContractFor(),
  taskSchemaReceipt:research.taskSchemaReceiptFor()
 }};
}
function fields(card,payload){
 return verifyCardWithTier(card,{[route]:payload},{role:'edit'}).fieldStates
  .filter(x=>x.route===route).map(x=>[x.field,x.state]);
}
test('只读模板任务枚举不是已执行的回放，空模板不充当记录',()=>{
 const raw=templateRead(),original=structuredClone(raw);
 assert.equal(simulatedMarker(raw),true);
 assert.ok(cardReadIssue('/api/state',raw));
 assert.equal(cardReadIssue(route,raw),null);
 for(const card of ['C24','C40']){
  assert.deepEqual(fields(card,raw),[['ok','ok'],['result','ok'],['result.templates[]','missing']]);
 }
 assert.deepEqual(raw,original);
});
test('模板内容、执行标记、越权及非只读凭据仍拒绝',()=>{
 for(const mutate of [
  r=>r.templates.push({mode:'replay'}),
  r=>r.removed.push({simulated:true}),
  r=>r.mode='replay',
  r=>r.canTrade=true,
  r=>r.taskSchemaReceipt.canNotify=true,
  r=>r.taskSchemaReceipt.status='rejected',
  r=>r.taskSchemaReceipt.reason='other',
  r=>r.taskSchemaReceipt.enums.mode.push('test'),
  r=>r.taskSchemaReceipt.enums.mode.simulated=true,
  r=>r.taskSchemaReceipt.enums.simulated=true,
  r=>r.taskSchemaReceipt.enums.extra={mode:'replay'},
  r=>r.taskSchemaReceipt.enums.mode=['replay','other']
 ]){
  const payload=templateRead();
  mutate(payload.result);
  assert.ok(cardReadIssue(route,payload),String(mutate));
  assert.ok(fields('C24',payload).every(([,state])=>state==='rejected'),String(mutate));
 }
});
test('账户摘要的通知缺档不得算作完整回执',()=>{
 assert.equal(cardReadIssue('/api/decision-center/account-summary',
  {ok:true,summary:{schemaVersion:1,notice:{state:'unavailable'}}}),'rejected');
});

test('C01/C12 retain the governor’s failed transport counts without treating them as a rejected diagnostic',async()=>{
 const {diagnosticAuditReadout:read}=await import('../public/nova/card-read-integrity.mjs');
 const m={scope:'this-governor-instance-since-start',provider:'eastmoney',businessSuccessObserved:false,
   providerEntitlementVerified:false,submitted:2,dispatched:2,rejectedBeforeStart:0,rejectedAfterStart:2,
   circuit:{failures:2,lastFailureStatus:502},transports:{curl:{attempts:2,rejectedTasks:2}}};
 const d={ok:true,at:1797951037414,ts:'2026-12-22T14:50:37.414Z',backoff:{marketRequests:[{provider:m.provider,measurement:m}]}};
 const copy=structuredClone(d),path='/api/diag';
 assert.equal(cardReadIssue(path,d),'rejected');
 const projected=read(d);
 assert.equal(cardReadIssue(path,projected),null);
 assert.deepEqual(d,copy);
 const seen=projected.backoff.marketRequests[0].measurement;
 assert.equal(seen.circuit.previousHttp,502);
 assert.equal(seen.transports.curl.unsuccessfulTasks,2);
 assert.equal(seen.afterStartCount,2);
 for(const id of ['C01','C12']){
   const v=verifyCardWithTier(id,{[path]:projected},{role:'edit'});
   assert.equal(v.fieldStates.find(f=>f.route===path&&f.field==='backoff').state,'ok');
 }
 for(const patch of [{provider:'other'},{scope:'other'},{businessSuccessObserved:true},{rejectedAfterStart:'2'},
   {rejected:true},{revoked:true},{stale:true},{simulated:true},{circuit:{lastFailureStatus:502,ok:false}},
   {transports:{curl:{rejectedTasks:2,revoked:true}}}]){
  const bad=structuredClone(d);
  Object.assign(bad.backoff.marketRequests[0].measurement,patch);
  assert.ok(cardReadIssue(path,read(bad)),JSON.stringify(patch));
 }
 for(const patch of [{ok:false},{error:'denied'},{financial:{error:'unavailable'}},{stale:true}]){
   assert.ok(cardReadIssue(path,read({...d,...patch})),JSON.stringify(patch));
 }
});
