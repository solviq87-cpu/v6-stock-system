'use strict';
// Controlled local data only. No real identity, provider request or external dispatch.
const fs=require('node:fs');
const {shortlineResult}=require('../../_shortline');
const {buildScanEvidence}=require('../../src/core/candidate-scan-coverage');
const {createOpenFixture}=require('./v6-studio-fixture');
const day='2026-11-16',priorDay='2026-11-13',now=Date.parse(day+'T14:00:00+08:00');
const at=now-400,finishedAt=now-200,version='a'.repeat(64);
function fixture(size=3){
 const stocks=Array.from({length:size},(_,i)=>({
  name:'样本'+i,code:String(600000+i),mktCap:([29,200,500][i]??100)*1e8,floatCap:26e8,price:11+i,pct:2,
  quoteSource:'eastmoney',quoteAt:now-18000,receivedAt:now-17000,priceBasis:'unadjusted',tradeDate:day,
  quoteMode:'public-live-unverified',canNotify:true,batchId:'B'}));
 const coverage={uniqueReceived:size,positivePrices:size,funnel:{scored:size,stageTotal:size,exclusions:{
   'ambiguous-source-security':0,'price-unavailable':0,'not-prescreened':0,'not-scored':0,
   'outside-dated-listing':0,'listed-without-source-row':0}}};
 const receipt={day,receivedAt:at,finishedAt,observed:size,scored:size,published:size,prescreened:size,
  snapshotVersion:version,batchId:'B',privateMarker:'never-sent-to-screen',
  scanEvidence:buildScanEvidence({coverage,prescreened:size,published:size,day})};
 const pool=stocks.map((q,i)=>({...q,boards:1,score:80,paths:['原始条件 '+i]}));
 const state={candidatePool:pool,candidateScanReceipt:receipt,stocks,stocksAt:at,stocksVersion:version};
 const seal={scope:'同花顺沪深主板、创业板和科创板池',source:'同花顺涨停聚焦',tradeDate:day,totalCount:1,
  complete:true,records:[{symbol:'600000',lastSealTime:'13:59:55'}]};
 const prior={day:priorDay,scope:seal.scope,source:seal.source,codes:['600000'],
  knownAt:Date.parse(priorDay+'T16:00:00+08:00'),sha256:'b'.repeat(64)};
 const packet={pool:{receivedAt:now-100,value:{sealed:seal}}};
 return {stocks,receipt,pool,state,prior,packet,seal,read:(t=now)=>shortlineResult(state,day,prior,packet,t)};
}
function openHost(f){
 const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 const source=fs.readFileSync(require.resolve('../../server.js'),'utf8');
 const inject=[
  'Object.assign(S,'+JSON.stringify(f.state)+');',
  "require('./src/research/shortline-market-backfill').fetchVerifiedThsBook=async()=>("+JSON.stringify(f.packet.pool.value)+");",
  "em.fetchKlineTx=async()=>{throw Object.assign(Error('no transport'),{code:'MARKET_RESTRICTED'});};",
  'readShortlinePrior=async()=>('+JSON.stringify(f.prior)+');'
 ].join('\n');
 return createOpenFixture({count:6,serverSource:source.replace(anchor,anchor+'\n'+inject+'\n')});
}
module.exports={fixture,openHost,day,priorDay,now,at,finishedAt,version};
