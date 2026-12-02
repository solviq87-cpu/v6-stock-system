'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {run}=require('../scripts/multi-source-quote');
const {fetchIfindStockQuote}=require('../src/core/ifind-stock-quote');
const {fuseMultiSourcePrices}=require('../src/core/multi-source-price-consensus');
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
