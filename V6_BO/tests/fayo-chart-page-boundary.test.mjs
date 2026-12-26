import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validDailyChartPage,historicalStockPeriod} from '../public/nova/stock-chart-periods.mjs';
const code='600000',at=Date.parse('2026-01-06T16:00:00+08:00');
const rows=['2025-12-31','2026-01-05','2026-01-06'].map((date,i)=>({
 date,open:10+i,close:11+i,high:12+i,low:9+i,volume:[100,0,200][i],period:'day',code
}));
const q={source:'isolated',securityIdentity:'matched',tradeDate:rows.at(-1).date,receivedAt:at,priceBasis:'qfq'};
const check=(input,quality=q)=>validDailyChartPage(input,quality,code,at);
test('validate original rows before grouping, including cross-year volume and a genuine zero',()=>{
 assert.ok(check(rows));
 for(const period of ['week','month','year']){
  const bars=historicalStockPeriod(rows,period);
  assert.equal(bars.length,2);
  assert.deepEqual([bars[1].open,bars[1].high,bars[1].low,bars[1].close,bars[1].volume],[11,14,10,13,200]);
  assert.equal(historicalStockPeriod([rows[0],{...rows[1],volume:null},rows[2]],period).at(-1).volume,null);
 }
});
test('a valid tail and matched envelope cannot hide contradictory chart rows',()=>{
 for(const row of [{code:'600001'},{symbol:'000001'},{high:10},{date:'2025-02-29'},
   {date:'2026-01-07'},{adjust:'hfq'},{priceBasis:'unadjusted'},{receivedAt:at+1},
   {knownAt:at+1},{period:'week'},{low:0},{high:Infinity},{close:null}]){
  assert.equal(check([{...rows[0],...row},...rows.slice(1)]),false,JSON.stringify(row));
 }
 for(const input of [[],[null],rows.toReversed(),[...rows,rows.at(-1)]])assert.equal(check(input),false);
 for(const patch of [{receivedAt:at+1},{tradeDate:'2026-01-05'},{securityIdentity:'conflict'}])
  assert.equal(check(rows,{...q,...patch}),false);
});
test('partial historical metadata cannot promote an unverified header or mix explicit bases',()=>{
 const unknown=Object.freeze({...q,priceBasis:'unverified',learningEligible:false});
 for(const patch of [{adjust:'qfq'},{priceBasis:'qfq'},{priceAdjustment:{mode:'qfq'}}]){
  const input=[{...rows[0],...patch},rows[1],rows[2]];
  assert.equal(check(input,unknown),true);
  const conflicting=[input[0],{...input[1],priceAdjustment:{mode:'hfq'}},input[2]];
  assert.equal(check(conflicting,unknown),false);
  assert.equal(check(conflicting),false);
 }
 assert.equal(check(rows,{...unknown,priceAdjustment:{}}),false);
 assert.equal(unknown.priceBasis,'unverified');
 assert.equal(unknown.learningEligible,false);
});
