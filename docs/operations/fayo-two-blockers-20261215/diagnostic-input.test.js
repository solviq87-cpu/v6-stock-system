'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createMarketRecovery}=require('../src/research/market-recovery');
test('failed archive emits finite fresh input flags without promoting values or leaking supplier text',async t=>{
 const logs=[];t.mock.method(console,'warn',line=>logs.push(line));
 const day='2026-11-20',now=Date.parse('2026-11-23T16:00:00+08:00');
 const r=createMarketRecovery({getDay:()=>day,clock:()=>now,collect:async()=>({rows:[{date:day,knownAt:now,upLimit:1,leader:2,source:'/private/supplier'}],sources:[{name:'/private/supplier',status:'retrying',reason:'access-denied'},{status:'retrying',reason:'/private/secret'}],coverage:[{day,kind:'breadth',scope:'V6 股票列表抽样',complete:true,observed:60,total:60,adv:30,dec:30,knownAt:now}]}),save:async()=>({ok:false,httpStatus:503,code:'MARKET_ARCHIVE_MEMORY_PRESSURE'})});
 await r.tick();
 const prefix='[market-recovery] archive-input ',log=logs.find(s=>s.startsWith(prefix));assert(log);
 const d=JSON.parse(log.slice(prefix.length));
 assert.deepEqual(d,{day,observedAt:now,fullBreadthObserved:false,sourceFailureCounts:{'access-denied':1},sourceStates:[{group:'other',status:'retrying',day:null,reason:'access-denied'},{group:'other',status:'retrying',day:null,reason:null}],daily:[{date:day,fields:['upLimit','leader']}]});
 assert(!log.includes('/private/'));assert.equal(r.display().lastSuccessAt,null);assert.equal(r.display().metrics.leader,undefined);
});
