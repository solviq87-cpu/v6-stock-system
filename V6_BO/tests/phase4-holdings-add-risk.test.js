'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const fs=require('node:fs'),os=require('node:os');
const createHoldings=require('../holdings');
const now=Date.parse('2026-11-26T10:00:00+08:00');
const code='600000',other='600001';
const rows=Array.from({length:10},()=>({close:9,high:10.2}));
function quote(id=code,patch={}){
 return {code:id,name:id,price:10.2,pct:2,quoteSource:'tencent',quoteAt:now,receivedAt:now,
  canTrade:true,canNotify:true,tradable:true,suspended:false,
  mainInflow:1000000,mainPct:2,fundsSource:'tencent',fundsMethod:'vendor-order-size-estimate',
  fundsUnit:'CNY',fundsSourceTimestamp:now,fundsRetrievedAt:now,...patch};
}
function fixture({capital=100000,cost=10,shares=1000,otherHolding=false,quotes,active,cached,clock=()=>now,stocks=[],newsStatus='available',bad=false}={}){
 const items=[{code,name:code,cost,shares,tags:[]}];
 if(otherHolding)items.push({code:other,name:other,cost:10,shares:9000,tags:[]});
 const data={capital,items,stopPct:-8,reducePct:-4,takePct:15,maxPosPct:90};
 let writes=0,pushes=0;
 const io={readFileSync(file){return String(file).endsWith('holdings.json')?JSON.stringify(data):'{}';},writeFileSync(){writes++},renameSync(){writes++},existsSync:()=>false};
 const news={evidenceStatus:newsStatus,goodAll:[],badAll:[],goodCodes:new Set(),badCodes:new Set(bad?[code]:[])};
 const S={stocks,klines:new Map(items.map(x=>[x.code,{rows}]))};
 const api=createHoldings({fs:io,path,dir:'/synthetic-holding-only',S,nowDate:()=>new Date(clock()),
  newsContext:()=>news,em:{fetchBatchSnapshot:async()=>quotes||[quote()],readThsActiveObservation:cached,fetchThsActiveBatch:active|| (async()=>new Map())},
  sseSend(){},sseSendEdit(){},pushAll(){pushes++}});
 return {api,run:(posPct,patch={},bars=rows)=>api.verdict(code,quote(code,patch),bars,{positionPct:posPct}),
  counts:()=>({writes,pushes})};
}
const add=x=>x.acts.find(a=>a.type==='加仓');
test('manual holding add advice requires known positive portfolio headroom',()=>{
 const f=fixture();
 for(const x of [null,undefined,NaN,-1,'30',90,90.01,100])assert.equal(add(f.run(x)),undefined,String(x));
 assert.equal(add(fixture({capital:0}).run(30)),undefined);
 const a=add(f.run(89.9));assert.ok(a);assert.ok(a.researchMaxAddPct>0&&a.researchMaxAddPct<=.1);
 assert.equal(a.researchOnly,true);assert.equal(a.canTrade,false);assert.match(a.why,/不代表实际可用现金或交易许可/);
 assert.deepEqual(f.counts(),{writes:0,pushes:0});
});
test('add advice requires current original quote and independent funds timing and units',()=>{
 const f=fixture();
 for(const patch of [{quoteAt:now-15001},{canNotify:false},{pct:'2'},{fundsSourceTimestamp:null},{fundsSourceTimestamp:now-15001},
  {fundsUnit:'lots'},{fundsSourceConflict:true},{fundsSource:'simulated'},{fundsRetrievedAt:now+1}]){
  assert.equal(add(f.run(30,patch)),undefined,JSON.stringify(patch));
 }
 assert.ok(add(f.run(30,{quoteAt:now-15000,fundsSourceTimestamp:now-15000})));
 assert.deepEqual(f.counts(),{writes:0,pushes:0});
});
test('exit advice and unresolved news cannot coexist with a positive add recommendation',()=>{
 const f=fixture({cost:8}),v=f.run(30);
 assert.ok(v.acts.some(a=>a.type==='止盈'));assert.equal(add(v),undefined);
 const drawdown=fixture().run(30,{},rows.map(x=>({...x,high:11})));
 const observation=drawdown.acts.find(a=>a.type==='历史高点回落观察');
 assert.ok(observation);assert.equal(observation.quiet,true);assert.equal(observation.canNotify,false);
 assert.equal(observation.blocksAdding,true);assert.equal(drawdown.userConfirmed,false);
 assert.equal(drawdown.holdingDrawdownPct,null);assert.ok(!drawdown.acts.some(a=>/回撤止盈|回撤提醒/.test(a.type)));
 assert.equal(add(drawdown),undefined);
 for(const x of [fixture({newsStatus:'unknown'}),fixture({bad:true})])assert.equal(add(x.run(30)),undefined);
});
test('missing, stale and read-only holdings never create portfolio headroom for another stock',async()=>{
 for(const second of [null,quote(other,{quoteAt:now-15001}),quote(other,{canTrade:false})]){
  const f=fixture({otherHolding:true,quotes:second?[quote(),second]:[quote()]});
  const r=await f.api.compute(true);
  assert.equal(r.summary.positionPct,null);assert.equal(add(r.items.find(x=>x.code===code)),undefined);
  assert.deepEqual(f.counts(),{writes:0,pushes:0});
 }
});
test('unrounded portfolio weight cannot be rounded down into room; valid portfolio remains observable',async()=>{
 const f=fixture({capital:100000,shares:8824,quotes:[quote()]});
 const r=await f.api.compute(true);
 assert.equal(r.summary.positionPct,90);assert.equal(add(r.items[0]),undefined);
 const g=fixture(),ok=await g.api.compute(true);
 assert.equal(ok.summary.positionPct,10.2);assert.ok(add(ok.items[0]));
 assert.ok(add(ok.items[0]).researchMaxAddPct<=3.4);
 assert.deepEqual(g.counts(),{writes:0,pushes:0});
});
test('bad five-day closes cannot become a bullish moving-average condition',()=>{
 const f=fixture();
 for(const value of [null,'9',0,-1,Infinity]){
  const bars=rows.map(x=>({...x}));bars[9].close=value;
  const v=f.run(30,{},bars);assert.equal(v.ma5,null);assert.equal(add(v),undefined);
 }
});

