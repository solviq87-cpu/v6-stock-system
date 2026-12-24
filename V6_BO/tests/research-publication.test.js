'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {observePublishedRegime}=require('../src/server/exchange-roster');
const now=Date.parse('2026-12-22T09:40:11+08:00');
const day='2026-12-22',version='1'.repeat(64),sha256='2'.repeat(64);
const row={code:'300001',price:28.66,preClose:28.58,pct:0.28,volume:8754,volumeUnit:'lots',amount:24880000,amountUnit:'CNY',
 quoteSource:'tencent',tradeDate:day,quoteAt:now-15000,receivedAt:now-500,priceBasis:'unadjusted',
 quoteFreshness:'recent-unverified',canTrade:true,canNotify:true,quoteMode:'public-live-unverified'};
const roster={day,codes:new Set([row.code]),receivedAt:now-60000,identity:{verifiedMembership:true},sha256};
const session={trading:true,openDay:true,day:'20261222'};
const marketReceipt={snapshotVersion:version,rosterSha256:sha256,publishedAt:now};
const a={...marketReceipt,startedAt:now-11000,stockSnapshotAt:now-100,canTrade:false,canNotify:false,fullMarketCertified:false,
 captureSession:{status:'continuous',endWindow:'morning-continuous-window'},listings:{day,expected:1,receivedAt:roster.receivedAt}};
function read(stocks=[row],at=now,payload={marketReceipt},marketAcquisition=a){
 return observePublishedRegime({stocks,stocksAt:a.stockSnapshotAt,stocksVersion:version,marketAcquisition},roster,session,payload,at);
}
test('15s boundary retains original clocks, no independent score or operational authority',()=>{
 const r=read();
 assert.equal(r.analysis.breadth.qualifiedObserved,1);
 assert.equal(r.analysis.regime,null);
 assert.equal(r.analysis.weights,null);
 for(const k of ['canTrade','canTrain','canNotify','verifiedLive'])assert.equal(r[k],false);
 assert.equal(read([row],now+1).analysis.breadth.observed,0);
 assert.equal(read([row],now+600001),null);
});
test('unbound quotes, conflicts and duplicates do not support observations',()=>{
 for(const change of [{receivedAt:now},{tradeDate:'2026-12-21'},{pctChange:1},{sourceConflict:true},{priceBasis:'adjusted'},{code:'600519'}]){
  assert.equal(read([{...row,...change}]).analysis.breadth.observed,0);
 }
 assert.equal(read([row,row]).analysis.breadth.observed,0);
});
test('reject injected scores and stale publication or roster identities',()=>{
 assert.equal(read(undefined,now,{marketReceipt,scores:{}}),null);
 for(const change of [{snapshotVersion:sha256},{rosterSha256:version},{publishedAt:now-1},{canTrade:true}]){
  assert.equal(read(undefined,now,undefined,{...a,...change}),null);
 }
});
