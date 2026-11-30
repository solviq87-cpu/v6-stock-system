'use strict';

// Synthetic isolation only; a callback here is not an actual production
// reservation approval. Contradictory projections must fail before callbacks.
const test=require('node:test'),assert=require('node:assert/strict');
const catalog=require('../src/core/push-rules');
const {fixture}=require('./helpers/push-rule-fixture');

function accountless(f,foreign){
  f.input.context.accountId=null;
  for(const rec of Object.values(f.records))rec.accountId=null;
  if(foreign)f.input.context.previousDeliveries[0].accountId='other-account';
  else delete f.input.context.previousDeliveries[0].accountId;
  f.seal();
}
const cases=[
  ['exact queue','A05.01',null,'allow',true,1],
  ['no verifier','A05.01',null,'deny',false,0],
  ['contradictory rejected row','A05.01',f=>f.input.context.previousDeliveries.push({...f.input.context.previousDeliveries[0],status:'rejected'}),'deny',true,0],
  ['wrong lifecycle stage','A05.01',f=>{f.input.context.previousDeliveries[0].change='update';},'deny',true,0],
  ['missing lifecycle stage','A05.01',f=>{delete f.input.context.previousDeliveries[0].change;},'deny',true,0],
  ['foreign account on accountless report','B01.01',f=>accountless(f,true),'deny',true,0],
  ['exact accountless report','B01.01',f=>accountless(f,false),'allow',true,1],
  ['accepted cannot continue','A05.01',f=>{f.input.context.previousDeliveries[0].status='accepted';},'deny',true,0],
  ['two occupied rows','A05.01',f=>f.input.context.previousDeliveries.push({...f.input.context.previousDeliveries[0]}),'deny',true,0],
  ['newer occupied version','A05.01',f=>f.input.context.previousDeliveries.push({...f.input.context.previousDeliveries[0],eventVersion:2}),'deny',true,1],
  ['exact sending projection','A05.01',f=>{f.input.context.previousDeliveries[0].status='unknown';},'allow',true,1]
];
for(const [name,rule,edit,decision,verify,expectedCalls] of cases){
  test('H01 reservation history integrity: '+name,()=>{
    const f=fixture(rule);
    f.input.context.previousDeliveries=[f.delivery({messageId:f.input.message.id,status:'queued',change:f.input.message.change})];
    edit?.(f);
    const before=JSON.stringify(f.input);
    let calls=0;
    const result=catalog.evaluatePushRules(f.input,{...f.options,...(verify?{verifyReservationContinuation:()=>{calls++;return true;}}:{})});
    assert.equal(result.decision,decision,JSON.stringify(result.reasons));
    assert.equal(calls,expectedCalls);
    if(decision==='deny')assert.ok(result.reasons.some(row=>row.code===(name==='newer occupied version'?'SUPERSEDED_EVENT_VERSION':'DUPLICATE_EVENT_VERSION')));
    assert.equal(JSON.stringify(f.input),before);
    assert.equal(result.canExecute,false);
    assert.equal(result.deliveryVerified,false);
    assert.equal(result.requiresFinalRecheck,true);
  });
}
