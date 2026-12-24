import {test} from 'node:test';
import assert from 'node:assert/strict';
import {observationSimulated as rejected,simulatedMarker} from '../public/nova/muse-wiring-state.mjs';

function response(){
 const receipt={code:'600884',tradeDate:'2026-12-21',quoteRecordId:'a'.repeat(64),quoteAt:1797840543000,canTrade:false,canNotify:false};
 const levels={period:'day',priceBasis:'qfq',throughDay:'2026-12-18',
  supports:[{reasons:[{kind:'ma',periods:10,throughDay:'2026-12-18'}]}],
  resistances:[{reasons:[{kind:'platform-high',date:'2026-12-01',confirmed:'2026-12-14'}]}]};
 return {ok:true,code:receipt.code,asOf:receipt.tradeDate,historicalOnly:true,canTrade:false,canNotify:false,
  closeSnapshotId:'b'.repeat(24),currentQuote:{...receipt,verifiedLive:false,source:'tencent',quoteSource:'tencent',
   closeReview:{...receipt,levels,retrospective:true}}};
}
for(const route of ['/api/kline','/api/analyze']){
 test(route+' scopes deep technical labels to a matching historical receipt',()=>{
  const raw=response();
  assert.equal(rejected(route,raw),false);
  assert.equal(simulatedMarker(raw),true);
  assert.equal(rejected('/api/state',raw),true);
  for(const mutate of [
   a=>a.canTrade=true,a=>a.historicalOnly=false,a=>a.currentQuote.verifiedLive=true,
   a=>a.currentQuote.closeReview.quoteRecordId='c'.repeat(64),a=>a.currentQuote.closeReview.code='000001',
   a=>a.currentQuote.closeReview.canNotify=true,a=>a.currentQuote.closeReview.levels.throughDay=a.asOf,
   a=>a.currentQuote.closeReview.levels.supports[0].reasons[0].kind='fixture',
   a=>a.currentQuote.closeReview.levels.supports[0].reasons[0].kind='unknown',
   a=>a.currentQuote.closeReview.levels.resistances[0].reasons[0].mock=true,
   a=>a.currentQuote.closeReview.levels.resistances[0].reasons[0].source='archive',
   a=>a.currentQuote.closeReview.levels.other=structuredClone(a.currentQuote.closeReview.levels.supports),
   a=>a.other=structuredClone(a.currentQuote)
  ]){
   const changed=response();
   mutate(changed);
   assert.equal(rejected(route,changed),true,String(mutate));
  }
 });
}

test('both fourteen readers recognize native level reasons and reject forged provenance',async()=>{
 const {fourteenView}=await import('../public/nova/muse-wiring-batch10.mjs');
 const {recheckFourteen}=await import('../public/nova/muse-fourteen-recheck.mjs');
 for(const read of [p=>fourteenView(p).state,p=>recheckFourteen(p,{code:p.code}).status]){
  const original=response();
  assert.equal(read(original),'missing'); // no review, no invented decisions
  for(const modify of [p=>p.currentQuote.closeReview.levels.supports[0].reasons[0].kind='mock',
   p=>p.currentQuote.closeReview.quoteRecordId='c'.repeat(64),p=>p.canNotify=true,
   p=>p.fourteenReview={simulated:true},p=>p.currentQuote.closeReview.simulated=true]){
   const changed=response();modify(changed);
   assert.equal(read(changed),'simulated');
  }
 }
});
