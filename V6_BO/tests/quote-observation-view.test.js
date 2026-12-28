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
 // B04: the original delay declaration must survive the shared projection,
 // without borrowing a new clock or granting current-price use.
 for(const patch of [{mode:'delayed'},{quoteMode:'15-minute-delay'},{quoteStatus:'delayed'},
  {quoteFreshness:'delayed'},{freshness:'delayed'},{evidenceStatus:'delayed'},{quoteSource:'tencent-delayed'}]){
  const original={...valid,...patch},copied={...valid,...snapshot(original)};
  for(const q of [original,copied]){
   const v=view(q,now);
   assert.equal(v.mode,'delayed',JSON.stringify(patch));assert.equal(v.quoteStatus,'unknown');
   assert.equal(v.missingReason,'declared-delayed-quote');assert.equal(v.quoteAt,valid.quoteAt);
   assert.equal(v.receivedAt,valid.receivedAt);assert.equal(use(q,now).canTrade,false);
   assert.equal(use(q,now).canNotify,false);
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

test('generic clocks cannot qualify funds carried beside a price observation',()=>{
 const {fundsObservationView:funds}=require('../src/core/quote-observation-view');
 const clocks={sourceTimestamp:now-1000,retrievedAt:now};
 const base={mainInflow:0,fundsUnit:'CNY',fundsSource:'eastmoney',...clocks};
 for(const fundsMethod of ['vendor-order-size-estimate','vendor-active-order-estimate']){
  for(const quote of [{price:10},{quoteSource:'tencent'},{quoteAt:now-1000,receivedAt:now}]){
   for(const missing of [{},{fundsSourceTimestamp:null,fundsRetrievedAt:null}]){
    const flow=funds({...base,...quote,...missing,fundsMethod},now);
    assert.equal(flow.quoteAt,null);assert.equal(flow.receivedAt,null);assert.equal(flow.value,0);
    assert.equal(flow.analysisValue,null);assert.equal(flow.receiptAnalysisValue,null);
    assert.equal(flow.reportedEstimateEligible,false);assert.equal(flow.missingReason,'missing-original-funds-time');
   }
   const originalOnly=funds({...base,...quote,fundsMethod,fundsSourceTimestamp:clocks.sourceTimestamp},now);
   assert.equal(originalOnly.receivedAt,null);assert.equal(originalOnly.missingReason,'missing-received-time');
   assert.equal(originalOnly.reportedEstimateEligible,false);assert.equal(originalOnly.receiptAnalysisEligible,false);
   const receiptOnly=funds({...base,...quote,fundsMethod,fundsRetrievedAt:now},now);
   assert.equal(receiptOnly.quoteAt,null);assert.equal(receiptOnly.analysisValue,null);
   assert.equal(receiptOnly.reportedEstimateEligible,false);assert.equal(receiptOnly.receiptBasis,'local-receipt-only');
   assert.equal(receiptOnly.receiptAnalysisValue,0);
  }
 }
});

test('legacy funds receipts and independently timed flows preserve their original clocks',()=>{
 const {fundsObservationView:funds}=require('../src/core/quote-observation-view');
 const legacy={mainInflow:0,unit:'CNY',source:'eastmoney',fundsMethod:'vendor-order-size-estimate',
   sourceTimestamp:now-15000,retrievedAt:now-15000};
 const standalone=funds(legacy,now);
 assert.equal(standalone.analysisValue,0);assert.equal(standalone.receiptAnalysisValue,0);
 assert.equal(standalone.reportedEstimateEligible,true);
 assert.equal(funds({...legacy,fundsRetrievedAt:null},now).receiptAnalysisEligible,false);
 const untimed=funds({...legacy,fundsSourceTimestamp:null},now);
 assert.equal(untimed.analysisValue,null);assert.equal(untimed.receiptBasis,'local-receipt-only');
 assert.equal(untimed.reportedEstimateEligible,false);
 const mixed={...legacy,price:10,quoteSource:'tencent',quoteAt:now-1000,receivedAt:now,
   fundsSourceTimestamp:legacy.sourceTimestamp,fundsRetrievedAt:legacy.retrievedAt};
 const independent=funds(mixed,now);
 assert.equal(independent.analysisValue,0);assert.equal(independent.quoteAt,legacy.sourceTimestamp);
 assert.equal(independent.receivedAt,legacy.retrievedAt);
 const expired=funds(mixed,now+1);
 assert.equal(expired.analysisValue,null);assert.equal(expired.receiptAnalysisValue,null);
 assert.equal(expired.reportedEstimateEligible,true);
});

test('explicit non-market price bases cannot be counted as fresh market quotes across display and risk evidence',()=>{
 const {quoteUseEligibility}=require('../src/core/quote-observation-view');
 const valid={...row,price:10.32,receivedAt:now,canTrade:true,canNotify:true};
 const invalid=[
  ...['simulated','readOnlyBackup','imported','fixture','mock','synthetic'].flatMap(k=>[{[k]:true},{[k]:'true'},{[k]:null}]),
  ...['quoteMode','mode'].flatMap(k=>['simulated','historical','carried-mark','cost-basis','fixture','research-only','backtest'].map(v=>({[k]:v}))),
  ...['priceBasis','adjustment','adjust','priceAdjustment'].flatMap(k=>['qfq','hfq',null].map(v=>({[k]:v}))),
  ...['tencent-mock','fixture-feed','test-feed','synthetic-feed','imported-feed','readOnlyBackup','simulated-tencent'].map(quoteSource=>({quoteSource}))
 ];
 for(const patch of invalid){
  const sample={...valid,...patch},state={stocksAt:now,stocks:[sample],candidatePool:[sample]};
  const observation=view(sample,now);
  assert.equal(observation.quoteStatus,'unknown',JSON.stringify(patch));
  assert.equal(observation.missingReason,'observation-only-source',JSON.stringify(patch));
  assert.equal(quoteUseEligibility(sample,now).canTrade,false);
  assert.equal(quoteUseEligibility(sample,now).canNotify,false);
  const risk=riskEvidenceView(state,now);
  assert.equal(risk.marketQuotes.recent,0);
  assert.equal(risk.marketQuotes.unknown,1);
  const dashboard=dashboardView(state,null,now);
  assert.equal(dashboard.rows[0].quoteStatus,'unknown');
  assert.equal(dashboard.rows[0].price,10.32);
  assert.equal(dashboard.rows[0].currentQuote,null);
 }
});
test('ordinary observed prices and dated historical marks keep their distinct display semantics',()=>{
 const valid={...row,price:10.32,receivedAt:now,canTrade:true,canNotify:true};
 for(const patch of [{},{quoteMode:'public-live-unverified'},{quoteMode:'index-observation',canTrade:false},
   {priceBasis:'unadjusted'},{simulated:false,imported:false,readOnlyBackup:false},{quoteSource:'sina',source:'sina'},
   {quoteAt:now-15000,receivedAt:now}]){
  const sample={...valid,...patch};
  assert.equal(view(sample,now).quoteStatus,'recent-unverified');
  assert.equal(riskEvidenceView({stocksAt:now,stocks:[sample]},now).marketQuotes.recent,1);
 }
 for(const patch of [{quoteMode:'historical'},{quoteMode:'carried-mark'},{priceBasis:'qfq'},{}]){
  const sample={...valid,...patch,quoteAt:now-60000};
  const result=view(sample,now);
  assert.equal(result.quoteStatus,'stale');
  assert.equal(result.quoteAt,now-60000);
  assert.equal(result.canTrade,false);
 }
});

test('risk summary distinguishes retained stale ticks from unknown clocks and conflicts without restoring use',()=>{
 const now=Date.parse('2026-12-17T17:00:00+08:00');
 const stale={code:'600000',price:10,quoteAt:now-15001,receivedAt:now-1000,quoteSource:'tencent',quoteFreshness:'stale',canTrade:false,canNotify:false};
 const rows=[stale,{...stale,quoteAt:null},{...stale,sourceConflict:true},{...stale,receivedAt:now+1},{...stale,quoteAt:now-1200},{...stale,simulated:true}];
 const result=riskEvidenceView({stocks:rows},now);
 assert.deepEqual(result.marketQuotes,{total:6,recent:0,stale:1,unknown:5,future:0,verifiedLive:false});
 assert.equal(result.canTrade,false);
 assert.equal(require('../src/core/quote-observation-view').quoteUseEligibility(stale,now).canNotify,false);
});

test('base quote f22 supplement keeps daily and five-minute percentages distinct',()=>{
 const {baseQuoteEligibility,baseProviderQuoteEvidence,nativeSpeedEvidence,quoteRecordId,supplementQuoteFields}=require('../src/core/quote-observation-view');
 const tencent={...row,quoteAt:now-50000,receivedAt:now-49000,priceBasis:'unadjusted',pct:2.4};
 const eastmoney={...tencent,quoteSource:'eastmoney',receivedAt:now-48000,fiveMinuteChangePct:0.9};
 const supplement=donor=>supplementQuoteFields(tencent,donor,now,'base-analysis');
 assert.equal(baseQuoteEligibility(tencent,now).screeningEligible,true);

 const percentages=supplement(eastmoney);
 assert.equal(percentages.pct,2.4);
 assert.equal(baseProviderQuoteEvidence(percentages,'fiveMinuteChangePct',now).value,0.9);
 assert.equal(baseProviderQuoteEvidence(percentages,'speed',now),null);
 assert.equal(percentages.speed,undefined);

 const donor={...eastmoney,speed:0.4};
 const supplemented=supplement(donor);
 const speed=baseProviderQuoteEvidence(supplemented,'speed',now);
 assert.deepEqual([speed.field,speed.unit,speed.value],['f22','percent',0.4]);
 assert.equal(speed.recordId,quoteRecordId(donor));
 assert.equal(speed.priceRecordId,quoteRecordId(tencent));
 assert.equal(quoteRecordId(supplemented),quoteRecordId(tencent));
 assert.equal(supplemented.pct,2.4);
 assert.equal(nativeSpeedEvidence(supplemented,now),null);

 assert.strictEqual(supplement({...donor,quoteFreshness:'stale'}),tencent);
 assert.strictEqual(supplement({...donor,quoteAt:tencent.quoteAt+1000}),tencent);
});
