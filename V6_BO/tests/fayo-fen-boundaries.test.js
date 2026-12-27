'use strict';
// Synthetic cents are arithmetic counterexamples, never market observations.
const test=require('node:test'),assert=require('node:assert/strict');
const {detectPatterns}=require('../src/strategy/a-share-patterns');
const web=require('../../V6_WEB/src/vendor/a-share-patterns');
const {trendPoolCheck}=require('../analysis');
const {maOf}=require('../myrules');
function bar(o,c=o,l=Math.min(o,c),h=Math.max(o,c),volume=100){
 return {open:o/100,close:c/100,low:l/100,high:h/100,volume,pct:0,amount:100000};
}
function matches(bars,id){
 const r=detectPatterns({bars});
 assert.equal(r.usable,true,r.reason);
 assert.deepEqual(web.detectPatterns({bars}),r);
 return r.checks.find(x=>x.id===id).status==='matched';
}
function trend(rows,price=rows.at(-1).close){
 return trendPoolCheck({code:'600000',name:'样本',rows,price});
}
for(const delta of [-1,0,1]){
 test('FN103 45% candle, 50% engulfing and strict midpoint, fen offset '+delta,()=>{
  const three=[bar(482,500),bar(492,510),bar(512,530+delta,500,540)];
  assert.equal(matches(three,'red_three_soldiers'),delta>=0);
  const engulf=[bar(505),bar(505,504),bar(503,506+delta,502,508)];
  assert.equal(matches(engulf,'bullish_engulfing'),delta>=0);
  const star=[bar(521,501),bar(500,510),bar(505,511+delta)];
  assert.equal(matches(star,'morning_star'),delta>0);
 });
 test('FN103 14 true ranges of 10 fen, 2 ATR = 20 fen, offset '+delta,()=>{
  const bars=Array.from({length:21},(_,i)=>bar(501,502+i%2,497,507,i===20?70:100));
  bars[1].high=(522+delta)/100;
  assert.equal(matches(bars,'support_stabilization'),delta>=0);
 });
 test('FN103 RSI14 30 inclusive, 7 fen loss and 3 fen gain with offset '+delta,()=>{
  const bars=Array.from({length:21},(_,i)=>bar(503,i<7?510:i===20?506+delta:503,502,510,i===20?70:100));
  bars[1].high=5.60;
  assert.equal(matches(bars,'support_stabilization'),delta>=0);
 });
 test('STR01 strict MA20/60 ties, live MA5 substitution, fen offset '+delta,()=>{
  for(const cents of [501,502]){
   const rows=Array.from({length:60},()=>bar(cents));
   const t=trend(rows,(cents+delta)/100);
   assert.equal(t.aboveMa20,delta>0);
   assert.equal(t.aboveMa60,delta>0);
   assert.equal(t.partBull,delta>0);
   for(const n of [5,10,20,60])assert.equal(maOf(rows,n),cents/100);
  }
  // 4 prior closes sum to 2015, live price 485 -> 2500 / 5 = 500.
  const rows=Array.from({length:60},()=>bar(504));
  rows[55]=bar(503);
  assert.equal(trend(rows,(485+delta)/100).nearMa5,delta>=0);
 });
 test('STR01 drawdown 103/515 inclusive, fen offset '+delta,()=>{
  const rows=Array.from({length:60},(_,i)=>bar(i<55?409:412));
  rows[1].high=5.15;
  rows[8].pct=10;
  const t=trend(rows,(412+delta)/100);
  assert.equal(t.dd60Ratio,(103-delta)/515);
  assert.equal(t.strongOk,delta>=0);
 });
}
test('adjusted prices below a fen retain precision and do not collapse into equality',()=>{
 const rows=Array.from({length:60},()=>bar(502));
 rows[42].close=5.0201;
 const legacy=rows.slice(-20).reduce((s,b)=>s+b.close,0)/20;
 assert.equal(maOf(rows,20),legacy);
 assert.equal(trend(rows,5.02001).aboveMa20,true);
 const bars=[bar(482,500),bar(492,510),bar(512,529.999,500,540)];
 assert.equal(matches(bars,'red_three_soldiers'),false);
});
test('FN103 unchanged moving averages cannot cross at a tie; one fen can cross',()=>{
 for(const p of [501,502]){
  for(const delta of [-1,0,1]){
   const bars=Array.from({length:21},()=>bar(p));
   bars[20]=bar(p,p+delta,p-1,p+1,150);
   assert.equal(matches(bars,'ma5_ma20_volume'),delta>0);
   assert.equal(matches(bars,'ma5_ma20_death_cross'),delta<0);
  }
 }
});
test('STR01 MA5 equal to MA20 cannot earn the 12-point ordering bonus',()=>{
 const rows=Array.from({length:60},(_,i)=>bar(i<40?500:502));
 const t=trend(rows);
 // Base 30, MA60 +10, no drawdown +20, near high +8, inflow +7,
 // unknown float cap -5; r20 / 1.5 rounds to zero.
 assert.equal(t.trendScore,70+t.trendScoreHint);
});
