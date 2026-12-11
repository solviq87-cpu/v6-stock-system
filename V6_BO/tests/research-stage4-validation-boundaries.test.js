'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const S=require('../src/core/research-stats-validity');
const days=Array.from({length:20},(_,i)=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10));
test('F04 HAC never certifies nonfinite moments from finite observations',()=>{
 const constant=S.neweyWest(Array(12).fill(Number.MAX_VALUE));
 assert.equal(constant.status,'ok');assert.equal(constant.mean,Number.MAX_VALUE);assert.equal(constant.hacSE,0);assert.equal(constant.iidSE,0);
 const extreme=S.neweyWest(Array.from({length:12},(_,i)=>i%2?Number.MAX_VALUE:-Number.MAX_VALUE));assert.equal(extreme.status,'unknown');assert.equal(extreme.reason,'numerical-overflow');
});
test('F04 mean-only Bartlett HAC matches an independent intercept-OLS dense-kernel sandwich reference',()=>{
 const fixture=require('./fixtures/stage4-hac-reference.json'),r=S.neweyWest(fixture.values,{lags:fixture.lags});assert.equal(r.status,'ok');
 for(const key of ['mean','hacSE','iidSE'])assert.ok(Math.abs(r[key]-fixture.expected[key])<1e-12,key);
});
test('F01 rejects duplicate or out-of-order trading calendars rather than silently changing shift identity',()=>{
 const events=[{day:days[8]}];
 assert.equal(S.placeboShift(events,[...days].reverse()).status,'unknown');
 assert.equal(S.placeboShift(events,[...days.slice(0,9),days[8],...days.slice(9)]).status,'unknown');
});
test('F01 missing or inherited calendar slots cannot interrupt or supply placebo dates',()=>{
 const events=[{day:days[8]}];
 for(const at of [0,3,days.length-1]){
  const calendar=days.slice();delete calendar[at];
  assert.deepEqual(S.placeboShift(events,calendar),{status:'unknown',reason:'invalid-input'});
  const prototype=Object.create(Array.prototype);prototype[at]=days[at];
  Object.setPrototypeOf(calendar,prototype);
  assert.deepEqual(S.placeboShift(events,calendar),{status:'unknown',reason:'invalid-input'});
 }
 const calendar=days.slice(),before=calendar.slice();
 const expected={status:'ok',pseudo:[{originalDay:days[8],pseudoDay:days[13],shiftDays:5,causalityNote:'伪事件仅用于零假设分布，不得混入真实事件结果'}],skipped:[],coverage:{events:1,placed:1,skipped:0}};
 assert.deepEqual(S.placeboShift(events,calendar,{shiftDays:5,seed:3}),expected);
 assert.deepEqual(calendar,before);
});
test('F02 preflights the real product of rows and permutation budget before expensive sampling',()=>{
 const file=require.resolve('../src/core/research-stats-validity');
 const source=`const S=require(${JSON.stringify(file)});const rows=Array.from({length:200000},(_,i)=>({stratum:'same-day',value:i%3,group:i%2?'treat':'control'}));const r=S.conditionalPermutation(rows,{perms:100000});if(r.status!=='unknown'||r.reason!=='operation-budget-exceeded')process.exit(2);`;
 const r=spawnSync(process.execPath,['-e',source],{timeout:1500,encoding:'utf8',maxBuffer:4096});assert.equal(r.error,undefined,r.error?.code);assert.equal(r.status,0,r.stderr);
});
test('F02 invalid seed and nonfinite observed contrast cannot manufacture a small p-value',()=>{
 const rows=Array.from({length:12},(_,i)=>({stratum:'fixed',value:Number.MAX_VALUE,group:i%2?'treat':'control'}));
 assert.equal(S.conditionalPermutation(rows,{perms:100,seed:'42'}).reason,'invalid-seed');
 assert.equal(S.conditionalPermutation(rows,{perms:100}).status,'unknown');
});

test('F02 D03 cluster permutation preserves intact assignments and refuses unexchangeable blocks',()=>{
 // Four equal-sized assignment clusters; with two treated, only six distinct
 // cluster allocations exist. Two attain the absolute observed contrast:
 // the exact cluster null tail is 2/6, not the row-shuffle tail.
 const rows=Array.from({length:12},(_,i)=>({stratum:'same-regime',cluster:'day-'+Math.floor(i/3),value:i<6?10:0,group:i<6?'treat':'control'}));
 const options={perms:1000,seed:42,unit:'cluster'},r=S.conditionalPermutation(rows,options);
 assert.equal(r.status,'ok');assert.equal(r.observed,10);assert.equal(r.assignmentUnit,'cluster');assert.equal(r.clusters,4);
 assert.equal(r.exchangeabilityBlocks,1);assert.equal(r.preservesStratumRowCounts,true);assert.equal(r.exchangeabilityVerified,false);
 assert.ok(Math.abs(r.pValue-2/6)<.05);assert.deepEqual(S.conditionalPermutation(rows,options),r);
 const legacy=S.conditionalPermutation(rows,{perms:1000,seed:42});
 assert.ok(legacy.pValue<.01);assert.deepEqual(S.conditionalPermutation(rows,{perms:1000,seed:42,unit:'row'}),legacy);
 const changed=(i,patch)=>rows.map((row,k)=>k===i?{...row,...patch}:row);
 assert.equal(S.conditionalPermutation(changed(0,{group:'control'}),options).reason,'cluster-crosses-stratum-or-assignment');
 assert.equal(S.conditionalPermutation(changed(0,{cluster:''}),options).reason,'missing-cluster-identity');
 assert.equal(S.conditionalPermutation(changed(0,{cluster:'single'}),options).reason,'cluster-block-missing-group');
 const mixed=rows.map((row,i)=>i===0||i>=9?{...row,stratum:'other-regime'}:row);
 assert.equal(S.conditionalPermutation(mixed,options).reason,'cluster-crosses-stratum-or-assignment');
 assert.equal(S.conditionalPermutation(rows,{...options,unit:'arbitrary'}).reason,'invalid-permutation-unit');
});
