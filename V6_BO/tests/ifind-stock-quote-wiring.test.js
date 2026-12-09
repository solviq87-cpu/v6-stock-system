'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {run}=require('../scripts/multi-source-quote');
const {fetchIfindStockQuote}=require('../src/core/ifind-stock-quote');
const {fuseMultiSourcePrices,checkMultiPublicPrices}=require('../src/core/multi-source-price-consensus');
const now=Date.parse('2026-12-03T09:35:00+08:00');
test('legacy CLI does not invoke iFinD',async()=>{
 const r=await run(['600000'],{env:{V6_IFIND_ACCESS_TOKEN:'fixture',V6_IFIND_FREE_PLAN_CONFIRMED:'1',V6_IFIND_REMAINING_CELLS:'4'},fetchIfind:()=>{throw Error('unexpected');},check:async o=>{assert.equal(o.extraSources,undefined);return {legacy:true};}});
 assert.deepEqual(r,{legacy:true});
});
test('explicit probe feeds real existing consensus; missing credential and aging cannot produce trade authority',async()=>{
 const env={V6_IFIND_ACCESS_TOKEN:'fixture',V6_IFIND_FREE_PLAN_CONFIRMED:'1',V6_IFIND_REMAINING_CELLS:'4'};
 const fetchIfind=opts=>fetchIfindStockQuote({...opts,clock:()=>now,fetchImpl:async()=>new Response(JSON.stringify({errorcode:0,dataVol:4,tables:[{thscode:'600000.SH',table:{tradeDate:['2026-12-03'],tradeTime:['09:34:59'],latest:[10.01],preClose:[10]}}]}),{headers:{'Content-Type':'application/json'}})});
 const publicQuote={id:'tencent',status:'fresh-unverified',quote:{code:'600000',exchange:'SH',currency:'CNY',adjustment:'unadjusted',status:'normal',price:10.01,previousClose:10,quoteAt:now-1000}};
 for(const age of [0,15001]){
  const result=await run(['600000','--ifind'],{env,fetchIfind,check:async o=>fuseMultiSourcePrices({code:o.code,now:now+age,sources:[publicQuote,...o.extraSources]})});
  assert.equal(result.ifindProbe.status,'fresh-unverified');
  assert.equal(result.canTrade,false);
  assert.equal(result.sourceStatuses.some(s=>s.provider==='ifind'),true);
  if(age===0)assert.ok(result.supportingProviders.includes('ifind'));
  else assert.equal(result.referencePrice,null);
 }
 const missing=await run(['600000','--ifind'],{env:{},fetchIfind,check:async o=>fuseMultiSourcePrices({code:o.code,now,sources:[publicQuote,...o.extraSources]})});
 assert.equal(missing.ifindProbe.requestAttempted,false);assert.equal(missing.referencePrice,null);
});

for(const variant of ['agree','aging','optional-failure'])test('explicit CLI through original checkMultiPublicPrices: '+variant,async()=>{
 let t=now,ifindCalls=0,publicCalls=0;
 const env={V6_IFIND_ACCESS_TOKEN:'fixture',V6_IFIND_FREE_PLAN_CONFIRMED:'1',V6_IFIND_REMAINING_CELLS:'4'};
 const fetchIfind=opts=>fetchIfindStockQuote({...opts,clock:()=>t,fetchImpl:async()=>{
  ifindCalls++;
  if(variant==='optional-failure')throw Error('fixture transport failure');
  return new Response(JSON.stringify({errorcode:0,dataVol:4,tables:[{thscode:'600000.SH',table:{tradeDate:['2026-12-03'],tradeTime:['09:34:59'],latest:[10.01],preClose:[10]}}]}),{headers:{'Content-Type':'application/json'}});
 }});
 const probe=async({code,providers})=>{
  publicCalls++;assert.equal(code,'600000');assert.deepEqual(providers,['tencent','eastmoney','sina']);
  if(variant==='aging')t+=15001;
  return {schemaVersion:1,mode:'public-quote-probe',code,generatedAt:now,probeOnly:true,canTrade:false,verifiedLive:false,paidServicesUsed:false,
   sources:providers.map(id=>({id,status:'ok',snapshot:{schemaVersion:1,provider:id,observedAt:now,
    quotes:[{exchange:'SH',code,currency:'CNY',adjustment:'unadjusted',volumeUnit:'share',status:'normal',timestamp:now-1000,price:10.01,previousClose:10,volume:10000}]}}))};
 };
 const r=await run(['600000','--ifind'],{env,fetchIfind,check:o=>checkMultiPublicPrices({...o,now,clock:()=>t,probe,fetchItick:async()=>({id:'itick',status:'unconfigured'})})});
 assert.equal(ifindCalls,1);assert.equal(publicCalls,1);assert.equal(r.canTrade,false);assert.equal(r.canNotify,false);assert.equal(r.certifiedLive,false);
 const source=r.sourceStatuses.find(s=>s.provider==='ifind');assert.ok(source);
 if(variant==='aging'){assert.equal(r.referencePrice,null);assert.equal(source.status,'stale-quote');assert.equal(source.inConsensus,false);}
 else if(variant==='optional-failure'){assert.equal(r.referencePrice,10.01);assert.equal(source.status,'unavailable');assert.equal(source.inConsensus,false);assert.equal(r.supportingProviders.length,3);}
 else {assert.equal(r.referencePrice,10.01);assert.ok(r.supportingProviders.includes('ifind'));assert.equal(source.receivedAt,now);assert.equal(source.quoteAt,now-1000);assert.equal(source.inConsensus,true);}
});

test('configured shared budget participates in default CLI without --ifind',async()=>{
 let calls=0;
 const r=await run(['600000'],{env:{V6_IFIND_BUDGET_FILE:'/private/fixture.json'},
  readBudgeted:async code=>{calls++;assert.equal(code,'600000');return {id:'ifind',status:'unconfigured',requestAttempted:false,dataVol:null};},
  fetchIfind:()=>{throw Error('legacy branch');},check:async o=>{assert.equal(o.extraSources[0].id,'ifind');return {canTrade:false};}});
 assert.equal(calls,1);assert.equal(r.ifindProbe.requestAttempted,false);
});


test('B43 configured iTick credentials never authorize a quote dispatch from the original CLI',async()=>{
 const env={V6_ITICK_TOKEN:'fixture-only',V6_ITICK_FREE_PLAN_CONFIRMED:'1',V6_ITICK_REMAINING_CALLS:'999'};
 let checked=0;
 const check=async options=>{checked++;assert.equal(options.itickToken,undefined);return {canTrade:false};};
 const r=await run(['600000'],{env,check});
 assert.equal(checked,1);assert.equal(r.itickProbe.status,'cost-unverified');assert.equal(r.itickProbe.requestAttempted,false);assert.equal(r.itickProbe.canTrade,false);
 assert.doesNotMatch(JSON.stringify(r),/fixture-only/);
 const combined=await run(['600000','--ifind'],{env,check,fetchIfind:async()=>({id:'ifind',status:'unconfigured',requestAttempted:false})});
 assert.equal(checked,2);assert.equal(combined.itickProbe.requestAttempted,false);assert.equal(combined.ifindProbe.requestAttempted,false);
});
