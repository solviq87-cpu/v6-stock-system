'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fuseMultiSourcePrices,checkMultiPublicPrices}=
 require('../src/core/multi-source-price-consensus');
const now=Date.parse('2026-11-10T10:02:00+08:00');
const q=(price,t=now-1000)=>({code:'600519',exchange:'SH',
 currency:'CNY',adjustment:'unadjusted',status:'normal',price,
 previousClose:10,quoteAt:t});
const src=(id,price,t=now-1000)=>({id,status:'fresh-unverified',quote:q(price,t)});
const fuse=sources=>fuseMultiSourcePrices({code:'600519',now,sources});
test('three close sources yield a real vendor price, not an invented mean or a trade permission',()=>{
 const r=fuse([src('tencent',10.00,now-1000),src('eastmoney',10.01,now-2000),
  src('sina',10.01,now-3000),{id:'itick',status:'unconfigured'}]);
 assert.equal(r.status,'sources-agree-unverified');
 assert.equal(r.referencePrice,10);
 assert.equal(r.representativeProvider,'tencent');
 assert.deepEqual(r.supportingProviders,['eastmoney','sina','tencent']);
 assert.equal(r.providerLicensed,false);
 assert.equal(r.exchangeCalendarVerified,false);
 assert.equal(r.certifiedLive,false);assert.equal(r.canTrade,false);
});
test('one outlier is excluded rather than averaged into the final reference price',()=>{
 const r=fuse([src('tencent',10.00),src('eastmoney',10.01),src('sina',10.60)]);
 assert.equal(r.status,'partial-source-agreement-unverified');
 assert.equal(r.referencePrice,10.01);
 assert.deepEqual(r.disagreeingProviders,['sina']);
 assert.equal(r.matchedCount,2);
 assert.deepEqual(r.sourceStatuses.map(x=>x.inConsensus),
  [true,true,false]);
 assert.equal(r.sourceStatuses[2].observedPrice,10.60);
});
test('overlapping possible pairs are ambiguous, so no arbitrary reference price',()=>{
 const r=fuse([src('tencent',10.00),src('eastmoney',10.02),src('sina',10.04)]);
 assert.equal(r.status,'ambiguous-price-groups');
 assert.equal(r.referencePrice,null);
});
test('two incompatible pairs among four fresh sources are not enough for a majority',()=>{
 const r=fuse([src('tencent',10.00),src('eastmoney',10.01),
  src('sina',10.90),src('itick',10.91)]);
 assert.equal(r.status,'source-price-or-time-conflict');
 assert.equal(r.referencePrice,null);
});
test('time mismatch fails closed even if prices coincide',()=>{
 const r=fuse([src('tencent',10.00,now-1000),src('eastmoney',10.00,now-13000)]);
 assert.equal(r.status,'source-price-or-time-conflict');
 assert.equal(r.referencePrice,null);
});
test('stale, future, wrong stock and provider mismatch cannot help consensus',()=>{
 const r=fuse([src('tencent',10,now-20000),src('eastmoney',10,now+1000),
  {...src('sina',10),quote:{...q(10),code:'000001'}},
  {id:'itick',status:'dated-snapshot',quote:q(10,now-20000)}]);
 assert.equal(r.status,'insufficient-comparable-sources');
 assert.deepEqual(r.sourceStatuses.map(x=>x.status),
  ['stale-quote','future-quote','invalid-quote','dated-snapshot']);
 assert.equal(r.referencePrice,null);
});
test('same-stock quotes from different market days cannot combine at midnight',()=>{
 const t=Date.parse('2026-11-10T00:00:02+08:00');
 const r=fuseMultiSourcePrices({code:'600519',now:t,sources:[
  src('tencent',10,t-1000),src('eastmoney',10,t-3000)]});
 assert.equal(r.status,'outside-weekday-session-window');
 assert.equal(r.sourceStatuses[1].status,'different-market-day');
});
test('duplicate sources and invalid inputs are rejected deterministically',()=>{
 assert.throws(()=>fuse([src('tencent',10),src('tencent',10)]),/重复/);
 assert.throws(()=>fuseMultiSourcePrices({code:'x',now,sources:[src('sina',10)]}),/无效/);
 assert.throws(()=>fuseMultiSourcePrices({code:'600519',now,sources:[src('sina',10)],priceToleranceBps:101}),/阈值/);
});
test('outside weekday continuous session never probes public or token sources',async()=>{
 let calls=0;
 const r=await checkMultiPublicPrices({code:'600519',
  now:Date.parse('2026-11-10T12:10:00+08:00'),
  probe:async()=>{calls++;throw Error('no network');},
  fetchItick:async()=>{calls++;throw Error('no network');}});
 assert.equal(calls,0);
 assert.equal(r.status,'outside-weekday-session-window');
 assert.equal(r.referencePrice,null);
});
test('public Tencent, Eastmoney and Sina are all queried, optional fourth source stays unconfigured',async()=>{
 const now=Date.parse('2026-11-10T10:02:00+08:00');
 const probe=async ({code,providers})=>{
  assert.equal(code,'600519');
  assert.deepEqual(providers,['tencent','eastmoney','sina']);
  return {schemaVersion:1,mode:'public-quote-probe',code,generatedAt:now,
   probeOnly:true,canTrade:false,verifiedLive:false,paidServicesUsed:false,
   sources:providers.map((id,i)=>({id,status:'ok',
    snapshot:{schemaVersion:1,provider:id,observedAt:now,
     quotes:[{exchange:'SH',code,currency:'CNY',adjustment:'unadjusted',
      volumeUnit:'share',status:'normal',timestamp:now-2000,
      price:10+(i%2)*.01,previousClose:10,volume:10000}]}}))};
 };
 const r=await checkMultiPublicPrices({code:'600519',now,probe,
  fetchItick:async()=>({id:'itick',status:'unconfigured'})});
 assert.equal(r.status,'sources-agree-unverified');
 assert.equal(r.referencePrice,10.01);
 assert.equal(r.sourceCount,4);
 assert.equal(r.eligibleCount,3);
 assert.equal(r.canTrade,false);
 assert.deepEqual(r.sourceStatuses.map(x=>x.provider),
  ['tencent','eastmoney','sina','itick']);
 assert.deepEqual(r.sourceStatuses.map(x=>x.observedPrice),
  [10,10.01,10,null]);
 assert.deepEqual(r.sourceStatuses.map(x=>x.quoteAgeMs),
  [2000,2000,2000,null]);
 assert.deepEqual(r.sourceStatuses.map(x=>x.inConsensus),
  [true,true,true,false]);
});

