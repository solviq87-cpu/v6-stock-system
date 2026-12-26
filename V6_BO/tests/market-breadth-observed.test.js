'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {analyzeMarketBreadth}=require('../src/core/market-breadth');
const base={date:'2026-11-05',source:'test-observed-feed',universeSize:5,stocks:[
 {code:'000001',pctChange:2,amount:100,limitUp:true},
 {code:'000002',pctChange:-1,amount:200},
 {code:'000003',pctChange:0,amount:300},
 {code:'000004',pctChange:1,amount:400},
 {code:'000005',pctChange:-2,amount:500,limitDown:true}]};
const opts={asOf:'2026-11-05T12:00:00Z'};
test('counts observed market breadth without fabricated values',()=>{
 const r=analyzeMarketBreadth(base,opts);assert.equal(r.usable,true);assert.equal(r.breadthScore,40);assert.equal(r.up,2);assert.equal(r.down,2);assert.equal(r.flat,1);assert.equal(r.limitUp,1);assert.equal(r.observedAmount,1500);
});
test('rejects low coverage instead of reporting misleading market regime',()=>{
 const r=analyzeMarketBreadth({...base,universeSize:10},opts);assert.equal(r.usable,false);assert.match(r.reason,/覆盖率/);
});
test('does not double count duplicates or suspended quotes',()=>{
 const r=analyzeMarketBreadth({...base,stocks:[...base.stocks,{code:'000001',pctChange:99},{code:'000006',pctChange:3,suspended:true}]},opts);
 // Contradictory duplicate (2 vs 99) excludes the security entirely:
 // first-wins would let row order decide the breadth score.
 assert.equal(r.usable,true);assert.equal(r.invalid,3);assert.equal(r.observed,4);
});
test('rejects future snapshot and missing provenance',()=>{
 assert.equal(analyzeMarketBreadth({...base,date:'2026-11-06'},opts).usable,false);
 assert.equal(analyzeMarketBreadth({...base,source:''},opts).usable,false);
});
test('never guesses daily price limits from percent change alone',()=>{
 const r=analyzeMarketBreadth({...base,stocks:base.stocks.map(s=>({...s,limitUp:undefined,limitDown:undefined}))},opts);
 assert.equal(r.limitUp,0);assert.equal(r.limitDown,0);
});

test('withdrawn or malformed market evidence cannot contribute to qualified breadth or recent structure',()=>{
 const {summarizeRecentStructure}=require('../src/core/market-breadth');
 const at=Date.parse('2026-11-05T10:00:00+08:00');
 const snapshot={...base,source:'eastmoney-clist-unverified-live',retrievedAt:new Date(at).toISOString(),stocks:base.stocks.map(s=>({...s,vendorQuoteAt:at-1000}))};
 const cfg={asOf:at,minCoverage:1};
 assert.equal(analyzeMarketBreadth(snapshot,cfg).decisionUsable,true);
 assert.equal(summarizeRecentStructure(snapshot,1,{asOf:at}).status,'observed-unverified');
 for(const patch of [{withdrawnAt:at-500},{expiredAt:at-500},{quoteWithdrawnAt:at-500},{sourceConflict:'false'},{synthetic:'false'},{evidenceStatus:'WITHDRAWN'}]){
  for(const bad of [{...snapshot,...patch},{...snapshot,stocks:[{...snapshot.stocks[0],...patch},...snapshot.stocks.slice(1)]}]){
   assert.equal(analyzeMarketBreadth(bad,cfg).decisionUsable,false,JSON.stringify(patch));
   assert.equal(summarizeRecentStructure(bad,1,{asOf:at}).status,'insufficient-coverage',JSON.stringify(patch));
  }
 }
 // The original descriptive fixture view remains available, without qualifying
 // synthetic-labelled data as evidence for decisions or live prices.
 const synthetic={...snapshot,source:'synthetic-feed'};
 const descriptive=summarizeRecentStructure(synthetic,1,{asOf:at});
 assert.equal(descriptive.sourceBasis,'synthetic-or-test-label');
 assert.equal(descriptive.researchOnly,true);
 assert.equal(descriptive.decisionEligible,false);
 assert.equal(descriptive.verifiedLive,false);
 assert.equal(descriptive.canTrade,false);
 assert.equal(analyzeMarketBreadth(synthetic,cfg).decisionUsable,false);
});

test('sample amounts accept legacy or explicit reported CNY and volumes require explicit units',()=>{
 const {turnoverSample}=require('../src/core/market-breadth');
 assert.deepEqual(turnoverSample([
  {amount:20,volume:1,volumeUnit:'lots'},
  {amount:30,amountUnit:'CNY',amountMethod:'reported'},
  {amount:50,amountUnit:'CNY',amountMethod:'close-times-volume-estimate',volume:250,volumeUnit:'shares'},
  {amount:40,amountUnit:'CNY'},
  {amount:60,amountMethod:'reported'},
  {amount:99,amountUnit:'USD',amountMethod:'reported',volume:50}
 ]),{amountCount:2,amountBasis:'mixed',amountCny:50,volumeLots:3.5,volumeCount:2});
 assert.deepEqual(turnoverSample([]),{
  amountCount:0,volumeCount:0,amountBasis:null,amountCny:null,volumeLots:null
 });
 assert.deepEqual(turnoverSample([{amount:0}]),{
  amountCount:1,volumeCount:0,amountBasis:'legacy',amountCny:0,volumeLots:null
 });
 assert.deepEqual(turnoverSample([{amount:10,amountUnit:'CNY',amountMethod:'reported'}]),{
  amountCount:1,volumeCount:0,amountBasis:'explicit',amountCny:10,volumeLots:null
 });
 assert.deepEqual(turnoverSample([
  {amount:10,amountUnit:'CNY'},
  {amount:20,amountMethod:'reported'},
  {amount:30,amountUnit:'USD',amountMethod:'reported'},
  {amount:40,amountUnit:'CNY',amountMethod:'estimated'}
 ]),{amountCount:0,volumeCount:0,amountBasis:null,amountCny:null,volumeLots:null});
});

