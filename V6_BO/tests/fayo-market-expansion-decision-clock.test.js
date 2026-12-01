'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createRecentMarketExpansion}=require('../src/core/recent-market-expansion');
const start=Date.parse('2026-11-05T10:00:00+08:00');
const snap=(at,changes=[-1,-2,0,1])=>({date:'2026-11-05',source:'eastmoney-clist-unverified-live',universeSize:4,
 startedAt:new Date(at-1000).toISOString(),retrievedAt:new Date(at).toISOString(),
 stocks:changes.map((pctChange,i)=>({code:String(i+1).padStart(6,'0'),pctChange,vendorQuoteAt:at-2000-i*1000}))});
const pair=()=>{const tracker=createRecentMarketExpansion();tracker.observe(snap(start),.8,{asOf:start});return tracker;};
const second=start+60000;
const up=at=>snap(at,[1,2,3,-1]);
const reject=v=>{assert.equal(v.status,'invalid-snapshot');assert.equal(v.upShareDeltaPctPoints,null);assert.equal(v.canTrade,false);assert.equal(v.canNotify,false);};
test('decision cutoff admits exactly 90000ms and keeps capture clock separate',()=>{
 const v=pair().observe(up(second),.8,{asOf:second+85000});
 assert.equal(v.status,'observed-unverified');assert.equal(v.asOf,second);assert.equal(v.baselineAt,start);assert.equal(v.sampleElapsedMs,60000);
 assert.equal(v.evaluatedAt,second+85000);assert.equal(v.freshnessBasis,'decision-cutoff');
});
test('90001ms oldest quote makes the four-member sample insufficient',()=>reject(pair().observe(up(second),.8,{asOf:second+85001})));
test('entire delayed snapshot is rejected without preserving a stale baseline',()=>{
 const r=pair();reject(r.observe(up(second),.8,{asOf:second+120000}));
 assert.equal(r.observe(up(second+180000),.8,{asOf:second+180000}).status,'baseline-required');
});
test('decision before receipt cannot observe the snapshot',()=>{const v=pair().observe(up(second),.8,{asOf:second-1});assert.equal(v.status,'invalid-decision-clock');assert.equal(v.upShareDeltaPctPoints,null);assert.equal(v.canTrade,false);});
test('missing, malformed or excessive explicit cutoff fails closed',()=>{
 for(const asOf of [null,undefined,NaN,Infinity,'2026-11-05',4102444800000])reject(pair().observe(up(second),.8,{asOf}));
});
test('same-date lunch boundary cannot produce current expansion',()=>{
 const r=createRecentMarketExpansion(),t=Date.parse('2026-11-05T11:28:50+08:00');
 r.observe(snap(t),.8,{asOf:t});reject(r.observe(up(t+60000),.8,{asOf:t+70000}));
});
test('next-day reading cannot renew the previous snapshot',()=>reject(pair().observe(up(second),.8,{asOf:second+86400000})));
test('a later decision cannot cure a quote originally from the future',()=>{
 const s=up(second);s.stocks[0].vendorQuoteAt=second+1000;reject(pair().observe(s,.8,{asOf:second+2000}));
});
test('legacy capture-time replay retains explicit historical semantics',()=>{
 const v=pair().observe(up(second));assert.equal(v.status,'observed-unverified');assert.equal(v.evaluatedAt,second);assert.equal(v.freshnessBasis,'historical-capture-cutoff');
});
