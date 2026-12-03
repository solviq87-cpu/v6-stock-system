'use strict';
// Real loopback HTTP bytes -> original supplier adapter/parser -> original
// market/research/quote consumers. No provider connection or production clock.
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),zlib=require('node:zlib');
const {fetchEastmoneySnapshot}=require('../src/core/eastmoney-market-snapshot');
const {createMarketRequestGovernor,isMarketRestrictionError}=require('../src/core/market-request-governor');
const {researchLiveMarket}=require('../src/core/live-market-research');
const {auditSnapshotQuoteTimes}=require('../src/core/market-snapshot-quote-time');
const {quoteObservationView}=require('../src/core/quote-observation-view');
const NOW=Date.parse('2026-12-03T10:00:00+08:00');
const row=(extra={})=>({f12:'600000',f14:'合成传输标的',f13:1,f3:1.5,f2:10.5,f17:10.2,f18:10.1,f6:1.2e8,f5:1e5,f8:2.3,f20:1e11,f21:8e10,f62:1e6,f184:0.5,f124:Math.floor(NOW/1000),...extra});
const page=rows=>JSON.stringify({rc:0,data:{total:rows.length,diff:rows}});
async function loopback(t,handler){
 const calls=[],sockets=new Set(),server=http.createServer((req,res)=>{calls.push({url:req.url,method:req.method,accept:req.headers.accept});handler(req,res);});
 server.on('connection',socket=>{sockets.add(socket);socket.on('close',()=>sockets.delete(socket));});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(async()=>{for(const socket of sockets)socket.destroy();await new Promise(resolve=>server.close(resolve));});
 const origin='http://127.0.0.1:'+server.address().port;
 const fetchImpl=async(target,options)=>{
  const url=new URL(target);assert.equal(url.origin+url.pathname,'https://push2.eastmoney.com/api/qt/clist/get');
  const response=await fetch(origin+url.pathname+url.search,options);
  // Explicit fixture endpoint mapping only: preserve actual status, headers,
  // body stream, compression and abort. This cannot attest provider identity.
  Object.defineProperty(response,'url',{value:target});return response;
 };
 // Positive transport cases allow CI scheduling jitter. The dedicated stall
 // case still asserts the original150ms abort, independently of quote age.
 return {calls,options:{fetchImpl,now:NOW,timeoutMs:2000,pageSize:100,maxPages:1}};
}
const json=(res,body,status=200,headers={})=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8',...headers});res.end(body);};

test('M01 actual HTTP403/429/502 do not become empty or valid research results',async t=>{
 for(const status of [403,429,502])await t.test(String(status),async t=>{
  const f=await loopback(t,(_q,res)=>json(res,page([row()]),status,{'retry-after':'1'}));
  let err;try{await fetchEastmoneySnapshot({...f.options,requestGovernor:createMarketRequestGovernor()});}catch(e){err=e;}
  assert.ok(err);if(status===429)assert.ok(isMarketRestrictionError(err));else assert.match(err.message,/403|502|受限|restricted/i);
  assert.equal(f.calls.length,1);assert.equal(f.calls[0].accept,'application/json');
 });
});
test('M01 actual HTML, truncated JSON and partial status fail before market consumer',async t=>{
 for(const kind of ['html','truncated','partial-status'])await t.test(kind,async t=>{
  const f=await loopback(t,(_q,res)=>kind==='html'?json(res,'<html>gateway failure</html>',200,{'content-type':'text/html'}):kind==='truncated'?json(res,'{"rc":0,"data":'):json(res,page([row()]),206));
  let downstream=0;
  await assert.rejects(()=>researchLiveMarket({now:NOW,fetchSnapshot:async()=>{const s=await fetchEastmoneySnapshot(f.options);downstream++;return s;}}),/JSON|Unexpected|HTTP 206/i);
  assert.equal(downstream,0);assert.equal(f.calls.length,1);
 });
});
test('M01 actual response stall is aborted by original bounded request timeout',async t=>{
 const f=await loopback(t,()=>{}),started=performance.now();
 await assert.rejects(()=>fetchEastmoneySnapshot({...f.options,timeoutMs:150}),/abort/i);
 assert.equal(f.calls.length,1);assert.ok(performance.now()-started<5000);
});
test('M01/M02 real gzip UTF8 and numeric-string drift retain actual zeros, missing fields and original consumers',async t=>{
 const body=page([Object.fromEntries(Object.entries(row({f14:'合成中文标的',f3:'0',f2:'-',f6:'0',f8:null,f999:'ignored'})).reverse())]);
 const f=await loopback(t,(_q,res)=>{const bytes=zlib.gzipSync(Buffer.from(body));res.writeHead(200,{'content-type':'application/json; charset=utf-8','content-encoding':'gzip','content-length':bytes.length});res.end(bytes);});
 const s=await fetchEastmoneySnapshot(f.options);assert.equal(s.stocks.length,1);assert.equal(s.stocks[0].name,'合成中文标的');
 assert.equal(s.stocks[0].pctChange,0);assert.equal(s.stocks[0].amount,0);assert.equal(s.stocks[0].latestPrice,undefined);assert.equal(s.stocks[0].turnoverPct,undefined);assert.equal(s.stocks[0].f999,undefined);
 let sourceCalls=0;const candidates=[{code:'600000',name:'合成中文标的',finalScore:80}];
 const result=await researchLiveMarket({now:NOW,fetchSnapshot:async()=>{sourceCalls++;return s;},candidates});
 assert.equal(sourceCalls,1);assert.equal(result.breadth.usable,true);assert.equal(result.candidateIntersection.matched,1);
 assert.equal(result.verifiedLive,false);assert.equal(result.rankingModified,false);assert.equal(result.riskEvidence.items[0].canTrade,false);
 assert.equal(f.calls.length,1);assert.equal(candidates[0].finalScore,80);
});
test('M01 empty whole-market data is unavailable, optional missing values are not invented zeros',async t=>{
 const f=await loopback(t,(_q,res)=>json(res,page([])));
 await assert.rejects(()=>fetchEastmoneySnapshot(f.options),/总数|行情列表/);assert.equal(f.calls.length,1);
});
test('M02 invalid numeric identity/percent is isolated while valid zero and remaining coverage remain visible',async t=>{
 const f=await loopback(t,(_q,res)=>json(res,page([row({f12:'600000',f3:'1,5%'}),row({f12:'000001',f3:'0',f13:'0',f2:null})])));
 const s=await fetchEastmoneySnapshot(f.options);assert.equal(s.universeSize,2);assert.equal(s.stocks.length,1);assert.equal(s.stocks[0].code,'000001');assert.equal(s.stocks[0].pctChange,0);
 const result=await researchLiveMarket({now:NOW,fetchSnapshot:async()=>s,candidates:[]});assert.equal(result.breadth.usable,false);assert.equal(result.verifiedLive,false);
});
test('M03 real supplier seconds feed original strict15s observation/audit bounds without refreshing original quote',async t=>{
 const at=NOW-15000,f=await loopback(t,(_q,res)=>json(res,page([row({f124:String(at/1000)})]))),s=await fetchEastmoneySnapshot(f.options);
 const original=s.stocks[0],input={code:original.code,price:original.latestPrice,quoteAt:original.vendorQuoteAt,quoteSource:s.source,receivedAt:Date.parse(s.retrievedAt),tradeDate:s.date};
 assert.equal(original.vendorQuoteAt,at);
 for(const [time,state] of [[NOW,'recent-unverified'],[NOW+1,'stale']]){
  const display=quoteObservationView(input,time);assert.equal(display.quoteStatus,state);assert.equal(display.quoteAt,at);assert.equal(display.canTrade,false);
  const audit=auditSnapshotQuoteTimes(s,{asOf:time,maxAgeMs:15000});assert.equal(audit.recentSourceTimeCount,time===NOW?1:0);assert.equal(audit.canTrade,false);
 }
 assert.equal(f.calls.length,1);
});
test('M03 real HTTP return cannot complete a rollback/cross-China-midnight snapshot',async t=>{
 for(const kind of ['rollback','midnight'])await t.test(kind,async t=>{
  const start=kind==='midnight'?Date.parse('2026-12-03T23:59:59.500+08:00'):NOW;let now=start;
  const f=await loopback(t,(_q,res)=>{now=start+(kind==='midnight'?1000:-1);json(res,page([row()]));});
  await assert.rejects(()=>fetchEastmoneySnapshot({...f.options,now:start,clock:()=>now}),kind==='midnight'?/跨越A股市场日期/:/倒退/);
  assert.equal(f.calls.length,1);
 });
});

