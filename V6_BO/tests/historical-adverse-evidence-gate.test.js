'use strict';
/** Offline fixture only: no network, no real trading, no real notification.
 * The historical admission gate must be shared by the research report producers,
 * not just by the two import/consensus consumers. */
const test=require('node:test'),assert=require('node:assert/strict');
const {validateDataset,assertAdmissibleHistoricalEvidence,runValidatedBacktest}=require('../src/core/historical-validation');
const {attributeIndependentStrategies}=require('../src/core/independent-strategy-attribution');
const {auditMarketData}=require('../src/core/market-data-quality');
const {runOfflineResearchClosure}=require('../src/core/offline-research-closure');
const {runUnifiedStrategyProject}=require('../src/core/unified-strategy-project');
const {replayStrategyEvidence}=require('../src/core/strategy-evidence-replay');
const dates=Array.from({length:40},(_,i)=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10));
const clean=()=>structuredClone({source:'fixture',asOf:dates.at(-1),splitDay:35,
 stocks:[{code:'000001',market:'main',bars:dates.map((date,i)=>({date,open:10+i*.1,high:11+i*.1,low:9+i*.1,close:10+i*.1,volume:10000}))}]});
const sig=i=>({system:'fourteen',symbol:'000001',date:dates[i],observedThrough:dates[i],verdict:'pass',provenance:'native-test-fixture',evaluatorVersion:'v1'});
const bundle=signals=>({source:'test-fixture',generatedAt:'2026-11-05T00:00:00Z',signals});
const BAR_WHERE='000001/'+dates[31];
// level / patch / where / whether auditMarketData also declares ADVERSE_MARKET_EVIDENCE
const CASES=[
 ['dataset/sourceConflict',h=>{h.sourceConflict=true},'dataset',true],
 ['dataset/evidenceStatus-conflict',h=>{h.evidenceStatus='conflict'},'dataset',true],
 ['dataset/retractedAt',h=>{h.retractedAt='2026-11-01T00:00:00Z'},'dataset',true],
 ['stock/quoteStatus-conflict',h=>{h.stocks[0].quoteStatus='conflict'},'000001',true],
 ['stock/retracted',h=>{h.stocks[0].retracted=true},'000001',true],
 ['stock/expiredAt',h=>{h.stocks[0].expiredAt='2026-11-01T00:00:00Z'},'000001',true],
 ['bar/retractedAt',h=>{h.stocks[0].bars[31].retractedAt='2026-11-01T00:00:00Z'},BAR_WHERE,true],
 ['bar/quoteStatus-conflict',h=>{h.stocks[0].bars[31].quoteStatus='conflict'},BAR_WHERE,true],
 ['bar/expiredAt',h=>{h.stocks[0].bars[31].expiredAt='2026-11-01T00:00:00Z'},BAR_WHERE,true],
 ['bar/sourceConflict',h=>{h.stocks[0].bars[31].sourceConflict=true},BAR_WHERE,true],
 // historical:true only keys: the gate is deliberately stricter than the
 // non-historical quality audit, and must still refuse downstream reports.
 ['dataset/complete-false',h=>{h.complete=false},'dataset',false],
 ['stock/readOnlyBackup',h=>{h.stocks[0].readOnlyBackup=true},'000001',false],
 ['bar/complete-false',h=>{h.stocks[0].bars[31].complete=false},BAR_WHERE,false]
];
const MESSAGE='历史行情冲突、失效或未闭合证据: ';
const gateMessage=where=>MESSAGE+where;
const FIXTURES=CASES.map(([label,patch,where,audited])=>[label,()=>{const h=clean();patch(h);return h},where,audited]);

