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
test('MD36 STATE01 an empty live display expires on the same boundary and accepts a fresh lunch receipt',async()=>{
 const {missingLocalMarket}=await import('../public/nova/market-evidence.js');
 const input=(time,trading)=>({authenticated:true,sessionRole:'edit',snapshotSchemaVersion:1,stocksAt:0,
   now:at(time),trading,marketClock:{day,trading,openDay:true,nextOpenAt:trading?null:at('13:00:00')},
   localMarket:{syncEnabled:false,reviewConfigured:false}});
 const before=input('11:29:59',true);
 assert.equal(missingLocalMarket(before,at('11:29:59.999')).until,at('11:30:00'));
 const old=missingLocalMarket(before,at('11:30:00'));
 assert.notEqual(old?.session,'盘中');
 assert.equal(missingLocalMarket(before,at('11:31:00')),null);
 const lunch=input('11:30:00',false);
 for(const t of ['11:30:00','11:30:59.999','12:59:59.999']){
  const r=missingLocalMarket(lunch,at(t));
  assert.equal(r.session,'午休');assert.equal(r.from,lunch.now);
  assert.equal(r.until,at('13:00:00'));assert.equal(r.target,day);
 }
 assert.equal(missingLocalMarket(lunch,at('13:00:00')),null);
 assert.equal(missingLocalMarket(input('13:00:00',true),at('13:00:00')).session,'盘中');
});
test('STATE01 C03 paused index receipt cannot name a new session without a new state or digest',async()=>{
 const {indexDisplaySession:session}=await import('../public/nova/market-evidence.js');
 const live=t=>({now:at(t),trading:true,marketClock:{day,openDay:true,trading:true,nextOpenAt:null}});
 const unknown='时段待核',before=live('11:29:58');
 assert.equal(session(before,at('11:29:59.999')),'盘中');
 for(const t of ['11:29:57','11:30:00','11:30:00.001','12:59:59','13:00:00','14:59:59'])
  assert.equal(session(before,at(t)),unknown,t);
 const lunch={now:at('11:30:00'),trading:false,marketClock:{day,openDay:true,trading:false,nextOpenAt:at('13:00:00')}};
 assert.equal(session(lunch,at('11:30:00')),'午休');
 assert.equal(session(lunch,at('12:59:59.999')),'午休');
 assert.equal(session(lunch,at('13:00:00')),unknown);
 for(const t of ['13:00:00','14:56:59.999','14:57:00','14:59:59.999']){
  assert.equal(session(live(t),at(t)),'盘中');
  assert.equal(session(live(t),at('15:00:00')),unknown);
 }
 const close={now:at('15:00:00'),trading:false,marketClock:{...lunch.marketClock,nextOpenAt:at('09:15:00','2026-12-30')}};
 assert.equal(session(close,at('15:00:00')),'休市');
 assert.equal(session(close,at('00:00:00','2026-12-30')),unknown);
 assert.equal(session({...close,now:lunch.now},at('15:00:01')),unknown);
 assert.equal(session({...lunch,marketClock:close.marketClock},at('12:15:00')),unknown);
 const pre={...close,now:at('08:00:00'),marketClock:{...lunch.marketClock,nextOpenAt:at('09:15:00')}};
 assert.equal(session(pre,at('09:14:59.999')),'休市');
 assert.equal(session(pre,at('09:15:00')),unknown);
 const holiday={...close,now:at('08:00:00'),marketClock:{...close.marketClock,openDay:false}};
 assert.equal(session(holiday,at('10:00:00')),'休市');
 for(const patch of [{now:null},{now:at('09:01:00')},{now:at('11:30:01')},{now:'1234'},{trading:false},
   {marketClock:{...before.marketClock,openDay:false}},{marketClock:{...before.marketClock,nextOpenAt:lunch.now}},
   {marketClock:{...before.marketClock,day:'2026-12-28'}}])
  assert.equal(session({...before,...patch},before.now),unknown);
});
test('STATE01 retained index dates cannot satisfy the C02 current clock after a session boundary',async()=>{
 const {sameDisplaySession:same}=await import('../public/nova/market-evidence.js');
 for(const [from,to] of [['11:29:58','11:30:00'],['14:59:58','15:00:00']]){
  assert.equal(same(at(from),at(to)-1),true);
  assert.equal(same(at(from),at(to)),false);
  assert.equal(same(at(from),at(to)+1),false);
  assert.equal(same(at(from),at(from)-1),false);
 }
 assert.equal(same(at('11:29:59'),at('13:00:00')),false);
 assert.equal(same(at('12:59:59'),at('13:00:00')),false);
 assert.equal(same(at('14:56:59'),at('14:57:00')),true);
 assert.equal(same(at('14:59:55'),at('14:59:55','2026-12-30')),false);
 assert.equal(same(at('14:59:55'),NaN),false);
});
