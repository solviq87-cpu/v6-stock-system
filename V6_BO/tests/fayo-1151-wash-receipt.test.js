'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {createRequire}=require('node:module');
// Reuse the original 80-session fixture, actual runtime, scanner, and relay
// consumer without changing or registering another copy of the frozen tests.
const harness=require.resolve('./repair-pattern-server-wiring.test.js');
const original=fs.readFileSync(harness,'utf8');
const {fixture,stock,priorSignal,initialTime,day,source,serverRequire}=vm.runInNewContext(
 original.slice(0,original.indexOf('function installOriginalRuntime('))+
 '\n({fixture,stock,priorSignal,initialTime,day,source,serverRequire})',
 {require:createRequire(harness),__dirname,process:{env:{}}});
const sessionDay=day.replaceAll('-','');
function setup(opts={}){
 const x=fixture(opts);
 // Supply the two clocks emitted by today's production flow adapter.
 if(!opts.extra?.klineFlowOf){
  const read=x.context.klineFlowOf;
  x.context.klineFlowOf=async code=>({at:initialTime-400,data:{...(await read(code)).data,
    code,source:'em',upstream:'eastmoney',fundsMethod:'vendor-order-size-estimate',
    sourceTimestamp:initialTime-1000,retrievedAt:initialTime-150}});
 }
 Object.assign(x.state,{stocksAt:initialTime-100,stocksVersion:'a'.repeat(64)});
 return x;
}
const second=()=>stock({code:'600002',mktcap:500e8});
const codes=d=>Array.from(d.items,r=>r.code);
test('FD243/244/251/252 duplicate rows and explicit measurement issues cannot enter either screen',async()=>{
 const stocks=[stock(),stock({price:14}),second(),stock({code:'600003',floatCapStatus:'conflict'}),
   stock({code:'600004',amountStatus:'estimated'}),stock({code:'600005',turnoverConflict:true}),
   stock({code:'600006',symbol:'600007'}),stock({code:'600007',mktcap:29e8,floatCap:28e8})];
 const x=setup({stocks}),d=await x.scan();
 assert.deepEqual(codes(d),['600002']);assert.equal(d.count,1);
 assert.equal(d.washCoverage.duplicateRows,1);assert.equal(d.washCoverage.ambiguousSymbols,1);
 assert.equal(d.washCoverage.belowCap,1);assert.equal(d.washCoverage.reasons.quote,5);
 assert.equal(d.washCoverage.unjudged,5);assert.equal(d.washCoverage.reasons.deferred,0);
 assert.deepEqual(Array.from(x.calls.klines),['600002']);
});
test('FD251 repair continuity preserves research without bypassing current board or entry gates',async()=>{
 for(const [patch,board] of [[{},'gem'],[{pct:4},'all'],[{amount:1},'all']]){
  const x=setup({stocks:[stock(patch)],tracked:[priorSignal()]});
  const d=await x.context.washTrendScan({board,force:true,interactive:true});
  assert.equal(d.repairSignals.length,1);assert.equal(x.calls.klines.length,1);
  assert.deepEqual(codes(d),[]);assert.equal(d.washCoverage.matched,0);
 }
});
test('FD251/252 in-flight withdrawal or a concurrent recompute cannot deliver the old count',async()=>{
 const x=setup(),first=await x.scan();
 assert.equal(first.count,1);
 const old=x.context.klineRows;
 let release,entered;
 const running=new Promise(r=>{entered=r;}),hold=new Promise(r=>{release=r;});
 x.context.klineRows=async(...args)=>{entered();await hold;return old(...args);};
 const next=()=>x.context.washTrendScan({board:'all',force:true,interactive:true});
 const pending=next();await running;
 const busy=await next();
 x.state.stocks[0].withdrawn=true;release();
 const late=await pending;
 for(const d of [busy,late]){
  assert.equal(d.status,'computing');assert.equal(d.count,null);assert.deepEqual(codes(d),[]);
 }
 assert.equal(x.calls.captures.length,1);
});
test('FD243/251 explicit contrary history and main-flow identities, clocks or withdrawals stay unresolved',async()=>{
 for(const [kind,patch] of [['history',{revoked:true}],['history',{quality:{withdrawn:true}}],
    ['funds',{symbol:'600002'}],['funds',{sourceTimestamp:initialTime+1,retrievedAt:initialTime+2}],
    ['funds',{withdrawn:true}],['funds',{fundsMethod:'vendor-active-order-estimate'}],
    ['funds',{tradeDate:'2026-11-27'}]]){
  const x=setup();
  if(kind==='history')Object.assign(x.context._klineReadMeta.get('600001').snapshot,patch);
  else x.context.klineFlowOf=async()=>({data:{source:'em',today:3e6,mainPct:2,sourceTimestamp:initialTime-400,retrievedAt:initialTime-200,...patch}});
  const d=await x.scan();
  assert.deepEqual(codes(d),[],JSON.stringify(patch));assert.equal(d.washCoverage.reasons[kind],1);
  assert.equal(d.count,null);
 }
});
test('FD243/244 retained count differs from returned page and cannot survive contradictory source receipts',async()=>{
 const {poolReportedCount}=await import('../public/nova/pool-receipt.mjs');
 const x=setup({stocks:[stock(),second()]}),d=structuredClone(await x.scan());
 d.snapshotDay=sessionDay;
 const archive={day,state:'live'};
 assert.equal(poolReportedCount(d,'wash',archive),2);
 d.items=d.items.slice(0,1);assert.equal(poolReportedCount(d,'wash',archive),2);
 for(const change of [v=>v.nAcc++,v=>v.washCoverage.judged--,v=>v.washCoverage.reasons.quote++,
   v=>v.washCoverage.matched++,v=>v.items[0].price++,v=>v.items[0].receivedAt=initialTime+1,
   v=>v.items[0].repairSignal.code='600003',v=>v.items[0].repairSignal.lifecycle='invalidated',
   v=>v.washCoverage.sectorGaps.heat++,v=>v.stockSnapshotVersion='f'.repeat(64)]){
  const bad=structuredClone(d);change(bad);
  assert.equal(poolReportedCount(bad,'wash',archive),null,change.toString());
 }
});

