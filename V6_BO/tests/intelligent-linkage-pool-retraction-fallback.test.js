'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createCloseReviewReader}=require('../src/core/close-review-evidence');
const DAY='2026-11-20',PREV='2026-11-19',AT=Date.parse(DAY+'T19:00:00+08:00');
const pool=(day,kind)=>({tradeDate:day,complete:true,totalCount:1,source:'eastmoney',scope:'A-share',
 records:[{symbol:kind==='broken'?'600002':'600001',consecutiveLimits:day===PREV?1:2}]});
function runner(){
 let now=AT,mode='ready';
 const market={fetchZtReason:async()=>new Map(),fetchDTCount:async()=>({qdate:DAY.replaceAll('-',''),tc:0}),fetchIdxRt:async()=>[],get:async()=>null};
 const fetchPool=async(day,kind)=>{
  if(mode==='missing')return null;
  if(mode==='withdraw-current'&&day===DAY&&kind==='sealed')return {...pool(day,kind),status:'withdrawn'};
  if(mode==='withdraw-broken'&&day===DAY&&kind==='broken')return {...pool(day,kind),records:[{...pool(day,kind).records[0],quality:{sourceConflict:true}}]};
  if(mode==='withdraw-previous'&&day===PREV)return {tradeDate:day,status:'revoked'};
  return pool(day,kind);
 };
 const read=createCloseReviewReader({market,fetchPool,fetchReason:async()=>null,clock:()=>now});
 return {read:()=>read(DAY,PREV,{seatsReady:false}),set:m=>{mode=m;now+=300001;}};
}
test('L20/L21 same-day explicit rejection does not revive a retained valid sealed pair',async()=>{
 const r=runner();assert.equal((await r.read()).sealRate,.5);
 r.set('withdraw-current');const blocked=await r.read();
 assert.equal(blocked.sealRate,null);assert.equal(blocked.promotion,null);assert.equal(blocked.retained.includes('sealed'),false);
 r.set('missing');const missing=await r.read();assert.equal(missing.sealRate,null);assert.equal(missing.promotion,null);
 r.set('ready');assert.equal((await r.read()).sealRate,.5);
});
test('L21 invalidated broken-pool row cannot borrow the old compatible pair',async()=>{
 const r=runner();assert.equal((await r.read()).sealRate,.5);
 r.set('withdraw-broken');const blocked=await r.read();assert.equal(blocked.sealRate,null);assert.equal(blocked.poolPair.compatible,false);
 r.set('missing');assert.equal((await r.read()).sealRate,null);
});
test('L20 previous-session explicit revocation suppresses retained promotion input during this reader lifetime',async()=>{
 const r=runner();assert.ok((await r.read()).promotion);
 r.set('withdraw-previous');assert.equal((await r.read()).promotion,null);
 r.set('missing');assert.equal((await r.read()).promotion,null);
 r.set('ready');assert.ok((await r.read()).promotion);
});
test('ordinary missing refresh preserves compatible retained same-session observations',async()=>{
 const r=runner();assert.equal((await r.read()).sealRate,.5);
 r.set('missing');const retained=await r.read();assert.equal(retained.sealRate,.5);assert.ok(retained.promotion);assert.equal(retained.poolPair.compatible,true);
});
test('a rejected result itself obeys the original cache interval instead of re-fetching on every read',async()=>{
 const r=runner();await r.read();
 r.set('withdraw-current');const first=await r.read();assert.equal(first.sealRate,null);
 assert.equal(await r.read(),first);
 r.set('ready');assert.equal((await r.read()).sealRate,.5);
});
