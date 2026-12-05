'use strict';
// Synthetic historical states only; no market or investment evidence.
const test=require('node:test'),assert=require('node:assert/strict');
const stateImplementations=[require('../src/strategy/historical-session'),require('../../V6_WEB/src/vendor/historical-session')];
const ledgers=['position-ledger-backtest','research-v2-position-ledger-backtest'];
function fixture(){
 const stock={symbol:'600001',market:'main',isST:false,suspended:false,tradable:true,
  bars:Array.from({length:40},(_,i)=>({date:new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10),open:10,high:10.1,low:9.9,close:10,volume:100000,isST:false,suspended:false,tradable:true}))};
 return {stock,options:{stocks:[stock],start:27,end:31,source:'simulated',selectCandidates:()=>['600001'],topN:1}};
}
test('explicit unknown historical flags survive projection and refuse opening execution',()=>{
 for(const {historicalSecurityState,atLockedLimit} of stateImplementations)for(const key of ['isST','suspended','tradable']){
  const {stock}=fixture(),bar={...stock.bars[28],[key]:null};
  assert.equal(historicalSecurityState(stock,bar)[key],null,key+' cannot borrow current status');
  for(const side of ['buy','sell'])assert.equal(atLockedLimit(bar,stock.bars[27],stock,side).blocked,true);
 }
});
for(const name of ledgers){
 const {ledgerBacktest}=require('../src/strategy/'+name);
 test(name+' cannot buy on an explicit unknown signal or execution state',()=>{
  for(const day of [27,28])for(const key of ['isST','suspended','tradable']){
   const {stock,options}=fixture();stock.bars[day][key]=null;
   const r=ledgerBacktest(options);
   assert.ok(!r.orders.some(o=>o.day===28&&o.side==='buy'&&o.status==='filled'),key+' day '+day);
  }
 });
 test(name+' keeps a blocked unknown-state exit in the account until a later known session',()=>{
  const {stock,options}=fixture();stock.bars[29].suspended=null;
  const r=ledgerBacktest(options);
  assert.ok(r.orders.some(o=>o.day===28&&o.side==='buy'&&o.status==='filled'));
  assert.ok(r.orders.some(o=>o.day===29&&o.side==='sell'&&o.status==='blocked'));
  assert.ok(!r.orders.some(o=>o.day===29&&o.side==='sell'&&o.status==='filled'));
  assert.ok(r.orders.some(o=>o.day===30&&o.side==='sell'&&o.status==='filled'));
 });
}
test('model training excludes explicit unknown signal and price-label states without borrowing current flags',{timeout:60000},()=>{
 const {modelExperiment}=require('../src/strategy/model-experiment');
 const dates=[];for(let t=Date.UTC(2025,0,2);dates.length<104;t+=86400000)if(![0,6].includes(new Date(t).getUTCDay()))dates.push(new Date(t).toISOString().slice(0,10));
 for(const key of ['isST','suspended','tradable']){
  const stocks=Array.from({length:5},(_,j)=>({symbol:String(600000+j),market:'main',isST:false,suspended:false,tradable:true,
   bars:dates.map((date,i)=>{const open=10+j+i*.02+.1*Math.sin(i/(j+3)),close=open+.02*Math.cos(i+j);
    return {date,open,close,high:Math.max(open,close)+.03,low:Math.min(open,close)-.03,volume:100000+i*5+j,isST:false,suspended:false,tradable:true};})}));
  stocks[0].bars[70][key]=null;
  const result=modelExperiment({source:'simulated',splitDay:88,models:['ridge'],tradingDates:dates,stocks});
  assert.equal(result.trainingRows,127,key);
  assert.equal(result.sampleAudit.training.rejected.HISTORICAL_STATUS_UNAVAILABLE,1,key);
  assert.equal(result.sampleAudit.training.rejected.LABEL_UNAVAILABLE,2,key);
  assert.equal(result.autoTrade,false);
 }
});
