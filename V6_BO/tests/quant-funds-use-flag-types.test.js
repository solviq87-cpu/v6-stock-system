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

test('explicit funds invalidations cannot enter any current, receipt-only or historical supplier estimate consumer',()=>{
 const {projectAssistantFunds}=require('../src/core/investment-assistant-message');
 const base={...quote(),volume:2000,amount:20000};
 const patches=[
  ...['retracted','withdrawn','revoked','invalidated','superseded','expired','fundsRetracted','fundsWithdrawn','fundsRevoked','fundsInvalidated','fundsSuperseded','fundsExpired'].flatMap(k=>[{[k]:true},{[k]:'true'},{[k]:null}]),
  ...['retractedAt','withdrawnAt','revokedAt','invalidatedAt','supersededAt','fundsRetractedAt','fundsWithdrawnAt','fundsRevokedAt','fundsInvalidatedAt','fundsSupersededAt'].map(k=>({[k]:now})),
  ...['fundsEvidenceStatus','fundsStatus','fundsFreshness'].flatMap(k=>['withdrawn','retracted','invalidated','revoked','superseded','expired','conflict','simulation','fixture'].map(v=>({[k]:v})))
 ];
 for(const patch of patches){
  const row={...base,...patch},label=JSON.stringify(patch),flow=fundsObservationView(row,now);
  assert.equal(flow.analysisEligible,false,label);
  assert.equal(flow.analysisValue,null,label);
  assert.equal(flow.receiptAnalysisEligible,false,label);
  assert.equal(flow.reportedEstimateEligible,false,label);
  assert.equal(flow.freshness,'unknown',label);
  assert.equal(flow.value,100,label);
  assert.equal(flow.analysisMissingReason,'invalidated-funds-evidence',label);
  const local=fundsObservationView({...row,fundsSourceTimestamp:null},now);
  assert.equal(local.receiptAnalysisEligible,false,label);
  assert.equal(local.receiptAnalysisValue,null,label);
  const stale=fundsObservationView({...row,fundsSourceTimestamp:now-60000},now);
  assert.equal(stale.reportedEstimateEligible,false,label);
  const assistant=projectAssistantFunds(row,{now});
  assert.equal(assistant.kind,'unknown',label);
  assert.equal(assistant.value,null,label);
  assert.equal(assistant.currentValue,null,label);
  assert.equal(assistant.activity.volume,2000,label);
  const frame=marketFrame([row],now);
  assert.equal(frame.count,1,label);
  assert.equal(frame.groups[0].flow,null,label);
 }
});
test('valid zero, negative, stale and receipt-only funds retain their distinct original evidence contracts',()=>{
 for(const patch of [{mainInflow:0},{mainInflow:-100},{mainInflow:100},{quoteSourceConflict:true,quoteStatus:'conflict'},
  {fundsWithdrawn:false,retracted:false},{fundsSourceTimestamp:null},{fundsSourceTimestamp:now-60000}]){
  const row={...quote(),...patch},flow=fundsObservationView(row,now);
  if(patch.fundsSourceTimestamp===null){
   assert.equal(flow.analysisEligible,false);
   assert.equal(flow.receiptAnalysisEligible,true);
   assert.equal(flow.receiptBasis,'local-receipt-only');
  }else if(patch.fundsSourceTimestamp===now-60000){
   assert.equal(flow.analysisEligible,false);
   assert.equal(flow.reportedEstimateEligible,true);
   assert.equal(flow.freshness,'stale');
  }else{
   assert.equal(flow.analysisEligible,true);
   assert.equal(flow.analysisValue,row.mainInflow);
   assert.equal(flow.reportedEstimateEligible,true);
  }
  assert.equal(flow.canTrade,false);
  assert.equal(flow.canNotify,false);
 }
});
test('funds delay markers survive fresh clocks and cannot feed current aggregates or receipt-only analysis',()=>{
 for(const patch of [{fundsSource:'ths-delayed'},{fundsFreshness:'delayed'},{fundsMode:'15-minute-delay'},
  {fundsStatus:'DELAYED'},{fundsEvidenceStatus:'delayed'}]){
  const row={...quote(),...patch},flow=fundsObservationView(row,now);
  assert.equal(marketFrame([row],now).groups[0].flow,null,JSON.stringify(patch));
  assert.equal(flow.analysisEligible,false);
  assert.equal(flow.value,100);
  assert.equal(flow.quoteAt,row.fundsSourceTimestamp);
  assert.equal(flow.freshness,'stale');
  assert.equal(fundsObservationView({...row,fundsSourceTimestamp:null},now).receiptAnalysisEligible,false);
 }
 assert.equal(fundsObservationView({...quote(),quoteMode:'delayed'},now).analysisValue,100);
});
