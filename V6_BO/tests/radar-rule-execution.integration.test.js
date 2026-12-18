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
  const q={code:'600001',name:'正常股份',quoteAt:now,receivedAt:now,quoteSource:'eastmoney',priceBasis:'unadjusted',canTrade:true,
    price:12,pct:1,speed,amount:3e8,turnover:5,floatCap:50e8};
  const checks=createRuleChecks();
  createOpportunityEvaluator({quotes:[q],now})(q,checks);
  assert.equal(checks['radar/market-discovery'],speed===0?'checked-no-hit':'not-checked');
  assert.equal(checks['radar/limit-observation'],'checked-no-hit');
 }
});

test('Radar binds the speed to the current receipt, including a supplemental f22, never a naked fallback return',()=>{
 const {supplementQuoteFields}=require('../src/core/quote-observation-view');
 const {batchDiscoveryCodes}=require('../src/core/monitor-capacity');
 const q={code:'600001',name:'正常股份',quoteAt:now-500,receivedAt:now-300,quoteSource:'tencent',priceBasis:'unadjusted',
  price:12,pct:3,speed:1,amount:3e8,turnover:5,floatCap:50e8,canTrade:true};
 const donor={...q,quoteSource:'eastmoney',speedStatus:'reported',receivedAt:now-100};
 const pair=supplementQuoteFields({...q,speed:null},donor,now,'base-analysis');
 const assessment=(input,evaluate=createOpportunityEvaluator({quotes:[input],now}))=>{
  const checks=createRuleChecks();evaluate(input,checks);return checks['radar/market-discovery'];
 };
 for(const invalid of [q,{...donor,speedStatus:'computed-60s'},{...donor,fieldIssues:{f22:'invalid'}},
   {...pair,speedEvidence:{...pair.speedEvidence,value:2}},{...donor,speedStatus:'missing'}]){
  assert.equal(assessment(invalid),'not-checked');
  assert.deepEqual(batchDiscoveryCodes({rows:[invalid],now,receivedAt:now}),[]);
 }
 assert.equal(assessment(donor),'matched');assert.equal(assessment(pair),'matched');
 const evaluator=createOpportunityEvaluator({quotes:[pair],now});
 assert.equal(assessment({...pair,speedEvidence:null},evaluator),'not-checked');
 const another=supplementQuoteFields({...q,speed:null},{...donor,receivedAt:now},now,'base-analysis');
 assert.notEqual(evaluator.contextFor(pair),createOpportunityEvaluator({quotes:[another],now}).contextFor(another));
 assert.equal(assessment({...donor,speed:0,pct:1}),'checked-no-hit');
});
