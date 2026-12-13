import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PUBLISHED_RESEARCH} from '../public/nova/published-research-data.mjs';
import {readPublishedResearch,publicationScope,researchDigest} from '../public/nova/published-research-contract.mjs';

test('exact QS and DTL publications bind original UTF-8 results and independent receipts; no calculation or certification is added',async()=>{
 assert.deepEqual(PUBLISHED_RESEARCH.map(e=>e.id),['QS-REAL-OHLC-01','DTL80-40-capacity','DTL80-daily-20261212',...['600050','600276','600519','601012'].map(symbol=>'DTL80-daily-'+symbol+'-20261213'),...['600276','600519'].map(symbol=>'DTL80-risk-'+symbol+'-20261213'),...['600276','600519','601012'].map(symbol=>'DTL80-volume-reference-'+symbol+'-20261213'),...['600050','600276','600519','601012'].map(symbol=>'DTL80-chronic-underwater-'+symbol+'-20261213')]);
 assert.deepEqual([...new Set(PUBLISHED_RESEARCH.map(e=>JSON.parse(e.body).source.symbol))].sort(),['600000','600050','600276','600519','601012']);
 for(const entry of PUBLISHED_RESEARCH){
  const before=structuredClone(entry),r=await readPublishedResearch(entry);
  assert.equal(r.fields.length,30);assert.equal(r.symbol,r.result.source.symbol);if(!entry.id.endsWith('-20261213'))assert.equal(r.symbol,'600000');assert.equal(r.result.source.supplierFinalityConfirmed,false);
  assert.equal(r.receipt.resultSha256,entry.sha256);assert.deepEqual(entry,before);
  const states=r.fields.map(f=>f.state);assert.ok(states.includes('missing'));assert.ok(states.includes('not-applicable'));
  if(entry.producer==='QS'){
   assert.equal(r.result.coverage.independentMatureEffectSamples,0);
   assert.equal(r.fields.find(f=>f.id==='excluded').value,0);assert.equal(r.fields.find(f=>f.id==='excluded').state,'zero');
   assert.equal(r.result.estimates.parkinson.annualizedVolatilityPct,22.175114812701946);
  }else if(entry.id==='DTL80-40-capacity'){assert.equal(r.result.cells[1].limitedModelRequests,104);assert.equal(r.result.cells[1].pairs,119);assert.equal(r.result.canTrade,false);}
  else if(entry.id==='DTL80-daily-20261212'){assert.equal(r.result.aggregate.bars,500);assert.equal(r.result.aggregate.december.observedBars,9);assert.equal(r.result.aggregate.december.up,6);assert.equal(r.result.aggregate.december.down,2);assert.equal(r.receipt.numericComparisons,3090);assert.equal(r.receipt.independentPredicateVerification,false);assert.equal(r.result.canTrade,false);}
  else if(entry.id.startsWith('DTL80-chronic-underwater-')){
   const symbol=/^DTL80-chronic-underwater-(600050|600276|600519|601012)-20261213$/.exec(entry.id)?.[1];assert.ok(symbol);assert.equal(r.symbol,symbol);
   assert.equal(entry.body,readFileSync(new URL('../../'+entry.sourcePath,import.meta.url),'utf8'));
   assert.equal(entry.receipt,readFileSync(new URL('../../'+entry.receiptPath,import.meta.url),'utf8'));
   assert.equal(entry.sourceCommit,'36bdda6cebef95188c9d225a92a6161368d11947');assert.equal(r.result.sourceCommit,'e3f574f93d89daac4e6b1b5c36caf055364fb58e');
   assert.equal(r.receipt.publicationSourceCommit,'899ec08c21afe417e92146aedcf2e881732eb001');
   assert.equal(r.result.calculatedAt,null);assert.equal(r.fields.find(f=>f.id==='6').state,'observed');
   assert.deepEqual([r.result.calculationInterval.startedAt,r.result.calculationInterval.finishedAt],['2026-12-13T07:41:27.006144+00:00','2026-12-13T07:41:29.267504+00:00']);
   assert.equal(r.result.source.firstKnownAt,{'600050':1797067656732,'600276':1797067652788,'600519':1797067651422,'601012':1797067655665}[symbol]);
   assert.equal(r.receipt.globalComparisonCount,37296);assert.equal(r.receipt.globalDifferences,0);assert.equal(r.receipt.globalScope,'four stocks together');assert.equal(r.receipt.perSymbolComparisonCount,null);
   assert.equal(r.result.independentComparison.globalScope,'all four supplied stock traces and stored-label groups together');assert.equal(r.result.independentComparison.perSymbolComparisonCount,null);
   const summary=r.result.summaries[0];assert.equal(summary.groupDefinitions.length,13);assert.deepEqual(summary.horizons.map(h=>h.horizon),[1,3,5,10,20]);
   for(const h of summary.horizons)assert.deepEqual(Object.keys(h.byGroup),summary.groupDefinitions);
   assert.equal(r.result.aggregate.providedObservations,500);assert.deepEqual(r.result.aggregate.labelReuse.states,{'available-provided-observation':2461,'beyond-provided-window':39});
   assert.equal(r.result.aggregate.groupFormationCounts['insufficient-prior20-or-volume'],20);
   assert.equal(r.result.aggregate.recentSlice.providedRows,9);assert.deepEqual([r.result.aggregate.recentSlice.actualFrom,r.result.aggregate.recentSlice.actualThrough],['2026-12-01','2026-12-11']);
   assert.equal(r.result.aggregate.recentSlice.terminalState.underwaterObservedBars,{'600050':440,'600276':305,'600519':424,'601012':265}[symbol]);
   assert.equal(Object.hasOwn(r.result.aggregate.recentSlice.terminalState,'volumeReference'),false);assert.equal(Object.hasOwn(summary,'rows'),false);assert.equal(Object.hasOwn(summary,'episodes'),false);
   for(const key of ['canTrade','canNotify','canTrain','autoPromotion','productionApproved','sourceAuthenticated','pointInTimeCertified','corporateActionsCertified','calendarCoverageCertified','executionCertified','outOfSample'])assert.equal(r.result[key],false);
   assert.equal(r.receipt.originalPrimaryIndependentVerified,false);assert.equal(r.result.scientificBoundary.condition14aAccepted,false);assert.equal(r.result.scientificBoundary.condition14bAccepted,false);
   assert.match(r.fields.find(f=>f.id==='25').value,/近期实际提供9条/);assert.match(r.fields.find(f=>f.id==='25').value,/不能称实际亏损、完整慢跌或策略退化/);
   assert.ok(r.knownAt>r.result.source.firstKnownAt);assert.equal(r.knownAt,Math.max(Date.parse(entry.publishedAt),Date.parse(entry.observedAt)));
   assert.equal(publicationScope(r,{symbol:r.symbol,asOf:r.result.source.firstKnownAt}),'later-publication');
   assert.equal(publicationScope(r,{symbol:'600000',asOf:r.knownAt}),'different-security');assert.equal(publicationScope(r,{symbol:r.symbol,asOf:r.knownAt-1}),'later-publication');assert.equal(publicationScope(r,{symbol:r.symbol,asOf:r.knownAt}),'visible');
  }else if(entry.id.startsWith('DTL80-volume-reference-')){
   const symbol=/^DTL80-volume-reference-(600276|600519|601012)-20261213$/.exec(entry.id)?.[1];assert.ok(symbol);assert.equal(r.symbol,symbol);
   assert.equal(entry.body,readFileSync(new URL('../../'+entry.sourcePath,import.meta.url),'utf8'));
   assert.equal(entry.receipt,readFileSync(new URL('../../'+entry.receiptPath,import.meta.url),'utf8'));
   assert.equal(entry.sourceCommit,'fd21ea636960dcdfa6785d05e8f0df407bec5c9e');assert.equal(r.result.sourceCommit,'9bfa4a7df4944f4e552829f50cd619dda2b8c9f9');
   assert.equal(r.result.calculatedAt,null);assert.equal(r.fields.find(f=>f.id==='6').state,'missing');
   assert.equal(r.receipt.globalComparisonCount,22724);assert.equal(r.receipt.globalDifferences,1);assert.equal(r.receipt.globalEffectiveExit,1);assert.equal(r.receipt.symbolDifferences,0);assert.equal(r.receipt.perSymbolExactComparisonCount,null);
   const summary=r.result.summaries[0],h5=summary.groups.find(h=>h.horizon===5).byGroup['candidate-matched'];
   const expected={'600276':[7,13,13,8,5],'600519':[6,10,10,3,7],'601012':[9,21,21,9,12]}[symbol];
   assert.deepEqual([summary.transitions['removed-match'],summary.transitions['retained-match'],h5.n,h5.up,h5.down],expected);assert.equal(summary.transitions['new-match'],0);assert.equal(summary.transitions['unknown-preserved'],20);
   assert.deepEqual(summary.groups.map(h=>h.horizon),[1,3,5,10,20]);assert.equal(summary.groups[0].byGroup['unknown-preserved'].formationRows,20);
   assert.equal(r.result.canTrain,false);assert.equal(r.result.canTrade,false);assert.equal(r.result.independentMatureFormalEffectSamples,0);
   assert.match(r.fields.find(f=>f.id==='25').value,/替换并不等于优化/);assert.match(r.fields.find(f=>f.id==='25').value,/移除组同期限均值/);
   assert.match(JSON.stringify(r.fields.find(f=>f.id==='21').value),/600050\/432\/atoms\/distanceAtLeast2ATR/);
   assert.equal(publicationScope(r,{symbol:'600000',asOf:r.knownAt}),'different-security');assert.equal(publicationScope(r,{symbol:r.symbol,asOf:r.knownAt-1}),'later-publication');assert.equal(publicationScope(r,{symbol:r.symbol,asOf:r.knownAt}),'visible');
  }else if(entry.id.startsWith('DTL80-risk-')){
   const symbol=/^DTL80-risk-(600276|600519)-20261213$/.exec(entry.id)?.[1];assert.ok(symbol);assert.equal(r.symbol,symbol);
   assert.equal(entry.body,readFileSync(new URL('../../'+entry.sourcePath,import.meta.url),'utf8'));
   assert.equal(entry.receipt,readFileSync(new URL('../../'+entry.receiptPath,import.meta.url),'utf8'));
   assert.equal(r.result.aggregate.input.bars,500);assert.equal(r.result.summaries.length,6);
   assert.equal(r.receipt.predicateStateComparisons,3000);assert.equal(r.receipt.groupComparisons,90);assert.equal(r.receipt.mismatchCount,0);
   assert.equal(r.receipt.globalIndependentExit,1);assert.equal(r.receipt.globalIndependentDifferences,178);
   assert.equal(r.result.independentMatureFormalEffectSamples,0);assert.equal(r.result.canTrain,false);
   const h5=r.result.summaries.find(s=>s.id==='pattern/support-stabilization').horizons.find(h=>h.horizon===5).byState.matched;
   assert.deepEqual([h5.n,h5.up,h5.down],symbol==='600276'?[20,12,8]:[16,5,11]);
   assert.match(r.fields.find(f=>f.id==='25').value,/缩量支撑企稳/);assert.match(r.fields.find(f=>f.id==='25').value,/支撑候选后5/);
   assert.equal(publicationScope(r,{symbol:'600000',asOf:r.knownAt}),'different-security');
   assert.equal(publicationScope(r,{symbol:r.symbol,asOf:r.knownAt-1}),'later-publication');
   assert.equal(publicationScope(r,{symbol:r.symbol,asOf:r.knownAt}),'visible');
  }else{
   const expectedSymbol=/^DTL80-daily-(600050|600276|600519|601012)-20261213$/.exec(entry.id)?.[1];
   assert.ok(expectedSymbol);assert.equal(r.symbol,expectedSymbol);
   assert.equal(entry.body,readFileSync(new URL('../../'+entry.sourcePath,import.meta.url),'utf8'));
   assert.equal(entry.receipt,readFileSync(new URL('../../'+entry.receiptPath,import.meta.url),'utf8'));
   assert.equal(r.result.aggregate.bars,500);assert.equal(r.result.aggregate.availableLabels,2461);assert.equal(r.result.aggregate.beyondProvidedLabels,39);
   assert.equal(r.receipt.mismatchCount,0);assert.equal(r.receipt.independentPredicateVerification,false);assert.equal(r.result.canTrade,false);
   assert.equal(publicationScope(r,{symbol:'600000',asOf:r.knownAt}),'different-security');
   assert.equal(publicationScope(r,{symbol:r.symbol,asOf:r.knownAt-1}),'later-publication');
   assert.equal(publicationScope(r,{symbol:r.symbol,asOf:r.knownAt}),'visible');
   assert.match(r.fields.find(f=>f.id==='25').value,new RegExp(r.symbol));
  }
 }
});
test('modified body, swapped/missing receipt and altered display declarations are not silently accepted',async()=>{
 const entry=PUBLISHED_RESEARCH[0];
 await assert.rejects(readPublishedResearch({...entry,body:entry.body+' '}));
 await assert.rejects(readPublishedResearch({...entry,receipt:PUBLISHED_RESEARCH[1].receipt}));
 await assert.rejects(readPublishedResearch({...entry,receipt:''}));
 const body=JSON.stringify({...JSON.parse(entry.body),canTrade:true});
 await assert.rejects(readPublishedResearch({...entry,body,bytes:new TextEncoder().encode(body).length,sha256:await researchDigest(body)}));
 await assert.rejects(readPublishedResearch({...entry,sourcePath:'../private/data.json'}));
});
test('source-data cutoff never substitutes for the later Git publication and actual UI intake clocks',async()=>{
 const r=await readPublishedResearch(PUBLISHED_RESEARCH[0]);
 assert.equal(publicationScope(r,{symbol:'600000',asOf:r.result.clocks.originalResearchCutoff}),'later-publication');
 assert.equal(publicationScope(r,{symbol:'600000',asOf:r.knownAt-1}),'later-publication');
 assert.equal(publicationScope(r,{symbol:'600000',asOf:r.knownAt}),'visible');
 assert.equal(publicationScope(r,{symbol:'600001',asOf:r.knownAt}),'different-security');
 assert.equal(publicationScope(r,{symbol:'600001',asOf:r.knownAt,allSymbols:true}),'visible');
 assert.equal(publicationScope(r,{asOf:NaN}),'invalid-cutoff');assert.equal(publicationScope(r,{asOf:Date.now()+100000}),'invalid-cutoff');
});
test('even internally consistent hashes cannot promote a descriptive publication into authority or an unknown display state',async()=>{
 const forged=async(change)=>{
  const e=structuredClone(PUBLISHED_RESEARCH[0]),r=JSON.parse(e.body),receipt=JSON.parse(e.receipt);change(r);
  e.body=JSON.stringify(r);e.bytes=new TextEncoder().encode(e.body).length;e.sha256=await researchDigest(e.body);
  receipt.resultSha256=e.sha256;receipt.resultBytes=e.bytes;e.receipt=JSON.stringify(receipt);e.receiptSha256=await researchDigest(e.receipt);return e;
 };
 await assert.rejects(readPublishedResearch(await forged(r=>r.canTrade=true)));
 await assert.rejects(readPublishedResearch(await forged(r=>r.source.supplierFinalityConfirmed=true)));
 await assert.rejects(readPublishedResearch(await forged(r=>r.resultContract.fields[0].state='certified')));
 await assert.rejects(readPublishedResearch(await forged(r=>r.resultContract.fields[1].id=r.resultContract.fields[0].id)));
});
