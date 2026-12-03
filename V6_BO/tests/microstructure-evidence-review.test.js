'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {levelOneReview,microstructureReview,summarizeMicrostructureSessions}=require('../src/core/microstructure-evidence-review');
const T=Date.parse('2026-11-20T10:00:00+08:00');
const side=(price,quantity)=>({symbol:'600000',source:'declared-feed',volumeUnit:'shares',quoteAt:T,price,quantity});
const row={granularity:'quote-snapshot',levelOne:true,symbol:'600000',source:'declared-feed',volumeUnit:'shares',quoteAt:T,receivedAt:T+1000,bids:[side(9.9,200)],asks:[side(10.1,100)]};
const receipt={quoteStatus:'recent-unverified',missingReason:null,quoteAt:T,receivedAt:T+1000,quoteSource:row.source};
test('F16.2 explicit simultaneous two-sided L1 share quantities produce spread and proxy only',()=>{const m=levelOneReview(row,receipt);assert.equal(m.spreadBps,200);assert.equal(m.bookImbalance,.333333);assert.equal(m.tradeImbalance,null);assert.equal(m.executionCapacity,null);assert.equal(m.completeOrderBook,false);const q=microstructureReview(row,m,'morning');assert.equal(q.pressureKind,'l1-displayed-quantity-proxy');assert.equal(q.actualBuyerIdentity,null);assert.equal(q.priceImpact,null);});
test('single side, crossed book, different symbol/time/unit, or unknown receipt never makes L1',()=>{for(const r of [{...row,asks:[]},{...row,asks:[side(9.8,100)]},{...row,bids:[{...row.bids[0],symbol:'600001'}]},{...row,bids:[{...row.bids[0],quoteAt:T-1}]},{...row,bids:[{...row.bids[0],volumeUnit:'lots'}]},{...row,bids:[{...row.bids[0],conflict:true}]},{...row,levelOne:false}])assert.equal(levelOneReview(r,receipt),null);assert.equal(levelOneReview(row,{...receipt,quoteStatus:'stale'}),null);});
test('F16.1 active direction requires explicit provider field declaration, unknown keeps proxy separate',()=>{const r={...row,granularity:'trade-ticks',trades:[{aggressor:'buy',aggressorBasis:'provider-reported',directionField:'tradeFlag'},{aggressor:'sell',aggressorBasis:'provider-reported',directionField:'tradeFlag'}]},m={trades:2,turnover:1000,tradeImbalance:.5,firstTradeAt:T-1000,lastTradeAt:T};let v=microstructureReview(r,m,'morning');assert.equal(v.pressureKind,'declared-provider-direction');assert.equal(v.pressure,.5);assert.equal(v.completeTape,false);v=microstructureReview({...r,trades:r.trades.map(({directionField,...x})=>x)},m,'morning');assert.equal(v.pressure,null);assert.equal(v.declaredDirectionalProxy,.5);assert.equal(v.pressureKind,'direction-basis-unverified');assert.equal(microstructureReview(r,{...m,tradeImbalance:null},'morning').pressure,null);assert.equal(microstructureReview(r,{...m,firstTradeAt:T-3600000},'morning').session,'mixed-session');});
test('F16.4 separate auction, afternoon, closing and source buckets; duplicate quote times stay explicit',()=>{const mk=(session,clock,source='declared-feed')=>({symbol:'600000',granularity:'quote-snapshot',current:true,evidence:{id:'r1',source,revision:1},microstructure:{session,quoteAt:clock}});const r=summarizeMicrostructureSessions([mk('auction',T-3600000),mk('afternoon',T+14400000),mk('afternoon',T+14400000),mk('closing',T+17900000),mk('afternoon',T+14400000,'other')]);assert.equal(r.rows.length,4);assert.equal(r.rows.find(x=>x.records===2).uniqueQuoteTimes,1);assert.equal(r.rows.find(x=>x.records===2).duplicateQuoteTimes,1);assert.equal(r.continuousCoverageCertified,false);assert.equal(r.priceImpactCertified,false);});

test('displayed microprice responds to opposite-side executable quote weighting and never estimates queue fills',()=>{
 const get=(bid,ask)=>levelOneReview({...row,bids:[side(9, bid)],asks:[side(11,ask)]},receipt);
 assert.equal(get(100,100).microprice,10);
 assert.equal(get(100,300).microprice,9.5);
 assert.equal(get(300,100).microprice,10.5);
 assert.equal(get(0,100),null);
 assert.equal(get(300,100).executionCapacity,null);
});
