import test from 'node:test';
import assert from 'node:assert/strict';
import {arAggregate,arOutcomeBadges} from '../public/nova/auction-review-summary.mjs';

test('Nova separates a flat close and unknown high from actual declines and misses',()=>{
 const flat=arOutcomeBadges({pending:false,closePct:0});
 assert.match(flat,/收·平/);
 assert.match(flat,/高·\?/);
 assert.match(arOutcomeBadges({pending:false,nd_p3:false,closePct:-0.02}),/高·&lt;3%/);
});
test('Nova excludes sub-tier and incomplete next-session observations from the primary denominator',()=>{
 const item=hit=>({reviewScope:'opening',date:'20261015',outcome:{pending:false,nd_limit:false,nd_p3:hit,closePct:0,highPct:hit?0.04:0.01}});
 const aggregate=arAggregate([item(true),item(false),item(true),item(false),{...item(false),tier:'sub'}]);
 assert.match(aggregate,/次强档另列 1 条/);
 assert.match(aggregate,/50\.0%/);
 assert.match(aggregate,/\(2\/4\)/);
 const missing=item(false);missing.outcome.closePct=null;
 assert.match(arAggregate([missing]),/暂无已出次日结果的样本/);
});
test('pre-match and unidentified phases cannot inflate opening hit rates',()=>{
 const item={date:'20261221',outcome:{pending:false,nd_limit:true,nd_p3:true,closePct:0.1,highPct:0.1,sameDayLimit:true}};
 const result=arAggregate([item,{...item,reviewScope:'indicative'},{...item,reviewScope:'unknown'}]);
 assert.match(result,/撮合前指示价 1 条，时点待核 2 条/);
 assert.match(result,/暂无已出次日结果的样本/);
 assert.doesNotMatch(result,/100\.0%/);
});
test('archive classification requires the original matching phase, clock, source and unrevoked evidence',async()=>{
 const {auctionReviewScope}=await import('../src/core/auction-review-read.js');
 const cutoff=Date.parse('2026-12-21T09:25:00+08:00'),now=cutoff+60000;
 const signal={status:'observed-unverified',kind:'provider-opening-field-before-continuous',phase:3,
  quoteAt:cutoff,receivedAt:cutoff+1000,observedAt:cutoff+2000,recordedAt:now,price:10,source:'tencent'};
 const check=(patch={},row={})=>auctionReviewScope({date:'20261221',code:'600000',auctionSignalEvidence:{...signal,...patch},...row},now);
 assert.equal(check(),'opening');
 assert.equal(check({kind:'indicative-reference',phase:2,quoteAt:cutoff-30000,receivedAt:cutoff-2000,
  observedAt:cutoff-1000,source:'eastmoney-auction'}),'indicative');
 for(const invalid of [{phase:2},{source:'sina'},{code:'000001'},{quoteAt:cutoff-1},{receivedAt:now},{recordedAt:now+1},{replay:true},{withdrawn:true}]){
  assert.equal(check(invalid),'unknown');
 }
 assert.equal(check({},{date:'20261220'}),'unknown');
});
