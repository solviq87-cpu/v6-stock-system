'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {replay}=require('../scripts/replay-archived-history');
const {compareHistoryReceipts}=require('../src/core/history-receipt-comparison');
const {fetchPublicStockHistory}=require('../src/core/public-stock-history');
const {verifyHistoryReceipt}=require('../src/core/history-receipt-projection');
const from='2026-11-30',to='2026-12-01',asOf=Date.parse('2026-12-11T10:00:00+08:00');
async function original(provider,dates,amount=1000){
 const raw=JSON.stringify(provider==='eastmoney'?
  {rc:0,data:{code:'600000',market:1,klines:dates.map(d=>[d,10,10,10,10,1,amount,0,0,0,0].join(','))}}:
  {code:0,data:{sh600000:{day:dates.map(d=>[d,10,10,10,10,1])}}});
 return Buffer.from(JSON.stringify(await fetchPublicStockHistory({symbol:'600000',provider},
  {now:()=>asOf,requestJson:async()=>({raw})})));
}
test('real archived receipts are individually replayable but their clocks cannot pass the paired gate',async t=>{
 t.mock.method(Date,'now',()=>asOf);
 const r=await replay();
 assert.equal(r.comparison.status,'incompatible-observation-times');
 assert.deepEqual(r.comparison.refs.map(x=>x.count),[119,119]);
 assert.equal(r.comparison.observationSkewMs,249436506);
 assert.equal(r.comparison.allowMixing,false);
});
test('no admission through shared gap, same upstream, missing units or malformed amount',async t=>{
 t.mock.method(Date,'now',()=>asOf);
 for(const dates of [[from],[from,to]]){
  const primary=await original('eastmoney',dates),secondary=await original('tencent',dates);
  const x={primary,secondary,from,to,asOf};
  assert.equal((await compareHistoryReceipts(x)).status,dates.length===1?'incomplete-calendar-window':'incompatible-amount-coverage');
  await assert.rejects(compareHistoryReceipts({...x,secondary:primary}),/上游/);
 }
 await assert.rejects(verifyHistoryReceipt(await original('eastmoney',[from],'--')),/成交额/);
});
