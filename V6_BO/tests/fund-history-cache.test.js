'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFundHistoryCache,REFRESH_MS}=require('../src/core/fund-history-cache');
const at=(day,time='10:00:00')=>Date.parse(day+'T'+time+'+08:00');
function rows(day,receivedAt,count=12){
 const result=[];let cursor=day;
 while(result.length<count){
  if(![0,6].includes(new Date(cursor+'T12:00:00Z').getUTCDay()))result.unshift({date:cursor,main:1000000,
   source:'eastmoney',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',retrievedAt:receivedAt,sourceTimestamp:null});
  cursor=new Date(Date.parse(cursor+'T12:00:00Z')-86400000).toISOString().slice(0,10);
 }
 return result;
}
test('long-lived instance refreshes the next trading day and supplies the advertised ten-day window',async()=>{
 let now=at('2026-11-25'),calls=0;const cache=new Map([['600000',rows('2026-11-24',at('2026-11-24'))]]);
 const reader=createFundHistoryCache({cache,clock:()=>now,fetchHistory:async(code,count)=>{
  calls++;assert.equal(code,'600000');assert.equal(count,12);return rows(new Date(now+28800000).toISOString().slice(0,10),now);
 }});
 const first=await reader.read('600000',{day:'2026-11-25',days:10});
 assert.equal(first.length,12);assert.equal(first.at(-1).date,'2026-11-25');assert.equal(calls,1);
 await reader.read('600000',{day:'2026-11-25',days:10});assert.equal(calls,1);
 now=at('2026-11-26');const next=await reader.read('600000',{day:'2026-11-26',days:10});
 assert.equal(next.at(-1).date,'2026-11-26');assert.equal(calls,2);
});
test('failure retains old dates and receipt times, backs off, then recovers without fabricating a missing day',async()=>{
 let now=at('2026-11-25'),calls=0,fail=true;
 const old=rows('2026-11-24',at('2026-11-24')),cache=new Map([['600000',old]]);
 const reader=createFundHistoryCache({cache,clock:()=>now,fetchHistory:()=>{
  calls++;if(fail)throw Error('provider down');return rows('2026-11-25',now);
 }});
 assert.equal(await reader.read('600000',{day:'2026-11-25'}),old);
 assert.equal(reader.status('600000').status,'unavailable');assert.equal(calls,1);
 assert.equal(await reader.read('600000',{day:'2026-11-25'}),old);assert.equal(calls,1);
 assert.equal(cache.get('600000').at(-1).retrievedAt,at('2026-11-24'));
 now+=REFRESH_MS;fail=false;
 assert.equal((await reader.read('600000',{day:'2026-11-25'})).at(-1).date,'2026-11-25');assert.equal(calls,2);
});
test('concurrent rebuilds share one supplier request and intraday refresh remains bounded',async()=>{
 let now=at('2026-11-25'),calls=0,release;
 const reader=createFundHistoryCache({cache:new Map(),clock:()=>now,fetchHistory:()=>{
  calls++;return new Promise(resolve=>{release=()=>resolve(rows('2026-11-25',now));});
 }});
 const first=reader.read('600000',{day:'2026-11-25'}),second=reader.read('600000',{day:'2026-11-25'});
 await Promise.resolve();assert.equal(calls,1);release();await Promise.all([first,second]);
 now+=REFRESH_MS-1;await reader.read('600000',{day:'2026-11-25'});assert.equal(calls,1);
 now++;const third=reader.read('600000',{day:'2026-11-25'});await Promise.resolve();release();await third;assert.equal(calls,2);
});
test('future, contradictory, missing-unit and synthetic receipts never replace the last original snapshot',async()=>{
 const now=at('2026-11-25');
 for(const corrupt of [r=>{r.at(-1).date='2026-11-26';},r=>{r[0].date=r[1].date;},r=>{r[0].fundsUnit='USD';},
  r=>{r[0].sourceTimestamp=now+1;},r=>{r[0].synthetic=true;},r=>{r[0].retrievedAt=now+1;}]){
  const old=rows('2026-11-24',at('2026-11-24')),bad=rows('2026-11-25',now);corrupt(bad);
  const cache=new Map([['600000',old]]),reader=createFundHistoryCache({cache,clock:()=>now,fetchHistory:async()=>bad});
  assert.equal(await reader.read('600000',{day:'2026-11-25'}),old);assert.equal(reader.status('600000').status,'unavailable');
 }
});
test('partial provider windows retain unknown amounts without borrowing an older value',async()=>{
 const now=at('2026-11-25'),cache=new Map([['600000',rows('2026-11-24',at('2026-11-24'))]]),partial=rows('2026-11-25',now,6);
 partial[3].main=null;
 const reader=createFundHistoryCache({cache,clock:()=>now,fetchHistory:async()=>partial});
 const result=await reader.read('600000',{day:'2026-11-25',days:10});
 assert.equal(result.length,6);assert.equal(result[3].main,null);assert.equal(result[3].sourceTimestamp,null);
 assert.equal(reader.status('600000').status,'partial');
});
test('invalid future day or oversized window does not start supplier work',async()=>{
 const reader=createFundHistoryCache({cache:new Map(),clock:()=>at('2026-11-25'),fetchHistory:()=>assert.fail('must not fetch')});
 await assert.rejects(reader.read('600000',{day:'2026-11-26'}));
 await assert.rejects(reader.read('600000',{day:'2026-11-25',days:11}));
});

test('invalid cached data never becomes the result of failure or retry backoff',async()=>{
 const now=at('2026-11-25'),bad=rows('2026-11-25',now);
 bad[0].unit='USD';
 const cache=new Map([['600000',bad]]);let calls=0;
 const reader=createFundHistoryCache({cache,clock:()=>now,fetchHistory:async()=>{calls++;throw Error('offline');}});
 assert.equal(await reader.read('600000',{day:'2026-11-25'}),null);
 assert.equal(await reader.read('600000',{day:'2026-11-25'}),null);
 assert.equal(calls,1);
});
test('funds source, unit, amount and timestamp aliases cannot contradict their original daily receipt',async()=>{
 const now=at('2026-11-25'),old=rows('2026-11-24',at('2026-11-24'));
 for(const patch of [{upstream:'sina'},{unit:'USD'},{mainInflow:0},{fundsRetrievedAt:now-1},{fundsSourceTimestamp:now-1},{fundsConflict:true}]){
  const data=rows('2026-11-25',now);Object.assign(data[0],patch);
  const cache=new Map([['600000',old]]),reader=createFundHistoryCache({cache,clock:()=>now,fetchHistory:async()=>data});
  assert.equal(await reader.read('600000',{day:'2026-11-25'}),old);
  assert.equal(reader.status('600000').status,'unavailable');
 }
});
test('older and same-time contradictory responses cannot replace the last accepted window',async()=>{
 const firstAt=at('2026-11-25'),now=firstAt+REFRESH_MS,old=rows('2026-11-25',firstAt);
 for(const data of [rows('2026-11-24',now),rows('2026-11-25',firstAt-1),rows('2026-11-25',firstAt).map(row=>({...row,main:0}))]){
  const cache=new Map([['600000',old]]),reader=createFundHistoryCache({cache,clock:()=>now,fetchHistory:async()=>data});
  assert.equal(await reader.read('600000',{day:'2026-11-25'}),old);
  assert.equal(cache.get('600000'),old);
  assert.equal(reader.status('600000').status,'unavailable');
 }
});
test('an older-day query and a clock-regressed response never overwrite newer cached history',async()=>{
 let now=at('2026-11-26'),old=rows('2026-11-26',now-1000);
 const cache=new Map([['600000',old]]);
 const reader=createFundHistoryCache({cache,clock:()=>now,fetchHistory:async()=>rows('2026-11-25',now)});
 assert.equal(await reader.read('600000',{day:'2026-11-25'}),null);
 assert.equal(cache.get('600000'),old);
 now+=REFRESH_MS;const received=now;
 const other=createFundHistoryCache({cache,clock:()=>now,fetchHistory:async()=>{now=received-1000;return rows('2026-11-26',now);}});
 assert.equal(await other.read('600000',{day:'2026-11-26'}),old);
 assert.equal(cache.get('600000'),old);
});

test('trend consumers use the original quote cutoff, fixed dates and one stock without mutating cache',()=>{
 const {trendFundWindow}=require('../src/core/fund-history-cache');
 const now=at('2026-12-04'),stock={code:'600000',quoteAt:now-1000};
 const input=rows('2026-12-03',stock.quoteAt,3),bars=input.map(({date})=>({date}));
 input[0].date='20261201';input[0].main=0;
 const prior=structuredClone(input),window=trendFundWindow(input,stock,bars,now);
 assert.equal(window[0].date,'2026-12-01');assert.equal(window[0].main,0);
 assert.deepEqual(input,prior);
 for(const patch of [{code:'600001'},{receivedAt:now},{main:null},{withdrawn:true},{retrievedAt:now},
  {sourceTimestamp:at('2026-12-01','14:57:00')},{date:'2026-11-30'}]){
  assert.equal(trendFundWindow([{...input[0],...patch},...input.slice(1)],stock,bars,now),null);
 }
 assert.equal(trendFundWindow(input,{...stock,quoteAt:now+1},bars,now),null);
 assert.equal(trendFundWindow(input,stock,bars.slice(1),now),null);
});

test('plan streak preserves four completed bars and excludes late receipts, other stocks and gaps',()=>{
 const {planFundWindow}=require('../src/core/fund-history-cache');
 const now=at('2026-12-04'),stock={code:'600000',quoteAt:now-1000};
 const input=rows('2026-12-03',stock.quoteAt,4),bars=input.map(({date})=>({date}));
 assert.equal(planFundWindow(input,stock,bars,now)?.length,4);
 for(const patch of [{retrievedAt:now},{code:'600001'},{withdrawn:true},{date:'2026-11-27'}])
  assert.equal(planFundWindow([{...input[0],...patch},...input.slice(1)],stock,bars,now),null);
});
