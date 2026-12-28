import test from 'node:test';
import assert from 'node:assert/strict';
import {auctionReceipt} from '../public/nova/market.js';
const day='2026-12-21',at=Date.parse(day+'T09:28:00+08:00');
const a={capturedAt:at,publishedAt:at+180000,restoredTiming:true,auctionDay:day,stockSnapshotDay:day,eligibleForAuctionEvidence:true,phase:3};
const e={code:'603360',source:'tencent',price:12.36,amount:22270000,quoteAt:at-2000,receivedAt:at-1000};
const row={code:e.code,openingEvidence:e};
const lines=(items=[row],patch={})=>auctionReceipt({auctionEvidence:{...a,...patch},items},{day,state:'same-session'},true);
test('restored publication after 09:30 cannot re-date an opening',()=>{
 assert.match(lines()[0],/09:28:00.*原档保存.*09:31:00/);
 assert.match(lines()[1],/603360.*12.36.*非即时确认/);
 for(const patch of [{capturedAt:at+181000},{auctionDay:'20261218'},{stale:true},{eligibleForAuctionEvidence:false}])
  assert.deepEqual(lines([row],patch),['竞价观察时间待核验']);
});
test('isolate duplicates, crossed codes, conflicts and times outside the capture window',()=>{
 for(const bad of [{code:'600884'},{amount:null},{receivedAt:at+1},{receivedAt:at-3000},{quoteAt:at-181000}])
  assert.match(lines([{...row,openingEvidence:{...e,...bad}}])[1],/待核验/);
 assert.match(lines([row,row])[1],/待核验/);
 assert.match(lines([{...row,sourceConflict:true}])[1],/待核验/);
 assert.match(lines([row],{phase:2})[1],/待核验/);
});