test('clean fixture keeps the original reports and its quality audit has no adverse blocker',()=>{
 const h=clean();
 assert.equal(assertAdmissibleHistoricalEvidence(h),undefined);
 assert.equal(validateDataset(h).barsPerStock,40);
 const backtest=runValidatedBacktest(h);
 assert.equal(backtest.holdout.status,'evaluated');
 assert.equal(backtest.holdout.splitDay,35);
 assert.equal(backtest.releaseEligible,false);
 const attribution=attributeIndependentStrategies(h,{evidence:[sig(31)]});
 assert.equal(attribution.mode,'independent-offline-attribution');
 assert.equal(attribution.systems.fourteen.paperTrades,1);
 const closure=runOfflineResearchClosure(h,{strategyEvidence:[sig(31)]});
 assert.equal(closure.ranking.length,1);
 assert.equal(closure.strategyAttribution.systems.fourteen.paperTrades,1);
 assert.equal(closure.backtest.holdout.status,'evaluated');
 const unified=runUnifiedStrategyProject(h);
 assert.equal(unified.mode,'unified-offline-strategy-project');
 assert.equal(unified.ranking.length,1);
 assert.equal(unified.canTrade,false);
 const quality=auditMarketData(h);
 assert.equal(quality.issues.some(x=>x.code==='ADVERSE_MARKET_EVIDENCE'),false);
 assert.equal(replayStrategyEvidence(h,bundle([sig(31)])).windows.inSample.systems.fourteen.paperTrades,1);
});

test('validateDataset structure/PIT semantics unchanged: adverse provenance is still only refused by the admission gate',()=>{
 for(const [,make,where] of FIXTURES){
  const h=make();
  assert.equal(validateDataset(h).barsPerStock,40);
  assert.throws(()=>assertAdmissibleHistoricalEvidence(h),{message:gateMessage(where)});
 }
 const h=clean();h.stocks[0].bars[31].open=-1;
 assert.throws(()=>validateDataset(h),/OHLCV无效/);
 assert.equal(typeof assertAdmissibleHistoricalEvidence,'function');
});

test('runValidatedBacktest reuses the existing admission gate on dataset/stock/bar markers',()=>{
 for(const [label,make,where] of FIXTURES){
  assert.throws(()=>runValidatedBacktest(make()),{message:gateMessage(where)},label);
 }
});

test('attributeIndependentStrategies reuses the same gate with the original where locator',()=>{
 for(const [label,make,where] of FIXTURES){
  assert.throws(()=>attributeIndependentStrategies(make(),{evidence:[sig(31)]}),{message:gateMessage(where)},label);
 }
});

test('offline research closure real consumer chain fails closed for every adverse level',()=>{
 for(const [label,make,where] of FIXTURES){
  assert.throws(()=>runOfflineResearchClosure(make(),{strategyEvidence:[sig(31)]}),{message:gateMessage(where)},label);
 }
});

test('unified strategy project real consumer chain fails closed instead of publishing ranking/backtest',()=>{
 for(const [label,make,where] of FIXTURES){
  assert.throws(()=>runUnifiedStrategyProject(make()),{message:gateMessage(where)},label);
 }
});

test('strategy evidence replay real consumer chain fails closed through the attribution entrance',()=>{
 for(const [label,make,where] of FIXTURES){
  assert.throws(()=>replayStrategyEvidence(make(),bundle([sig(31)])),{message:gateMessage(where)},label);
 }
});

test('ADVERSE_MARKET_EVIDENCE blocker and downstream conclusions no longer contradict',()=>{
 for(const [label,make,where,audited] of FIXTURES){
  if(!audited)continue;
  const h=make();
  const quality=auditMarketData(h);
  const issue=quality.issues.find(x=>x.code==='ADVERSE_MARKET_EVIDENCE');
  assert.ok(issue,label);
  assert.equal(issue.severity,'blocker');
  assert.equal(quality.reviewReady,false);
  assert.equal(issue.dataset+issue.stocks+issue.bars>0,true);
  for(const [chain,run] of [['backtest',()=>runValidatedBacktest(h)],
   ['attribution',()=>attributeIndependentStrategies(h,{evidence:[sig(31)]})],
   ['closure',()=>runOfflineResearchClosure(h,{strategyEvidence:[sig(31)]})],
   ['unified',()=>runUnifiedStrategyProject(h)]]){
   let published=false;
   try{run();published=true;}catch(error){assert.equal(error.message,gateMessage(where),label+'/'+chain);}
   assert.equal(published,false,label+'/'+chain+' 不得出完整结论');
  }
 }
});
