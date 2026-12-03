'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createRecentMarketExpansion}=require('../src/core/recent-market-expansion');
const {bridgeExistingMarketSector}=require('../src/core/sector-breadth-market-bridge');
const t=Date.parse('2026-11-05T10:02:00+08:00'),date='2026-11-05',source='eastmoney-clist-unverified-live';
const ids=Array.from({length:10},(_,i)=>String(600001+i));
const make=(at,phase=0)=>({date,source,universeSize:10,sourceCoverage:{monetaryUnit:'provider-CNY-unverified'},startedAt:new Date(at-1000).toISOString(),retrievedAt:new Date(at).toISOString(),stocks:ids.map((code,i)=>({code,pctChange:phase?[1,-1,0,-2,5,1,2,-3,-4,0][i]:[5,2,1,0,-1,-3,-2,-1,0,1][i],latestPrice:phase?10+(i%2===0?.1:-.1):10,amount:1000000+phase*200000,vendorQuoteAt:at-2000}))});
const members=()=>({schemaVersion:1,source:'imported',provider:'documented-industry',classificationVersion:'v1',tradeDate:date,observedAt:t-120000,sectors:[0,1].map(i=>({category:'industry',code:'BK'+i,name:'行业'+i,members:ids.slice(5*i,5*i+5),memberCount:5}))});
const both=(a=make(t),b=make(t+60000,1),ma=members(),mb=members())=>{const tr=createRecentMarketExpansion();const first=tr.observe(a,.8,{asOf:t,sectorBreadth:bridgeExistingMarketSector(a,ma,{asOf:t})});assert.equal(first.status,'baseline-required');return tr.observe(b,.8,{asOf:t+60000,sectorBreadth:bridgeExistingMarketSector(b,mb,{asOf:t+60000})});};
test('original tracker uses same advanced quotes to calculate turnover increment and sampled price returns',()=>{const v=both().priceTurnoverPath;assert.equal(v.status,'descriptive-unverified');assert.equal(v.usablePairs,10);assert.equal(v.turnoverDeltaCny,2000000);assert.equal(v.meanPriceReturnPct,0);assert.equal(v.meanAbsolutePriceReturnPct,1);assert.equal(v.returnPerMillionCny,5);assert.equal(v.patterns.priceUpWithTurnover,5);assert.equal(v.patterns.priceDownWithTurnover,5);assert.equal(v.canTrade,false);assert.equal(v.completePath,false);assert.match(v.efficiencyBasis,/not market impact/);});
test('same actual frozen sector bridge yields leader replacement and breadth contraction without causal attribution',()=>{const v=both().sectorTransitions;assert.equal(v.status,'descriptive-unverified');assert.equal(v.comparableSectors,2);const r=v.rows.find(r=>r.id==='industry|BK0');assert.equal(r.previousLeader,ids[0]);assert.equal(r.currentLeader,ids[4]);assert.equal(r.leaderChanged,true);assert.equal(r.pattern,'positive-sector-breadth-contraction');assert.equal(r.upShareDeltaPctPoints,-20);assert.equal(r.causalLeadLag,null);assert.equal(v.canTrade,false);});
test('changing a frozen classification version, membership, or incomplete sector coverage cannot fabricate rotation',()=>{let m=members();m.classificationVersion='v2';assert.equal(both(make(t),make(t+60000,1),members(),m).sectorTransitions.status,'unknown');m=members();[m.sectors[0].members[0],m.sectors[1].members[0]]=[m.sectors[1].members[0],m.sectors[0].members[0]];assert.equal(both(make(t),make(t+60000,1),members(),m).sectorTransitions.comparableSectors,0);});
test('monetary units, cumulative resets and missing price evidence do not manufacture activity',()=>{for(const mutate of [b=>b.sourceCoverage.monetaryUnit='USD',b=>b.stocks.slice(0,3).forEach(r=>r.amount=0),b=>b.stocks.slice(0,3).forEach(r=>delete r.latestPrice)]){const b=make(t+60000,1);mutate(b);const r=both(make(t),b);assert.equal(r.status,'observed-unverified');assert.equal(r.priceTurnoverPath.status,'unknown');assert.equal(r.priceTurnoverPath.turnoverDeltaCny,null);}});
test('real zero turnover is distinct from missing data and cannot form an impact ratio',()=>{const b=make(t+60000,1);b.stocks.forEach(r=>r.amount=1000000);const r=both(make(t),b).priceTurnoverPath;assert.equal(r.turnoverDeltaCny,0);assert.equal(r.returnPerMillionCny,null);assert.equal(r.zeroTurnoverPriceChanges,10);assert.equal(r.patterns.zeroTurnover,10);});
test('same original tick with a corrected price or cumulative amount invalidates original baseline',()=>{for(const k of ['latestPrice','amount']){const r=createRecentMarketExpansion(),a=make(t),b=make(t+60000,1);r.observe(a);b.stocks[0]={...a.stocks[0],[k]:a.stocks[0][k]+1};assert.equal(r.observe(b).status,'disputed-quote');assert.equal(r.observe(make(t+120000)).status,'baseline-required');}});
test('tied leaders remain unknown, not chosen by arbitrary row ordering',()=>{const b=make(t+60000,1);b.stocks[0].pctChange=5;const r=both(make(t),b).sectorTransitions.rows.find(r=>r.id==='industry|BK0');assert.equal(r.currentLeader,null);assert.equal(r.leaderChanged,null);});
test('unverified or withdrawn original quote flags cannot create the paired observation',()=>{const b=make(t+60000,1);b.stocks.slice(0,3).forEach(r=>r.withdrawn=true);assert.equal(both(make(t),b).status,'invalid-snapshot');});
test('the original phenomenon consumer turns qualified paired evidence into unregistered hypotheses only',()=>{const b=make(t+60000,1),sectorBreadth=bridgeExistingMarketSector(b,members(),{asOf:t+60000});const expansion=both(make(t),b);const result=require('../src/core/market-phenomenon-review').reviewMarketPhenomena(b,{asOf:t+60000,expansion,sectorBreadth});assert.ok(result.observations.some(x=>x.type==='price-turnover-progression'));assert.ok(result.observations.some(x=>x.type==='sector-transition'));assert.ok(result.hypotheses.every(h=>h.registered===false&&h.canTrade===false));assert.equal(result.independentValueVerified,false);});

