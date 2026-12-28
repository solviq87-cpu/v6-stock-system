'use strict';
// Run from V6_BO. Synthetic local controls only. No supplier or account is used.
// A descriptive result cannot stand in for matched evidence. A positive here
// checks only the original research classification, never provenance or release.
const path=require('node:path');
const assert=require('node:assert/strict');
const core=name=>require(path.resolve('src/core',name));
const {classifyObservedMarket}=core('observed-market-regime');
const {researchLiveMarket}=core('live-market-research');
const {buildDecisionResearch}=core('decision-research-pipeline');
const date='2026-11-26',prior='2026-11-25',now=Date.parse(date+'T10:00:00+08:00');
const clock={asOf:now-1000,observedAt:now-700,knownAt:now-500};
const scoreSource='independent-index';
const controls=[
  ['aligned',{},true],
  ['old-score-date',{args:{scoreDate:prior}}],
  ['old-candidate-day',{candidate:{day:prior}}],
  ['old-candidate-date',{candidate:{date:prior}}],
  ['old-candidate-trade',{candidate:{tradeDate:prior}}],
  ['future-candidate-known',{candidate:{knownAt:now+1}}],
  ['future-candidate-quote',{candidate:{quoteAt:now+1}}],
  ['stale-candidate',{candidate:{stale:true}}],
  ['delayed-candidate',{candidate:{delayed:true}}],
  ['old-stock-day',{stock:{tradeDate:prior}}],
  ['old-market-day',{market:{tradeDate:prior}}],
  ['future-market-known',{market:{knownAt:now+1}}],
  ['future-score-known',{score:{knownAt:now+1}}],
  ['wrong-candidate-batch',{candidate:{batchId:'B'}}],
  ['wrong-stock-batch',{stock:{batchId:'B'}}],
  ['wrong-score-batch',{score:{batchId:'B'}}],
  ['wrong-market-batch',{market:{batchId:'B'}}],
  ['suspended-candidate',{candidate:{suspended:true}}],
  ...['withdrawn','revoked','retracted','expired','conflict','synthetic','stale'].map(key=>
    ['score-'+key,{score:{[key]:true}}])
];
function inputs({stock={},candidate={},market={},score={},args={}}){
  const snapshot={date,source:'eastmoney-clist-unverified-live',batchId:'A',
    universeSize:5,...clock,retrievedAt:new Date(now-600).toISOString(),
    stocks:Array.from({length:5},(_,i)=>({code:String(600001+i),pctChange:i<2?2:-1,
      vendorQuoteAt:now-1000,batchId:'A',...(i===0?stock:{})})),...market};
  const scores={indexTrendScore:65,marketVolumeScore:60,riskScore:20,volatilityScore:30,
    sentimentScore:70,batchId:'A',...clock,...score};
  const candidates=[{code:'600001',finalScore:80,tradeDate:date,knownAt:now-1000,
    batchId:'A',...candidate}];
  return {snapshot,request:{now,scores,scoreSource,scoreDate:date,candidates,minCoverage:1,
    fetchSnapshot:async()=>structuredClone(snapshot),...args}};
}
(async()=>{
  const failed=[];
  for(const [id,patch,ready=false] of controls){
    const {snapshot,request}=inputs(patch);
    const observed=classifyObservedMarket(snapshot,{...request,asOf:now});
    const live=await researchLiveMarket(request);
    const decision=await buildDecisionResearch(request);
    assert.equal(decision.canTrade,false);
    assert.equal(decision.releaseGate.eligible,false);
    assert.equal(decision.productionRankingModified,false);
    assert.equal(live.riskEvidence.canTrade,false);
    assert.equal(live.rankingModified,false);
    const result={id,regime:observed.usable===true,
      risk:live.riskEvidence.items.some(row=>row.evidenceReady),
      ranked:decision.ranked.some(row=>row.evidenceReady)};
    const checkRegime=!patch.candidate;
    if(result.risk!==ready||result.ranked!==ready||checkRegime&&result.regime!==ready)
      failed.push(result);
  }
  console.log(JSON.stringify({localControls:controls.length,failed}));
  if(failed.length)process.exitCode=1;
})().catch(error=>{console.error(error);process.exitCode=1;});
