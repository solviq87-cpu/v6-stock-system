import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PUBLISHED_RESEARCH} from '../public/nova/published-research-data.mjs';
import {readPublishedResearch,publicationScope,researchDigest} from '../public/nova/published-research-contract.mjs';

test('exact QS and DTL publications bind original UTF-8 results and independent receipts; no calculation or certification is added',async()=>{
 assert.deepEqual(PUBLISHED_RESEARCH.map(e=>e.id),['QS-REAL-OHLC-01','DTL80-40-capacity','DTL80-daily-20261212',...['600050','600276','600519','601012'].map(symbol=>'DTL80-daily-'+symbol+'-20261213'),...['600276','600519'].map(symbol=>'DTL80-risk-'+symbol+'-20261213'),...['600276','600519','601012'].map(symbol=>'DTL80-volume-reference-'+symbol+'-20261213')]);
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
  else if(entry.id.startsWith('DTL80-volume-reference-')){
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
