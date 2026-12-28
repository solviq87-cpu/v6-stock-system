'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {aShareCalendarDate,aShareCalendarAgeDays,assessDailyBarFinality,isAShareCalendarDate}=require('../src/core/a-share-calendar');
const {classifyQuoteTime,chinaMarketWindowHint}=require('../src/core/market-snapshot-quote-time');
const {createTradingCalendar}=require('../src/core/trading-calendar');
const at=Date.parse('2026-11-06T10:00:00+08:00');
const day='2026-11-06';
const options={requestDate:day,retrievedAt:at,maxAgeMs:90000};
test('shared calendar does not turn absent or coerced values into a market date',()=>{
 for(const value of [null,false,true,[],[0],{valueOf:()=>at},NaN,Infinity])assert.throws(()=>aShareCalendarDate(value),/时间/);
 assert.equal(aShareCalendarDate(0),'1970-01-01');
 assert.equal(aShareCalendarDate(new Date(at)),day);
 assert.equal(aShareCalendarDate('2026-11-06T00:00:00+08:00'),day);
});
test('calendar date conversion and daily finality reject unrepresentable clocks',()=>{
 for(const value of [8640000000000000,8e15]){
  assert.throws(()=>aShareCalendarDate(value),/时间/);
  assert.equal(assessDailyBarFinality(day,{now:value}).status,'invalid-clock');
  assert.throws(()=>chinaMarketWindowHint(value),/时钟/);
  assert.throws(()=>classifyQuoteTime({vendorQuoteAt:at},{...options,retrievedAt:value}),/时钟/);
 }
 assert.equal(classifyQuoteTime({vendorQuoteAt:at},{...options,originalRetrievedAt:8e15}).quoteTimeStatus,'receipt-time-unknown');
});
test('all calendar entry points reject impossible dates while retaining leap day',()=>{
 for(const d of ['2026-02-29','2026-02-30','2026-04-31','2026-00-01',null,20261106]){
  assert.equal(isAShareCalendarDate(d),false);
  assert.throws(()=>aShareCalendarAgeDays(d,at),/日期/);
  assert.equal(assessDailyBarFinality(d,{now:at}).status,'invalid-date');
  assert.equal(classifyQuoteTime({vendorQuoteAt:at},{...options,requestDate:d}).quoteTimeStatus,'request-date-invalid');
  assert.throws(()=>createTradingCalendar({schemaVersion:1,exchange:'SSE',source:'fixture',from:d,to:d,sessions:[{date:d,open:true}]}),/日期|格式/);
 }
 assert.throws(()=>aShareCalendarDate('2026-02-30'),/时间/);
 assert.equal(isAShareCalendarDate('2024-02-29'),true);
 assert.equal(aShareCalendarDate('2024-02-29'),'2024-02-29');
 const calendar=createTradingCalendar({schemaVersion:1,exchange:'SSE',source:'fixture',from:'2024-02-29',to:'2024-02-29',sessions:[{date:'2024-02-29',open:true}]});
 assert.equal(calendar.isOpen('2024-02-29'),true);assert.equal(calendar.metadata.verifiedExternal,false);
});
test('cross-midnight, cutoff and quote age remain separate research-only gates',()=>{
 const midnight=Date.parse('2026-11-06T00:00:00+08:00');
 assert.equal(aShareCalendarDate(midnight-1),'2026-11-05');assert.equal(aShareCalendarDate(midnight),day);
 assert.equal(aShareCalendarAgeDays('2026-11-05',midnight),1);
 const old=classifyQuoteTime({vendorQuoteAt:midnight-1000},{requestDate:day,retrievedAt:midnight});
 assert.equal(old.quoteTimeStatus,'historical-snapshot');assert.equal(old.canTrade,false);
 const fresh=classifyQuoteTime({vendorQuoteAt:at-90000},options);assert.equal(fresh.quoteTimeStatus,'recent-source-unverified');assert.equal(fresh.canTrade,false);
 assert.equal(classifyQuoteTime({vendorQuoteAt:at-90001},options).quoteTimeStatus,'stale-source-time');
 assert.equal(assessDailyBarFinality(day,{now:at,observedAt:at}).status,'intraday-unfinished');
 const close=Date.parse('2026-11-06T15:10:00+08:00');const result=assessDailyBarFinality(day,{now:close,observedAt:close});
 assert.equal(result.usable,true);assert.equal(result.providerConfirmed,false);
});

test('replay price limits reuse strict civil dates without caching market permissions',t=>{
 const {limitPct}=require('../src/strategy/historical-session');
 const {minimumChangeApplies}=require('../src/core/a-share-price-limit');
 const raw=Date.parse;
 let calls=0;
 t.mock.method(Date,'parse',s=>{calls++;return raw(s);});
 const stock={symbol:'600001',market:'main'};
 for(let i=0;i<100;i++){
  assert.equal(limitPct(stock,'2028-02-29'),10);
  assert.equal(minimumChangeApplies({code:'600001',asOf:'2028-02-29'}),true);
 }
 assert.equal(limitPct({...stock,noPriceLimit:true},'2028-02-29'),null);
 assert.ok(calls<=1,'repeated parsing of the same day: '+calls);
 for(const bad of ['2100-02-29','2028-04-31','2028-2-29','2028-02-29Z',['2028-02-29']]){
  assert.equal(limitPct(stock,bad),null);
  assert.equal(minimumChangeApplies({code:'600001',asOf:bad}),false);
 }
});
