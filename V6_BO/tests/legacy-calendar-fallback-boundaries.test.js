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
