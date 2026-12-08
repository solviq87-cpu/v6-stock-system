'use strict';
// Original41 D02, source-contract regressions only; these are not market observations.
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../src/core/research-stage4-crossasset');
const T=Date.parse('2026-01-05T07:00:00Z');
const month=(first,second)=>({symbol:'159915',exchange:'SZSE',decisionAt:T,unit:'万元人民币',frequency:'calendar-month',months:[
 {month:'2025-03',receipt:'a'.repeat(64),availableAt:T-1,row:{symbol:'159915',trackingIndex:'399006',monthlyTurnoverWanCny:first}},
 {month:'2025-04',receipt:'b'.repeat(64),availableAt:T,row:{symbol:'159915',trackingIndex:'399006',monthlyTurnoverWanCny:second}}
]});
test('D02/D04 finite turnover inputs cannot certify a non-finite ratio',()=>{
 const out=R.etfReview([],T,[month(Number.MIN_VALUE,Number.MAX_VALUE)]);
 const row=out.metrics.monthlyComparisons[0];
 assert.equal(row.status,'partial-monthly-evidence');
 assert.equal(row.turnoverRatio,null);
 assert.equal(row.reason,'non-finite-monthly-turnover-ratio');
 assert.equal(out.metrics.monthlyCovered,0);
});
test('D02/D06 null rows preserve the rejected denominator without throwing or claiming preregistration',()=>{
 const out=R.sensitivityReview([{hypothesisId:'declared',direction:'positive',expectedPairIds:['one'],rows:[null,{id:'one'}]}],T).metrics.hypotheses[0];
 assert.equal(out.denominator,2);assert.equal(out.matched,0);assert.equal(out.excluded.length,2);
 assert.equal(out.expectedDenominator,null);assert.equal(out.registeredBeforeObservations,false);
 assert.equal(out.driverVsExcessCorrelation,null);
});
test('D02/D06 malformed hypothesis does not abort other hypotheses',()=>{
 const out=R.sensitivityReview([null,{rows:[]}],T).metrics.hypotheses;
 assert.equal(out.length,2);assert.equal(out[0].denominator,0);assert.equal(out[0].status,'insufficient-matched-evidence');
 assert.equal(out[0].driverVsExcessCorrelation,null);
});
test('D02/D04 ordinary finite ratios and zero numerator retain original semantics',()=>{
 const out=R.etfReview([],T,[month(100,150),month(100,0),month(0,150)]).metrics;
 assert.equal(out.monthlyCovered,2);
 assert.deepEqual(out.monthlyComparisons.map(x=>x.turnoverRatio),[1.5,0,null]);
});