test('100x provider-price anomaly is displayed, not guessed back into CNY units',()=>{
 const r=fuse([src('tencent',1444.99),src('sina',1445.01),
  src('eastmoney',144499)]);
 assert.equal(r.status,'partial-source-agreement-unverified');
 assert.equal(r.referencePrice,1445.01);
 assert.equal(r.representativeProvider,'sina');
 assert.deepEqual(r.disagreeingProviders,['eastmoney']);
 assert.equal(r.sourceStatuses[2].observedPrice,144499);
 assert.equal(r.sourceStatuses[2].inConsensus,false);
 assert.equal(r.providerLicensed,false);
 assert.equal(r.canTrade,false);
});
test('invalid or future provider quote reports age and reason without entering consensus',()=>{
 const r=fuse([src('tencent',10,now-1000),
  {...src('eastmoney',10,now+2000)},
  {...src('sina',10),quote:{...q(10),status:'halted'}}]);
 assert.equal(r.status,'insufficient-comparable-sources');
 assert.equal(r.referencePrice,null);
 assert.deepEqual(r.sourceStatuses.map(x=>x.status),
  ['eligible-for-comparison','future-quote','invalid-quote']);
 assert.equal(r.sourceStatuses[1].quoteAgeMs,-2000);
 assert.equal(r.sourceStatuses[1].inConsensus,false);
 assert.equal(r.sourceStatuses[2].observedPrice,10);
});

