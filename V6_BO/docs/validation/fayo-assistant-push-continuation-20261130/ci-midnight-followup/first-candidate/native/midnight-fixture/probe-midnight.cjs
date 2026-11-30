'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const repo=process.argv[2];
const M=require(path.join(repo,'V6_BO/src/core/deep-research-workspace'));
const {boundQuoteValuationMark}=require(path.join(repo,'V6_BO/src/core/account-equity-evidence'));
const {aShareCalendarDate}=require(path.join(repo,'V6_BO/src/core/a-share-calendar'));
const book={revision:1,account:{cash:1000,positions:{'600001':{quantity:100,lots:[{buyDate:'2026-11-20',quantity:100}]}}}};
const fixed='2026-11-26T10:00:00+08:00';
const cases=[
 ['push-log-window','2026-12-01T00:00:11.300+08:00',15000,{},null],
 ['pr-log-window','2026-12-01T00:00:37.014+08:00',15000,{},2000],
 ['before-first-15s','2026-12-01T00:00:14.999+08:00',15000,{},null],
 ['at-first-15s','2026-12-01T00:00:15.000+08:00',15000,{},2000],
 ['fixed-valid-exact-15s',fixed,15000,{},2000],
 ['fixed-invalid-15001ms',fixed,15001,{},null],
 ['fixed-missing-receipt',fixed,15000,{receivedAt:null},null],
 ['fixed-simulated',fixed,15000,{simulated:true},null],
 ['fixed-source-denied',fixed,15000,{canTrade:false},null],
];
const result=cases.map(([name,instant,age,patch,expected])=>{
 const now=Date.parse(instant),quote={price:10,quoteSource:'eastmoney',quoteAt:now-age,receivedAt:now,...patch};
 const mark=boundQuoteValuationMark(quote,'600001',now);
 const actual=M.deepAccountProjection(book,{'600001':quote},{now,day:'2026-11-26'});
 assert.equal(actual.equity,expected,name);
 if(actual.equity!==null)assert.equal(actual.positions[0].quote.canTrade,undefined,name);
 return {name,now:new Date(now).toISOString(),quoteAt:new Date(quote.quoteAt).toISOString(),nowDay:aShareCalendarDate(now),quoteDay:aShareCalendarDate(quote.quoteAt),ageMs:mark.quote.quoteAgeMs,quoteStatus:mark.quote.quoteStatus,missingReason:mark.quote.missingReason,markReason:mark.reason,equity:actual.equity,expected};
});
console.log(JSON.stringify({cases:result,passed:result.length,failed:0},null,2));
