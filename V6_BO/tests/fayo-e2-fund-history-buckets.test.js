'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {verifiedRows,createFundHistoryCache,REFRESH_MS}=require('../src/core/fund-history-cache');
const day='2026-11-27',now=Date.parse(day+'T16:00:00+08:00'),code='600000';
const base={date:day,source:'eastmoney',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',retrievedAt:now,sourceTimestamp:null,main:100,big:60,super:40,mid:-25,small:-75};
const verify=patch=>verifiedRows([{...base,...patch}],{day,now,code});
test('fully supplied net-flow identities are consistent, without requiring absent buckets or deriving missing main',()=>{
 assert.equal(verify({})[0].main,100);
 assert.equal(verify({main:101})[0].main,101);
 assert.equal(verify({main:null})[0].main,null);
 assert.equal(verify({super:null,small:null})[0].super,null);
 assert.equal(verify({main:0,big:0,super:0,mid:0,small:0})[0].main,0);
 assert.equal(verify({main:-100,big:-60,super:-40,mid:25,small:75})[0].main,-100);
});
test('contradictory vendor main or four buckets and extreme arithmetic cannot supply history',()=>{
 for(const patch of [{main:300},{small:-10},{main:1e308,big:-1e308,super:-1e308,mid:null,small:null}])
  assert.equal(verify(patch),null,JSON.stringify(patch));
});
test('rejected contradictory refresh preserves the previous receipt and unknown amount without new calls during backoff',async()=>{
 let calls=0;
 const old=[{...base,main:null,retrievedAt:now-REFRESH_MS}];
 const cache=new Map([[code,old]]);
 const read=createFundHistoryCache({cache,clock:()=>now,calendarReader:()=>null,fetchHistory:async()=>{calls++;return [{...base,main:300}];}});
 assert.equal(await read.read(code,{day}),old);
 assert.equal(read.status(code).status,'unavailable');
 assert.equal(await read.read(code,{day}),old);
 assert.equal(cache.get(code)[0].main,null);
 assert.equal(cache.get(code)[0].retrievedAt,now-REFRESH_MS);
 assert.equal(calls,1);
});
