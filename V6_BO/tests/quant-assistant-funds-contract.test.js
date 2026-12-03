'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {projectAssistantStock}=require('../src/core/investment-assistant-message');
const now=Date.parse('2026-12-03T10:00:00+08:00');
const row=()=>({code:'600000',mainInflow:100,fundsSource:'ths',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',fundsSourceTimestamp:now-1000,fundsRetrievedAt:now,volume:2000,amount:20000});
for(const field of ['simulated','mock','fixture','synthetic','imported','fundsSynthetic','fundsSourceConflict','fundsConflict'])for(const value of ['true','false',1,0,null])
 test('original assistant cannot label '+field+'='+JSON.stringify(value)+' as a documented supplier funds estimate',()=>{
  const funds=projectAssistantStock({...row(),[field]:value},{now}).fundsActivity;
  assert.equal(funds.kind,'unknown');assert.equal(funds.value,null);assert.equal(funds.currentValue,null);
  assert.equal(funds.activity.volume,2000);assert.equal(funds.activity.amount,20000);assert.equal(funds.activity.kind,'turnover-proxy');
 });
test('the original assistant preserves stale source-reported estimate distinctly from current analysis and keeps real zero',()=>{
 for(const mainInflow of [0,-100,100]){
  const current=projectAssistantStock({...row(),mainInflow},{now}).fundsActivity;
  const stale=projectAssistantStock({...row(),mainInflow,fundsSourceTimestamp:now-60000},{now}).fundsActivity;
  assert.equal(current.kind,'source-reported-estimate');assert.equal(current.currentValue,mainInflow);
  assert.equal(stale.kind,'source-reported-estimate');assert.equal(stale.value,mainInflow);assert.equal(stale.currentValue,null);assert.equal(stale.freshness,'stale');
 }
});
