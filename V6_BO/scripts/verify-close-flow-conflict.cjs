'use strict';
// Run against a private 2026-12-21 breadth archive. No securities accounts,
// notifications or fabricated close-watch membership. Never write into the archive.
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const {localReviewContext}=require('../src/core/local-close-breadth');
const {requestResearchBytes}=require('../src/core/research-curl-bytes');
const {fetchCloseFlow}=require('../src/research/close-stock-details');
const code='600884',day='2026-12-21';
async function main(){
 const review=localReviewContext({closeSession:{day,archiveOnlyRead:true},marketClock:{trading:false}},process.argv[2]);
 const quote=[...review.observations()].find(r=>r.code===code);
 assert.ok(quote&&review.agrees(quote)&&quote.priceBasis==='unadjusted'&&quote.tradeDate===day);
 let observed;
 const result=await fetchCloseFlow(code,day,{expectedClose:quote.price,request:async(url,opts)=>{
  // Exercise the Sina supplement alone. Do not count the skipped provider as a failure.
  if(new URL(url).hostname!=='vip.stock.finance.sina.com.cn')throw Error('supplement only');
  assert.equal(new URL(url).searchParams.get('daima'),'sh'+code);
  const response=await requestResearchBytes(url,opts),receivedAt=Date.now();
  assert.equal(response.status,200);
  const rows=JSON.parse(response.raw).filter(r=>r.opendate===day);
  assert.equal(rows.length,1);
  const [row]=rows;
  assert.ok(Number.isFinite(Number(row.r0_net))&&Number(row.trade)>0);
  observed={supplier:'sina',requestCode:code,rowCode:row.daima??null,day,price:Number(row.trade),
   pct:Number(row.changeratio)*100,receivedAt,sha256:crypto.createHash('sha256').update(response.raw).digest('hex')};
  return response;
 }});
 assert.ok(observed&&observed.price!==quote.price);
 assert.equal(result,null);
 console.log(JSON.stringify({code,day,scope:'independent post-close reconciliation only',
  quote:{price:quote.price,pct:quote.pct,quoteAt:quote.quoteAt,quoteSource:quote.quoteSource,priceBasis:quote.priceBasis},
  observed,joined:false,canTrain:false,canTrade:false,canNotify:false},null,2));
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
