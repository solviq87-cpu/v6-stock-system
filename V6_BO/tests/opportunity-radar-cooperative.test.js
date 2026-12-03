'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module'),realRequire=createRequire(require.resolve('../server.js'));
const {createOpportunityRadar}=require('../src/server/opportunity-radar');
const now=Date.parse('2026-12-03T10:30:00+08:00');
const quote=(n,extra={})=>({code:String(600000+n),name:'合成行情',price:10,pct:4,speed:2,amount:3e8,turnover:4,floatCap:1e10,volume:300000,quoteAt:now-100,receivedAt:now-20,quoteSource:'eastmoney',quoteMode:'live',canNotify:true,canTrade:true,...extra});
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'radar-cooperative-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const radar=createOpportunityRadar({root,clock:()=>now,canWrite:()=>true}),tasks=[],batches=[],state={replica:false,fail:false},source=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const start=source.indexOf('let _radarEvaluatedQuotes='),end=source.indexOf('\nfunction observeOpportunityRadar(',start);assert.ok(start>0&&end>start);
 const context=vm.createContext({require:realRequire,Date:class extends Date{static now(){return now;}},Map,Set,JSON,Number,Array,console:{warn(){}},setImmediate:fn=>tasks.push(fn),SCAN_YIELD_EVERY:10,S:{klines:new Map(),fundDays:new Map(),candidatePool:[]},isReplica:()=>state.replica,isContinuousTrading:()=>true,productionSignalVersion:()=> 'isolated-native-producer',reviewRecommendationNews:()=>({status:'clear'}),sseSend(){},opportunityRadar:()=>({...radar,observe(input){if(state.fail)throw Error('isolated disk failure');batches.push(input.quotes);return radar.observe(JSON.parse(JSON.stringify(input))); }})});
 vm.runInContext(source.slice(start,end)+'\nglobalThis.enqueue=observePublicRadarQuotes;',context);
 async function drain(){let budget=50;while(tasks.length&&budget--){tasks.shift()();await new Promise(setImmediate);}assert.ok(budget>0,'bounded original consumer must stop without new input');}
 return {enqueue:rows=>context.enqueue(rows,'isolated-original-publication'),tasks,batches,state,radar,drain};
}
test('native public producer yields between bounded batches, coalesces pending quotes and finishes without a timer',async t=>{
 const f=fixture(t);f.enqueue(Array.from({length:25},(_,i)=>quote(i)));assert.equal(f.tasks.length,1);assert.equal(f.batches.length,0);
 f.tasks.shift()();assert.equal(f.batches.length,1);assert.equal(f.batches[0].length,10);
 f.enqueue([quote(24,{quoteAt:now-50,price:11})]);assert.equal(f.tasks.length,1,'new input reuses the same pending consumer');
 await f.drain();assert.deepEqual(f.batches.map(x=>x.length),[10,10,5]);assert.equal(f.batches[2].find(x=>x.code==='600024').price,11);
 assert.equal(f.tasks.length,0);const view=f.radar.view({day:'2026-12-03',quotes:Array.from({length:25},(_,i)=>quote(i,i===24?{quoteAt:now-50,price:11}:{}))});assert.equal(view.items.length,25,JSON.stringify(view));assert.equal(view.system.publicWork.pending,0);
});
test('native optional observer failure stays unavailable, then fresh input can recover without harming the original caller',async t=>{
 const f=fixture(t);f.state.fail=true;assert.doesNotThrow(()=>f.enqueue([quote(0)]));await f.drain();let view=f.radar.view({day:'2026-12-03'});assert.equal(view.status,'data-unavailable');assert.equal(view.system.publicWork.failed,'observation-failed');
 f.state.fail=false;f.enqueue([quote(0)]);await f.drain();view=f.radar.view({day:'2026-12-03',quotes:[quote(0)]});assert.equal(view.items.length,1,JSON.stringify(view));assert.equal(view.system.publicWork.failed,undefined);
});
test('a queued public observation cannot be confirmed by an unrelated newer quote',t=>{
 const f=fixture(t),old=quote(0),observation={...old,ts:now,publicMarketDiscovery:true,type:'突破观察',observationSignature:'breakout',logic:'合成原条件'};
 f.radar.observe({observations:[observation],quotes:[old],publicOnly:true});const newer=quote(0,{quoteAt:now-20,price:9});f.radar.observe({observations:[observation],quotes:[newer],publicOnly:true});
 const row=f.radar.view({day:'2026-12-03',quotes:[newer]}).items[0];assert.equal(row.currentValid,false);assert.equal(row.kind,'waiting');assert.equal(row.currentPrice,9);assert.equal(row.firstPrice,10);assert.equal(row.history.length,1);
});

test('a later arrival with an older original quote cannot retract the public match',async t=>{
 const f=fixture(t), newer=quote(0);
 f.enqueue([newer]);await f.drain();
 const day='2026-12-03',before=f.radar.view({day}).items[0];
 assert.equal(before.currentValid,true);
 const late=quote(0,{quoteAt:now-500,receivedAt:now,price:9.5,pct:-5,amount:0,speed:0,turnover:0});
 f.enqueue([late]);await f.drain();
 const after=f.radar.view({day}).items[0];
 assert.equal(after.currentValid,true);
 assert.equal(after.revision,before.revision);
 assert.equal(after.currentPrice,newer.price);
});