test('M02 malformed UTF8 cannot be published as a decoded replacement-character security name',async t=>{
 const bytes=Buffer.from(page([row({f14:'X'})]));const index=bytes.indexOf(Buffer.from('"f14":"X"'))+7;assert.equal(bytes[index],88);bytes[index]=255;
 const f=await loopback(t,(_q,res)=>{res.writeHead(200,{'content-type':'application/json; charset=utf-8','content-length':bytes.length});res.end(bytes);});
 let snapshot,error;try{snapshot=await fetchEastmoneySnapshot(f.options);}catch(e){error=e;}
 // A parser may reject invalid encoding or keep this optional name unknown;
 // either preserves the data boundary, unlike a purported decoded name.
 assert.ok(error||snapshot.stocks[0].name===undefined,'invalid UTF8 is unknown, not a replacement-character source name');
 if(snapshot){
  assert.equal(snapshot.stocks.length,1);assert.equal(snapshot.stocks[0].code,'600000');assert.equal(snapshot.stocks[0].pctChange,1.5);assert.equal(snapshot.stocks[0].latestPrice,10.5);
  assert.equal(Object.hasOwn(snapshot.stocks[0],'isST'),false,'unknown name cannot create a non-ST claim');
  const result=await researchLiveMarket({now:NOW,fetchSnapshot:async()=>snapshot,candidates:[{code:'600000',name:'*ST原风险',isST:true,finalScore:99}]});
  assert.equal(result.riskEvidence.items[0].riskStatus,'blocked');assert.equal(result.riskEvidence.items[0].evidenceReady,false);
  assert.equal(result.riskEvidence.items[0].canTrade,false);assert.equal(result.riskEvidence.canQualify,false);assert.equal(result.rankingModified,false);
 }
 assert.equal(f.calls.length,1);
});

test('M02 real UTF8 BOM remains valid while declared corrupt gzip fails before parsing',async t=>{
 const bom=await loopback(t,(_q,res)=>{const bytes=Buffer.concat([Buffer.from([239,187,191]),Buffer.from(page([row()]))]);res.writeHead(200,{'content-type':'application/json; charset=utf-8'});res.end(bytes);});
 const s=await fetchEastmoneySnapshot(bom.options);assert.equal(s.stocks[0].name,'合成传输标的');assert.equal(s.verifiedLive,false);
 const broken=await loopback(t,(_q,res)=>{res.writeHead(200,{'content-type':'application/json','content-encoding':'gzip'});res.end(page([row()]));});
 await assert.rejects(()=>fetchEastmoneySnapshot(broken.options),/terminated|decode|gzip|abort/i);
 assert.equal(bom.calls.length,1);assert.equal(broken.calls.length,1);
});