test('a failing optional official provider never cancels healthy public-source consensus',async()=>{
 const probe=async({code,providers})=>({
  schemaVersion:1,mode:'public-quote-probe',code,generatedAt:now,
  probeOnly:true,canTrade:false,verifiedLive:false,paidServicesUsed:false,
  sources:providers.map((id,i)=>({id,status:'ok',
   snapshot:{schemaVersion:1,provider:id,observedAt:now,
    quotes:[{exchange:'SH',code,currency:'CNY',adjustment:'unadjusted',
     volumeUnit:'share',status:'normal',timestamp:now-1000,
     price:10+(i===1?.01:0),previousClose:10,volume:10000}]}}))
 });
 const result=await checkMultiPublicPrices({code:'600519',now,probe,
  fetchItick:async()=>{throw Error('provider offline');}});
 assert.equal(result.status,'sources-agree-unverified');
 assert.equal(result.referencePrice,10.01); // Equal timestamps choose eastmoney by source ID.
 assert.equal(result.sourceStatuses.find(s=>s.provider==='itick').status,'unavailable');
 assert.equal(result.canTrade,false);
});
test('public probe failure never permits lone optional source to synthesize a price',async()=>{
 const result=await checkMultiPublicPrices({code:'600519',now,
  probe:async()=>{throw Error('all public upstream offline');},
  fetchItick:async()=>src('itick',10)});
 assert.equal(result.status,'insufficient-comparable-sources');
 assert.equal(result.referencePrice,null);
 assert.deepEqual(result.sourceStatuses.slice(0,3).map(x=>x.status),
  ['unavailable','unavailable','unavailable']);
 assert.equal(result.sourceStatuses[3].status,'eligible-for-comparison');
 assert.equal(result.canTrade,false);
});

test('midday boundary after successful public quotes never requests optional source or publishes a reference price',async()=>{
 const start=Date.parse('2026-11-10T11:29:59+08:00');
 const close=Date.parse('2026-11-10T11:30:01+08:00');
 let virtualNow=start,optionalCalls=0;
 const probe=async({code,providers})=>{
  virtualNow=close;
  return {schemaVersion:1,mode:'public-quote-probe',code,generatedAt:start,
   probeOnly:true,canTrade:false,verifiedLive:false,paidServicesUsed:false,
   sources:providers.map(id=>({id,status:'ok',
    snapshot:{schemaVersion:1,provider:id,observedAt:start,
     quotes:[{exchange:'SH',code,currency:'CNY',adjustment:'unadjusted',
      volumeUnit:'share',status:'normal',timestamp:start-1000,
      price:10,previousClose:10,volume:10000}]}}))};
 };
 const result=await checkMultiPublicPrices({code:'600519',now:start,
  clock:()=>virtualNow,probe,
  fetchItick:async()=>{optionalCalls++;throw Error('should not call');}});
 assert.equal(optionalCalls,0);
 assert.equal(result.status,'outside-weekday-session-window');
 assert.equal(result.referencePrice,null);
 assert.equal(result.sourceStatuses.length,4);
 assert.equal(result.sourceStatuses[3].status,'unconfigured');
 assert.equal(result.canTrade,false);
});
test('afternoon market close during optional-source retrieval blocks final quote publication',async()=>{
 const start=Date.parse('2026-11-10T14:59:59+08:00');
 const close=Date.parse('2026-11-10T15:00:01+08:00');
 let virtualNow=start,optionalCalls=0;
 const probe=async({code,providers})=>({
  schemaVersion:1,mode:'public-quote-probe',code,generatedAt:start,
  probeOnly:true,canTrade:false,verifiedLive:false,paidServicesUsed:false,
  sources:providers.map(id=>({id,status:'ok',
   snapshot:{schemaVersion:1,provider:id,observedAt:start,
    quotes:[{exchange:'SH',code,currency:'CNY',adjustment:'unadjusted',
     volumeUnit:'share',status:'normal',timestamp:start-1000,
     price:10,previousClose:10,volume:10000}]}}))
 });
 const result=await checkMultiPublicPrices({code:'600519',now:start,
  clock:()=>virtualNow,probe,
  fetchItick:async()=>{
   optionalCalls++;
   virtualNow=close;
   return {id:'itick',status:'fresh-unverified',
    quote:q(10,start-1000)};
  }});
 assert.equal(optionalCalls,1);
 assert.equal(result.status,'outside-weekday-session-window');
 assert.equal(result.referencePrice,null);
 assert.equal(result.canTrade,false);
});

