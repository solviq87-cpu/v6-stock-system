'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {hierarchicalShrinkage,weightedEstimate}=require('../src/core/research-group-learning');
const {pairedClusterInterval,leaveOneOutInfluence}=require('../src/core/research-stats-validity');
test('E03 all failures or all successes retain finite empirical group estimates without a 0/0 shrinkage weight',()=>{
 for(const success of [false,true]){
  const r=hierarchicalShrinkage([{id:'a',successes:success?10:0,trials:10},{id:'b',successes:success?20:0,trials:20}]);
  assert.equal(r.status,'ok');assert.ok(r.groups.every(g=>Number.isFinite(g.lambda)&&g.shrunkRate===Number(success)));
 }
 for(const gs of [[{id:'same',successes:1,trials:3},{id:'same',successes:2,trials:3}], [{id:'a',successes:1,trials:Number.MAX_SAFE_INTEGER},{id:'b',successes:1,trials:Number.MAX_SAFE_INTEGER}]])assert.equal(hierarchicalShrinkage(gs).status,'unknown');
});
test('F05 stated confidence must match the tabulated Student-t interval and valid civil-date clusters',()=>{
 const rows=[1,2,3,4,5].map((delta,i)=>({day:'2026-01-0'+(i+1),delta}));
 assert.equal(pairedClusterInterval(rows,{confidence:.99}).reason,'unsupported-confidence');
 const r=pairedClusterInterval(rows);assert.equal(r.status,'ok');
 // Independent scipy.stats.t.ppf(.975, 4) = 2.7764451051977987.
 assert.ok(Math.abs((r.ci[1]-r.meanDelta)/r.se-2.7764451051977987)<1e-10);
 assert.equal(r.degreesOfFreedom,4);assert.equal(r.crossDayIndependenceVerified,false);
 assert.equal(pairedClusterInterval(rows.map((x,i)=>i===1?{...x,day:'2026-02-30'}:x)).status,'unknown');
});
test('F08 one omitted original identity agrees with a separate brute-force mean and ambiguous identities are rejected',()=>{
 const xs=[{id:'a',value:1},{id:'b',value:2},{id:'c',value:-3},{id:'d',value:7},{id:'e',value:101}];
 const r=leaveOneOutInfluence(xs),m=xs.reduce((s,x)=>s+x.value,0)/xs.length;
 const brute=xs.map((x,i)=>{const others=xs.slice(0,i).concat(xs.slice(i+1));const withoutMean=others.reduce((s,x)=>s+x.value,0)/others.length;return {id:x.id,withoutMean,shift:m-withoutMean};}).sort((a,b)=>Math.abs(b.shift)-Math.abs(a.shift))[0];
 assert.equal(r.topInfluence.id,brute.id);assert.ok(Math.abs(r.topInfluence.withoutMean-brute.withoutMean)<1e-12);assert.ok(Math.abs(r.topInfluence.shift-brute.shift)<1e-12);
 assert.equal(leaveOneOutInfluence([...xs,{...xs[0]}]).reason,'duplicate-identity');
});
test('E07 receipt-date decay rejects normalized non-dates, and explicit weight scale cannot change a finite mean',()=>{
 assert.equal(weightedEstimate([{day:'2026-02-30',value:1},{day:'2026-03-01',value:2}],{mode:'decay',halfLifeDays:10}).reason,'invalid-points');
 const small=[{value:1,weight:1},{value:3,weight:1}],huge=small.map(p=>({...p,weight:1e308}));
 const a=weightedEstimate(small,{mode:'explicit'}),b=weightedEstimate(huge,{mode:'explicit'});
 assert.equal(b.status,'ok');assert.equal(b.estimate,a.estimate);assert.equal(b.effectiveN,a.effectiveN);
 const long=Array.from({length:150000},()=>({day:'2026-01-01',value:1}));
 const r=weightedEstimate(long,{mode:'decay',halfLifeDays:10});assert.equal(r.status,'ok');assert.ok(Math.abs(r.estimate-1)<1e-10);assert.equal(r.effectiveN,long.length);
});
