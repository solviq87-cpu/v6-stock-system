'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fuseMultiSourcePrices,checkMultiPublicPrices}=require('../src/core/multi-source-price-consensus');
const code='600519',now=Date.parse('2026-11-26T10:02:00+08:00');
const sample=(id,patch={})=>({id,status:'fresh-unverified',receivedAt:now-100,
 quote:{code,exchange:'SH',currency:'CNY',adjustment:'unadjusted',status:'normal',price:10.01,previousClose:10,
 quoteAt:now-1000,...patch}});
const compare=(...sources)=>fuseMultiSourcePrices({code,now,sources});
test('MD08 declared upstream on an original quote, feed or quality receipt must survive publisher normalization',()=>{
 for(const patch of [{upstreamGroup:'tencent'},{upstream:'tencent'},{feed:{upstreamGroup:'tencent'}},
   {quality:{upstreamGroup:'tencent'}}]){
  const report=compare(sample('tencent'),sample('eastmoney',patch));
  assert.equal(report.referencePrice,null,JSON.stringify(patch));assert.equal(report.status,'duplicate-upstream-evidence');
  assert.equal(report.upstreamIdentityVerified,false);assert.equal(report.canTrade,false);
  assert.equal(report.pricePairs[0].sharedUpstream,true);
 }
 const a=sample('tencent',{upstreamGroup:'tencent'});a.upstreamGroup='other';
 assert.equal(compare(a,sample('eastmoney')).referencePrice,null);
});
test('MD08 contradictory original publisher, time or withdrawal removes only that provider',()=>{
 for(const patch of [{quoteSource:'tencent'},{provider:'tencent'},{symbol:'600518'},{quality:{withdrawn:true}},
  {feed:{conflict:true}},{withdrawnAt:now-10},{tradeDate:'2026-11-25'},{expiresAt:now-1},{knownAt:now+1},
  {priceBasis:'qfq'},{quoteTime:new Date(now+1).toISOString()},{timestamp:now-2000}]){
  const row=sample('eastmoney',patch);
  assert.equal(compare(sample('tencent'),row).referencePrice,null,JSON.stringify(patch));
  const good=compare(sample('tencent'),row,sample('sina'));
  assert.deepEqual(good.supportingProviders,['sina','tencent']);
  assert.equal(good.canTrade,false);assert.equal(good.canNotify,false);assert.equal(good.sourceStatuses[1].inConsensus,false);
 }
});
test('MD08 direct public projection cannot discard a declared common publisher before comparison',async()=>{
 for(const layer of ['source','snapshot','quote']){
  const probe=async({code,providers})=>({schemaVersion:1,mode:'public-quote-probe',code,generatedAt:now,
   probeOnly:true,canTrade:false,verifiedLive:false,paidServicesUsed:false,sources:providers.map(id=>{
    if(id==='sina')return {id,status:'unavailable'};
    const row={id,status:'ok',snapshot:{schemaVersion:1,provider:id,observedAt:now-100,
      quotes:[{exchange:'SH',code,currency:'CNY',adjustment:'unadjusted',volumeUnit:'share',
        status:'normal',timestamp:now-1000,price:10,previousClose:10,volume:10000}]}};
    if(id==='eastmoney')(layer==='source'?row:layer==='snapshot'?row.snapshot:row.snapshot.quotes[0]).upstreamGroup='tencent';
    return row;
   })});
  const r=await checkMultiPublicPrices({code,now,probe,fetchItick:async()=>({id:'itick',status:'unconfigured'})});
  assert.equal(r.referencePrice,null,layer);assert.equal(r.status,'duplicate-upstream-evidence');
 }
});
test('MD08 same-second and fen differences preserve original observations, tolerances and missing precision',()=>{
 const a=sample('tencent'),b=sample('eastmoney',{quoteAt:now-501,price:10.02});
 const r=compare(a,b),[pair]=r.pricePairs;
 assert.equal(r.status,'sources-agree-unverified');assert.equal(r.referencePrice,10.02);
 assert.deepEqual(pair,{providers:['tencent','eastmoney'],sameSecond:true,timeGapMs:499,priceGapFen:1,
    previousCloseGapFen:0,sharedUpstream:false});
 assert.equal(compare(a,sample('eastmoney',{price:10.001})).pricePairs[0].priceGapFen,null);
 const other=compare(a,sample('eastmoney',{price:10.5,quoteAt:now-1001}));
 assert.equal(other.referencePrice,null);assert.equal(other.pricePairs[0].sameSecond,false);
 assert.equal(other.pricePairs[0].priceGapFen,49);
});
test('MD08 same-second receipt lines refuse an invented zero, changed upstream or timestamp',async()=>{
 const {quoteComparisonLines}=await import('../public/nova/market.js');
 const a=sample('tencent'),b=sample('eastmoney',{quoteAt:now-501,price:10.02});
 const r=compare(a,b);assert.match(quoteComparisonLines(r)[0],/同秒，相隔 499 毫秒 · 现价差 1 分 · 前收差 0 分/);
 for(const change of [d=>d.pricePairs[0].priceGapFen=0,d=>d.sourceStatuses[1].upstreamGroup='tencent',
   d=>d.sourceStatuses[1].quoteAt--,d=>d.pricePairs[0].providers.reverse()]){
  const bad=structuredClone(r);change(bad);assert.equal(quoteComparisonLines(bad),null);
 }
 assert.match(quoteComparisonLines(compare(a,sample('eastmoney',{upstreamGroup:'tencent'})))[0],/同一上游/);
});
test('MD08 legacy two-source diagnostic denies identical original sources and preserves one-fen raw differences',async()=>{
 const {checkTwoPublicSources}=require('../src/core/quote-dual-source-diagnostic');
 const read=(extra={})=>checkTwoPublicSources({code,now,probe:async({providers})=>({
   schemaVersion:1,mode:'public-quote-probe',code,generatedAt:now,probeOnly:true,canTrade:false,verifiedLive:false,
   paidServicesUsed:false,sources:providers.map((id,i)=>({id,status:'ok',snapshot:{schemaVersion:1,provider:id,observedAt:now-100,
      quotes:[{exchange:'SH',code,currency:'CNY',adjustment:'unadjusted',volumeUnit:'share',status:'normal',
       timestamp:now-1000,price:i?10.01:10,previousClose:10,volume:10000,...(i?extra:{})}]}}))})});
 assert.equal((await read()).pricePairs[0].priceGapFen,1);
 assert.equal((await read({upstreamGroup:'tencent'})).status,'duplicate-upstream-evidence');
 assert.equal((await read({feed:{withdrawn:true}})).status,'insufficient-fresh-sources');
});