test('matching latest prices do not override conflicting previous closes',()=>{
 const r=fuse([
  src('tencent',10),
  {...src('eastmoney',10),quote:{...q(10),previousClose:9.75}}
 ]);
 assert.equal(r.status,'source-price-or-time-conflict');
 assert.equal(r.referencePrice,null);
 assert.deepEqual(r.sourceStatuses.map(x=>x.observedPreviousClose),[10,9.75]);
 assert.equal(r.canTrade,false);
});
test('two sources with aligned prev-close exclude a third with mismatched adjustment base',()=>{
 const r=fuse([
  src('tencent',10),
  src('eastmoney',10.01),
  {...src('sina',10),quote:{...q(10),previousClose:9.8}}
 ]);
 assert.equal(r.status,'partial-source-agreement-unverified');
 assert.deepEqual(r.supportingProviders,['eastmoney','tencent']);
 assert.deepEqual(r.disagreeingProviders,['sina']);
 assert.equal(r.maxMatchedPreviousCloseGapBps,0);
 assert.equal(r.sourceStatuses[2].inConsensus,false);
 assert.equal(r.canTrade,false);
});
test('configurable previous-close tolerance is bounded and does not change trade gate',()=>{
 assert.throws(()=>fuseMultiSourcePrices({
  code:'600519',now,sources:[src('tencent',10)],previousCloseToleranceBps:101
 }),/阈值/);
 const slightlyDifferent={...src('eastmoney',10),quote:{...q(10),previousClose:10.001}};
 const r=fuse([src('tencent',10),slightlyDifferent]);
 assert.equal(r.status,'sources-agree-unverified');
 assert.equal(r.referencePrice,10);
 assert.ok(r.maxMatchedPreviousCloseGapBps>0);
 assert.equal(r.canTrade,false);
});

test('different provider labels sharing a declared upstream cannot manufacture independent consensus',()=>{
 const a={...src('tencent',10),upstreamGroup:'shared-vendor'};
 const b={...src('mirror',10.01),upstreamGroup:'shared-vendor'};
 const result=fuse([a,b]);
 assert.equal(result.status,'duplicate-upstream-evidence');
 assert.equal(result.referencePrice,null);
 assert.equal(result.canTrade,false);
 assert.equal(result.eligibleCount,2);
 assert.deepEqual(result.duplicateUpstreamGroups,[
  {upstreamGroup:'shared-vendor',providers:['mirror','tencent']}]);
 assert.ok(result.sourceStatuses.every(s=>s.upstreamGroup==='shared-vendor'));
});

test('a duplicate upstream among three sources cannot pad votes while a stale alias is excluded',()=>{
 const fresh=[{...src('tencent',10),upstreamGroup:'upstream-a'},
  {...src('eastmoney',10.01),upstreamGroup:'upstream-a'},
  {...src('sina',10),upstreamGroup:'upstream-b'}];
 assert.equal(fuse(fresh).status,'duplicate-upstream-evidence');
 assert.equal(fuse(fresh).referencePrice,null);
 const stale={...fresh[1],quote:q(10.01,now-20000)};
 const recovered=fuse([fresh[0],stale,fresh[2]]);
 assert.equal(recovered.status,'sources-agree-unverified');
 assert.equal(recovered.eligibleCount,2);
 assert.equal(recovered.sourceStatuses[1].status,'stale-quote');
 assert.deepEqual(recovered.supportingProviders,['sina','tencent']);
 assert.equal(recovered.canTrade,false);
});

test('explicit upstream identity is validated without pretending an unverified identity is certified',()=>{
 assert.throws(()=>fuse([{...src('tencent',10),upstreamGroup:'https://bad.example'},
  src('sina',10)]),/上游身份标记无效/);
 assert.throws(()=>fuse([{...src('tencent',10),upstreamGroup:''},
  src('sina',10)]),/上游身份标记无效/);
 const result=fuse([{...src('tencent',10),upstreamGroup:'vendor-a'},
  {...src('sina',10.01),upstreamGroup:'vendor-b'}]);
 assert.equal(result.status,'sources-agree-unverified');
 assert.equal(result.providerLicensed,false);
 assert.equal(result.certifiedLive,false);
 assert.equal(result.canTrade,false);
});

