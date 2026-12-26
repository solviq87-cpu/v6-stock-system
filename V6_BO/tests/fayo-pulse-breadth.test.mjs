import test from 'node:test';
import assert from 'node:assert/strict';
import {pulseBreadth,closeDistribution,currentBreadthSample,currentDistribution} from '../public/nova/market-evidence.js';

const day='2026-11-16',clock=t=>Date.parse(day+'T'+t+'+08:00'),now=clock('10:30:00');
const dist={kind:'market-distribution-intraday',day,scope:'沪深京 A 股',source:'external breadth',
 quoteAt:now-5000,knownAt:now-1000,adv:3,dec:1,flat:2,upLimit:1,downLimit:0,observed:6,total:9};
function snapshot(age=1000){
 const at=now-age;
 return {marketClock:{day,trading:true},trading:true,dashboard:{source:'internal sample',mood:{
  upN:0,flatN:2,downN:2,upRatio:0,ztN:0,dtN:1,verdict:'高风险',note:'按样本核验',
  scope:{snapAt:at,sample:4,quality:{observed:4,decisionEligible:true,oldestQuoteAt:at,
   newestQuoteAt:at,scope:'roster-bound-A-share-publication',universeSize:7,excludedSymbols:0,invalidIdentityRows:0}}
 }}};
}
test('market distribution alone has its own clock, source, numerator and denominator',()=>{
 const r=pulseBreadth({marketDistribution:dist,trading:true,marketClock:{day,trading:true}},null,now);
 assert.deepEqual([r.up,r.down,r.flat,r.pct,r.scope.sample,r.scope.total,r.scope.source,r.scope.snapAt,r.scope.knownAt],
  [3,1,2,50,6,9,dist.source,now-5000,now-1000]);
 assert.equal(r.risk,'未判定');
 assert.equal(r.expiresAt,dist.quoteAt+900000);
});
test('a qualified sample has a separate risk clock and never supplies the distribution verdict',()=>{
 const s=snapshot(15000);
 assert.equal(pulseBreadth(s,null,now).pct,0);
 assert.equal(pulseBreadth(s,null,now).scope.total,7);
 assert.equal(pulseBreadth(s,null,now).risk,'高风险');
 s.marketDistribution=dist;
 const shown=pulseBreadth(s,null,now);
 assert.equal(shown.risk,'未判定');
 assert.deepEqual(shown.separateRisk,{label:'高风险',count:4,at:now-15000});
 assert.equal(shown.riskUntil,now);
 assert.equal(pulseBreadth(s,null,now+1).separateRisk,null);
 s.dashboard.isSnapshot=true;
 assert.equal(pulseBreadth(s,null,now).up,3);
 assert.equal(pulseBreadth(s,null,now).separateRisk,null);
 assert.equal(currentBreadthSample(s,now),null);
});
test('sample volume, external limit-down counts and unknown flat counts keep their own scope',()=>{
 const s=snapshot(),m=s.dashboard.mood;
 Object.assign(m,{dtN:30,dtSrc:'东财跌停池',turnoverSample:{observedAt:now-1001,amountCny:999},flatN:null});
 const r=pulseBreadth(s,null,now);
 assert.equal(r.limitDown,null);
 assert.equal(r.separateLimitDown,30);
 assert.equal(r.limitUp,0);
 assert.equal(r.flat,null);
 assert.equal(r.turnover,null);
 m.turnoverSample.observedAt=now-1000;
 assert.equal(pulseBreadth(s,null,now).turnover.amountCny,999);
});
test('inconsistent sample, time, frozen or withdrawn data never assert present breadth',()=>{
 for(const age of [-1,900001])assert.equal(pulseBreadth(snapshot(age),null,now),null);
 for(const modify of [
  s=>s.dashboard.mood.upN=9,s=>s.dashboard.mood.flatN=-1,s=>s.dashboard.mood.downN='2',
  s=>s.dashboard.mood.scope.sample=2,s=>s.dashboard.mood.scope.quality.observed=5,
  s=>s.dashboard.mood.scope.quality.oldestQuoteAt++,s=>s.dashboard.mood.scope.quality.newestQuoteAt=now+1,
  s=>s.dashboard.mood.withdrawn=true,s=>s.dashboard.mood.scope.sourceConflict=true,
  s=>s.dashboard.mood.scope.quality.revoked=true,s=>s.trading=false,s=>s.marketFrozen=true
 ]){const s=snapshot();modify(s);assert.equal(pulseBreadth(s,null,now),null);}
 for(const change of [{day:'2026-11-13'},{observed:4},{flat:1},{upLimit:4},{delayed:true},{knownAt:now+1},{quoteAt:now+1},{withdrawn:true},{freshness:'stale'}])
  assert.equal(currentDistribution({...dist,...change},day,now),null);
});
test('morning observations expire before afternoon restart even when elapsed age is small',()=>{
 const row={...dist,quoteAt:clock('11:29:00'),knownAt:clock('11:29:30')};
 assert.equal(currentDistribution(row,day,clock('11:30:00')),row);
 assert.equal(currentDistribution(row,day,clock('11:30:00.001')),null);
 for(const hh of ['09:25:00','11:38:00','12:59:59','15:00:01']){
  const at=clock(hh);
  assert.equal(currentDistribution({...dist,quoteAt:at,knownAt:at},day,at),null);
 }
 const open={...dist,quoteAt:clock('13:00:00'),knownAt:clock('13:00:00')};
 assert.equal(currentDistribution(open,day,clock('13:15:00')),open);
 assert.equal(currentDistribution(open,day,clock('13:15:00.001')),null);
});
test('close snapshots reject withdrawals and future knowledge without using an index timestamp',()=>{
 const row={...dist,kind:'market-distribution',quoteAt:clock('15:00:00'),knownAt:clock('15:00:01')};
 const close=r=>({trading:false,marketRecovery:{coverage:[r]}});
 assert.equal(pulseBreadth(close(row),day,row.knownAt).pct,50);
 assert.equal(pulseBreadth(close(row),day,row.knownAt-1),null);
 for(const patch of [{withdrawn:true},{sourceConflict:true},{expired:true},{knownAt:String(row.knownAt)},{quoteAt:0},{scope:'  '},{flat:3},{adv:3.1}])
   assert.equal(pulseBreadth(close({...row,...patch}),day,row.knownAt),null);
 assert.equal(closeDistribution({coverage:{}},day,row.knownAt),null);
});
