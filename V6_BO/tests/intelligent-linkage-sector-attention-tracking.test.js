'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {evaluateDailySectorStrength}=require('../src/strategy/daily-sector-strength');
const {prepareSectorRotationResearch,bindSectorRotationResearch}=require('../src/strategy/sector-rotation-history');
const {compareSectorPath}=require('../src/core/adjacent-market-path-review');
const {projectNewsAttention}=require('../src/core/fayo-news-attention');
const at=Date.parse('2026-11-27T15:30:00+08:00'),day='2026-11-27',code='600001',ids=[code,'600002','600003','600004','600005'],source='eastmoney-clist-unverified-live';
const hash=crypto.createHash('sha256').update(JSON.stringify([...ids].sort())).digest('hex');
function daily(){return {source:'imported',provider:source,tradeDate:day,observedAt:at,marketChangePct:0,sectors:[{category:'concept',code:'GN1',name:'概念',memberCount:5,source,tradeDate:day,observedAt:at,changePct:3,stocks:ids.map((symbol,i)=>({symbol,source,tradeDate:day,observedAt:at-2000,changePct:i+1,isLimitUp:false}))}]}}
test('L08 conflicting member aliases and malformed flags cannot enter original sector aggregate',()=>{
 for(const patch of [{code:'000001'},{sourceConflict:'false'},{isLimitDown:'false'},{withdrawn:true}]){
  const d=daily();Object.assign(d.sectors[0].stocks[0],patch);assert.equal(evaluateDailySectorStrength(d,{asOf:at}).sectors[0].score,null);
 }
 assert.equal(evaluateDailySectorStrength(daily(),{asOf:at}).sectors[0].upCount,5);
});
function rotation(leaders){const tradeDates=['2026-11-25','2026-11-26',day];return {tradeDates,records:tradeDates.map((day,i)=>{const observedAt=Date.parse(day+'T15:10:00+08:00'),common={tradeDate:day,observedAt,status:'imported-unverified',returnMethod:'equal-weight-constituents-proxy',benchmarkMethod:'equal-weight-valid-constituents-universe'},sector={category:'concept',code:'GN1',name:'概念',status:'imported-unverified',score:50+i*10,upPct:50+i*10,changePct:1,state:'broad-strength',memberCount:5,observedStocks:5,coveragePct:100,memberSetHash:hash,rank:1,rankDenominator:1,limitUpCount:1,leaders};return {schemaVersion:1,mode:'dated-sector-research-only',tradeDate:day,observedAt,knownAt:observedAt+1000,status:'imported-unverified',canTrade:false,verifiedLive:false,data:{...common,canTrade:false,verifiedLive:false,weightsChanged:false,rankingModified:false,quoteProvider:source,membershipProvider:'declared-members',classificationVersion:'v1',membershipFrozenAt:observedAt-1000,marketQuoteCoveragePct:100,study:{...common,sectors:[sector]}}}})}}
function bind(leaders,members=ids){return bindSectorRotationResearch(prepareSectorRotationResearch(rotation(leaders),at),{symbol:code,asOf:at,sector:{symbol:code,tradeDate:day,source:'declared-members',observedAt:at-1000,category:'concept',code:'GN1',name:'概念',membershipProvider:'declared-members',classificationVersion:'v1',memberSetHash:hash,members}})}
test('L09 explicit membership binds all leader references and ties are not a unique leader',()=>{
 const bad=bind([{symbol:code,changePct:5},{symbol:'000001',changePct:4}]);assert.equal(bad.stockRole,'unknown');assert.equal(bad.leaders,null);
 const tie=bind([{symbol:code,changePct:5},{symbol:'600002',changePct:5}]);assert.equal(tie.stockRole,'observed-leading-return');assert.equal(tie.uniqueLeader,null);
 assert.equal(bind([{symbol:code,changePct:5}]).uniqueLeader,code);
 assert.equal(bind([{symbol:code,changePct:5}],ids.slice(1)).status,'unknown');
});
test('L10 paired original leader change is independent of source ranking and needs forward capture',()=>{
 const make=(t,pct,leader)=>({date:day,window:'pm',asOf:t,source,rows:new Map([[code,{pct,at:t-1000}],['600002',{pct:2,at:t-1000}]]),sectors:{provider:'declared-members',version:'v1',rows:new Map([['concept|GN1',{memberSetHash:hash,memberCount:5,mean:3,median:3,upPct:60,leader}]])}});
 const a=make(at-60000,5,code),b=make(at,1,'600002'),r=compareSectorPath(a,b).rows[0];
 assert.equal(r.leaderFollowThrough.deltaPctPoints,-4);assert.equal(r.leaderFollowThrough.equalWeightProxyContributionDeltaPctPoints,-.8);
 assert.equal(r.leaderFollowThrough.feedbackToSourceRanking,false);assert.equal(r.causalLeadLag,null);
 assert.equal(compareSectorPath(b,a).status,'unknown');
});
test('A29 active exact-text copies retain revision conflict without changing historical view',()=>{
 const row=(id,recordedAt,extra={})=>({eventHash:id,recordedAt,evidence:{source:'official',eventId:id,kind:'original',url:'https://example.test/'+id,body:'text',bodyHash:hash,bodyScope:'declared-body',securities:[code],...extra}});
 const events=[row('a',at-4000),row('b',at-3000,{source:'other'}),row('c',at-2000,{eventId:'a',kind:'revised',securities:[]})];
 assert.equal(projectNewsAttention(events,{asOf:at-2500,symbol:code}).activeRecords,2);
 const v=projectNewsAttention(events,{asOf:at,symbol:code});assert.equal(v.activeRecords,1);assert.equal(v.rows[0].revisionConflict,true);assert.equal(v.capitalFlow,null);
});
