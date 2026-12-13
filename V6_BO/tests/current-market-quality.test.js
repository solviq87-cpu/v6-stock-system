'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createRequire}=require('node:module'),serverPath=require.resolve('../server.js'),source=fs.readFileSync(serverPath,'utf8');
const now=Date.parse('2026-12-04T10:45:00+08:00');
const quote=(code,pct,extra={})=>({code,name:'隔离反例',price:10,pct,volume:100,quoteAt:now-1000,receivedAt:now,
 quoteSource:'eastmoney',quoteMode:'public-live-unverified',canTrade:true,...extra});
function mood(stocks,extra={}){
 class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const s=source.indexOf('function boardQualityOf('),e=source.indexOf('// ═══ go 轮 C2',s);
 const c=vm.createContext({Date:Clock,require:createRequire(serverPath),S:{global:[],stocks,stocksAt:now,ztPool:[],...extra},
  A:{isLimitUp:(_c,_n,p)=>p>=9.7,limitPctOf:()=>10},sectorMktFlow:()=>null,idxRtLine:()=>null,todayStr:()=> '20261204'});
 vm.runInContext(source.slice(s,e),c);return c.marketMood();
}
test('market mood does not count NaN, coercible changes or untraded rows as flat',()=>{
 const m=mood([quote('600001',1),quote('600002',-1),quote('600003',0),quote('600004',NaN),
  quote('600005',''),quote('600006',false),quote('600007',0,{volume:0})]);
 assert.deepEqual([m.upN,m.downN,m.flatN],[1,1,1]);
 assert.equal(m.breadthQuality.excludedSymbols,4);assert.equal(m.mood,'未判定');assert.equal(m.advice,'观望');
});
test('fresh acquisition time cannot make an old quote or a conflicting identity current',()=>{
 const m=mood([quote('600001',1),quote('600002',1,{quoteAt:now-15001}),quote('600003',1,{quoteAt:now-86400000}),
  quote('600004',1,{quoteAt:now+1,receivedAt:now+1}),quote('600005',1,{symbol:'600006'}),quote('600007',1,{priceBasis:'qfq'})]);
 assert.deepEqual([m.upN,m.downN,m.flatN],[1,0,0]);assert.equal(m.breadthQuality.excludedSymbols,5);
});
test('same-code duplicates cannot count twice or select one side of contradictory evidence',()=>{
 const m=mood([quote('600001',1),quote('600001',-1),quote('600002',-1)]);
 assert.deepEqual([m.upN,m.downN,m.flatN],[0,1,0]);assert.equal(m.breadthQuality.excluded.duplicate,1);
});
test('historical source pools cannot supply current downside counts and a valid zero is retained',()=>{
 const stocks=[quote('600001',1),quote('600002',-1)];
 assert.equal(mood(stocks,{ztDay:'20261201',dtPool:{day:'20261201',tc:16,at:now}}).dtN,0);
 const current=mood(stocks,{dtPool:{day:'20261204',tc:0,at:now}});assert.equal(current.dtN,0);assert.equal(current.dtSrc,'东财跌停池');
});
test('no qualified quotes preserves missing counts without a neutral invented observation',()=>{
 const m=mood([quote('600001',0,{quoteAt:now-15001}),quote('600002',NaN)]);
 assert.equal(m.mood,'未判定');assert.equal(m.upN,null);assert.equal(m.flatN,null);assert.equal(m.breadthQuality.excludedSymbols,2);
});
test('an unlimited-listing return above 100 percent is not discarded as invalid data',()=>{
 const m=mood([quote('600001',230,{listingStage:'unlimited'}),quote('600002',0)]);
 assert.deepEqual([m.upN,m.flatN],[1,1]);assert.equal(m.breadthQuality.excludedSymbols,0);
});
test('EV context does not reuse a historical or expired breadth observation',()=>{
 const s=source.indexOf('function evEnvNow()'),e=source.indexOf('// EV 门判定',s);
 for(const b of [{isToday:false,upRatio:1},{isToday:true,upRatio:1,decisionEligible:false},{upRatio:null,decisionEligible:true}]){
  const c=vm.createContext({todayBreadth:()=>b,_envLayerOf:value=>value===null?'未知':'偏冷'});
  vm.runInContext(source.slice(s,e),c);assert.equal(c.evEnvNow(),'未知');
 }
});
test('board quality does not turn empty strings, booleans or negative counts into hard boards',()=>{
 const s=source.indexOf('function boardQualityOf('),e=source.indexOf('function marketMood()',s),c=vm.createContext({});
 vm.runInContext(source.slice(s,e),c);
 const q=c.boardQualityOf([{}, {breakCount:''},{breakCount:false},{breakCount:-1},{breakCount:0},{breakCount:1}]);
 assert.deepEqual([q.hard,q.weak,q.missing,q.hardRate],[1,1,4,50]);
});
test('the existing view expiry queue tracks the independent current quote beside an old selection record',()=>{
 const ui=fs.readFileSync(require.resolve('../public/nova/market.js'),'utf8');
 const s=ui.indexOf('export function independentCardQuote('),e=ui.indexOf('export function stockPriceReadout(',s);
 const body=ui.match(/^const quoteAt=.*$/m)[0]+'\n'+ui.slice(s,e).replace(/^export /,'')+'\n'+
  ui.match(/^const quoteExpiries=.*$/m)[0]+'\n globalThis.read=quoteExpiries;';
 const q={quoteAt:now-1000},ctx=vm.createContext({Date:class extends Date{static now(){return now;}},independentQuote:state=>state.quote??null});
 vm.runInContext(body,ctx);
 const old={code:'002197',quoteAt:now-86400000};
 assert.ok(Array.from(ctx.read([old],{quote:q})).includes(now+14001));
 const publishedAt=now-10,snapshotVersion='c'.repeat(64);
 const overlay={publishedAt,snapshotVersion,quote:{...q,code:old.code,publishedAt,canTrade:false,canNotify:false,verifiedLive:false}};
 const research={...old,currentCardObservation:overlay};
 assert.ok(Array.from(ctx.read([research],{marketClock:{trading:true}})).includes(now+14001));
 assert.ok(!Array.from(ctx.read([research],{marketClock:{trading:true},dashboard:{observedAt:publishedAt+1}})).includes(now+14001));
});
test('a historical drawer still expires its separate current quote without replacing the historical observation',()=>{
 const ui=fs.readFileSync(require.resolve('../public/nova/market.js'),'utf8'),s=ui.indexOf('function armExpiry()'),e=ui.indexOf('function refreshQuoteLabel()',s);
 const row={historicalClose:true,quoteAt:now-86400000},before=JSON.stringify(row);let dates;
 const ctx=vm.createContext({Date:class extends Date{static now(){return now;}},ctx:{state:{}},code:'002197',row,displayedQuoteAt:row.quoteAt,
  independentQuote:()=>({quoteAt:now-1000}),expiry:{watch:value=>{dates=Array.from(value);}}});
 vm.runInContext(ui.slice(s,e),ctx);ctx.armExpiry();assert.deepEqual(dates,[now+14001]);assert.equal(JSON.stringify(row),before);
});
test('the existing quote index tolerates partial rows and does not retain a replaced quote object',async()=>{
 const {independentCardQuote}=await import('../public/nova/market.js');
 const read=state=>independentCardQuote(state,{code:'002197'});
 const first={code:'002197',price:7.76},row={code:'002197',currentQuote:first},state={dashboard:{rows:[null,{},row]}};
 assert.equal(read(state),first);
 const next={code:'002197',price:10.32};row.currentQuote=next;assert.equal(read(state),next);
 state.dashboard.rows[2]={code:'002197',currentQuote:{code:'002197',price:10.33}};assert.equal(read(state).price,10.33);
 state.dashboard.rows[2]=row;
 row.currentQuote={code:'600000',price:10.32};assert.equal(read(state),null);
});
