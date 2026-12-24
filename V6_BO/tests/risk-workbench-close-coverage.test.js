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
  const {buildRiskWorkbench,filterRiskWorkbench}=require('../src/core/risk-workbench');
  const full=buildRiskWorkbench({accountId:'pool',now,
    market:{conflicts:[{code:'600000',status:'source-conflict',checkedAt:now}]}});
  const raw={ok:true,result:filterRiskWorkbench(full,'000001')};
  assert.equal(raw.result.summary.actionable,0);
  assert.equal(raw.result.accountSummary.actionable,1);
  assert.match(riskAuditReadout(raw,'000001').join(' '),/账户汇总 · 待处理 1 项.*暂无本股专属风险记录/);
  const selected={ok:true,result:filterRiskWorkbench(full,'600000')};
  assert.match(riskAuditReadout(selected,'600000').join(' '),/本股专属 · 待处理 1 项/);
  for(const field of ['securitySummary','accountSummary']){
    assert.deepEqual(riskAuditReadout({...raw,result:{...raw.result,[field]:null}},'000001'),[]);
  }
  assert.ok(riskAuditReadout(raw,'000001').some(line=>line.includes('风险证据不完整')));
  assert.deepEqual(riskAuditReadout(raw,'000002'),[]);
  assert.deepEqual(riskAuditReadout({...raw,locked:true},'000001'),[]);
  assert.deepEqual(riskAuditReadout({...raw,simulated:true},'000001'),[]);
  assert.deepEqual(riskAuditReadout({...raw,result:{...raw.result,canTrade:true}},'000001'),[]);
});
