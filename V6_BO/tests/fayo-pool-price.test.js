'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fetchPublicContext}=require('../src/core/public-market-context');
const {publicContextView}=require('../src/core/linked-market-intelligence');
const day='2026-12-25',at=Date.parse(day+'T16:00:00+08:00');
function read(price){
 return fetchPublicContext({date:day},{now:()=>at,requestJson:async url=>{
  const target=new URL(url);
  if(target.pathname.endsWith('getTopicZTPool'))
   return {rc:0,data:{tc:1,qdate:20261225,pool:[{c:'002101',p:10660}]}};
  if(target.pathname.endsWith('getTopicZBPool'))
   return {rc:0,data:{tc:1,qdate:20261225,pool:[{c:'000837',p:price,ztp:13670}]}};
  throw Error('offline');
 }});
}
test('broken member above its own published upper limit cannot support pool ratios',async()=>{
 const over=(await read(13680)).limitPools;
 assert.equal(over.broken.records.length,1);
 assert.equal(over.broken.invalidCount,1);
 assert.equal(over.sealRate,null);
 assert.equal(over.breakRate,null);
 assert.equal(over.limitUpToBrokenRatio,null);
});
test('independent archived pool projection refuses an over-limit stock and keeps the two source lists distinct',async()=>{
 const report=await read(13290);
 assert.equal(publicContextView(report,at).sentiment.sealRate,0.5);
 report.limitPools.broken.records[0].price=13.68;
 const result=publicContextView(report,at);
 assert.equal(result.sentiment.sealRate,null);
 assert.equal(result.sentiment.breakRate,null);
});
test('a quote exactly at the upper price only validates a source-list ratio',async()=>{
 const atUpper=await read(13670);
 const result=publicContextView(atUpper,at);
 assert.equal(result.sentiment.sealRate,0.5);
 assert.equal(result.sentiment.exactSimultaneousSnapshotVerified,false);
 assert.match(result.sentiment.reason,/未核盘口/);
});