test('same-security THS estimates stay independent from price, daily P&L, formal funds and add permissions',async()=>{
 const active={code,source:'ths',upstream:'ths',fundsMethod:'vendor-active-order-estimate',netAmt:400,activePct:40,
  outer:70,inner:30,turnoverVol:100,amount:1000,price:81,providerUpdatedAt:now-1000,
  providerTimePrecision:'second',providerTradeDate:'2026-11-26',retrievedAt:now,sourceTimestamp:null,canTrade:false,canNotify:false};
 const mark=quote(code,{mainInflow:null,mainPct:null,priceBasis:'unadjusted',preClose:10.1,fundsSourceTimestamp:null});
 let requests=0;
 const fetch=async ids=>{requests++;assert.deepEqual(ids,[code]);return new Map([[code,active],[other,{...active,code:other}]])};
 const f=fixture({quotes:[mark],active:fetch});
 const r=await f.api.compute(true),x=r.items[0];
 assert.equal(requests,1);assert.equal(x.price,10.2);assert.equal(x.activeOrderObservation.netAmt,400);
 assert.equal(x.activeOrderObservation.canNotify,false);assert.equal(x.activeOrderObservation.sourceTimestamp,null);
 assert.equal(x.mainIn,null);assert.equal(x.mainPct,null);assert.equal(x.dayPnl,100);assert.equal(r.summary.dayPnl,100);
 assert.equal(add(x),undefined);assert.deepEqual(f.counts(),{writes:0,pushes:0});
 const read=async patch=>(await fixture({quotes:[{...mark,pct:null,preClose:null}],cached:()=>({...active,...patch}),active:async()=>new Map()}).api.compute(true)).items[0];
 const zero=await read({outer:50,inner:50,activePct:0,netAmt:0});
 assert.equal(zero.activeOrderObservation.netAmt,0);assert.equal(zero.pct,null);assert.equal(zero.dayPnl,null);
 for(const patch of [{code:other},{providerTradeDate:'2026-11-25'},{sourceTimestamp:now},{retrievedAt:now+1},
  {providerUpdatedAt:now-180001},{turnoverVol:99},{fundsMethod:'vendor-order-size-estimate'}])
   assert.equal((await read(patch)).activeOrderObservation,null);
 const noPrice=await fixture({quotes:[],cached:()=>active,active:fetch}).api.readForDisplay();
 assert.equal(requests,1);assert.equal(noPrice.items[0].price,null);assert.equal(noPrice.items[0].pct,null);
 assert.equal(noPrice.items[0].activeOrderObservation.netAmt,400);
 assert.equal(noPrice.summary.market,null);
});
test('a stale, mismatched or active-side estimate cannot contribute a formal reduction or liquidation',()=>{
 const f=fixture(),sell={price:9.5,mainInflow:-1000000,pct:0};
 assert.ok(f.run(30,sell).acts.some(a=>a.type==='减仓'&&a.dependsOnFunds));
 for(const patch of [{proxy:true},{code:other},{fundsSource:'ths'},{fundsMethod:'vendor-active-order-estimate'},
   {fundsSourceTimestamp:now-15001},{fundsSourceTimestamp:null},{fundsSourceConflict:true}]){
  const v=f.run(30,{...sell,...patch});
  assert.equal(v.mainIn,null);assert.ok(!v.acts.some(a=>a.type==='减仓'||a.why.includes('主力净流出')));
  const deep=f.run(30,{...sell,...patch,price:8,pct:-7});
  assert.ok(deep.acts.some(a=>a.type==='止损'));assert.ok(!deep.acts.some(a=>a.type==='清仓'));
  assert.equal(add(f.run(30,patch)),undefined);
 }
 const deep=f.run(30,{...sell,price:8,pct:-7});
 assert.ok(deep.acts.some(a=>a.type==='清仓'&&a.dependsOnFunds));
});

