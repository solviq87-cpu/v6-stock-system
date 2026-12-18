'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {adaptCachedKline:legacy,validTradingDate}=require('../src/strategy/cached-kline-adapter');
const {adaptCachedKline:v2}=require('../src/strategy/research-v2-cached-kline-adapter');
const {dailyKlineResearchEvidenceValid,dailyProviderRowsValid,validCalendarDate}=require('../src/core/kline-source-continuity');
const now=Date.parse('2026-11-06T16:00:00+08:00');
function sample(){return {name:'样本',adjust:'qfq',rows:Array.from({length:30},(_,i)=>({date:new Date(Date.UTC(2026,9,1+i)).toISOString().slice(0,10),open:10,high:11,low:9,close:10.5,volume:1000}))};}
const adapt=(fn,k=sample(),options={cachedAt:now,now},code='000001')=>fn(code,k,options);
test('both cache adapters agree on the base OHLCV contract and research-only evidence',()=>{
 const a=adapt(legacy),b=adapt(v2);assert.deepEqual(a,b);assert.equal(a.stock.dataAudit.verifiedLive,false);assert.equal(a.stock.dataAudit.dailyBarProviderConfirmed,false);
 for(const k of [{...sample(),adjust:'hfq'},{...sample(),frequency:'5m'}, {...sample(),complete:false}]){
  assert.equal(adapt(legacy,k).stock,null);assert.equal(adapt(v2,k).stock,null);
 }
 const invalid=sample();invalid.rows[2].volume=null;assert.match(adapt(legacy,invalid).error,/缺失/);assert.match(adapt(v2,invalid).error,/缺失/);
});
test('version-specific risk projection and validation are not lost during reuse',()=>{
 const k=sample();Object.assign(k.rows[0],{isST:true,suspended:false,tradable:true,upperLimit:12,lowerLimit:8,limitPct:10});
 const a=adapt(legacy,k),b=adapt(v2,k);assert.equal(a.stock.bars[0].isST,undefined);assert.equal(b.stock.bars[0].isST,true);assert.equal(b.stock.bars[0].limitPct,10);
 k.rows[0].isST='false';assert.match(adapt(v2,k).error,/交易状态/);assert.ok(adapt(legacy,k).stock);
});
test('both versions use the same existing board classification including 920 Beijing codes',()=>{
 for(const [code,market] of [['000001','main'],['300001','chinext'],['688001','star'],['430001','bse'],['830001','bse'],['920001','bse']]){
  assert.equal(adapt(legacy,sample(),{cachedAt:now,now},code).stock.market,market);assert.equal(adapt(v2,sample(),{cachedAt:now,now},code).stock.market,market);
 }
});
test('invalid clock types and dates fail closed without exceptions in either adapter',()=>{
 for(const fn of [legacy,v2])for(const stamp of [null,false,NaN,Infinity,8e15,1n,Symbol('clock')]){
  assert.match(adapt(fn,sample(),{cachedAt:stamp,now:stamp}).error,/采集时间/);
  assert.match(adapt(fn,{...sample(),receivedAt:stamp===null?0:stamp},{cachedAt:now,now}).error,/采集时间/);
 }
 for(const fn of [legacy,v2]){
  assert.ok(adapt(fn,sample(),{cachedAt:now-86400000,now}).stock);assert.match(adapt(fn,sample(),{cachedAt:now-86400001,now}).error,/24小时/);
 }
});
test('continuity and provider rows share canonical market dates and bounded clocks',()=>{
 const k=sample();assert.equal(validCalendarDate('2026-02-30'),false);assert.equal(validTradingDate('2024-02-29'),true);
 assert.equal(dailyProviderRowsValid(k.rows,now),true);assert.equal(dailyProviderRowsValid(k.rows,now+0.5),false);
 assert.equal(dailyKlineResearchEvidenceValid(k,{observedAt:8e15,now:8e15}),false);
 assert.equal(dailyKlineResearchEvidenceValid(k,{observedAt:now,now}),true);
});

test('raw snapshot, feed and daily security identity cannot be stripped by either cache adapter',()=>{
 for(const fn of [legacy,v2]){
  for(const bad of [{code:'000002'},{symbol:'SH000001'},{exchange:'SSE'},{feed:{code:'000002'}}]){
   assert.equal(adapt(fn,{...sample(),...bad}).stock,null);
  }
  const k=sample();k.rows[2].code='000002';assert.equal(adapt(fn,k).stock,null);
 }
});
