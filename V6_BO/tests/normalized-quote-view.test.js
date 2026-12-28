'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {normalizedQuoteView,batchConsistency,closeEvidenceDigest}=require('../src/core/normalized-quote-view');
const {fetchPublicStockHistory}=require('../src/core/public-stock-history');

const base={symbol:'000001',sourceId:'eastmoney',
 originClock:'2026-12-23T09:30:00+08:00',receivedAt:'2026-12-23T09:30:01+08:00',
 firstKnownAt:'2026-12-23T09:30:01+08:00',tradingDay:'2026-12-23',batchId:'b1',
 unit:'CNY',adjust:'none',state:'observed',price:10.5,volume:1200,turnover:12600,
 upRatio:0.02,speed:-0.4};

test('a real observed quote keeps every numeric field and grants no trading right',()=>{
 const v=normalizedQuoteView(base);
 assert.deepEqual(v.values,{price:10.5,volume:1200,turnover:12600,upRatio:0.02,speed:-0.4});
 assert.deepEqual(v.missing,[]);
 assert.equal(v.executedPrice,true);
 assert.equal(v.imputed,false);
 assert.equal(v.canTrade,false);
});

test('a missing field stays null and is listed, never filled with zero',()=>{
 const row={...base};delete row.volume;delete row.speed;
 const v=normalizedQuoteView(row);
 assert.equal(v.values.volume,null);
 assert.equal(v.values.speed,null);
 assert.deepEqual(v.missing,['volume','speed']);
 assert.equal(v.values.price,10.5);
 assert.equal(v.imputed,false);
});

test('invalid numbers are rejected instead of repaired',()=>{
 assert.equal(normalizedQuoteView({...base,price:-1}),null);
 assert.equal(normalizedQuoteView({...base,price:NaN}),null);
 assert.equal(normalizedQuoteView({...base,price:0}),null);
 assert.equal(normalizedQuoteView({...base,speed:'0.4'}),null);
 assert.equal(normalizedQuoteView({...base,volume:Infinity}),null);
});

test('negative speed and ratio are legal while price and volume stay non-negative',()=>{
 const v=normalizedQuoteView({...base,upRatio:-0.03,speed:-1.2});
 assert.equal(v.values.upRatio,-0.03);
 assert.equal(v.values.speed,-1.2);
});

test('unknown / stale / legal-close / true-zero expose no fabricated quote values',()=>{
 for(const state of ['unknown','stale','legal-close','true-zero']){
  const row={...base,state};
  for(const k of ['price','volume','turnover','upRatio','speed'])delete row[k];
  const v=normalizedQuoteView(row);
  assert.equal(v.state,state);
  assert.deepEqual(v.missing,['price','volume','turnover','upRatio','speed']);
  assert.equal(v.values.price,null);
  assert.equal(v.executedPrice,false);
  assert.equal(v.finalVolumeCertified,false);
 }
 assert.equal(normalizedQuoteView({...base,state:'unknown',volume:0}),null);
});

test('an auction indicative price is not an executed trade',()=>{
 const v=normalizedQuoteView({...base,auctionIndicative:true,finalVolumeCertified:true});
 assert.equal(v.auctionIndicative,true);
 assert.equal(v.executedPrice,false);
 assert.equal(v.finalVolumeCertified,false);
});

