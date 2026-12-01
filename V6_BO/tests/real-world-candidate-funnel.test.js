'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {scanCoverage}=require('../src/core/candidate-scan-coverage');
test('ambiguous provider rows cannot increase completed screening and scoring coverage',()=>{
 const result=scanCoverage({universe:[{code:'600000',price:10},{code:'600000',price:11},{code:'000001',price:8}],
  prescreened:['600000','000001'],scored:[{code:'600000'},{code:'000001'}]});
 const group=result.groups.find(g=>g.dimension==='exchange'&&g.name==='SSE');
 assert.equal(group.prescreened,0);assert.equal(group.scored,0);
 assert.equal(result.funnel.exclusions['ambiguous-source-security'],1);
 assert.equal(result.funnel.scored,1);
});
test('the funnel reconciles actual input and preserves unexplained omissions as stage observations',()=>{
 const universe=[{code:'600000',price:10},{code:'600001',price:12},{code:'600002',price:0},
  {code:'000001',price:8},{code:600003,price:13}];
 const before=JSON.stringify(universe);
 const result=scanCoverage({universe,prescreened:['600000','600001'],scored:[{code:'600000'},{code:'600000'},{code:'600999'}]});
 assert.equal(result.invalidIdentifiers,1);
 assert.equal(result.funnel.uniqueReceived,4);
 assert.deepEqual(result.funnel.exclusions,{'ambiguous-source-security':0,'price-unavailable':1,'not-prescreened':1,'not-scored':1});
 assert.equal(result.funnel.scored,1);
 assert.equal(result.funnel.scored+Object.values(result.funnel.exclusions).reduce((n,x)=>n+x,0),4);
 assert.equal(result.funnel.anomalies.scoredOutsideUniverse,1);
 assert.equal(result.funnel.anomalies.duplicateScoredRows,1);
 assert.equal(result.funnel.rejectionCauseVerified,false);
 assert.equal(result.expectedListed,null);
 assert.equal(JSON.stringify(universe),before);
});
test('an out-of-order stage cannot silently inflate a completed funnel',()=>{
 const r=scanCoverage({universe:[{code:'600000',price:10}],prescreened:[],scored:[{code:'600000'}]});
 assert.equal(r.funnel.scored,0);
 assert.equal(r.funnel.anomalies.scoredWithoutPrescreen,1);
 assert.equal(r.funnel.exclusions['not-prescreened'],1);
});
