import test from 'node:test';
import assert from 'node:assert/strict';
import {stockDailyFacts} from '../public/nova/stock-daily-facts.mjs';
const day='2026-12-10',now=Date.parse(day+'T22:07:00+08:00');
const row={date:day,open:10.3,high:10.4,low:10.2,close:10.27,volume:0,amount:0};
const input=(code='600000')=>({code,day,now,rows:[{...row}],quality:{source:'tx',priceBasis:'unadjusted',receivedAt:now-1000,volumeUnit:'shares',amountUnit:'CNY',amountMethod:'reported'}});
test('all securities share returned OHLC facts independently from a decision package',()=>{
 for(const code of ['600000','000001','300750','688001']){
  const x=input(code),before=JSON.stringify(x),r=stockDailyFacts(x);
  assert.equal(r.code,code);assert.equal(r.fields.find(x=>x.key==='close').value,10.27);
  assert.equal(r.canTrade,false);assert.equal(r.canNotify,false);assert.equal(JSON.stringify(x),before);
 }
});
test('zero volumes survive; absent unit and estimated amounts retain their own meaning',()=>{
 const x=input();assert.equal(stockDailyFacts(x).fields.find(x=>x.key==='volume').value,0);
 delete x.quality.volumeUnit;assert.ok(!stockDailyFacts(x).fields.some(x=>x.key==='volume'));
 x.quality.amountMethod='close-times-volume-estimate';assert.equal(stockDailyFacts(x).fields.at(-1).label,'估算成交额');
 delete x.quality.amountUnit;assert.ok(!stockDailyFacts(x).fields.some(x=>x.key==='amount'));
});
test('intraday and future-session bars are not labeled closed',()=>{
 const x=input();x.now=Date.parse(day+'T14:59:00+08:00');x.quality.receivedAt=x.now;assert.equal(stockDailyFacts(x),null);
 x.now=now;x.quality.receivedAt=now;x.rows=[{...row,date:'2026-12-11'}];assert.equal(stockDailyFacts(x),null);
 x.rows=[{...row,date:'2026-12-09'}];assert.equal(stockDailyFacts(x).date,'2026-12-09');
});
test('conflicting same-date bars, wrong symbols, invalid bounds and future receipts fail closed',()=>{
 for(const change of [x=>x.rows.push({...row,close:10.28}),x=>x.rows[0].code='600001',x=>x.rows[0].high=9,x=>x.quality.receivedAt=now+1,x=>x.quality.missingReason='source-rejected',x=>x.quality.source='']){
  const x=input();change(x);assert.equal(stockDailyFacts(x),null);
 }
});
test('later page reads cannot turn a pre-close capture into a final close; dated historical data remains usable',()=>{
 const x=input();x.quality.receivedAt=Date.parse(day+'T10:00:00+08:00');assert.equal(stockDailyFacts(x),null);
 x.rows.unshift({...row,date:'2026-12-09'});assert.equal(stockDailyFacts(x).date,'2026-12-09');
 x.quality.receivedAt=now;x.quality.tradeDate=day;x.quality.dailyBarFinalityUsable=false;assert.equal(stockDailyFacts(x).date,'2026-12-09');
 x.quality.missingReason='source-behind-target';assert.equal(stockDailyFacts(x).date,'2026-12-09');
});
