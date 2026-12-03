'use strict';
// Original default breadth producer over native loopback HTTP, not a supplied
// snapshot. Fixed provider URL mapping reflects the ACTUAL producer request URL.
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const {createBreadthFallback}=require('../src/research/shortline-breadth-fallback');
const {fetchEastmoneySnapshot}=require('../src/core/eastmoney-market-snapshot');
const {createMarketRequestGovernor}=require('../src/core/market-request-governor');
const DAY='2026-12-03',NOW=Date.parse(DAY+'T16:00:00+08:00'),QUOTE=Date.parse(DAY+'T15:10:00+08:00');
const DEFAULT_FS='m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23',ALL_FS=DEFAULT_FS+',m:0+t:81+s:2048';
const items=Array.from({length:3001},(_,i)=>({f12:i===0?'920000':i===1?'000001':String([600000,601000,603000][Math.floor((i-2)/1000)]+(i-2)%1000),
 f13:i<2?0:1,f14:'合成默认供数',f2:7,f3:i%2?-1:1,f6:10,f124:QUOTE/1000}));
async function fixture(t,{redirect=false,rows=items}={}){
 const calls=[],sockets=new Set(),nativeFetch=globalThis.fetch,server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');assert.equal(url.pathname,'/api/qt/clist/get');
  if(redirect){res.writeHead(302,{location:'https://example.invalid/not-allowed'});res.end();return;}
  const pn=Number(url.searchParams.get('pn')),pz=Number(url.searchParams.get('pz'));
  res.writeHead(200,{'content-type':'application/json; charset=utf-8'});res.end(JSON.stringify({rc:0,data:{total:rows.length,diff:rows.slice((pn-1)*pz,pn*pz)}}));
 });
 server.on('connection',socket=>{sockets.add(socket);socket.on('close',()=>sockets.delete(socket));});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
 globalThis.fetch=async(target,options)=>{
  const actual=new URL(target);assert.equal(actual.origin+actual.pathname,'https://push2.eastmoney.com/api/qt/clist/get');
  calls.push({actual:actual.href,fs:actual.searchParams.get('fs'),redirect:options.redirect});
  const response=await nativeFetch(origin+actual.pathname+actual.search,options);
  // Represents the actual requested provider URL, never the adapter's earlier
  // pre-transform URL. Status/headers/body/redirect flags remain native.
  Object.defineProperty(response,'url',{value:actual.href});return response;
 };
 t.after(async()=>{globalThis.fetch=nativeFetch;for(const socket of sockets)socket.destroy();await new Promise(resolve=>server.close(resolve));});
 const read=createBreadthFallback({clock:()=>NOW,requestGovernor:createMarketRequestGovernor(),
  request:async()=>{throw Error('fixture excludes alternate provider');},fetchIndex:async()=>null,fetchBatchQuotes:async()=>[]});
 return {read,calls};
}
test('M01 original defaultSnapshot keeps exact expanded scope target and reaches full three-exchange breadth',async t=>{
 const f=await fixture(t),result=await f.read({day:DAY,latestClosedDay:DAY,needAmount:false});
 assert.equal(result.market.adv,1501);assert.equal(result.market.dec,1500);
 const full=result.coverage.find(x=>x.scope==='沪深京 A 股报价列表');assert.ok(full);assert.equal(full.complete,true);assert.equal(full.observed,3001);assert.equal(full.total,3001);
 assert.equal(f.calls.length,7);assert.ok(f.calls.every(c=>c.fs===ALL_FS&&c.redirect==='manual'));
 assert.equal(result.fieldSources.adv.knownAt,NOW);assert.equal(result.fieldSources.adv.scope,'沪深京 A 股报价列表');
});
test('M01 explicit full-A scope cannot accept an actual redirect or silently remove Beijing',async t=>{
 const f=await fixture(t,{redirect:true}),result=await f.read({day:DAY,latestClosedDay:DAY,needAmount:false});
 assert.deepEqual(result.market,{});assert.equal(result.coverage.some(x=>x.complete),false);
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].fs,ALL_FS);assert.equal(f.calls[0].redirect,'manual');
});

test('M01 default沪深request stays byte-identical and explicit scope accepts only booleans',async t=>{
 const f=await fixture(t,{rows:[items[2]]}),options={now:NOW,pageSize:1,maxPages:1,requestGovernor:createMarketRequestGovernor()};
 for(const scope of [{},{includeBeijing:false}]){const s=await fetchEastmoneySnapshot({...options,...scope});assert.equal(s.stocks.length,1);assert.equal(s.verifiedLive,false);}
 assert.ok(f.calls.every(c=>c.fs===DEFAULT_FS));assert.equal(f.calls.length,2);
 for(const value of [null,undefined,1,0,'true','false',{},[]])await assert.rejects(()=>fetchEastmoneySnapshot({...options,includeBeijing:value}),/布尔/);
 assert.equal(f.calls.length,2,'invalid explicit scope does not start any request');
});
test('M01 a reported3001-row scope without Beijing is not certified as full three-exchange breadth',async t=>{
 const rows=items.map((r,i)=>i===0?{...r,f12:'000002'}:r),f=await fixture(t,{rows}),result=await f.read({day:DAY,latestClosedDay:DAY,needAmount:false});
 assert.deepEqual(result.market,{});assert.ok(result.missing.includes('沪深京全量同日收盘宽度'));
 assert.equal(f.calls.length,7);assert.ok(f.calls.every(c=>c.fs===ALL_FS));
});
