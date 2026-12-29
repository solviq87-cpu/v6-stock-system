'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {quoteUseEligibility,quoteSnapshotFields,quoteConstraints,quoteConstraintsBlock}=require('../src/core/quote-observation-view');
const {QuotePriceCache,withdrawRejected,deniedTick}=require('../src/core/quote-publication-order');
const day='2026-11-16',compact='20261116',at=Date.parse(day+'T10:00:00+08:00');
const row={code:'600000',tradeDate:day,quoteAt:at-1000,receivedAt:at-500,quoteSource:'tencent',priceBasis:'unadjusted',
 price:10,volume:10000,volumeUnit:'shares',preClose:10,canTrade:true,canNotify:true};
const layers=[p=>({quality:p}),p=>({feed:p}),p=>({sourceReceipt:p}),p=>({sourceReceipt:{quality:p}}),p=>({provenance:p})];
test('STR06 C03 only sourceTradeDate may use an exact same-day compact provider date',()=>{
 for(const make of layers)for(const date of [day,compact]){
  const r={...row,...make({sourceTradeDate:date,tradeDate:day,provider:'tencent',canNotify:false})};
  const q=quoteUseEligibility(r,at);
  assert.equal(q.canTrade,true);
  assert.equal(q.canNotify,false);
  assert.equal(quoteConstraintsBlock(quoteConstraints(r),at),false);
  assert.equal(quoteSnapshotFields(r).canNotify,false);
  assert.equal(quoteUseEligibility({...r,canTrade:false},at).canTrade,false);
  assert.equal(quoteUseEligibility({...r,tradeDate:compact},at).canTrade,false);
  assert.equal(quoteUseEligibility({...r,quoteAt:null},at).canTrade,false);
 }
});
test('STR06 C03 mixed outer and nested source dates must agree before a receipt can confirm or withdraw an earlier tick',()=>{
 const dates=[day,compact,'20261113','2026-11-13','20260230','2026/11/16',20261116,compact+' '];
 for(const outer of dates)for(const inner of dates){
  const same=[outer,inner].every(value=>value===day||value===compact);
  const receipt={...row,sourceTradeDate:outer,sourceReceipt:{quality:{sourceTradeDate:inner}}};
  const label=JSON.stringify([outer,inner]);
  assert.equal(quoteUseEligibility(receipt,at).canTrade,same,label);
  const cache=new QuotePriceCache();
  const veto={...receipt,quoteAt:at-200,receivedAt:at-100,sourceReceipt:{quality:{sourceTradeDate:inner,withdrawn:true}}};
  withdrawRejected([veto],at,()=>null,()=>assert.fail('no prior wire'),null,cache);
  assert.equal(deniedTick(cache,row,at),same,label);
  assert.equal(deniedTick(cache,{...row,quoteSource:'sina'},at),false,label);
  assert.equal(deniedTick(cache,{...row,quoteAt:at-50},at),false,label);
 }
});
test('STR06 C03 malformed dates, conflicts and expired or unauthorized receipts still veto a compact same-day claim',()=>{
 for(const make of layers)for(const patch of [
  ...['2026-11-13','20261113','2026-11-17','20261117','20260230','2026/11/16','2026-1116','20261116 ',' 20261116',
    '20261116T10:00:00','',20261116,true,[compact],{day:compact}].map(sourceTradeDate=>({sourceTradeDate})),
  {tradeDate:compact},{tradeDate:'2026-11-13'},{authorized:false},{status:'withdrawn'},{provider:'sina'},
  {validUntil:at-1},{receivedAt:at+1},{quoteAt:at-1100},{valid:false},{quoteConflict:true},{available:false}
 ]){
  const r={...row,...make({sourceTradeDate:compact,...patch})};
  assert.equal(quoteUseEligibility(r,at).canTrade,false,JSON.stringify(patch));
  assert.equal(quoteUseEligibility(r,at).canNotify,false,JSON.stringify(patch));
  assert.equal(quoteUseEligibility({code:r.code,price:r.price,...quoteSnapshotFields(r)},at).canTrade,false,JSON.stringify(patch));
 }
 const mixed={...row,sourceReceipt:{sourceTradeDate:'2026-11-13',quality:{sourceTradeDate:compact}}};
 assert.equal(quoteUseEligibility(mixed,at).canTrade,false);
});
test('STR06 C03 a same-day compact withdrawal blocks an older tick only for the original provider and day',()=>{
 for(const [patch,blocked] of [
  [{sourceTradeDate:day},true],[{sourceTradeDate:compact},true],[{sourceTradeDate:'20261113'},false],
  [{sourceTradeDate:compact,tradeDate:compact},false],[{sourceTradeDate:compact,day:compact},false],
  [{sourceTradeDate:compact,quoteSource:'sina'},false]
 ]){
  const cache=new QuotePriceCache();
  const next={...row,quoteAt:at-200,receivedAt:at-100,sourceReceipt:{quality:{...patch,withdrawn:true}}};
  withdrawRejected([next],at,()=>null,()=>assert.fail('no prior wire'),null,cache);
  assert.equal(deniedTick(cache,row,at),blocked,JSON.stringify(patch));
  assert.equal(deniedTick(cache,{...row,quoteAt:at-50},at),false);
 }
});
