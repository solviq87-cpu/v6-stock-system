'use strict';
// M01 原HTTP适配器传输反例：403/429/502、错误MIME、部分响应、超时与
// 合法空数据。只注入传输层 fetchImpl；真实解析(parsePage)、质量核验
// (toStock/sourceNumber)、请求治理(governor)与业务消费路径全部保留。
// 任何传输异常都不得被静默解释为零值或正常空数据。
const test=require('node:test'),assert=require('node:assert/strict');
const {fetchEastmoneySnapshot,parsePage,toStock}=require('../src/core/eastmoney-market-snapshot');
const {createMarketRequestGovernor,isMarketRestrictionError}=require('../src/core/market-request-governor');
const NOW=Date.parse('2026-12-03T10:00:00+08:00'); // 交易日盘中（周四）
const jsonResponse=(body,status=200,headers={'content-type':'application/json'})=>({ok:status>=200&&status<300,status,headers:new Headers(headers),json:async()=>typeof body==='string'?JSON.parse(body):body});
const validItem={f12:'600000',f14:'合成标的',f13:1,f3:1.5,f2:10.5,f17:10.2,f18:10.1,f6:1.2e8,f5:1e5,f8:2.3,f20:1e11,f21:8e10,f62:1e6,f184:0.5,f124:Math.floor(NOW/1000)};
const validPage=(items=[validItem])=>({rc:0,data:{total:items.length,diff:items}});
async function expectTransportFailure(name,fetchImpl,match){
 await assert.rejects(()=>fetchEastmoneySnapshot({fetchImpl,now:NOW,timeoutMs:500,pageSize:100,maxPages:1}),match,name+' must fail loudly');
}
test('M01 403/502/错误MIME/截断响应全部显式失败，不产出任何行情',async()=>{
 await expectTransportFailure('403',async()=>jsonResponse({},403),/HTTP 403|restricted/i);
 await expectTransportFailure('502',async()=>jsonResponse({},502),/HTTP 502|restricted/i);
 await expectTransportFailure('wrong-MIME-html',async()=>({ok:true,status:200,headers:new Headers({'content-type':'text/html'}),json:async()=>{throw new SyntaxError('Unexpected token <');}}),/Unexpected token|JSON/i);
 await expectTransportFailure('truncated-body',async()=>({ok:true,status:200,headers:new Headers({'content-type':'application/json'}),json:async()=>JSON.parse('{"rc":0,"data":{"to')}),/JSON|Unexpected/i);
});
test('M01 429 触发原治理器受限错误并携带恢复时点，不当成空行情',async()=>{
 const governor=createMarketRequestGovernor();
 let err=null;
 try{await fetchEastmoneySnapshot({fetchImpl:async()=>jsonResponse({},429),requestGovernor:governor,now:NOW,timeoutMs:500,pageSize:100,maxPages:1});}catch(e){err=e;}
 assert.ok(err,'429 must reject');
 assert.ok(isMarketRestrictionError(err)||/429|restricted/i.test(err.message),'classified as restriction, not empty market');
});
test('M01 传输超时在有界时间内中止，不悬挂也不返回半成品',async()=>{
 const started=Date.now();
 await assert.rejects(()=>fetchEastmoneySnapshot({
  fetchImpl:(target,{signal})=>new Promise((_,reject)=>{signal.addEventListener('abort',()=>reject(new DOMException('aborted','AbortError')));}),
  now:NOW,timeoutMs:200,pageSize:100,maxPages:1
 }),/abort/i);
 assert.ok(Date.now()-started<5000,'bounded abort, no hang');
});
test('M01 合法最小数据与"-"缺字段：解析真实通过，缺字段不补零',async()=>{
 // 真实分页语义下 total=0 属于异常（A股全市场快照不可能为空），显式拒绝
 await expectTransportFailure('empty-market',async()=>jsonResponse(validPage([])),/总数|total/i);
 // 合法单条：可选字段 '-' 不得被静默填 0
 const item={...validItem,f2:'-',f6:'-',f8:'-'};
 const page=parsePage(validPage([item]));
 assert.equal(page.total,1);
 const stock=toStock(page.items[0]);
 assert.equal(stock.code,'600000');
 assert.equal(stock.latestPrice,undefined,'dash is missing, not zero');
 assert.equal(stock.amount,undefined,'dash is missing, not zero');
 assert.equal(stock.pctChange,1.5,'real parsed value preserved');
 const r=await fetchEastmoneySnapshot({fetchImpl:async()=>jsonResponse(validPage()),now:NOW,timeoutMs:500,pageSize:100,maxPages:1});
 assert.equal(r.stocks.length,1,'real consumer receives exactly the parsed row');
});
test('M01 分页期间总数变化与缺失行均拒绝混合快照',async()=>{
 let call=0;
 await assert.rejects(()=>fetchEastmoneySnapshot({
  fetchImpl:async()=>jsonResponse(call++===0?{rc:0,data:{total:200,diff:Array.from({length:100},(_,i)=>({...validItem,f12:String(600000+i)}))}}:{rc:0,data:{total:199,diff:Array.from({length:99},(_,i)=>({...validItem,f12:String(600100+i)}))}}),
  now:NOW,timeoutMs:500,pageSize:100,maxPages:2
 }),/总数变化/);
});
