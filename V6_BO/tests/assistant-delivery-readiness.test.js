'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {assistantDeliveryReadiness:readiness}=require('../src/server/assistant-delivery-readiness');
const {pathToFileURL}=require('node:url');
const ui=import(pathToFileURL(require.resolve('../public/nova/investment-assistant-view.mjs')).href);
const input=()=>({configured:true,preferences:{enabled:true},rules:{available:true,sourceKind:'repository-rule-catalog',
  readiness:{schemaVersion:1,scope:'scheduled-report-policy-prerequisites',ready:false,
    blockerCodes:['FINAL_MESSAGE_REVIEWS_MISSING','APPROVED_TIMING_POLICY_MISSING','RULE_ACTIVE_RESERVATION_UNSUPPORTED']}},
  preview:{authorityReady:true,reports:[]},session:{calendarKnown:true},historyStatus:'available'});

test('saved enabled settings explain blocked reports outside a due slot without claiming a delivery',async()=>{
  const before=input(),original=JSON.stringify(before),result=readiness(before);
  assert.equal(result.state,'blocked');assert.equal(result.configured,true);assert.equal(result.enabled,true);
  assert.equal(result.legacyDigestSuppressed,true);assert.equal(result.prerequisitesReady,false);
  assert.ok(result.blockerCodes.includes('FINAL_MESSAGE_REVIEWS_MISSING'));
  assert.ok(result.blockerCodes.includes('RULE_ACTIVE_RESERVATION_UNSUPPORTED'));
  assert.equal(result.messageApproved,false);assert.equal(result.gatewayAccepted,false);assert.equal(result.receiverConfirmed,false);
  assert.equal(JSON.stringify(before),original);assert.ok(Object.isFrozen(result.blockerCodes));
  const summary=(await ui).assistantReadinessSummary({deliveryReadiness:result});
  assert.equal(summary.title,'设置已启用，摘要暂不能发送');
  assert.ok(summary.details.some(value=>value.includes('最终摘要')));
  assert.ok(summary.details.some(value=>value.includes('原摘要不会自动恢复')));
});
test('module presence or callbacks alone cannot turn missing prerequisites into ready',()=>{
  for(const rules of [undefined,{available:true},{available:true,evidenceAdapterReady:true},
    {available:true,readiness:{ready:true}},{available:true,readiness:{schemaVersion:1,scope:'wrong',ready:true}}]){
    const result=readiness({...input(),rules});assert.equal(result.state,'blocked');
    assert.equal(result.prerequisitesReady,false);assert.equal(result.messageApproved,false);
  }
});
test('a prerequisite-ready isolated fixture remains blocked and messages require their own review',()=>{
  const ready={schemaVersion:1,scope:'scheduled-report-policy-prerequisites',ready:true,blockerCodes:[]};
  const fixture=readiness({...input(),rules:{available:true,sourceKind:'isolated-fixture',readiness:ready}});
  assert.equal(fixture.state,'blocked');assert.ok(fixture.blockerCodes.includes('ISOLATED_RULES_NOT_PRODUCTION'));
  const result=readiness({...input(),rules:{available:true,sourceKind:'repository-rule-catalog',readiness:ready}});
  assert.equal(result.state,'awaiting-report-review');assert.equal(result.prerequisitesReady,true);
  assert.equal(result.messageApproved,false);assert.equal(result.gatewayAccepted,false);
});
test('calendar, history and private authority failures are separately visible without reading or writing anything',()=>{
  const result=readiness({...input(),preview:null,session:{calendarKnown:false},historyStatus:'unavailable'});
  for(const code of ['PRIVATE_AUTHORITY_UNAVAILABLE','TRADING_CALENDAR_UNAVAILABLE','DELIVERY_HISTORY_UNAVAILABLE'])
    assert.ok(result.blockerCodes.includes(code));
  assert.equal(result.state,'blocked');
});
test('disabled and never-configured states preserve the original distinction for legacy digests',async()=>{
  const disabled=readiness({...input(),preferences:{enabled:false}}),legacy=readiness({...input(),configured:false,preferences:{enabled:false}});
  assert.equal(disabled.state,'disabled');assert.equal(disabled.legacyDigestSuppressed,true);
  assert.equal(legacy.state,'unconfigured');assert.equal(legacy.legacyDigestSuppressed,false);
  const summary=(await ui).assistantReadinessSummary({deliveryReadiness:legacy});
  assert.ok(summary.details.every(value=>!value.includes('原摘要不会自动恢复')));
});
test('UI does not expose opaque policy reasons or pretend older servers reported readiness',async()=>{
  const {assistantReadinessSummary}=await ui;
  assert.equal(assistantReadinessSummary({rules:{available:true}}).state,'unknown');
  const result=readiness({...input(),rules:{...input().rules,readiness:{...input().rules.readiness,
    blockerCodes:['FINAL_MESSAGE_REVIEWS_MISSING','FINAL_MESSAGE_REVIEWS_MISSING','https://secret.invalid/token']}}});
  assert.equal(result.blockerCodes.filter(code=>code==='FINAL_MESSAGE_REVIEWS_MISSING').length,1);
  assert.doesNotMatch(JSON.stringify(result),/secret/);
  const summary=assistantReadinessSummary({deliveryReadiness:{...result,blockerCodes:['PRIVATE_SENTINEL']}});
  assert.doesNotMatch(JSON.stringify(summary),/PRIVATE_SENTINEL/);
});
