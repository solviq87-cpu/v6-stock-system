'use strict';
// M03 确定性时钟与交易日测试：向依赖时间的函数/服务注入测试时钟，
// 覆盖北京时间午夜、设备时区无关性、时钟回拨、分页跨日。业务日历时间
// 与单调计时分开；本文件不修改生产系统时间（TZ 实验在独立子进程）。
const test=require('node:test'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {aShareCalendarDate,aShareCalendarAgeDays}=require('../src/core/a-share-calendar');
const {fetchEastmoneySnapshot}=require('../src/core/eastmoney-market-snapshot');
const NOW=Date.parse('2026-12-03T10:00:00+08:00');
const item=i=>({f12:String(600000+i),f14:'合成',f13:1,f3:1,f2:10,f17:9.9,f18:9.8,f6:1e7,f5:1e4,f8:1,f124:Math.floor(NOW/1000)});
const page=(items,total=items.length)=>({ok:true,status:200,headers:new Headers({'content-type':'application/json'}),json:async()=>({rc:0,data:{total,diff:items}})});
test('M03 北京时间午夜边界：UTC 同日 16:00 即是北京次日',()=>{
 assert.equal(aShareCalendarDate(Date.parse('2026-12-03T15:59:59.999Z')),'2026-12-03');
 assert.equal(aShareCalendarDate(Date.parse('2026-12-03T16:00:00Z')),'2026-12-04');
 assert.equal(aShareCalendarAgeDays('2026-12-03',Date.parse('2026-12-03T16:00:00Z')),1,'日历年龄按上海日界而非UTC差');
 assert.throws(()=>aShareCalendarDate('2026-13-01'),RangeError,'不可能的日期标签拒绝');
});
test('M03 设备时区无关：任意 TZ 下北京日历标签一致（子进程隔离）',()=>{
 const code="const {aShareCalendarDate}=require('./src/core/a-share-calendar');process.stdout.write(aShareCalendarDate(Date.parse('2026-12-03T15:30:00Z'))+'|'+aShareCalendarDate(Date.parse('2026-12-03T16:30:00Z')))";
 for(const tz of ['America/New_York','Pacific/Kiritimati','UTC','Asia/Shanghai']){
  const out=execFileSync(process.execPath,['-e',code],{cwd:require('node:path').join(__dirname,'..'),env:{...process.env,TZ:tz},encoding:'utf8'});
  assert.equal(out,'2026-12-03|2026-12-04','TZ='+tz+' must not change the China-market label');
 }
});
test('M03 注入时钟回拨被分页采样拒绝，不产出混合快照',async()=>{
 let tick=0;
 const clocks=[NOW,NOW-60000]; // 第二次采样回拨一分钟
 await assert.rejects(()=>fetchEastmoneySnapshot({
  fetchImpl:async()=>page([item(0)].map((x,i)=>({...x,f12:String(600000+i)}))),
  now:NOW,clock:()=>clocks[Math.min(tick++,1)],pageSize:100,maxPages:1
 }),/倒退/);
});
test('M03 分页跨越北京午夜（市场日切换）拒绝混合快照',async()=>{
 const beforeMidnight=Date.parse('2026-12-03T23:59:59.500+08:00');
 let tick=0;
 const clocks=[beforeMidnight,beforeMidnight+1000]; // 第二页越过午夜
 await assert.rejects(()=>fetchEastmoneySnapshot({
  fetchImpl:async()=>page([item(0)]),
  now:beforeMidnight,clock:()=>clocks[Math.min(tick++,1)],pageSize:100,maxPages:1
 }),/跨越A股市场日期/);
});
test('M03 冻结时钟下正常分页通过；时钟缺省且注入 now 时按冻结语义工作',async()=>{
 const items=Array.from({length:101},(_,i)=>item(i));
 const r=await fetchEastmoneySnapshot({fetchImpl:async(_t,o)=>page(items.slice((Number(new URL(_t).searchParams.get('pn'))-1)*100,(Number(new URL(_t).searchParams.get('pn')))*100),101),now:NOW,timeoutMs:500,pageSize:100,maxPages:2});
 assert.equal(r.stocks.length,101,'two frozen-clock pages assemble one same-day snapshot');
});