function deliveryFixture(t,{price,pct,cost=10,bad=false,expireDuring='save'}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'holding-funds-expiry-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.writeFileSync(path.join(dir,'holdings.json'),JSON.stringify({capital:100000,items:[{code,name:code,cost,shares:1000}]}));
 const dedupeFile=path.join(dir,'.holdings_push.json');
 fs.writeFileSync(dedupeFile,JSON.stringify({rep:{},once:[]}));
 let clock=now,fundsAt=now-14999;
 const expire=()=>{clock=now+2;};
 const io=Object.create(fs);
 io.writeFileSync=(...args)=>{
  fs.writeFileSync(...args);
  if(expireDuring==='save')expire();
 };
 const messages=[];
 const api=createHoldings({fs:io,path,dir,nowDate:()=>new Date(clock),dataWindow:()=>true,
  S:{stocks:[],klines:new Map([[code,{rows}]])},
  newsContext:()=>({evidenceStatus:'available',goodAll:[],badAll:[],goodCodes:new Set(),badCodes:new Set(bad?[code]:[])}),
  em:{fetchBatchSnapshot:async()=>[quote(code,{price,pct,mainInflow:-1000000,mainPct:-2,
   fundsSourceTimestamp:fundsAt,fundsRetrievedAt:now})],fetchThsActiveBatch:async()=>new Map()},
  sseSend(){},sseSendEdit(){},
  privReady(){if(expireDuring==='format')expire();return true;},
  pushAll(message,_force,options){assert.equal(options.private,true);messages.push(message);}});
 return {api,messages,refreshFunds(){fundsAt=now;},dedupe:()=>JSON.parse(fs.readFileSync(dedupeFile,'utf8')).rep};
}

test('independent stop still dispatches when the liquidation funds expire during dedupe persistence',async t=>{
 const f=deliveryFixture(t,{price:8,pct:-7});
 await f.api.watch();
 assert.equal(f.messages.length,1);
 assert.match(f.messages[0],/【止损】/);
 assert.doesNotMatch(f.messages[0],/【清仓】|主力净流出/);
 assert.deepEqual(Object.keys(f.dedupe()),['止损:'+code]);

 f.refreshFunds();
 await f.api.watch();
 assert.equal(f.messages.length,2);
 assert.match(f.messages[1],/【清仓】/);
 assert.doesNotMatch(f.messages[1],/【止损】/);
 assert.deepEqual(Object.keys(f.dedupe()).sort(),['止损:'+code,'清仓:'+code].sort());
});

for(const {label,type,reason,...input} of [
 {label:'price-based reduction',price:9.5,pct:-4,type:'减仓',reason:/当日大跌/},
 {label:'news risk',price:10.2,pct:2,bad:true,type:'风险',reason:/利空/},
]){
 test(label+' keeps its valid reason when funds expire',async t=>{
  const f=deliveryFixture(t,input);
  await f.api.watch();
  assert.equal(f.messages.length,1);
  assert.match(f.messages[0],new RegExp('【'+type+'】'));
  assert.match(f.messages[0],reason);
  assert.doesNotMatch(f.messages[0],/主力净流出|资金撤离/);
  assert.deepEqual(Object.keys(f.dedupe()),[type+':'+code]);
 });
}

