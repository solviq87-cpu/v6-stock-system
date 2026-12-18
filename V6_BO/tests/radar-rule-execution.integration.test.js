'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createOpportunityEvaluator}=require('../src/strategy/opportunity-observations');
const {createRuleChecks,createRadarRuleBatch}=require('../src/core/radar-rule-execution');
const {projectRadarScan}=require('../src/core/radar-scan-readout');
const now=Date.parse('2026-12-04T02:30:00Z'),day='2026-12-04';
test('original evaluator early safety gate leaves original rule branches unexecuted',()=>{
 const q={code:'600001',name:'正常股份',suspended:true,quoteAt:now,pct:3,price:12,amount:3e8,turnover:5,floatCap:50e8};
 const evaluate=createOpportunityEvaluator({quotes:[q],now});
 const checks=createRuleChecks();
 assert.deepEqual(evaluate(q,checks),evaluate(q));
 assert.ok(Object.values(checks).every(v=>v==='not-checked'));
});
test('original evaluator without historical bars preserves matches and leaves history branches unexecuted',()=>{
 const q={code:'600001',name:'正常股份',quoteAt:now,pct:1,price:12,amount:3e8,turnover:5,floatCap:50e8};
 const evaluate=createOpportunityEvaluator({quotes:[q],now});
 const checks=createRuleChecks();
 assert.deepEqual(evaluate(q,checks),evaluate(q));
 assert.equal(checks['radar/prior-high'],'not-checked');
 assert.equal(checks['radar/small-up'],'not-checked');
 assert.equal(checks['radar/flow-trend'],'not-checked');
 assert.equal(checks['radar/limit-observation'],'checked-no-hit');
});
test('rule execution receipt readback stays bound to original public batch',()=>{
 const batch=createRadarRuleBatch(1);batch.record('600001','evaluated',createRuleChecks());
 const receipt={day,checkedAt:now,received:1,qualified:1,scope:'original-monitor-input',fullMarketCertified:false,ruleExecution:batch.finish()};
 const r=projectRadarScan({day,now,receipt,items:[]});
 assert.equal(r.lastBatch.ruleExecution.modes.evaluated,1);assert.equal(r.lastBatch.ruleExecution.rules[0].notChecked,1);
 assert.equal(projectRadarScan({day,now,receipt:{...receipt,received:2},items:[]}).lastBatch.ruleExecution,null);
 assert.equal(projectRadarScan({day:'2026-12-03',now,receipt,items:[]}).lastBatch,null);
});
test('a missing source speed cannot be recorded as a negative screening result, real zero can',()=>{
 for(const speed of [null,undefined,0]){
  const q={code:'600001',name:'正常股份',quoteAt:now,receivedAt:now,quoteSource:'tencent',canTrade:true,
    price:12,pct:1,speed,amount:3e8,turnover:5,floatCap:50e8};
  const checks=createRuleChecks();
  createOpportunityEvaluator({quotes:[q],now})(q,checks);
  assert.equal(checks['radar/market-discovery'],speed===0?'checked-no-hit':'not-checked');
  assert.equal(checks['radar/limit-observation'],'checked-no-hit');
 }
});
