'use strict';
// FD139. Isolated observations, no assertion of real trading-day coverage.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {currentMarketRows}=require('../src/core/market-breadth');
const {dashboardView}=require('../src/core/dashboard-view');
const ui=import('../public/nova/market-evidence.js');
const source=fs.readFileSync(require.resolve('../public/nova/tianshu.html'),'utf8');
const api={closeReceipt:()=>null};
test.before(async()=>{api.dashboardBreadth=(await ui).dashboardBreadthRatio;});
const lines=Function('TianShuAPI',source.slice(source.indexOf('function stateObservationLines('),
 source.indexOf('function renderStateReceipt('))+';return stateObservationLines;')(api);
const day='2026-12-21',now=Date.parse(day+'T10:01:00+08:00'),at=now-3000,version='a'.repeat(64);
const state={stocksAt:now,stocksVersion:version};
const packet=dashboard=>({dashboard,marketClock:{day,trading:true},trading:true});
const card=dashboard=>lines(packet(dashboard))[2][2];
const rows=[1,-1,0,-2].map((pct,i)=>({code:String(600001+i),price:10,pct,volume:5,quoteAt:at,receivedAt:now-500,
 quoteSource:'tencent',quoteMode:'public-live-unverified',canTrade:true,priceBasis:'unadjusted',tradeDate:day}));
const {quality}=currentMarketRows(rows,now,{stockSnapshotAt:now,snapshotVersion:version});
const mood={upN:1,downN:2,flatN:1,snapAt:at,breadthQuality:quality};
const view=(m=mood,s=state)=>dashboardView(s,m,now);

test('FD139 preserves exact sample shares and a positive numerator never renders as zero',()=>{
 for(const [up,total,label] of [[0,4,'0%'],[1,5575,'0.02%'],[1,40000,'<0.01%'],[1,3,'33.33%'],
   [39999,40000,'>99.99%'],[4,4,'100%']]){
  const d=view({upN:up,downN:total-up,flatN:0});
  assert.equal(d.mood.upRatio,100*up/total);
  assert.equal(d.mood.scope.sample,total);
  assert.equal(card(d),label+'（上涨 '+up+' / 有效 '+total+'）');
 }
 assert.equal(card({observedAt:now,mood:{upN:1,downN:2,flatN:0,upRatio:33}}),'33%（上涨 1 / 有效 3）');
 assert.equal(card({observedAt:now,mood:{upN:1,downN:5574,flatN:0,upRatio:0}}),null);
});

test('FD139 binds direction counts, quote clocks and stock version at production without inventing a roster',async()=>{
 const d=view(),{currentBreadthSample}=await ui;
 assert.equal(d.mood.upRatio,25);
 assert.equal(quality.decisionEligible,false);
 assert.equal(quality.coverage,null);
 assert.equal(quality.universeSize,null);
 assert.equal(quality.stockSnapshotAt,now);
 assert.equal(quality.snapshotVersion,version);
 assert.deepEqual(quality.byDirection,{up:1,down:2,flat:1});
 assert.equal(currentBreadthSample(packet(d),now).ratio,25);
 assert.equal(card(d),'25%（上涨 1 / 有效 4）');
 for(const bad of [{upN:-1},{upN:.5},{upN:'1'},{downN:Number.MAX_SAFE_INTEGER},{flatN:null},
   {upN:2,downN:1},{snapAt:at+5},{sourceConflict:true}]){
  const rejected=view({...mood,...bad});
  assert.equal(rejected.mood.upRatio,null,JSON.stringify(bad));
  assert.equal(rejected.mood.scope.sample,null);
  assert.equal(card(rejected),null);
 }
 for(const change of [{stocksAt:now-1},{stocksVersion:'c'.repeat(64)}])
   assert.equal(view(mood,{...state,...change}).mood.upRatio,null);
});