test('final volume requires reparsed raw close evidence and a derived post-market phase, never a caller flag',async()=>{
 assert.equal(normalizedQuoteView(base).finalVolumeCertified,false);
 assert.equal(normalizedQuoteView({...base,finalVolumeCertified:true,volumeStatus:'reported'}).finalVolumeCertified,false);
 const closed={...base,originClock:'2026-12-23T15:00:00+08:00',receivedAt:'2026-12-23T15:10:00+08:00',
  firstKnownAt:'2026-12-23T15:10:00+08:00',finalVolumeCertified:true,volumeStatus:'reported'};
 // Even at 15:10 the bare caller flag is not evidence.
 assert.equal(normalizedQuoteView(closed).finalVolumeCertified,false);
 // This is a synthetic protocol fixture, not a claim about public market data.
 // The original parser must recover the same close and shares from these bytes.
 const raw=Buffer.from(JSON.stringify({rc:0,data:{code:closed.symbol,market:0,name:'合成协议样本',
  klines:[`${closed.tradingDay},10,10.5,11,9.5,12,12600,1,2,3,4`]}}));
 const history=await fetchPublicStockHistory({symbol:closed.symbol,provider:'eastmoney',historyDays:1},
  {now:()=>Date.parse(closed.receivedAt),requestJson:async()=>({status:200,raw})});
 assert.equal(history.status,'observed-unverified');
 const closeEvidence={...closed,recordType:'original-daily-close',sessionPhase:'post-market',
  rawHash:history.rawHash,rawEvidence:history.rawEvidence,provenance:history.provenance};
 closeEvidence.evidenceSha256=closeEvidenceDigest(closeEvidence);
 assert.equal(closeEvidence.evidenceSha256,history.rawHash);
 const certified=normalizedQuoteView({...closed,closeEvidence});
 assert.equal(certified.finalVolumeCertified,true);
 assert.equal(certified.finalVolumeBasis,'reparsed-original-raw-response-daily-close');
 assert.equal(certified.finalVolumeEvidenceSha256,history.rawHash);
 assert.equal(certified.verifiedIndependent,false);
 const aggregate=batchConsistency([{...closed,closeEvidence}]);
 assert.equal(aggregate.executedPrices,1);assert.equal(aggregate.finalVolumeCertified,1);
 assert.equal(normalizedQuoteView({...closed,closeEvidence,volumeStatus:'estimated'}).finalVolumeCertified,false);
 assert.equal(normalizedQuoteView({...closed,closeEvidence:{...closeEvidence,volume:1201}}).finalVolumeCertified,false);
 assert.equal(normalizedQuoteView({...closed,closeEvidence:{...closeEvidence,batchId:'other-batch'}}).finalVolumeCertified,false);
 assert.equal(normalizedQuoteView({...closed,closeEvidence:{...closeEvidence,sessionPhase:'closing-auction-window'}}).finalVolumeCertified,false);
 const early={...closed,originClock:'2026-12-23T14:59:59+08:00'};
 assert.equal(normalizedQuoteView({...early,closeEvidence:{...early,recordType:'original-daily-close',sessionPhase:'post-market'}}).finalVolumeCertified,false);
 assert.equal(normalizedQuoteView({...closed,closeEvidence,receivedAt:'2026-12-23T15:09:59+08:00',firstKnownAt:'2026-12-23T15:09:59+08:00'}).finalVolumeCertified,false);
 assert.equal(normalizedQuoteView({...closed,closeEvidence,firstKnownAt:'2026-12-23T15:09:59+08:00'}),null);
 const noVolume={...closed,closeEvidence};delete noVolume.volume;
 assert.equal(normalizedQuoteView(noVolume).finalVolumeCertified,false);
 // No digest, a forged digest, altered visible content, altered raw bytes and
 // an unregistered source all fail even when every visible flag looks perfect.
 const noDigest={...closeEvidence};delete noDigest.evidenceSha256;
 assert.equal(normalizedQuoteView({...closed,closeEvidence:noDigest}).finalVolumeCertified,false);
 assert.equal(normalizedQuoteView({...closed,closeEvidence:{...closeEvidence,evidenceSha256:'0'.repeat(64)}}).finalVolumeCertified,false);
 assert.equal(normalizedQuoteView({...closed,closeEvidence:{...closeEvidence,price:10.6}}).finalVolumeCertified,false);
 const altered=Buffer.from(raw.toString('utf8').replace('10.5','10.6'));
 assert.equal(normalizedQuoteView({...closed,closeEvidence:{...closeEvidence,rawEvidence:{
  ...closeEvidence.rawEvidence,data:altered.toString('base64')}}}).finalVolumeCertified,false);
 const oversized={...closeEvidence,rawEvidence:{...closeEvidence.rawEvidence,
  byteLength:2*1024*1024+1,data:'A'.repeat(4*Math.ceil((2*1024*1024+1)/3))}};
 assert.equal(normalizedQuoteView({...closed,closeEvidence:oversized}).finalVolumeCertified,false);
 const unregistered={...closed,sourceId:'unregistered'};
 const foreignClose={...unregistered,recordType:'original-daily-close',sessionPhase:'post-market'};
 foreignClose.evidenceSha256=closeEvidenceDigest(foreignClose);
 assert.equal(normalizedQuoteView({...unregistered,closeEvidence:foreignClose}).finalVolumeCertified,false);
});

