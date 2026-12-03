'use strict';
// M02 供应商格式漂移的脱敏合成样本：字段顺序、字符串数字、缺字段、
// 新增字段、畸形数字。驱动真实 parsePage/toStock 解析与质量核验；
// 解析错误必须隔离归因，未知格式不得默默当成正常零值。
const test=require('node:test'),assert=require('node:assert/strict');
const {parsePage,toStock}=require('../src/core/eastmoney-market-snapshot');
const NOW=Date.parse('2026-12-03T10:00:00+08:00');
const base={f12:'600000',f14:'合成标的',f13:1,f3:1.5,f2:10.5,f17:10.2,f18:10.1,f6:1.2e8,f5:1e5,f8:2.3,f20:1e11,f21:8e10,f62:1e6,f184:0.5,f124:Math.floor(NOW/1000)};
test('M02 字段顺序漂移不影响解析（对象语义而非位置语义）',()=>{
 const shuffled=Object.fromEntries(Object.entries(base).reverse());
 const page=parsePage({rc:0,data:{total:1,diff:[shuffled]}});
 const s=toStock(page.items[0]);
 assert.equal(s.code,'600000');assert.equal(s.pctChange,1.5);assert.equal(s.latestPrice,10.5);
});
test('M02 字符串数字在合法格式下被接受并转数值，畸形字符串拒绝',()=>{
 const asStrings=toStock({...base,f3:'2.5',f2:'10.75'});
 assert.equal(asStrings.pctChange,2.5,'numeric string accepted per original contract');
 assert.equal(asStrings.latestPrice,10.75);
 const bad=toStock({...base,f3:'1,5%'}); // 带分隔符的畸形数字
 assert.equal(bad,null,'malformed pctChange rejects the row, no zero-fill');
 const dash=toStock({...base,f2:'-'});
 assert.equal(dash.latestPrice,undefined,'dash stays missing');
 assert.notEqual(dash.latestPrice,0,'never silently zero');
});
test('M02 新增未知字段被忽略而非误读；缺关键字段整行剔除',()=>{
 const extra=toStock({...base,f999:'new-vendor-field',f998:123});
 assert.equal(extra.code,'600000');assert.equal(extra.f999,undefined,'unknown field not leaked into the consumer shape');
 const noCode=toStock({...base,f12:undefined});
 assert.equal(noCode,null,'missing code rejects the row');
 const badMarket=toStock({...base,f13:9});
 assert.equal(badMarket,null,'unknown market id rejects the row');
});
test('M02 分页结构畸形（缺位/总数非法）整体失败而非部分通过',()=>{
 assert.doesNotThrow(()=>parsePage({rc:0,data:{total:1,diff:[base]}}),'well-formed control passes');
 // 构造真正的缺位数组
 const sparse=[];sparse[1]=base; // index 0 缺位
 assert.throws(()=>parsePage({rc:0,data:{total:2,diff:sparse}}),/缺位/);
 assert.throws(()=>parsePage({rc:1,data:{total:1,diff:[base]}}),/总数|行情/);
 assert.throws(()=>parsePage({rc:0,data:{total:-3,diff:[]}}),null);
});
test('M05 资源曲线：同输入多轮扫描后堆增长有界（区分GC抖动与泄漏）',()=>{
 const {rsrsSeries}=require('../src/core/research-rsrs');
 const {riskAdjustedStrength}=require('../src/core/research-risk-adjusted-strength');
 const dates=[];for(let t=Date.parse('2024-01-01T00:00:00Z');dates.length<700;t+=86400000)if(![0,6].includes(new Date(t).getUTCDay()))dates.push(new Date(t).toISOString().slice(0,10));
 let c=100;const bars=dates.map((day,i)=>{c*=1+0.001*Math.sin(i);return {day,open:c,high:c*1.01,low:c*0.99,close:c};});
 const round=()=>{rsrsSeries(bars);riskAdjustedStrength(bars,{window:60});};
 for(let i=0;i<50;i++)round(); // 预热（JIT/GC 稳定）
 global.gc?.();
 const before=process.memoryUsage().heapUsed;
 for(let i=0;i<200;i++)round();
 global.gc?.();
 const after=process.memoryUsage().heapUsed;
 const growthMB=(after-before)/1048576;
 assert.ok(growthMB<20,'heap growth over 200 rounds must stay bounded, got '+growthMB.toFixed(2)+'MB');
});
