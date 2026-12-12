#!/usr/bin/env node
'use strict';
// Frozen public receipts only. Reproduce the existing Tencent adapter output
// from archived bytes, verify the original worker bars and apply today's gates.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {fetchPublicStockHistory}=require('../src/core/public-stock-history');
const {compareHistoryReceipts}=require('../src/core/history-receipt-comparison');
const {verifyHistoryReceipt}=require('../src/core/history-receipt-projection');
const {inspectDailyHistory}=require('../src/core/history-session-inventory');
const base=path.resolve(__dirname,'../../docs/validation');
const one='fayo-strategy-comparison-20261128/',two='fayo-intelligence-quality-20261130/live-intake/';
function pinned(file,expected){
 const raw=fs.readFileSync(path.join(base,file));
 assert.equal(createHash('sha256').update(raw).digest('hex'),expected);
 return raw;
}
async function replay(){
 const primary=pinned(one+'source-receipt.json','042fd41c068be02d11110510239b1e507fc8385e65c13619867fb760dd490e5a');
 const r=JSON.parse(pinned(two+'receipt.json','d7f00861665ef25bf343cb4f75d5d02ca0e9e96b7537dd16885e417698449574'));
 const original=JSON.parse(zlib.gunzipSync(pinned(two+'archive/000001.json.gz',
  '5466fe090d9829b892fc4a9078f7d003e50319618133cce2bfdebd0187a243f8'),{maxOutputLength:1024*1024}));
 const raw=pinned(two+'history-response.json',r.history.rawHash);
 const asOf=r.finishedAt;
 const tx=await fetchPublicStockHistory({symbol:r.symbol,provider:r.history.provider,historyDays:120},
  {now:()=>r.history.retrievedAt,requestJson:async target=>{
   assert.equal(target,r.history.attempts[0].requestUrl);
   return {raw};
  }});
 assert.deepEqual(tx.stock.bars,original.data.bars);
 assert.deepEqual(tx.units,r.history.units);
 assert.equal(tx.rawHash,r.history.rawHash);
 const secondary=Buffer.from(JSON.stringify(tx)),summaries=[];
 for(const bytes of [primary,secondary]){
  const receipt=await verifyHistoryReceipt(bytes),bars=receipt.bars;
  const a=inspectDailyHistory({...receipt,from:bars[0].date,to:bars.at(-1).date,asOf,availableAt:receipt.retrievedAt});
  summaries.push({provider:a.provider,rawHash:receipt.rawHash,generation:a.generation,from:a.from,to:a.to,
   daily:bars.length,weeks:a.weeks.length,months:a.months.length,unknownMembership:a.unknown.length,
   amountMissing:a.missingAmount.length,continuousThrough:a.continuousThrough});
 }
 const comparison=await compareHistoryReceipts({primary,secondary,from:'2026-06-05',to:'2026-11-27',asOf});
 return {mode:'offline-original-bytes',secondaryReceipt:'adapter-replay',summaries,comparison};
}
if(require.main===module)replay().then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e);process.exitCode=1;});
module.exports={replay};
