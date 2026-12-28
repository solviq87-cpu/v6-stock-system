import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import * as nativeMarket from '../public/nova/market.js';
import * as marketEvidence from '../public/nova/market-evidence.js';

const html=readFileSync(new URL('../public/nova/tianshu.html',import.meta.url),'utf8');
function section(from,to){
 const start=html.indexOf(from),end=html.indexOf(to,start+1);
 assert.ok(start>0&&end>start);
 return html.slice(start,end);
}
const day='2026-12-28',now=Date.parse(day+'T10:03:00+08:00'),code='600000';
const base={code,price:10.1,pct:1,tradeDate:day,quoteAt:now-121000,receivedAt:now-120000,
 publishedAt:now-120000,quoteRecordId:'a'.repeat(64),quoteSource:'tencent',priceBasis:'unadjusted',
 quoteStatus:'base-observation',quoteUse:'display-only',canTrade:false,canNotify:false,verifiedLive:false};
const live={...base,price:10.2,pct:2,quoteAt:now-1000,receivedAt:now-100,publishedAt:now,
 quoteStatus:'recent-unverified',quoteRecordId:'b'.repeat(64),focus:true,volRatio:5};
const original={code,tradeDate:day,price:base.price,pct:base.pct,quoteAt:base.quoteAt,receivedAt:base.receivedAt,
 quoteSource:base.quoteSource,priceBasis:base.priceBasis,quoteStatus:'stale',volRatio:1.2,
 score:91,signals:['隔离条件'],canTrade:false,canNotify:false,baseQuote:base,currentQuote:live};
function state(row){
 return {authenticated:true,sessionRole:'edit',trading:true,marketClock:{day,trading:true},
  dashboard:{observedAt:base.publishedAt,snapshotVersion:'f'.repeat(64),rows:row?[row]:[]}};
}
function reader(){
 return runInNewContext(section('var LIVE_STOCKS=', 'function liveStockArrays(){')+
  section('function poolItems(d){','function fmtNum(v,digits){')+
  section('  API.poolObservation=', '  window.TianShuAPI = API;')+
  '({read:({'+section('opportunities: function(poolId,','stock: async function(code,')+
  '}).opportunities,observation:API.poolObservation,stocks:LIVE_STOCKS})',{
   CFG:{mode:'live',endpoints:{}},nativeMarket,marketEvidence,API:{},Date,
   sourceAtOf:()=>null,liveStockArrays:()=>({}),envelope:(data,status,error)=>({data,status,error}),
   liveGet:()=>assert.fail('opening ranked must not rescan')
  });
}
// The VM and both imported market modules must share the same Shanghai day.
// Mocking only the VM would let the host date veto the original selection.
test.beforeEach(t=>{t.mock.timers.enable({apis:['Date'],now});});
test('ranked preserves the selected price, clock, signal and volume ratio while the current observation changes',async()=>{
 const r=reader(),result=await r.read('ranked',state(original)),pool=result.data.pool;
 assert.equal(result.status,'ok');
 const row=pool.evidence[pool.idx[0]];
 assert.equal(row.price,10.1);
 assert.equal(row.pct,1);assert.equal(row.quoteAt,base.quoteAt);assert.equal(row.selectionPrice,null);
 assert.equal(row.vol,'1.2');assert.match(row.why,/隔离条件/);
 assert.equal(r.stocks[0].price,10.2);assert.equal(pool.splitQuotes,true);
 const show=(next,t)=>r.observation(row.raw,state(next),pool.stale,t).text;
 assert.match(show(original,live.quoteAt+15000),/独立观察 10\.20/);
 assert.match(show(original,live.quoteAt+15001),/10 分钟基础价 10\.10/);
 assert.doesNotMatch(show(original,base.quoteAt+600001),/10\.10|10\.20/);
 const changed={...original,currentQuote:{...live,price:9.8,pct:-2,quoteAt:now+9000,receivedAt:now+9500,publishedAt:now+10000}};
 assert.match(show(changed,now+10000),/独立观察 9\.80/);
 const withdrawn={...original,currentQuote:null,baseQuote:null,quoteReview:{code,status:'conflict',quoteAt:now+9000}};
 assert.doesNotMatch(show(withdrawn,now+12000),/10\.10|10\.20|9\.80/);
 assert.equal(row.price,10.1);
 const supplied=await r.read('ranked',state({...original,pickPrice:9.95}));
 assert.equal(supplied.data.pool.evidence[0].selectionPrice,9.95);
 assert.equal(supplied.data.pool.evidence[0].price,10.1);
});
test('ranked rejects the retained selection at the next Shanghai midnight',async t=>{
 const r=reader();
 assert.equal((await r.read('ranked',state(original))).status,'ok');
 t.mock.timers.setTime(Date.parse(day+'T00:00:00+08:00')+86400000);
 const result=await r.read('ranked',state(original));
 assert.equal(result.status,'empty');
 assert.equal(result.data.pool.idx.length,0);
 assert.equal(result.data.pool.verifiedEmpty,false);
 assert.equal(result.data.pool.count,null);
});
test('ranked has no confirmed zero for missing or vetoed candidates, and access stays owner-only',async()=>{
 const r=reader();
 for(const row of [null,{...original,currentSourceConfirmed:false},{...original,blocked:true}]){
  const result=await r.read('ranked',state(row));
  assert.equal(result.status,'empty');assert.equal(result.data.pool.verifiedEmpty,false);assert.equal(result.data.pool.count,null);
 }
 const denied=await r.read('ranked',{...state(original),sessionRole:null});
 assert.equal(denied.error.code,'READ_ONLY');assert.equal(denied.data,null);
 assert.equal(r.stocks.length,0);
});