test('historical breadth does not qualify stale, mixed-clock or future-at-receipt quotes for decisions',()=>{
 const now=Date.parse('2026-11-05T10:00:00+08:00'),cfg={asOf:now,minCoverage:1};
 const input={...base,source:'tencent',retrievedAt:new Date(now).toISOString(),stocks:base.stocks.map(s=>({...s,vendorQuoteAt:now-15000}))};
 assert.equal(analyzeMarketBreadth(input,cfg).decisionUsable,true);
 for(const stale of [{quoteFreshness:'stale'},{quoteStatus:'stale'},{vendorQuoteAt:null},{vendorQuoteAt:now-15001},
    {quoteAt:now-15001},{receivedAt:now-15001},{receivedAt:now+1},{vendorQuoteAt:undefined}]){
  const out=analyzeMarketBreadth({...input,stocks:[{...input.stocks[0],...stale},...input.stocks.slice(1)]},cfg);
  assert.equal(out.observed,5);
  assert.equal(out.qualifiedObserved,4,JSON.stringify(stale));
  assert.equal(out.decisionUsable,false);
  assert.equal(out.decisionBreadthScore,null);
 }
 assert.equal(analyzeMarketBreadth(input,{...cfg,asOf:now+1}).qualifiedObserved,0);
 assert.equal(analyzeMarketBreadth({...input,quoteFreshness:'stale'},cfg).qualifiedObserved,0);
});

test('an unchanged quote with zero volume is not a confirmed flat trade',()=>{
 const snapshot={...base,source:'tencent',stocks:base.stocks.map(r=>({...r,volumeLots:r.pctChange===0?0:1}))};
 const r=analyzeMarketBreadth(snapshot,opts);
 assert.equal(r.flat,0);assert.equal(r.invalid,1);assert.equal(r.observed,4);assert.equal(r.qualifiedObserved,4);
});

test('同批涨跌分布排除冲突和缺档，未覆盖仅影响名册边界，不改判断门禁',()=>{
 const sample={...base,stocks:[...base.stocks,{code:'000005',pctChange:3}]};
 const original=analyzeMarketBreadth(sample,opts);
 const {distribution:d,...rest}=analyzeMarketBreadth(sample,{...opts,describeReturns:true});
 assert.deepEqual(rest,original);
 assert.equal(d.medianPct,.5);
 assert.equal(d.meanPct,.5);
 assert.equal(d.declinerMeanPct,-1);
 assert.deepEqual([d.downShare,d.minimumDownShare,d.maximumDownShare],[.25,.2,.4]);
 const flat=analyzeMarketBreadth({...base,stocks:base.stocks.map(s=>({...s,pctChange:0}))},{...opts,describeReturns:true});
 assert.equal(flat.distribution.declinerMeanPct,null);
 assert.equal(flat.distribution.downShare,0);
 assert.equal(flat.distribution.meanPct,0);
 assert.equal(analyzeMarketBreadth(sample,{...opts,minCoverage:1,describeReturns:true}).distribution,undefined);
});

test('历史观测即使带评分也只描述，日期或来源混用不展示分布',()=>{
 const {classifyObservedMarket}=require('../src/core/observed-market-regime');
 const rows={...base,historicalOnly:true};
 const result=classifyObservedMarket(rows,{...opts,scoreDate:base.date,scoreSource:'independent',
  scores:{indexTrendScore:90,marketVolumeScore:90,riskScore:0,volatilityScore:20,sentimentScore:90}});
 assert.equal(result.breadth.distribution.downShare,.4);
 assert.equal(result.breadth.qualifiedObserved,0);
 assert.equal(result.breadth.decisionUsable,false);
 assert.equal(result.weights,null);
 assert.equal(result.regime,null);
 for(const mixed of [{source:'other'},{tradeDate:'2026-11-04'}])
  assert.equal(classifyObservedMarket({...rows,stocks:[{...rows.stocks[0],...mixed},...rows.stocks.slice(1)]},opts).breadth.distribution,undefined);
});

test('观测与日档按同一有效集合区分真实零、缺标记、冲突和重复',()=>{
 const {classifyObservedMarket}=require('../src/core/observed-market-regime');
 const {projectBreadthDay}=require('../src/core/market-breadth-daily');
 const full=base.stocks.map(s=>({...s,limitUp:false,limitDown:false}));
 function verify(stocks,expected){
  const sample={...base,stocks};
  const b=classifyObservedMarket(sample,opts).breadth;
  const day=projectBreadthDay(sample,opts);
  for(const row of [b,day]){
   assert.deepEqual([row.observed,row.limitUpFlagObserved,row.limitDownFlagObserved,row.limitUp,row.limitDown],expected);
  }
 }
 verify(full,[5,5,5,0,0]);
 verify([...full,{...full[1]}],[5,5,5,0,0]);
 verify([{...full[0],limitUp:true,limitDown:undefined},...full.slice(1)],[5,5,4,1,null]);
 verify([...full,{...full[1],limitDown:true}],[5,5,5,null,null]);
 verify([...full,{...full[1],pctChange:-3}],[4,4,4,0,0]);
 verify([{...full[0],volume:0},...full.slice(1)],[4,4,4,0,0]);
});