test('WB07 session phase derives from the original clock; a missing auction flag never implies execution',()=>{
 const atClock=time=>{const iso='2026-12-23T'+time+'+08:00';
  return normalizedQuoteView({...base,originClock:iso,receivedAt:iso,firstKnownAt:iso});};
 const opening=atClock('09:25:00');
 assert.equal(opening.sessionPhase,'pre-open-or-auction-window');
 assert.equal(opening.auctionIndicative,true);
 assert.equal(opening.executedPrice,false);
 assert.equal(opening.finalVolumeCertified,false);
 assert.equal(atClock('09:00:00').sessionPhase,'pre-market');
 assert.equal(atClock('09:00:00').executedPrice,false);
 assert.equal(atClock('12:00:00').sessionPhase,'lunch-break');
 assert.equal(atClock('12:00:00').executedPrice,false);
 const closing=atClock('14:58:00');
 assert.equal(closing.sessionPhase,'closing-auction-window');
 assert.equal(closing.executedPrice,false); // 14:57-15:00 only has call-auction evidence until the original close is available
 assert.equal(atClock('15:00:00').sessionPhase,'post-market');
 const morning=atClock('10:00:00');
 assert.equal(morning.sessionPhase,'morning-continuous-window');
 assert.equal(morning.executedPrice,true);
});

test('original clock, received clock and first-known clock are preserved, never rewritten',()=>{
 const v=normalizedQuoteView(base);
 assert.equal(v.originClock,base.originClock);
 assert.equal(v.receivedAt,base.receivedAt);
 assert.equal(v.firstKnownAt,base.firstKnownAt);
 assert.equal(v.unit,'CNY');
 assert.equal(v.adjust,'none');
});

test('WB06 date-only and impossible clocks cannot enter the normalized production view',()=>{
 const dateOnly={...base,symbol:'000002',originClock:'2026-12-23',receivedAt:'2026-12-23',firstKnownAt:'2026-12-23'};
 const impossible={...base,symbol:'000003',receivedAt:'2026-02-30T10:00:00+08:00',firstKnownAt:'2026-02-30T10:00:01+08:00'};
 assert.equal(normalizedQuoteView(dateOnly),null);assert.equal(normalizedQuoteView(impossible),null);
 const r=batchConsistency([base,dateOnly,impossible]);
 assert.equal(r.invalid,2);assert.equal(r.consistent,false);
 assert.equal(r.batches[0].rows,3);assert.equal(r.batches[0].validRows,1);
 assert.ok(r.batches[0].conflicts.includes('INVALID_RECORD'));
});

test('same-batch unit, adjust and trading-day mixing are reported as conflicts',()=>{
 const priorDay={...base,symbol:'000004',tradingDay:'2026-12-22',originClock:'2026-12-22T09:30:00+08:00',
  receivedAt:'2026-12-22T09:30:01+08:00',firstKnownAt:'2026-12-22T09:30:01+08:00'};
 const r=batchConsistency([base,{...base,symbol:'000002',unit:'HKD'},
  {...base,symbol:'000003',adjust:'qfq'},priorDay]);
 assert.equal(r.batches.length,1);
 assert.equal(r.batches[0].consistent,false);
 assert.deepEqual([...r.batches[0].conflicts].sort(),
  ['ADJUST_MIX','TRADING_DAY_MIX','UNIT_MIX']);
 assert.equal(r.imputed,false);
});

test('a consistent batch passes and invalid rows are counted, not silently dropped',()=>{
 const clean=batchConsistency([base,{...base,symbol:'000002'}]);
 assert.equal(clean.batches[0].consistent,true);
 assert.equal(clean.consistent,true);
 assert.deepEqual(clean.batches[0].conflicts,[]);
 assert.equal(clean.invalid,0);
 const dirty=batchConsistency([base,{...base,unit:''}]);
 assert.equal(dirty.invalid,1);
 assert.equal(dirty.batches[0].rows,2);
 assert.equal(dirty.batches[0].validRows,1);
 assert.equal(dirty.batches[0].consistent,false);
 assert.equal(dirty.consistent,false);
 assert.ok(dirty.batches[0].conflicts.includes('INVALID_RECORD'));
 const unknown=batchConsistency([base,{...base,symbol:'000002',sourceId:'unregistered'}]);
 assert.equal(unknown.consistent,false);
 assert.ok(unknown.batches[0].conflicts.includes('UNRESOLVED_UPSTREAM'));
 const multiple=batchConsistency([base,{...base,symbol:'000002',batchId:'b2'}]);
 assert.equal(multiple.batches.length,2);
 assert.equal(multiple.consistent,false);
});

test('WB08 a digest of caller-filled close metadata alone is not original close evidence',()=>{
 const closed={...base,originClock:'2026-12-23T15:00:00+08:00',receivedAt:'2026-12-23T15:10:00+08:00',
  firstKnownAt:'2026-12-23T15:10:00+08:00',volumeStatus:'reported'};
 const closeEvidence={...closed,recordType:'original-daily-close',sessionPhase:'post-market'};
 closeEvidence.evidenceSha256=closeEvidenceDigest(closeEvidence);
 assert.equal(normalizedQuoteView({...closed,closeEvidence}).finalVolumeCertified,false);
});
