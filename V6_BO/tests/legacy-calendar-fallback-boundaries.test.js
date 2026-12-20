'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
function block(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b);}
const holidays=block('const MARKET_HOLIDAYS = new Set([','// ⛔ 节假日表是硬编码');
const maxYear=block('const HOLIDAY_MAX_YEAR = (() => {','let _holidayWarnDay');
const workdays=source.match(/const MARKET_WORKDAYS = new Set\(\[.*?\]\);/)[0];
const tradingDay=block('function isTradeDay(d) {','// 存量迁移执行点');
const continuous=block('const isContinuousTrading = (at = new Date()) => {','// 收盘后');
function harness(calendar=null){
 const c=vm.createContext({configuredTradingCalendar:calendar,holidayTableWarn(){}});
 vm.runInContext(holidays+maxYear+workdays+tradingDay+continuous+'\nthis.knownYear=HOLIDAY_MAX_YEAR;this.continuous=isContinuousTrading;',c);
 return c;
}
// server.js fixes its timezone before using local calendar methods. This
// extracted function receives the same wall-calendar date on every test host.
const at=s=>{const [year,month,day]=s.split('-').map(Number);return new Date(year,month-1,day,10);};
test('invalid date cannot be an open trading session',()=>{
 const c=harness();assert.equal(c.isTradeDay(new Date(NaN)),false);
});
test('uncovered future weekdays are unknown, not open sessions',()=>{
 const c=harness(),first=new Date(c.knownYear+1,0,10,10);
 while([0,6].includes(first.getDay()))first.setDate(first.getDate()+1);
 assert.equal(c.isTradeDay(first),false);assert.equal(c.continuous(first),false);
});
test('bundled known-year weekday, holiday and weekend behavior is retained',()=>{
 const c=harness();assert.equal(c.isTradeDay(at('2026-11-26')),true);
 assert.equal(c.isTradeDay(at('2026-10-01')),false);assert.equal(c.isTradeDay(at('2026-11-28')),false);
});
test('explicit original calendar may declare a later session and still owns its failures',()=>{
 const calls=[],c=harness({isOpen(day){calls.push(day);if(day==='2030-01-09')throw Error('uncovered');return day==='2030-01-08';}});
 assert.equal(c.isTradeDay(at('2030-01-08')),true);assert.equal(c.isTradeDay(at('2030-01-09')),false);
 assert.deepEqual(calls,['2030-01-08','2030-01-09']);
});
test('invalid date never reaches the configured calendar, even if its stub returns open',()=>{
 let calls=0;const c=harness({isOpen(){calls++;return true;}});
 assert.equal(c.isTradeDay(new Date(NaN)),false);assert.equal(calls,0);
});

test('2026 fallback matches all 365 civil dates and keeps the K-line gap audit aligned',()=>{
 // https://www.sse.com.cn/disclosure/dealinstruc/closed/ · 2026 schedule.
 // Use the checked-in independent research calendar as a test reference
 // only. It confers no runtime trading permission.
 const {sessions}=require('../config/research-calendar-2026.json');
 const audit=fs.readFileSync(require.resolve('../_measure_kline_gap.py'),'utf8');
 const closed=new Set(audit.match(/MARKET_HOLIDAYS = set\('''([\s\S]+?)'''/)[1].split(/\s+/));
 const c=harness();
 assert.equal(sessions.length,365);
 const mismatch=sessions.filter(({date,open})=>c.isTradeDay(at(date))!==open).map(x=>x.date);
 assert.deepEqual(mismatch,[]);
 for(const {date,open} of sessions){
  const d=at(date);
  assert.equal(d.getDay()!==0&&d.getDay()!==6&&!closed.has(date),open,date);
 }
 for(const day of ['2026-01-02','2026-02-23','2026-09-25'])assert.equal(c.continuous(at(day)),false,day);
});

test('SYS01 unknown calendar coverage does not permanently void historical judgments',()=>{
 const mark=block('function markNonTradeDaySamples(sigs) {','// 自主改善留档');
 const calendar=require('../src/core/trading-calendar').createTradingCalendar({
  schemaVersion:1,exchange:'SSE',source:'explicit partial coverage fixture',
  from:'2026-12-18',to:'2026-12-19',sessions:[{date:'2026-12-18',open:true},{date:'2026-12-19',open:false}]});
 const context=harness(calendar);
 vm.runInContext(mark,context);
 const records=[{date:'2026-10-01'},{date:'20261217'},{date:20261218},{date:20261219},{date:'2026-12-20'}];
 assert.equal(context.markNonTradeDaySamples(records),1);
 assert.deepEqual(records.map(r=>!!r.void),[false,false,false,true,false]);
 assert.equal(context.markNonTradeDaySamples(records),0);
 assert.equal(context.isTradeDay(at('2026-12-17')),false);
 for(const supplied of [null,{isOpen(){throw Error('unavailable');}},{isOpen(){return null;}}]){
  const c=harness(supplied);vm.runInContext(mark,c);
  const unknown=[null,{}, {date:'2026-02-30'},{date:'2026-04-31'},{date:'2026/10/01'},{date:'2027-13-05'},
                 {date:'2025-05-03'},{date:'2030-11-02'}, {date:20261002,void:true}];
  assert.equal(c.markNonTradeDaySamples(unknown),0);
 }
});
