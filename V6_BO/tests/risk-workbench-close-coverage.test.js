'use strict';

const assert=require('node:assert/strict');
const test=require('node:test');
const {riskWorkbenchCloseCoverage}=require('../src/core/risk-workbench-close-coverage');

const day='2026-12-18';
const quoteAt=Date.parse(day+'T15:00:30+08:00');
const now=quoteAt+48*3600000;
const quote={code:'000001',price:12,tradeDate:day,quoteSource:'tencent',priceBasis:'unadjusted',quoteAt,
  receivedAt:quoteAt+2000,quoteMode:'public-live-unverified',canTrade:false,canNotify:false};

test('dated risk coverage preserves timestamps and refuses ineligible inputs',async()=>{
  const {riskCloseCoverageFacts}=await import('../public/nova/risk-audit.mjs');
  const coverage=riskWorkbenchCloseCoverage([quote],now);
  assert.deepEqual(coverage,{source:'tencent',day,sampleCount:1,latestQuoteAt:quoteAt,latestReceivedAt:quote.receivedAt,
    asOf:now,historicalOnly:true,canTrade:false,canNotify:false});
  assert.match(riskCloseCoverageFacts(coverage,now)[0],/2026-12-18.*1 条/);
  assert.deepEqual(riskCloseCoverageFacts(coverage,now+1),[]);
  for(const attempt of [[quote,quote],[{...quote,canTrade:true}],[{...quote,receivedAt:now+1}],
    [{...quote,sourceConflict:true}],[{...quote,simulated:true}],[{...quote,tradeDate:'2026-12-17'}],[]])
    assert.equal(riskWorkbenchCloseCoverage(attempt,now),null);
});

test('card diagnostics keep incomplete risk and require the same account, symbol and permissions',async()=>{
  const {riskAuditReadout}=await import('../public/nova/risk-audit.mjs');
  const raw={ok:true,result:{protocol:'fayo-risk-workbench-v1',account:{id:'pool'},generatedAt:now,selectedCode:'000001',
    risks:[{id:'risk-1'}],summary:{status:'incomplete-evidence',unknown:1,actionable:0},readOnly:true,
    canTrade:false,writesAccount:false,instance:{role:'primary'}}};
  assert.ok(riskAuditReadout(raw,'000001').some(line=>line.includes('风险证据不完整')));
  assert.deepEqual(riskAuditReadout(raw,'000002'),[]);
  assert.deepEqual(riskAuditReadout({...raw,locked:true},'000001'),[]);
  assert.deepEqual(riskAuditReadout({...raw,simulated:true},'000001'),[]);
  assert.deepEqual(riskAuditReadout({...raw,result:{...raw.result,canTrade:true}},'000001'),[]);
});
