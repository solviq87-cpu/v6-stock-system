'use strict';
// Original41 D03: isolated input-contract regressions, not market or significance evidence.
const test=require('node:test'),assert=require('node:assert/strict');
const {placeboShift,conditionalPermutation}=require('../src/core/research-stats-validity');
const dates=[];for(let t=Date.parse('2026-01-05T00:00:00Z');dates.length<30;t+=86400000)if(![0,6].includes(new Date(t).getUTCDay()))dates.push(new Date(t).toISOString().slice(0,10));
test('D03/F01 preserves a complete same-day cluster under the fixed seed',()=>{
 const events=Array.from({length:4},(_,i)=>Object.freeze({day:dates[12],id:i}));
 const r=placeboShift(events,dates,{shiftDays:3,seed:1});
 assert.equal(r.status,'ok');assert.equal(r.coverage.placed,4);assert.equal(new Set(r.pseudo.map(x=>x.pseudoDay)).size,1);
 assert.deepEqual(r,placeboShift(events,dates,{shiftDays:3,seed:1}));
});
test('D03/F01 distinct date clusters cannot collapse onto one placebo day; unplaced cluster is reported whole',()=>{
 const events=[{day:dates[2],id:1},{day:dates[8],id:2},{day:dates[2],id:3},{day:dates[8],id:4}];
 const r=placeboShift(events,dates.slice(0,10),{shiftDays:3,seed:1});
 assert.equal(r.status,'ok');assert.deepEqual(r.coverage,{events:4,placed:2,skipped:2});
 assert.equal(new Set(r.pseudo.map(x=>x.originalDay)).size,1);assert.ok(r.pseudo.every(x=>x.pseudoDay===dates[5]));
 assert.equal(new Set(r.skipped.map(x=>x.event.day)).size,1);assert.notEqual(r.skipped[0].event.day,r.pseudo[0].originalDay);
});
test('D03/F02 equal ordered records give equal seeded statistics regardless of object aliasing',()=>{
 const t=Object.freeze({stratum:'one',value:2,group:'treat'}),c=Object.freeze({stratum:'one',value:0,group:'control'});
 const rows=Object.freeze([...Array(5).fill(t),...Array(5).fill(c)]),options={perms:100,seed:42};
 const expected=conditionalPermutation(rows.map(x=>({...x})),options);
 assert.equal(expected.status,'ok');assert.equal(expected.observed,2);assert.ok(Number.isFinite(expected.pValue));
 assert.deepEqual(conditionalPermutation(rows,options),expected);
});
