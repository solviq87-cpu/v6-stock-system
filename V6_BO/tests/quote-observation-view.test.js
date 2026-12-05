'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {quoteObservationView:view}=require('../src/core/quote-observation-view');
const {dashboardView}=require('../src/core/dashboard-view');
const {riskEvidenceView}=require('../src/core/risk-evidence-view');
const now=Date.parse('2026-11-06T02:00:00Z');
const row={code:'600519',price:10,quoteAt:now-1000,quoteSource:'tencent'};
test('display reports provider time with strict 15-second bounds and never grants trade certification',()=>{
 for(const [at,status] of [[now,'recent-unverified'],[now-15000,'recent-unverified'],[now-15001,'stale'],[now+1,'future']]){
  const r=view({...row,quoteAt:at},now);assert.equal(r.quoteAt,at);assert.equal(r.quoteStatus,status);assert.equal(r.canTrade,false);assert.equal(r.verifiedLive,false);
 }
});
test('missing or malformed original evidence stays unknown despite recent receive times',()=>{
 for(const patch of [{quoteAt:undefined},{quoteAt:0},{quoteAt:now-.5},{quoteAt:String(now)},{quoteSource:' '},{quoteSource:{}},{price:Infinity},{price:0}]){
  assert.equal(view({...row,receivedAt:now,...patch},now).quoteStatus,'unknown');
 }
 assert.throws(()=>view(row,NaN),/时钟/);
});
test('candidate snapshot never borrows timestamp or source from a different full-A or cached price',()=>{
 const state={stocksAt:now,stocks:[row],lastPx:new Map([['600519',{p:10,quoteAt:now,quoteSource:'tencent'}]]),candidatePool:[{code:'600519',price:8,score:90}]};
 const before=structuredClone(state),d=dashboardView(state,null,now);
 assert.equal(d.rows[0].price,8);assert.equal(d.rows[0].quoteAt,null);assert.equal(d.rows[0].quoteStatus,'unknown');assert.equal(d.rows[0].score,90);assert.deepEqual(state,before);
});
test('fresh list receipt does not mask unknown, old or future per-stock observations in risk view',()=>{
 const stocks=[row,{...row,code:'000001',quoteAt:now-16000},{...row,code:'000002',quoteAt:now+1},{code:'000003',price:1},null,{code:'bad',price:1}];
 const r=riskEvidenceView({stocks,stocksAt:now},now);
 assert.deepEqual(r.marketQuotes,{total:4,recent:1,stale:1,future:1,unknown:1,verifiedLive:false});
 assert.equal(r.marketReceivedAt,now);assert.ok(r.reasons.some(x=>x.includes('逐票原时点')));assert.equal(r.canTrade,false);
});
test('snapshot regeneration expires original rows without changing their price or strategy ordering',()=>{
 const state={stocksAt:now,stocks:[row],candidatePool:[row,{...row,code:'000001',price:9}]};
 const a=dashboardView(state,null,now),b=dashboardView(state,null,now+15001);
 assert.equal(a.rows[0].quoteStatus,'recent-unverified');assert.equal(b.rows[0].quoteStatus,'stale');assert.equal(b.riskEvidence.marketQuotes.recent,0);
 assert.deepEqual(b.rows.map(r=>[r.code,r.price]),[['600519',10],['000001',9]]);
});
test('explicit conflicts survive quote snapshots and never grant automatic trade or notification permission',()=>{
 const {quoteUseEligibility:use,quoteSnapshotFields:snapshot}=require('../src/core/quote-observation-view');
 const valid={...row,receivedAt:now,canTrade:true,canNotify:true};
 assert.equal(use(valid,now).canTrade,true);
 for(const patch of [{sourceConflict:true},{conflict:true},{evidenceStatus:'conflict'},{quoteStatus:'conflict'},{tradeDate:'2026-11-05'}]){
  const q={...valid,...patch};
  for(const r of [q,{...valid,...snapshot(q)}]){
   assert.equal(use(r,now).canTrade,false,JSON.stringify(patch));
   assert.equal(use(r,now).canNotify,false,JSON.stringify(patch));
   assert.equal(view(r,now).missingReason,'conflicting-quote-evidence');
   assert.equal(view(r,now).quoteStatus,'unknown');
  }
 }
 assert.equal(use({...valid,sourceConflict:false,conflict:false},now).canTrade,true);
 assert.equal(use({...valid,tradeDate:'2026-11-06'},now).canTrade,true);
});

test('negative quote mode aliases and malformed supplied date survive candidate projection',()=>{
 const {quoteUseEligibility:use,quoteSnapshotFields:snapshot}=require('../src/core/quote-observation-view');
 const valid={...row,receivedAt:now,canTrade:true,canNotify:true,quoteMode:'public-live-unverified'};
 for(const patch of [{mode:'synthetic-market'},{mode:'backtest'},{mode:{kind:'unknown'}},{tradeDate:20261106}]){
  const original={...valid,...patch},copied={...valid,...snapshot(original)};
  for(const q of [original,copied]){
   assert.equal(use(q,now).canTrade,false,JSON.stringify(patch));
   assert.equal(use(q,now).canNotify,false,JSON.stringify(patch));
  }
 }
 assert.equal(use({...valid,mode:'public-live-unverified'},now).canTrade,true);
 assert.equal(use({...valid,mode:'public-unverified'},now).canNotify,true);
});

test('a recent quote crossing China-local midnight is historical, not current; original price and clocks stay intact',()=>{
 const {quoteUseEligibility,quoteSnapshotFields}=require('../src/core/quote-observation-view');
 const at=Date.parse('2026-11-07T00:00:01+08:00'),old=at-2000;
 const q={code:'600519',price:7.76,quoteAt:old,receivedAt:at,quoteSource:'tencent',canTrade:true,canNotify:true};
 for(const original of [q,{...q,...quoteSnapshotFields(q)}]){
  const result=view(original,at);
  assert.equal(result.quoteStatus,'stale');assert.equal(result.missingReason,'different-trade-date');
  assert.equal(result.quoteAt,old);assert.equal(result.receivedAt,at);assert.equal(result.tradeDate,'2026-11-06');
  assert.equal(quoteUseEligibility(original,at).canTrade,false);assert.equal(quoteUseEligibility(original,at).canNotify,false);
 }
 const fresh={...q,quoteAt:at,receivedAt:at,price:10.32};
 assert.equal(view(fresh,at).quoteStatus,'recent-unverified');
 assert.equal(view({...q,sourceConflict:true},at).missingReason,'conflicting-quote-evidence');
});
test('cross-date funds remain dated estimates but cannot enter current analysis; genuine zero stays zero',()=>{
 const {fundsObservationView:funds}=require('../src/core/quote-observation-view');
 const at=Date.parse('2026-11-07T00:00:01+08:00'),old=at-2000;
 const base={mainInflow:0,fundsUnit:'CNY',fundsSource:'eastmoney',fundsSourceTimestamp:old,fundsRetrievedAt:at,fundsMethod:'vendor-order-size-estimate'};
 const result=funds(base,at);
 assert.equal(result.value,0);assert.equal(result.freshness,'stale');assert.equal(result.missingReason,'different-trade-date');
 assert.equal(result.reportedEstimateEligible,true);assert.equal(result.analysisEligible,false);assert.equal(result.analysisValue,null);assert.equal(result.receiptAnalysisEligible,false);
 const current=funds({...base,fundsSourceTimestamp:at},at);assert.equal(current.analysisEligible,true);assert.equal(current.analysisValue,0);
 assert.equal(funds({...base,mainInflow:null},at).analysisValue,null);
});
