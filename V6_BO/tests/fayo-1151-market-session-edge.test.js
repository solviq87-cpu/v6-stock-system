'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {beforeClose}=require('../src/core/market-display-snapshot');
const {closeDisplayDay,nextMarketOpenAt}=require('../src/core/closing-card-snapshot');
const {createTradingCalendar}=require('../src/core/trading-calendar');
const calendar=createTradingCalendar(require('../config/research-calendar-2026.json'));
const day='2026-12-29',at=(h,d=day)=>Date.parse(d+'T'+h+'+08:00');
const source=fs.readFileSync(require.resolve('../server'),'utf8');
const i=source.indexOf('function marketDisplaySession('),j=source.indexOf('function sessionAuctionDisplay(',i);
assert(i>0&&j>i);
const display=open=>vm.runInNewContext(source.slice(i,j)+';marketDisplaySession',{isTradeDay:()=>open});

test('MD36 C03 state and digest display close the morning at the first millisecond of 11:30',()=>{
 const session=display(true);
 for(const [time,want] of [['09:14:59.999',false],['09:15:00',true],['11:29:59.999',true],['11:30:00',false],
  ['11:30:00.001',false],['11:30:59.999',false],['11:31:00',false],['12:59:59.999',false],['13:00:00',true],
  ['14:56:59.999',true],['14:57:00',true],['14:59:59.999',true],['15:00:00',false]]){
   const s=session(at(time));
   assert.equal(s.day,'20261229');
   assert.equal(s.trading,want,time);
   assert.equal(display(false)(at(time)).trading,false);
 }
});
test('MD36 C03 display store never accepts a live slot during the first lunch minute',()=>{
 for(const time of ['11:30:00','11:30:01','11:30:59.999'])assert.equal(beforeClose(at(time)),false,time);
});
test('MD36 C03 first lunch minute keeps today, schedules 13:00 and never freezes an end-of-day card',()=>{
 for(const minute of [690,691,720,779]){
  const s={day:'20261229',minute,openDay:true,trading:false};
  assert.equal(closeDisplayDay(s,()=>{throw Error('previous day used during lunch');}),null);
  assert.equal(nextMarketOpenAt(s,calendar.next),at('13:00:00'));
 }
 const closed=display(true)(at('15:00:00'));
 assert.equal(closeDisplayDay(closed,calendar.previous),day);
 assert.equal(nextMarketOpenAt(closed,calendar.next),at('09:15:00','2026-12-30'));
 const weekend=display(false)(at('11:30:00','2026-12-27'));
 assert.equal(nextMarketOpenAt(weekend,calendar.next),at('09:15:00','2026-12-28'));
});
