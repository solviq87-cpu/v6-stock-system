'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fundsObservationView}=require('../src/core/quote-observation-view');
const {marketFrame}=require('../src/core/opportunity-visuals');
const now=Date.parse('2026-12-03T10:00:00+08:00');
const quote=()=>({code:'600000',sector:'隔离资金合同夹具',pct:1,quoteSource:'tencent',mainInflow:100,fundsSource:'ths',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',fundsSourceTimestamp:now-1000,fundsRetrievedAt:now});
for(const field of ['simulated','mock','fixture','synthetic','imported','fundsSynthetic','fundsSourceConflict','fundsConflict'])for(const value of ['true','false',1,0,null])
 test('malformed funds source flag '+field+'='+JSON.stringify(value)+' cannot feed original current market aggregate',()=>{
  const row={...quote(),[field]:value},flow=fundsObservationView(row,now),frame=marketFrame([row],now);
  assert.equal(flow.analysisEligible,false);assert.equal(flow.analysisValue,null);assert.equal(flow.receiptAnalysisEligible,false);
  assert.equal(flow.value,100);assert.equal(flow.quoteAt,now-1000);assert.equal(flow.source,'ths');
  assert.equal(frame.count,1);assert.equal(frame.groups[0].flow,null);assert.equal(frame.mean,1);
 });
test('original supplied-source amounts retain zero, signed values and legal omitted or false flags without granting trade',()=>{
 for(const fundsSource of ['eastmoney','tencent','sina','ths'])for(const mainInflow of [0,-100,100]){
  const row={...quote(),fundsSource,mainInflow};
  for(const declared of [{},Object.fromEntries(['simulated','mock','fixture','synthetic','imported','fundsSynthetic','fundsSourceConflict','fundsConflict'].map(k=>[k,false]))]){
   const flow=fundsObservationView({...row,...declared},now),frame=marketFrame([{...row,...declared}],now);
   assert.equal(flow.analysisValue,mainInflow);assert.equal(flow.canTrade,false);assert.equal(flow.canNotify,false);
   assert.equal(frame.groups[0].flow.amount,mainInflow);
  }
 }
});
