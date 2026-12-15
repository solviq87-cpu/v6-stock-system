'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseTxAuctionMinute}=require('../em.js');
const at=Date.parse('2026-12-15T09:26:00+08:00');
const payload=rows=>({data:{sh600000:{data:{date:'20261215',data:rows},qt:{sh600000:Object.assign(['x','浦发银行','600000','10.10','10.00'],{30:'20261215092523'})}}}});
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
 const row={day,code:'600001',name:'研究股票',source:'腾讯竞价分时',preCloseQuoteAt:cutoff-5000,quoteAt:cutoff-10000,receivedAt:cutoff-2000,knownAt:cutoff-1500,price:10,preClose:9,openPct:11.11};
 assert.equal(auctionSourceRows([],2,cutoff-1000,{day,indicativeObserved:[{...row,preCloseQuoteAt:cutoff-86400000}]}).length,0);
 const [ind]=auctionSourceRows([],2,cutoff-1000,{day,indicativeObserved:[row]});
 assert.equal(ind.quoteSource,'tencent-auction');assert.equal(ind.auctionEvidenceKind,'indicative-reference');
 const [em]=auctionSourceRows([],2,cutoff-1000,{day,indicativeObserved:[{...row,source:'东方财富竞价分时'}]});
 assert.equal(em.quoteSource,'eastmoney-auction');
 assert.equal(auctionSourceRows([],2,cutoff-1000,{day,indicativeObserved:[{...row,source:'fixture'}]}).length,0);
});
test('Tencent auction binds the same security, quote date, minute and original receipt',()=>{
 const original=payload(['0925 10.10 200 202000']);
 original.data.sh600000.qt.sh600000[30]='20261215092523';
 const parse=(packet,receivedAt=at)=>parseTxAuctionMinute(packet,'600000','2026-12-15',receivedAt);
 for(const time of ['20261214150000','20261215092601','20261215096500',null]){
  const q=structuredClone(original);q.data.sh600000.qt.sh600000[30]=time;
  assert.equal(parse(q),null);
 }
 assert.equal(parse(original,NaN),null);
 assert.equal(parse({...original,code:1}),null);
 const r=parse(original);
 assert.equal(r.bars[0].quoteAt,at-60000);
 assert.equal(r.preCloseQuoteAt,at-37000);
 assert.equal(r.receivedAt,at);
 assert.equal(r.bars[0].price,10.1);
 const {attachAuctionObservation}=require('../src/research/shortline-auction-observation');
 const snapshot=()=>({code:'600000',day:'2026-12-15',stock:{},observedAtMs:at,evidence:[],
   bars:[{code:'600000',date:'2026-12-15',role:'stock',period:'日K',priceBasis:'unadjusted',open:10.1,knownAt:at}]});
 assert.equal(attachAuctionObservation(snapshot(),r,at),true);
 assert.equal(attachAuctionObservation(snapshot(),{...r,preCloseQuoteAt:at-86400000},at),false);
});
test('the indicative view and cutoff archive keep the Tencent prior clock and reject a conflicting prior',async t=>{
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
 const {createAuctionDisplay}=require('../src/research/auction-display');
 const {load,cutoffSummary}=require('../src/research/auction-cutoff');
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'auction-source-clock-'));
 t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const day='2026-12-15',previousDay='2026-12-14',code='600000',cutoff=at-60000;
 let now=cutoff-30000;
 const raw=payload(['0924 10.20 200 204000']);raw.data.sh600000.qt.sh600000[30]='20261215092422';
 const read=createAuctionDisplay({directory,clock:()=>now,readSeals:async()=>[],readPrint:async()=>null,
   readIndicative:async()=>parseTxAuctionMinute(raw,code,day,now)});
 const visit=minute=>read({day,previousDay,previousWatch:{day:previousDay,knownAt:cutoff-86400000,items:[{code,name:'研究股票'}]},
   session:{day:'20261215',trading:true,minute}});
 visit(564);await new Promise(resolve=>setImmediate(resolve));
 now=cutoff+1;assert.equal(visit(565).cutoffReceipt.indicativeRecords,1);
 const record=load(directory,day),item=record.indicative[0];
 assert.equal(item.source,'腾讯竞价分时');assert.equal(item.preCloseQuoteAt,cutoff-38000);
 assert.equal(item.quoteAt,cutoff-60000);assert.equal(item.receivedAt,cutoff-30000);
 item.preCloseQuoteAt-=86400000;assert.equal(cutoffSummary(record),null);
});