test('an expired funds-only reduction neither dispatches nor consumes its repetition key',async t=>{
 const f=deliveryFixture(t,{price:9.5,pct:0});
 await f.api.watch();
 assert.deepEqual(f.messages,[]);
 assert.deepEqual(f.dedupe(),{});
 f.refreshFunds();
 await f.api.watch();
 await f.api.watch();
 assert.equal(f.messages.length,1);
 assert.match(f.messages[0],/【减仓】.*主力净流出/);
 assert.deepEqual(Object.keys(f.dedupe()),['减仓:'+code]);
});

test('manual check still dispatches independent stop when funds expire during message formatting',async t=>{
 const f=deliveryFixture(t,{price:8,pct:-7,expireDuring:'format'});
 const result=await f.api.checkNow();
 assert.equal(result.fired,1);
 assert.equal(f.messages.length,1);
 assert.match(f.messages[0],/【止损】/);
 assert.doesNotMatch(f.messages[0],/【清仓】|主力净流出/);
 assert.deepEqual(f.dedupe(),{});
});

test('full-market fallback never strips a withdrawal, alias conflict or mock flag from funds',async()=>{
 for(const flag of ['fundsRetracted','fundsConflict','fundsSynthetic']){
  const st=quote(code,{price:8,pct:-4,mainInflow:-1000000,[flag]:true});
  const f=fixture({quotes:[],stocks:[st]});
  const x=(await f.api.compute(true)).items[0];
  assert.equal(x.mainIn,null,flag);
  assert.ok(x.acts.some(a=>a.type==='止损'),flag);
  assert.ok(!x.acts.some(a=>a.type==='清仓'),flag);
 }
});

test('declared valuation retains a historical price but cannot renew a cached 15-second position or action',async()=>{
 let at=now;
 const {api}=fixture({clock:()=>at});
 const first=await api.readForDisplay();
 const {declarationValuation}=await import('../public/nova/account-readout.mjs');
 const receipt={ok:true,...first,declarationRevision:api.declarationRevision()};
 const displayed=declarationValuation(receipt,now+15000);
 assert.match(displayed.summary,/仓位 10.2%/);
 assert.equal(displayed.exposure,'10.2%');
 assert.match(declarationValuation(receipt,now+15001).exposure,/仓位未知/);
 assert.equal(displayed.expiresAt,now+15001);
 assert.equal(declarationValuation(receipt,now+15001).summary,displayed.expiredSummary);
 assert.match(displayed.expiredSummary,/仓位 未知/);
 assert.equal(first.summary.positionPct,10.2);
 assert.equal(first.items[0].quoteQuality.canNotify,true);
 at=now+15000;
 assert.equal((await api.readForDisplay()).summary.positionPct,10.2);
 at++;
 const late=await api.readForDisplay();
 assert.equal(late.summary.positionPct,null);
 assert.equal(late.valuationStatus,'valued');
 assert.equal(late.summary.market,10200);
 assert.equal(late.items[0].quoteQuality.canNotify,false);
 assert.equal(late.items[0].quoteQuality.quoteAgeMs,15001);
 assert.equal(late.items[0].valuationOnly,true);
 assert.equal(late.items[0].acts.some(a=>a.urgent||a.canNotify),false);
 assert.equal(first.items[0].quoteQuality.canNotify,true);
});

test('contradictory or withdrawn prices never count towards the displayed declared book',async()=>{
 for(const patch of [{quoteConflict:true},{sourceConflict:true},{withdrawn:true},{revoked:true},
  {quoteAt:now+1},{receivedAt:now-1},{price:'10.2invalid'},{price:10.2,symbol:other}]){
  const {api}=fixture({quotes:[quote(code,patch),quote(other)],otherHolding:true});
  const book=await api.readForDisplay();
  assert.equal(book.valuationStatus,'incomplete',JSON.stringify(patch));
  assert.equal(book.items[0].price,null);
  assert.equal(book.items[1].price,10.2);
  assert.equal(book.items[1].weight,null);
  assert.equal(book.summary.market,null);
  assert.equal(book.summary.profit,null);
 }
});

test('expiry of another mark retracts only the dependent portfolio headroom from cached advice',async()=>{
 let at=now;
 const {api}=fixture({clock:()=>at,capital:200000,otherHolding:true,
  quotes:[quote(),quote(other,{quoteAt:now-14000,receivedAt:now-14000})]});
 const first=await api.readForDisplay();
 assert.ok(add(first.items[0]));
 at+=1001;
 const next=await api.readForDisplay();
 assert.equal(next.items[0].quoteQuality.canNotify,true);
 assert.equal(next.items[1].quoteQuality.canNotify,false);
 assert.equal(next.summary.positionPct,null);
 assert.equal(add(next.items[0]),undefined);
 assert.ok(add(first.items[0]));
});