test('consensus never converts missing receipt timestamps into verified source evidence',()=>{
 const r=fuse([src('tencent',10),src('eastmoney',10.01)]);
 assert.equal(r.status,'sources-agree-unverified');
 assert.equal(r.receiptCoverage.supportingWithLocalReceipt,0);
 assert.equal(r.receiptCoverage.allSupportingReceiptsKnown,false);
 assert.equal(r.receiptCoverage.independentReceiptVerification,false);
 assert.ok(r.sourceStatuses.every(x=>x.receivedAt===null&&x.receiptStatus==='missing'));
 assert.equal(r.canTrade,false);
});
for(const patch of [{receivedAt:now+1},{receivedAt:now-2000},{receivedAt:'2026-11-10'},{sourceConflict:true},{simulated:true},{evidenceStatus:'retracted'}])test('invalid receipt or explicit contradictory source cannot supply a consensus vote '+JSON.stringify(patch),()=>{
 const r=fuse([src('tencent',10),{...src('eastmoney',10),...patch}]);
 assert.equal(r.status,'insufficient-comparable-sources');assert.equal(r.referencePrice,null);
 assert.ok(['invalid-original-reception-time','contradictory-quote-evidence'].includes(r.sourceStatuses[1].status));
});
test('two declared receipt aliases cannot silently disagree',()=>{
 const r=fuse([src('tencent',10),{...src('eastmoney',10),receivedAt:now,quote:{...q(10),receivedAt:now-500}}]);
 assert.equal(r.status,'insufficient-comparable-sources');assert.equal(r.sourceStatuses[1].receiptStatus,'conflict');
});
test('valid original local receipts remain visible, separate from certification and the execution boundary',()=>{
 const r=fuse([ {...src('tencent',10),receivedAt:now-500},{...src('eastmoney',10.01,now-15000),receivedAt:now-500} ]);
 assert.equal(r.status,'source-price-or-time-conflict');
 const x=fuseMultiSourcePrices({code:'600519',now,timeGapMs:15000,sources:[{...src('tencent',10,now-15000),receivedAt:now},{...src('eastmoney',10,now-15000),receivedAt:now}]});
 assert.equal(x.receiptCoverage.supportingWithLocalReceipt,2);assert.equal(x.receiptCoverage.supportingWithin15Seconds,2);
 assert.equal(x.receiptCoverage.allSupportingReceiptsKnown,true);assert.equal(x.certifiedLive,false);
 const y=fuseMultiSourcePrices({code:'600519',now,maxAgeMs:30000,sources:[{...src('tencent',10,now-16000),receivedAt:now},{...src('eastmoney',10,now-16000),receivedAt:now}]});
 assert.equal(y.receiptCoverage.supportingWithLocalReceipt,2);assert.equal(y.receiptCoverage.supportingWithin15Seconds,0);assert.equal(y.canTrade,false);
});
test('original public probe receipts survive the consensus adapter without refreshing timestamps',async()=>{
 const probe=async({code,providers})=>({schemaVersion:1,mode:'public-quote-probe',code,generatedAt:now,
  probeOnly:true,canTrade:false,verifiedLive:false,paidServicesUsed:false,
  sources:providers.map((id,i)=>({id,status:'ok',snapshot:{schemaVersion:1,provider:id,observedAt:now-i*100,
   quotes:[{exchange:'SH',code,currency:'CNY',adjustment:'unadjusted',volumeUnit:'share',status:'normal',timestamp:now-1000,price:10,previousClose:10,volume:10000}]}}))});
 const r=await checkMultiPublicPrices({code:'600519',now,probe,fetchItick:async()=>({id:'itick',status:'unconfigured'})});
 assert.equal(r.status,'sources-agree-unverified');assert.deepEqual(r.sourceStatuses.slice(0,3).map(x=>x.receivedAt),[now,now-100,now-200]);
 assert.equal(r.receiptCoverage.supportingWithLocalReceipt,3);assert.equal(r.receiptCoverage.independentReceiptVerification,false);
 const staleProbe=async args=>{const report=await probe(args), row=report.sources[0];
  row.lastQuote={...row.snapshot.quotes[0],timestamp:now-20000};row.receivedAt=now-3000;
  row.status='stale-or-invalid';delete row.snapshot;return report;};
 const stale=await checkMultiPublicPrices({code:'600519',now,probe:staleProbe,fetchItick:async()=>({id:'itick',status:'unconfigured'})});
 assert.equal(stale.sourceStatuses[0].status,'dated-snapshot');assert.equal(stale.sourceStatuses[0].receivedAt,now-3000);
 assert.equal(stale.sourceStatuses[0].quoteAt,now-20000);assert.equal(stale.sourceStatuses[0].inConsensus,false);
 assert.equal(stale.canTrade,false);
});