test('FD139 incomplete or contradictory publication evidence cannot become an observed sample or a card',async()=>{
 const {currentBreadthSample}=await ui;
 for(const change of [{observed:3},{excludedSymbols:1},{oldestQuoteAt:at-1},{newestQuoteAt:now+1},
  {withdrawn:true},{stockSnapshotAt:now-1},{snapshotVersion:'b'.repeat(64)},
  {byDirection:{up:2,down:1,flat:1}},{scope:'roster-bound-A-share-publication',universeSize:2},
  {scope:'roster-bound-A-share-publication',universeSize:8,coverage:1}]){
  const bad={...quality,...change},d=view({...mood,breadthQuality:bad});
  assert.equal(d.mood.upRatio,null,JSON.stringify(change));
  assert.equal(d.mood.scope.sample,null);
  const altered=view();altered.mood.scope.quality=bad;
  assert.equal(card(altered),null,JSON.stringify(change));
  assert.equal(currentBreadthSample(packet(altered),now),null,JSON.stringify(change));
 }
 const d=view();d.mood.upRatio=0;
 assert.equal(card(d),null);
 assert.equal(currentBreadthSample(packet(d),now),null);
});

test('FD139 chart and historical readout preserve true tails and reject a contradictory sample',async()=>{
 const {dashboardBreadthRatio,breadthPercentLabel,pulseBreadth}=await ui;
 for(const [up,label] of [[0,'0%'],[1,'0.02%'],[5574,'99.98%'],[5575,'100%']]){
  const d=view({upN:up,downN:5575-up,flatN:0,snapAt:at});
  const ratio=dashboardBreadthRatio(d,day,now);
  assert.equal(ratio,d.mood.upRatio);
  assert.equal(breadthPercentLabel(ratio),label);
  assert.equal(breadthPercentLabel(pulseBreadth(packet(d),null,now).pct),label);
  assert.equal(dashboardBreadthRatio(d,'2026-12-18',now),null);
  d.mood.scope.sample=5574;
  assert.equal(dashboardBreadthRatio(d,day,now),null);
  assert.equal(pulseBreadth(packet(d),null,now),null);
 }
});

test('FD139 MD13 rejected percentage fields stay out of both the numerator and denominator on every current view',()=>{
 const {quoteCounts}=require('../src/server/exchange-roster');
 const {quoteNumbers}=require('../src/core/stock-measurements');
 const {quoteScreenMeasures,quoteMeasureFields}=require('../src/core/quote-observation-view');
 const roster={day,codes:new Set(rows.map(r=>r.code))};
 const broken=[];
 const categories={wire:'invalid',invalid:'invalid',conflict:'conflict',estimate:'estimated'};
 for(const [label,patch]of Object.entries({wire:{fieldIssues:{f3:'malformed'}},conflict:{pctConflict:true},invalid:{pctStatus:'invalid'},estimate:{pctStatus:'estimated'}})){
  const input=rows.map((r,i)=>i===0?{...r,...patch}:r);
  const copy=structuredClone(input),bad=input[0];
  assert.equal(quoteScreenMeasures(bad).pct,null);
  const {quality,rows:accepted}=currentMarketRows(input,now,{stockSnapshotAt:now,snapshotVersion:version});
  const {totals,measurements}=quoteCounts(roster,input,now);
  const projected={...rows[0],...quoteMeasureFields(bad)};
  const seen={direction:quality.byDirection,excluded:quality.excluded.invalidChange,
   accepted:accepted.length,rising:totals.rising,flat:totals.flat,unknown:totals.changeUnknown,
   fields:measurements[0].fields.pct,pct:quoteNumbers(bad).pct,retained:quoteNumbers(projected).pct};
  const expected={direction:{up:0,down:2,flat:1},excluded:1,accepted:3,rising:0,flat:1,unknown:1,
   fields:{present:2,zero:1,missing:0,invalid:0,estimated:0,conflict:0,[categories[label]]:1},pct:null,retained:null};
  if(!require('node:util').isDeepStrictEqual(seen,expected))broken.push({label,seen});
  assert.equal(totals.dated,4);
  assert.equal(quoteNumbers(bad).price,10);
  assert.deepEqual(input,copy);
 }
 assert.deepEqual(broken,[]);
 const valid=rows.map(r=>({...r,pctStatus:'reported',pctConflict:false}));
 assert.deepEqual(currentMarketRows(valid,now).quality.byDirection,{up:1,down:2,flat:1});
});
