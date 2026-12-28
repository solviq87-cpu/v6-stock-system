'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {marketQuoteGovernance}=require('../src/core/market-governance-projection');
const at=Date.parse('2026-12-23T10:00:00+08:00'),day='2026-12-23';
const version='a'.repeat(64),rosterSha256='b'.repeat(64);
const rosterFor=codes=>({day,codes:new Set(codes),receivedAt:at-1000,sha256:rosterSha256});
const quote=(code='600000',patch={})=>({code,name:'样本',price:10,pct:1.5,turnover:1.2,
 priceBasis:'unadjusted',quoteSource:'eastmoney',preClose:9.85,quoteAt:at,receivedAt:at,tradeDate:day,
 volume:10,volumeUnit:'lots',amount:12000,amountUnit:'CNY',amountMethod:'reported',speed:-0.2,...patch});
const acquisition=(codes,patch={})=>({snapshotVersion:version,rosterSha256,publishedAt:at,
 listings:{day,expected:codes.length,covered:codes.length,missing:0,receivedAt:at-1000},
 sourceComparison:{outcome:'returned'},...patch});
const project=(rows,codes=rows.map(row=>row.code),patch={})=>marketQuoteGovernance({
 rows,roster:rosterFor(codes),acquisition:acquisition(codes,patch)});

test('WB04 binds a real publication to per-stock lineage and canonical numeric units',()=>{
 const g=project([quote()]);
 assert.equal(g.status,'projected');assert.equal(g.complete,true);
 assert.equal(g.firstKnownBasis,'original-market-publication');
 assert.equal(g.publishedAt,at);assert.equal(g.coverage.denominator,1);
 assert.equal(g.coverage.covered,1);assert.equal(g.coverage.missing,0);
 assert.equal(g.coverage.primaryFailure,false);assert.equal(g.coverage.undispatched,false);
 assert.deepEqual(g.normalized.missingFields,{price:0,volume:0,turnover:0,upRatio:0,speed:0});
 assert.equal(g.normalized.unresolvedUpstream,0);assert.equal(g.consistency.inconsistentBatches,0);
 assert.equal(g.normalized.executedPrices,1);assert.equal(g.normalized.finalVolumeCertified,0);
 assert.equal(g.imputed,false);assert.equal(g.verifiedIndependent,false);
 assert.equal(g.canTrade,false);assert.equal(g.canNotify,false);
});

test('WB04 preserves stale and unknown states without turning missing reception into a fresh quote',()=>{
 const rows=[quote(),quote('600001',{quoteAt:at-16001,receivedAt:at-15001}),
  quote('600002',{receivedAt:null})];
 const g=project(rows);
 assert.equal(g.coverage.covered,1);assert.equal(g.coverage.missing,2);
 assert.equal(g.coverage.invalid,1);assert.equal(g.complete,false);
 assert.deepEqual(g.observationStates,{observed:1,stale:1,unknown:1});
 assert.equal(g.normalized.missingFields.price,1); // the valid stale identity has no projected price
 assert.equal(g.normalized.missingFields.volume,1);
 assert.equal(g.normalized.missingFields.upRatio,1);
});

test('WB04 distinguishes primary failure, non-dispatch and missing dispatch evidence',()=>{
 const failed=project([quote()],['600000'],{sourceComparison:{outcome:'failed'}});
 assert.equal(failed.coverage.primaryFailure,true);assert.equal(failed.coverage.undispatched,false);
 assert.equal(failed.coverage.reason,'PRIMARY_SOURCE_FAILURE');assert.equal(failed.complete,false);
 const held=project([quote()],['600000'],{sourceComparison:undefined,primarySkipped:'not-dispatched'});
 assert.equal(held.coverage.primaryFailure,false);assert.equal(held.coverage.undispatched,true);
 assert.equal(held.coverage.reason,'PRIMARY_NOT_DISPATCHED');assert.equal(held.complete,false);
 const unknown=project([quote()],['600000'],{sourceComparison:undefined});
 assert.equal(unknown.dispatchStatus,'unknown');assert.equal(unknown.coverage.primaryFailure,false);
 assert.equal(unknown.coverage.undispatched,false);assert.equal(unknown.complete,false);
});

test('WB04 refuses coverage accounting against a different or unverifiable roster',()=>{
 const g=marketQuoteGovernance({rows:[quote()],roster:rosterFor(['600000']),
  acquisition:{...acquisition(['600000']),rosterSha256:'c'.repeat(64)}});
 assert.equal(g.rosterBound,false);assert.equal(g.coverage.denominatorKnown,false);
 assert.equal(g.coverage.denominator,null);assert.equal(g.coverage.missing,null);
 assert.equal(g.scopedRows,0);assert.equal(g.complete,false);
});