function counterSnapshot(at, amount, lots) {
 const snapshot = make(at);
 snapshot.sourceCoverage.volumeUnit = 'provider-lots-not-shares';
 for (const row of snapshot.stocks) {
  row.amount = amount;
  row.volumeLots = lots;
 }
 return snapshot;
}

test('same-session counter falls and the rebound cannot be reported as new activity', () => {
 const tracker = createRecentMarketExpansion();
 const step = (n, amount, lots) => tracker.observe(counterSnapshot(t+n*60000,amount,lots));
 step(0, 1000, 100);
 const fall = step(1, 100, 101);
 assert.equal(fall.status, 'observed-unverified');
 assert.equal(fall.priceTurnoverPath.turnoverDeltaCny, null);
 assert.equal(fall.priceTurnoverPath.volume.deltaLots, 10);
 const stillBelow = step(2, 150, 25).priceTurnoverPath;
 assert.equal(stillBelow.turnoverDeltaCny, null);
 assert.equal(stillBelow.volume.deltaLots, null);
 const recovery = step(3, 1050, 105).priceTurnoverPath;
 assert.equal(recovery.turnoverDeltaCny, null);
 assert.equal(recovery.volume.deltaLots, null);
 const clean = step(4, 1055, 106).priceTurnoverPath;
 assert.equal(clean.turnoverDeltaCny, 50);
 assert.equal(clean.volume.deltaLots, 10);
 assert.equal(clean.volume.unit, 'provider-lots-not-shares');
});

test('counter declines quarantine only the affected securities and fields', () => {
 const tracker=createRecentMarketExpansion();
 tracker.observe(counterSnapshot(t,1000,100));
 const change=counterSnapshot(t+60000,1001,101);
 change.stocks[0].amount=0; change.stocks[1].volumeLots=0;
 let path=tracker.observe(change).priceTurnoverPath;
 assert.equal(path.turnoverDeltaCny,9);
 assert.equal(path.volume.deltaLots,9);
 assert.equal(path.quarantinedAmountPairs,1);
 assert.equal(path.volume.quarantinedPairs,1);
 const next=counterSnapshot(t+120000,1002,102);
 next.sourceCoverage.volumeUnit='shares';
 path=tracker.observe(next).priceTurnoverPath;
 assert.equal(path.turnoverDeltaCny,9);
 assert.equal(path.volume.deltaLots,null);
});

test('normal source, trading-day, lunch and long collection breaks establish fresh counter baselines', () => {
 for (const [start,end,kind] of [
  [t,t+60000,'source'],[t,t+86400000,'day'],
  [Date.parse('2026-11-05T11:29:00+08:00'),Date.parse('2026-11-05T13:01:00+08:00'),'lunch'],
  [t,t+6*60000,'gap']
 ]) {
  const tr=createRecentMarketExpansion();
  tr.observe(counterSnapshot(start,1000,100));
  const changed=counterSnapshot(end,10,1);
  if(kind==='source') changed.source='other-source';
  if(kind==='day') changed.date='2026-11-06';
  assert.equal(tr.observe(changed).status,'baseline-reset',kind);
 }
});

test('a missing counter and recovery across a lunch or collection gap cannot recreate a lower baseline', () => {
 for(const [first,second] of [[t,t+60000],[t,t+360000],
  [Date.parse('2026-11-05T11:29:00+08:00'),Date.parse('2026-11-05T13:01:00+08:00')]]){
  const tracker=createRecentMarketExpansion();
  tracker.observe(counterSnapshot(first,1000,100));
  tracker.observe(counterSnapshot(second,undefined,undefined));
  tracker.observe(counterSnapshot(second+60000,5,2));
  const rebound=tracker.observe(counterSnapshot(second+120000,1100,104)).priceTurnoverPath;
  assert.equal(rebound.turnoverDeltaCny,null);
  assert.equal(rebound.volume.deltaLots,null);
  const next=tracker.observe(counterSnapshot(second+180000,1101,105)).priceTurnoverPath;
  assert.equal(next.turnoverDeltaCny,10);
  assert.equal(next.volume.deltaLots,10);
 }
});
