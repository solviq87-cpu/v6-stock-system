'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const server=require('../src/strategy/historical-session');
const browser=require('../../V6_WEB/src/vendor/historical-session');
const {tradingFees,validateFeeSchedules}=require('../src/core/trading-fees');
const {corporateAction}=require('../src/core/corporate-actions');
const date='2026-11-05',factors={score:90};
const invalid=['2026-02-30T12:00:00+08:00','2026-04-31T08:00:00Z','2026-11-04T24:00:00+08:00','2026-11-04T12:00:00','2026-11-05T15:00:01+08:00'];
const valid=['2026-11-05T15:00:00+08:00','2026-11-05T07:00:00Z','2026-11-04 12:00:00+08:00','2026-11-04T12:00+08:00'];
for(const [name,reader] of [['server',server],['browser',browser]]){
 for(const publishedAt of invalid)test(name+' invalid or late factor publication '+publishedAt,()=>assert.equal(reader.visibleCloseFactors({date,factors,factorsPublishedAt:publishedAt}),undefined));
 for(const publishedAt of valid)test(name+' valid factor publication '+publishedAt,()=>assert.deepEqual(reader.visibleCloseFactors({date,factors,factorsPublishedAt:publishedAt}),factors));
 test(name+' legacy closing bar factors unchanged',()=>assert.deepEqual(reader.visibleCloseFactors({date,factors}),factors));
 test(name+' impossible bar date cannot create a factor cutoff',()=>assert.equal(reader.visibleCloseFactors({date:'2026-02-30',factors,factorsPublishedAt:'2026-01-01T09:00:00Z'}),undefined));
}
const policy={version:'v',feeBps:2,minFee:5,sellTaxBps:5};
const cost=knownAt=>tradingFees({side:'buy',quantity:100,price:10,tradeDate:date,policy:{...policy,knownAt}});
const entitlement={type:'cash-and-shares',source:'receipt',netCashPerShare:1,shareMultiplier:1,referenceClose:10,cashDate:date,sharesAvailableDate:date};
const action=publishedAt=>corporateAction({date,corporateAction:{...entitlement,publishedAt}});
for(const publishedAt of invalid){
 test('invalid or late fee timestamp '+publishedAt,()=>assert.throws(()=>cost(publishedAt),/费率/));
 test('invalid or late corporate action timestamp '+publishedAt,()=>assert.throws(()=>action(publishedAt),/公司行为/));
}
for(const publishedAt of valid.slice(2)){
 test('valid prior fee timestamp '+publishedAt,()=>assert.equal(cost(publishedAt).total,5));
 test('valid prior corporate action timestamp '+publishedAt,()=>assert.equal(action(publishedAt).publishedAt,publishedAt));
}
test('impossible timestamp in declared dated fee schedule',()=>assert.throws(()=>validateFeeSchedules([{...policy,effectiveFrom:'2026-11-01',knownAt:'2026-02-30T12:00:00+08:00'}]),/费率已知时点/));

for(const [name,reader] of [['server',server],['browser',browser]]){
 test(name+' selector cannot recover hidden closing factors through nested candles',()=>{
  const stock={symbol:'600000',market:'main',bars:[
   {date:'2026-11-04',close:10,factors:{score:78},factorsPublishedAt:'2026-11-04T15:00:00+08:00'},
   {date,close:11,factors:{score:99},factorsPublishedAt:'2026-11-05T16:00:00+08:00'}
  ]};
  const row=reader.historicalStock(stock,1,'imported',Date.parse(date+'T15:00:00+08:00'));
  assert.equal(row.score,undefined);
  assert.equal(row.bars[0].factors.score,78);
  assert.equal(row.bars[1].factors,undefined);
  assert.equal(stock.bars[1].factors.score,99);
 });
}
