'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const createHoldings=require('../holdings');
const code='600000',now=Date.parse('2026-11-05T10:00:00+08:00');
function declared(extra={},fallback=false){
 const items=[{code,name:'隔离样本',cost:10,shares:100,tags:[]}];
 const data={capital:100000,items,stopPct:-8,reducePct:-4,takePct:15,maxPosPct:90};
 const deny=()=>assert.fail('valuation cannot write holdings or send notices');
 const io={readFileSync:p=>p.endsWith('holdings.json')?JSON.stringify(data):'{}',writeFileSync:deny,renameSync:deny,existsSync:()=>false};
 const quote={code,price:9,quoteSource:'tencent',quoteAt:now,receivedAt:now,canNotify:true,canTrade:true,preClose:10,...extra};
 const bars=Array.from({length:10},()=>({close:10,high:10.1}));
 const api=createHoldings({fs:io,path,dir:'/temporary-fixture',S:{stocks:fallback?[quote]:[],klines:new Map([[code,{rows:bars}]])},
  nowDate:()=>new Date(now),em:{fetchBatchSnapshot:async()=>fallback?[]:[quote],fetchThsActiveBatch:async()=>new Map()},
  newsContext:()=>({evidenceStatus:'unknown',goodAll:[],badAll:[],goodCodes:new Set(),badCodes:new Set()}),
  sseSend:deny,sseSendEdit:deny,pushAll:deny});
 return {read:()=>api.readForDisplay({waitForValuation:true}),verdict:()=>api.verdict(code,quote,bars,{positionPct:1})};
}
test('Explicit adjusted prices cannot value declared raw cost or trigger stops on either quote path',async()=>{
 for(const fallback of [false,true])for(const extra of [
  {priceBasis:'qfq'},{priceBasis:'hfq'},{priceBasis:'unadjusted',adjustment:'qfq'},
  {priceBasis:'unadjusted',priceAdjustment:{mode:'hfq'}},{source:'eastmoney-public-history-fqt-1'}]){
  const d=declared(extra,fallback),result=await d.read(),row=result.items[0];
  assert.equal(result.valuationStatus,'incomplete');assert.equal(result.summary.profit,null);
  assert.equal(result.summary.positionPct,null);assert.equal(row.price,null);
  assert.equal(row.cost,10);assert.equal(row.shares,100);assert.equal(row.profitAmt,null);assert.equal(row.dayPnl,null);
  assert.equal(row.acts.some(x=>x.canNotify||x.type==='止损'),false);
  assert.deepEqual(d.verdict().acts,[]);
 }
});
test('Declared unadjusted quote permits a genuine loss estimate, legacy metadata does not certify a daily move',async()=>{
 for(const [extra,day] of [[{priceBasis:'unadjusted'},-100],[{},null]]){
  const result=await declared(extra).read();
  assert.equal(result.valuationStatus,'valued');assert.equal(result.summary.profit,-100);
  assert.equal(result.items[0].dayPnl,day);assert.equal(result.items[0].floatPct,-10);
  assert.equal(result.brokerVerified,false);assert.equal(result.canTrade,false);
 }
});