test('all explicit source and quote vetoes remain ineligible for consensus',()=>{
 const source=src('eastmoney',10);
 for(const bad of [
  {...source,quoteFreshness:'stale'},
  {...source,quote:{...source.quote,freshness:'future-source-time'}},
  {...source,quote:{...source.quote,readOnlyBackup:true}},
  {...source,quote:{...source.quote,suspended:true}},
  {...source,quote:{...source.quote,quoteFreshness:'unknown'}},
  {...source,quote:{...source.quote,tradable:false}}
 ]){
  const r=fuse([src('tencent',10),bad]);
  assert.equal(r.referencePrice,null);
  assert.equal(r.sourceStatuses[1].status,'contradictory-quote-evidence');
  assert.equal(r.canTrade,false);
 }
});
test('an explicit unknown receipt cannot be overwritten by another numeric alias',()=>{
 const source=src('eastmoney',10);
 for(const bad of [
  {...source,receivedAt:now,quote:{...source.quote,receivedAt:null}},
  {...source,receivedAt:null,quote:{...source.quote,receivedAt:now}}
 ]){
  const r=fuse([src('tencent',10),bad]);
  assert.equal(r.referencePrice,null);
  assert.equal(r.sourceStatuses[1].receiptStatus,'conflict');
  assert.equal(r.sourceStatuses[1].status,'invalid-original-reception-time');
  assert.equal(r.canTrade,false);
 }
});
test('original public probe negative declarations survive narrow snapshot validation',async()=>{
 for(const [layer,patch] of [
  ['row',{simulated:true}],
  ['snapshot',{sourceConflict:true}],
  ['quote',{quoteFreshness:'stale'}],
  ['quote',{receivedAt:null}]
 ]){
  const probe=async({code,providers})=>({schemaVersion:1,mode:'public-quote-probe',code,generatedAt:now,
   probeOnly:true,canTrade:false,verifiedLive:false,paidServicesUsed:false,
   sources:providers.map(id=>{
    if(id==='sina')return {id,status:'unavailable'};
    const row={id,status:'ok',snapshot:{schemaVersion:1,provider:id,observedAt:now,
     quotes:[{exchange:'SH',code,currency:'CNY',adjustment:'unadjusted',volumeUnit:'share',
      status:'normal',timestamp:now-1000,price:10,previousClose:10,volume:10000}]}};
    if(id==='eastmoney')Object.assign(layer==='row'?row:layer==='snapshot'?row.snapshot:row.snapshot.quotes[0],patch);
    return row;
   })});
  const r=await checkMultiPublicPrices({code:'600519',now,probe,fetchItick:async()=>({id:'itick',status:'unconfigured'})});
  assert.equal(r.referencePrice,null);
  assert.equal(r.status,'insufficient-comparable-sources');
  assert.equal(r.sourceStatuses[1].status,patch.receivedAt===null?'invalid-original-reception-time':'contradictory-quote-evidence');
  assert.equal(r.canTrade,false);
 }
});


test('B43 direct public consensus never dispatches optional iTick for an unverified token',async()=>{
 let calls=0;
 const r=await checkMultiPublicPrices({code:'600519',now,itickToken:'fixture-only',
  probe:async()=>{throw Error('fixture public source unavailable');},
  fetchItick:async()=>{calls++;return src('itick',10);}});
 assert.equal(calls,0);assert.equal(r.sourceStatuses.find(s=>s.provider==='itick').status,'cost-unverified');
 assert.equal(r.referencePrice,null);assert.equal(r.canTrade,false);
 assert.doesNotMatch(JSON.stringify(r),/fixture-only/);
});
