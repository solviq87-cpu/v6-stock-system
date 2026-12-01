'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createTurnoverCrowding}=require('../src/core/turnover-crowding');
const now=Date.parse('2026-11-05T10:02:00+08:00');
const snap=(at=now)=>({date:'2026-11-05',source:'eastmoney-clist-unverified-live',universeSize:4,
 startedAt:new Date(at-1000).toISOString(),retrievedAt:new Date(at).toISOString(),sourceCoverage:{monetaryUnit:'provider-CNY-unverified'},
 stocks:[10,20,30,40].map((amount,i)=>({code:String(i+1).padStart(6,'0'),amount,pctChange:i-1,vendorQuoteAt:at-2000-i*1000}))});
const reject=v=>{assert.equal(v.status,'invalid-or-incomplete-snapshot');assert.equal(v.currentHHI,null);assert.equal(v.empiricalPercentile,null);assert.equal(v.participationContext.currentTurnover,null);assert.equal(v.liquidity.currentAmount,null);assert.equal(v.canTrade,false);assert.equal(v.canNotify,false);};
test('turnover research admits oldest quote exactly 90000ms at decision cutoff',()=>{
 const v=createTurnoverCrowding().observe(snap(),{asOf:now+85000});assert.equal(v.status,'insufficient-history');assert.equal(v.asOf,now);assert.ok(Math.abs(v.currentHHI-.3)<1e-12);
});
test('one stale row rejects complete-sample crowding rather than computing from partial amounts',()=>reject(createTurnoverCrowding().observe(snap(),{asOf:now+85001})));
test('a stale capture must not freeze a historical slot and block subsequent valid data',()=>{
 const r=createTurnoverCrowding();reject(r.observe(snap(),{asOf:now+89000}));
 const valid=r.observe(snap(now+100000),{asOf:now+100000});assert.equal(valid.status,'insufficient-history');assert.equal(valid.asOf,now+100000);assert.equal(valid.liquidity.dataRecovery.riskCleared,false);
});
test('cutoff beyond morning close does not make the old HHI current',()=>{
 const at=Date.parse('2026-11-05T11:29:40+08:00');reject(createTurnoverCrowding().observe(snap(at),{asOf:at+20000}));
});
test('future-at-receipt row stays rejected after the decision clock advances',()=>{
 const s=snap();s.stocks[0].vendorQuoteAt=now+1000;reject(createTurnoverCrowding().observe(s,{asOf:now+2000}));
});
