'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseTxAuctionMinute}=require('../em.js');
const at=Date.parse('2026-12-15T09:26:00+08:00');
const payload=rows=>({data:{sh600000:{data:{date:'20261215',data:rows},qt:{sh600000:['x','浦发银行','600000','10.10','10.00']}}}});
test('tencent auction fallback keeps only 09:15-09:25 with source and preClose',()=>{
 const r=parseTxAuctionMinute(payload(['0914 9.90 1 990','0915 10.01 100 100100','0925 10.10 200 202000','0930 10.12 300 303600']),'600000','2026-12-15',at);
 assert.equal(r.quoteSource,'tencent-auction');assert.equal(r.preClose,10);assert.equal(r.tradeDate,'2026-12-15');
 assert.deepEqual(r.bars.map(b=>b.t),['09:15','09:25']);assert.equal(r.bars[1].price,10.10);
});
test('no auction segment or wrong date is honest null, zero price never fills',()=>{
 assert.equal(parseTxAuctionMinute(payload(['0930 10.12 300 1']),'600000','2026-12-15',at),null);
 assert.equal(parseTxAuctionMinute(payload(['0915 0 0 0']),'600000','2026-12-15',at),null);
 assert.equal(parseTxAuctionMinute(payload(['0915 10.01 1 1']),'600000','2026-12-14',at),null);
});
test('duplicate minute, identity mismatch and malformed price are rejected like eastmoney',()=>{
 assert.equal(parseTxAuctionMinute(payload(['0915 10.01 1 1','0915 10.02 1 1']),'600000','2026-12-15',at),null);
 const wrong=payload(['0915 10.01 1 1']);wrong.data.sh600000.qt.sh600000[2]='600001';
 assert.equal(parseTxAuctionMinute(wrong,'600000','2026-12-15',at),null);
 assert.equal(parseTxAuctionMinute(payload(['0915 0x10 1 1']),'600000','2026-12-15',at),null);
 assert.equal(parseTxAuctionMinute(payload(['0915 -1 1 1']),'600000','2026-12-15',at),null);
});
test('tencent indicative label flows through auction source rows with honest quoteSource',()=>{
 const {auctionSourceRows}=require('../src/core/auction-source-rows');
 const day='2026-12-15',cutoff=Date.parse(day+'T09:25:00+08:00');
 const row={day,code:'600001',name:'研究股票',source:'腾讯竞价分时',quoteAt:cutoff-10000,receivedAt:cutoff-2000,knownAt:cutoff-1500,price:10,preClose:9,openPct:11.11};
 const [ind]=auctionSourceRows([],2,cutoff-1000,{day,indicativeObserved:[row]});
 assert.equal(ind.quoteSource,'tencent-auction');assert.equal(ind.auctionEvidenceKind,'indicative-reference');
 const [em]=auctionSourceRows([],2,cutoff-1000,{day,indicativeObserved:[{...row,source:'东方财富竞价分时'}]});
 assert.equal(em.quoteSource,'eastmoney-auction');
 assert.equal(auctionSourceRows([],2,cutoff-1000,{day,indicativeObserved:[{...row,source:'fixture'}]}).length,0);
});