function request(x,method='GET',max=1,board='all'){
 const start=source.indexOf("  if (p === '/api/wash-trend' ||");
 const end=source.indexOf('  // jn 轮：',start);
 assert.ok(start>0&&end>start);
 return new Promise(resolve=>{
  const run=vm.runInContext('(function(req,res,json){'+source.slice(start,end)+'})',x.context);
  Object.assign(x.context,{marketDisplaySession:()=>({day:sessionDay,trading:true}),
    p:'/api/wash-trend',poolLimit:max,u:new URL('https://local.invalid/api/wash-trend?board='+board),
    setTimeout,clearTimeout,archiveOnly:false,retainMarketCardResponse:()=>false,
    requestCurrent:()=>true,isEditorReq:()=>true,
    boardQuotePublicationCurrent:({rows,at,version})=>rows===x.state.stocks&&at===x.state.stocksAt&&version===x.state.stocksVersion});
  run({method},{setHeader(){}},(_,result)=>resolve(structuredClone(result)));
 });
}
test('FD243/244 GET verifies the retained publication before slicing, rejects changed proof and never starts work',async()=>{
 for(const mutate of [(x,d)=>d.items[1].price++,(x,d)=>d.washCoverage.judged++,
    x=>x.state.stocks[1].revoked=true,x=>x.context._klineReadMeta.get('600002').snapshot.withdrawn=true,
    x=>x.bars.at(-2).close++,x=>x.state.stocks.push({...second()})]){
  const x=setup({stocks:[stock(),second()]}),d=await x.scan(),before=x.calls.klines.length;
  const ok=await request(x);
  assert.equal(ok.publishedOnly,true);assert.equal(ok.count,2);assert.equal(ok.items.length,1);assert.equal(d.items.length,2);
  mutate(x,d);
  const bad=await request(x);assert.equal(bad.status,'not-ready',mutate.toString());assert.deepEqual(bad.items,[]);
  assert.equal(x.calls.klines.length,before);assert.equal(x.calls.push.length,0);
 }
});
test('FD251/252 POST binds the finished publication before sending a response',async()=>{
 const x=setup({stocks:[stock(),second()]});
 const first=await request(x,'POST',1);
 assert.equal(first.count,1);assert.equal(first.washCoverage.matched,2);
 const scan=x.context.washTrendScan;
 x.context.washTrendScan=async opts=>{const d=await scan(opts);x.state.stocksVersion='b'.repeat(64);return d;};
 const bad=await request(x,'POST');
 assert.equal(bad.count,null);assert.deepEqual(bad.items,[]);assert.equal(x.calls.push.length,0);
});
test('FD243/251 a missing flow clock cannot enter an interactive scan or restore eligible status',async()=>{
 const {originalFunds}=require('../src/core/wash-scan-evidence');
 for(const patch of [{},{sourceTimestamp:initialTime-200},{retrievedAt:initialTime-100},
   {sourceTimestamp:null,retrievedAt:null},{sourceTimestamp:initialTime-200,retrievedAt:initialTime-100,source:'ths'}]){
  const flow={data:{source:'em',today:4e6,mainPct:1,...patch}};
  assert.equal(originalFunds(flow,'600001',day,initialTime),null);
  const x=setup({extra:{klineFlowOf:async()=>flow}});
  const d=await request(x,'POST');
  assert.equal(d.count,null);assert.equal(d.washCoverage.reasons.funds,1);assert.deepEqual(codes(d),[]);
  assert.equal(x.calls.push.length,0);
 }
 const active={at:initialTime-10,data:{today:4e6,mainPct:1,source:'em'}};
 const latest=setup({extra:{klineFlowOf:async()=>active}});
 assert.equal((await latest.scan()).count,null);
});
test('FD243 an undated historical research input never grants live publication, recommendation or push',async()=>{
 const {poolReportedCount}=await import('../public/nova/pool-receipt.mjs');
 const x=fixture({primary:true});
 Object.assign(x.state,{stocksAt:initialTime-100,stocksVersion:'a'.repeat(64)});
 const d=await x.scan();
 assert.equal(d.washCoverage.undatedFunds,1);assert.equal(d.completeForScope,false);
 assert.equal(d.items[0].canNotify,false);assert.equal(d.items[0].canTrade,false);
 assert.equal((await request(x)).status,'not-ready');
 assert.equal(poolReportedCount(d,'wash',{day,state:'live'}),null);
 assert.equal(x.calls.push.length,0);
});
test('FD252 board fallback retains its incomplete assessment and explains remaining gaps',async()=>{
 const x=setup({stocks:[stock({code:'300001'}),stock({code:'300002',turnover:null})]});
 const data=await request(x,'POST',20,'main');
 assert.equal(data.boardFallback,true);assert.equal(data.board,'all');
 assert.equal(data.completeForScope,false);assert.equal(data.washCoverage.unjudged,1);
 assert.match(data.note,/回退全板块[^）]*未判定/);assert.doesNotMatch(data.note,/全部已完成|完整结果/);
});
