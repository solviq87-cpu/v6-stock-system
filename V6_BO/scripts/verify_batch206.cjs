'use strict';
// MD12: natural original public receipts plus explicitly isolated delivery faults.
// This process has no publisher, notification clients or account writes.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createMarketBatchEvidence}=require('../src/core/market-batch-evidence');
const {latestQuote}=require('../src/core/stock-measurements');
const {readRoster}=require('../src/server/exchange-roster');
const {snapshotVersionOf}=require('../src/server/market-snapshot-runtime');
const [directory,market]=process.argv.slice(2),day='2026-12-21';
const batch=JSON.parse(fs.readFileSync(path.join(market,'stocks_snapshot.json')));
const roster=readRoster(path.join(market,'data/exchange-roster'),day);
assert.equal(snapshotVersionOf(batch),batch.snapshotVersion);
assert.equal(roster.codes.size,batch.rows.length);
const root=path.join(directory,'data/signal-evidence',day),groups=new Map();
for(const code of fs.readdirSync(root).sort()){
 const dir=path.join(root,code);
 for(const file of fs.readdirSync(dir).sort()){
  const rec=JSON.parse(fs.readFileSync(path.join(dir,file))),e=rec.evidence,q=e.quote;
  if(!e.inputs.metrics.opportunityRadar?.publicMarketDiscovery)continue;
  assert.equal(code,e.code);
  if(!q?.quoteAt||!q.receivedAt||!(q.price>0))continue;
  const key=code+'|'+q.quoteAt;
  if(!groups.has(key))groups.set(key,new Map());
  const receipts=groups.get(key);
  if(!receipts.has(q.receivedAt))receipts.set(q.receivedAt,{...q,code});
 }
}
const repeated=[];
for(const receipts of groups.values()){
 if(receipts.size<2)continue;
 const rows=[...receipts.values()].sort((a,b)=>a.receivedAt-b.receivedAt);
 const {code,price,quoteAt}=rows[0],at=rows.at(-1).receivedAt;
 assert(rows.every(q=>q.quoteSource==='tencent'&&q.price===price&&q.quoteAt===quoteAt&&q.receivedAt>=quoteAt));
 const selected=latestQuote(rows,code,at);
 assert.equal(selected,rows.at(-1));
 assert.equal(latestQuote(rows.slice().reverse(),code,at),selected);
 assert.equal(latestQuote(rows.slice(0,1),code,rows[0].receivedAt),rows[0]);
 repeated.push({code,price,quoteAt,receipts:rows.map(q=>q.receivedAt)});
}
async function read(control){
 const t=performance.now();
 let clock=Math.min(...batch.rows.map(q=>q.receivedAt));
 const w=createMarketBatchEvidence({clock:()=>clock,active:()=>true,readHistory:()=>new Map(),
  readFunds:()=>null,candidates:()=>[],prior:()=>null,sessionAt:()=>({day:'20261221',openDay:true})});
 clock=batch.at;
 await w.onBatch(batch.rows);await w.finish();
 const rows=batch.rows.slice();
 if(control){
  const q=rows[0];
  // Wrong inputs are never passed to a real writer or given the original batch ID.
  rows[0]={...q,price:q.price+0.01};
  rows.push({...rows[1]});
 }
 const {result,prepared,basePrepared}=w.commit(rows,control?snapshotVersionOf({rows,at:batch.at}):batch.snapshotVersion,batch.at,roster);
 assert.equal(result.errors,0);
 for(const code of rows.slice(0,2).map(q=>q.code)){
  assert.equal(prepared.has(code)||basePrepared.has(code),!control);
 }
 return {elapsedMs:Math.round(performance.now()-t),quality:result.rosterQuality,assessed:result.assessedInBatches,
  version:result.snapshotVersion,roster:result.rosterSha256,duplicates:result.duplicateCodes};
}
(async()=>{
 const original=await read(false),negativeControl=await read(true);
 assert.equal(original.assessed,negativeControl.assessed+2);
 assert.equal(negativeControl.quality.conflict,1);
 assert.equal(negativeControl.duplicates,1);
 console.log(JSON.stringify({live:false,day,original,negativeControl,repeated},null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