test('WB04 allows same-price legal dual-source corroboration but retains price conflicts',()=>{
 const agreeing=project([quote(),quote('600000',{quoteSource:'tencent'})],['600000']);
 assert.equal(agreeing.duplicateRows,0);assert.equal(agreeing.coverage.conflictCount,0);
 assert.equal(agreeing.coverage.crossSourceAgreements,1);assert.equal(agreeing.complete,true);
 assert.equal(agreeing.verifiedIndependent,false);
 const rows=[quote(),quote('600000',{quoteSource:'tencent',price:11})];
 const g=project(rows,['600000']);
 assert.equal(g.duplicateRows,0);assert.equal(g.coverage.conflictCount,1);
 assert.equal(g.coverage.conflictReasons.PRICE_CONFLICT,1);
 assert.equal(g.coverage.reason,'SOURCE_CONFLICT');assert.equal(g.complete,false);
 assert.equal(g.receivedRows,2);assert.equal(g.scopedRows,2);
});

test('WB04 reports mixed adjustment identity and never repairs it into the canonical batch',()=>{
 const rows=[quote(),quote('600001',{priceBasis:'qfq'})];
 const g=project(rows);
 assert.equal(g.consistency.inconsistentBatches,1);
 assert.deepEqual([...g.consistency.batches[0].conflicts],['ADJUST_MIX']);
 assert.equal(g.coverage.covered,1);assert.equal(g.complete,false);
});

test('WB05 rejects unknown sources, outside-roster rows, zero-CNY quotes and invalid batch members',()=>{
 const unknown=project([quote('600000',{quoteSource:'unknown-feed'})]);
 assert.equal(unknown.coverage.reason,'UNKNOWN_SOURCE');assert.equal(unknown.complete,false);
 assert.equal(unknown.consistency.consistent,false);
 const outside=project([quote(),quote('600001')],['600000']);
 assert.equal(outside.outsideRows,1);assert.equal(outside.complete,false);
 const zero=project([quote('600000',{price:0})]);
 assert.equal(zero.normalized.invalid,1);assert.equal(zero.consistency.inconsistentBatches,1);
 assert.equal(zero.consistency.consistent,false);assert.equal(zero.complete,false);
 const invalid=project([quote(),quote('600001',{receivedAt:null})]);
 assert.equal(invalid.normalized.invalid,1);assert.equal(invalid.consistency.batches[0].consistent,false);
 assert.ok(invalid.consistency.batches[0].conflicts.includes('INVALID_RECORD'));
 assert.equal(invalid.complete,false);
});

test('WB06 keeps distinct unresolved upstreams unknown instead of reporting a duplicate',()=>{
 const g=project([quote('600000',{quoteSource:'unknown-a'}),
  quote('600000',{quoteSource:'unknown-b'})],['600000']);
 assert.equal(g.duplicateRows,0);assert.equal(g.coverage.unknownSources,2);
 assert.equal(g.coverage.duplicates,0);assert.equal(g.coverage.crossSourceAgreements,0);
 assert.equal(g.coverage.reason,'UNKNOWN_SOURCE');assert.equal(g.consistency.consistent,false);
 assert.equal(g.complete,false);assert.equal(g.verifiedIndependent,false);
});

test('WB07 MD08 projection separates registered unresolved upstreams from unknown sources',()=>{
 const g=project([quote(),quote('600000',{quoteSource:'ashare'})],['600000']);
 assert.equal(g.coverage.unresolvedUpstreams,1);
 assert.equal(g.coverage.unknownSources,0);
 assert.equal(g.coverage.crossSourceAgreements,0);
 assert.equal(g.coverage.duplicates,0);
 assert.equal(g.coverage.reason,'UNRESOLVED_UPSTREAM');
 assert.equal(g.consistency.consistent,false);
 assert.equal(g.complete,false);
 assert.equal(g.verifiedIndependent,false);
 assert.equal(g.canTrade,false);
});

test('WB05 rejects repeated rows from one source without confusing them with legal dual sources',()=>{
 const g=project([quote(),quote()],['600000']);
 assert.equal(g.duplicateRows,1);assert.equal(g.coverage.reason,'DUPLICATE_SOURCE_ROW');
 assert.equal(g.coverage.crossSourceAgreements,0);assert.equal(g.complete,false);
});

test('MD08 a later publication cannot report two expired prices as cross-source agreement',()=>{
 const rows=[quote(),quote('600000',{quoteSource:'tencent'})];
 const g=project(rows,['600000'],{publishedAt:at+600001});
 assert.equal(g.coverage.states.stale,2);assert.equal(g.coverage.covered,0);
 assert.equal(g.coverage.crossSourceAgreements,0);assert.equal(g.complete,false);
 assert.equal(g.verifiedIndependent,false);assert.equal(g.canTrade,false);
});

test('MD08 observed pairs expire one millisecond beyond the original quote window',()=>{
 const rows=[quote(),quote('600000',{quoteSource:'tencent'})];
 for(const [age,pairs] of [[15000,1],[15001,0]]){
  const g=project(rows,['600000'],{publishedAt:at+age});
  assert.equal(g.coverage.crossSourceAgreements,pairs);
  assert.equal(g.coverage.covered,pairs);
  assert.equal(g.verifiedIndependent,false);assert.equal(g.canTrade,false);assert.equal(g.canNotify,false);
 }
});
