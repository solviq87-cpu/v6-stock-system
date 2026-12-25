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
