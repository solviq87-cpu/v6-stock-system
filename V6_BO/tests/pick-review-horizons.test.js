'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {horizons,rotation,nextReviewSlot,dueReviewDay,savedWindow}=require('../src/core/pick-review-horizons');
const dates=Array.from({length:35},(_,i)=>new Date(Date.UTC(2026,9,1+i)).toISOString().slice(0,10)).filter(d=>![0,6].includes(new Date(d).getUTCDay()));
const through=dates.at(-1);
test('one rotation keeps the old short horizons and backlog, and visits 10/20 trading-day cohorts',()=>{
 assert.deepEqual(horizons,[1,3,5,10,20]);assert.deepEqual(rotation,[1,3,5,null,10,20]);
 let slot=0;const visited=[];for(let i=0;i<6;i++){visited.push(slot);const result=dueReviewDay(dates,dates,{through,after:dates[0],prioritySlot:slot});const h=rotation[slot];assert.deepEqual(result,h?{day:dates.at(-1-h),backlog:false}:{day:dates[1],backlog:true});slot=nextReviewSlot(slot);}assert.deepEqual(visited,[0,1,2,3,4,5]);assert.equal(slot,0);
});
test('not-yet-due and unavailable cohorts do not create observations or select a future date',()=>{
 const early=dates[3];assert.deepEqual(dueReviewDay(dates,dates,{through:early,prioritySlot:5}),{day:dates[0],backlog:true});
 assert.deepEqual(dueReviewDay([dates[4]],dates,{through:early,prioritySlot:0}),{day:null,backlog:true});
 assert.deepEqual(dueReviewDay([dates[1]],dates,{through,prioritySlot:5}),{day:dates[1],backlog:true});
});
test('legacy 1/3/5 receipts are retained by identity; missing and ambiguous 10/20 receipts are not fabricated',()=>{
 const old=[1,3,5].map(days=>({days,status:'observed',target:dates[days]}));
 for(const h of [1,3,5])assert.equal(savedWindow(old,h),old.find(w=>w.days===h));
 assert.equal(savedWindow(old,10),undefined);assert.equal(savedWindow(old,20),undefined);
 const w={days:10,status:'pending-close',target:dates[10]};assert.equal(savedWindow([w,...old],10),w);
 assert.equal(savedWindow([...old,w,{...w,status:'observed'}],10),undefined);assert.equal(savedWindow(null,1),undefined);
});
