'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {createOpenFixture}=require('./helpers/v6-studio-fixture');
const {marketQuoteGovernance}=require('../src/core/market-governance-projection');
const source=fs.readFileSync(path.resolve(__dirname,'../server.js'),'utf8');
const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
const day='2026-11-16',at=Date.parse(day+'T13:59:59+08:00');
const version='c'.repeat(64),rosterSha256='d'.repeat(64);
const codes=['600000','600001'];
const roster={day,codes:new Set(codes),receivedAt:at-2000,sha256:rosterSha256};
const rows=codes.map((code,index)=>({code,name:'WB04合成样本'+index,price:10+index,pct:index?0:1.5,
 turnover:index,priceBasis:'unadjusted',quoteSource:index?'tencent':'eastmoney',preClose:9.85+index,
 quoteAt:at-1000,receivedAt:at-500,tradeDate:day,volume:10+index,volumeUnit:'lots',
 amount:12000+index,amountUnit:'CNY',amountMethod:'reported',speed:index?0.2:-0.2}));
const acquisition={snapshotVersion:version,stockSnapshotAt:at,rosterSha256,publishedAt:at,startedAt:at-3000,
 listings:{day,expected:2,covered:2,missing:0,receivedAt:at-2000},sourceComparison:{outcome:'returned'}};
const quoteGovernance=marketQuoteGovernance({rows,roster,acquisition});

async function fixture(t,{mismatch=false,scenarioRows=rows}={}){
 assert.ok(source.includes(anchor));
 const governance=marketQuoteGovernance({rows:scenarioRows,roster,acquisition});
 const published=mismatch?{...acquisition,snapshotVersion:'e'.repeat(64),quoteGovernance:governance}:
  {...acquisition,quoteGovernance:governance};
 const serverSource=source.replace(anchor,anchor+`
  S.config.pushRole='replica'; // real read-only replica mode: no account adoption, notification or trading writes
  S.stocksAt=${at};S.stocksVersion=${JSON.stringify(version)};
  for(const [index,row] of ${JSON.stringify(scenarioRows)}.entries())Object.assign(S.stocks[index],row);
  S.marketAcquisition=${JSON.stringify(published)};
 `);
 const f=await createOpenFixture({serverSource,count:2,barEndAtLatestSession:true});
 t.after(()=>f.close());return f;
}

test('WB04 real isolated HTTP serves the same committed aggregate through state, diag and Muse',async t=>{
 const f=await fixture(t);
 assert.equal(quoteGovernance.status,'projected');assert.equal(quoteGovernance.complete,true);
 const first=await f.request('/api/state');assert.equal(first.status,200);
 assert.equal(first.body.marketClock.day,day);
 assert.deepEqual(first.body.marketQuoteGovernance,quoteGovernance);
 assert.deepEqual(first.body.marketAcquisition.quoteGovernance,quoteGovernance);
 assert.deepEqual(first.body.marketQuoteGovernance.publishedAt,at);
 const again=await f.request('/api/state');
 assert.deepEqual(again.body.marketQuoteGovernance,first.body.marketQuoteGovernance,
  'a later read must not refresh the original publication clock');
 const diag=await f.request('/api/diag');assert.equal(diag.status,200);
 assert.deepEqual(diag.body.marketQuoteGovernance,first.body.marketQuoteGovernance);
 const viewer=await f.request('/api/state','GET',null,f.viewerToken);assert.equal(viewer.status,200);
 assert.deepEqual(viewer.body.marketQuoteGovernance,first.body.marketQuoteGovernance);
 const serialized=JSON.stringify(first.body.marketQuoteGovernance);
 assert.equal(first.body.marketQuoteGovernance.rows,undefined);
 assert.equal(first.body.marketQuoteGovernance.coverage.conflicts,undefined);
 assert.ok(!serialized.includes('WB04合成样本'),'aggregate diagnostics must not expose per-stock fixture rows');
 assert.ok(!serialized.includes('"price":10'),'aggregate diagnostics must not expose raw per-stock prices');
 assert.equal(first.body.marketQuoteGovernance.imputed,false);
 assert.equal(first.body.marketQuoteGovernance.verifiedIndependent,false);
 assert.equal(first.body.marketQuoteGovernance.canTrade,false);
 assert.equal(first.body.marketQuoteGovernance.canNotify,false);
 const ui=await f.request('/nova/muse-live.js');assert.equal(ui.status,200);
 assert.match(ui.raw,/function quoteGovernanceReadout\(/);
 assert.match(ui.raw,/topGovernance=state\.marketQuoteGovernance/);
 assert.match(ui.raw,/quoteGovernanceReadout\(governance\)/);
 assert.ok(!f.logs().includes('studio fixture denies external'),'isolated boot attempted external network');
});

test('WB04 HTTP refuses to project governance from another stock snapshot',async t=>{
 const f=await fixture(t,{mismatch:true});
 const state=await f.request('/api/state');assert.equal(state.status,200);
 assert.equal(state.body.marketQuoteGovernance,undefined);
 assert.equal(state.body.marketAcquisition,undefined);
 const diag=await f.request('/api/diag');assert.equal(diag.status,200);
 assert.equal(diag.body.marketQuoteGovernance,undefined);
});

test('WB07 real HTTP propagates a price conflict instead of a false complete aggregate',async t=>{
 const conflictRows=[rows[0],{...rows[0],quoteSource:'tencent',price:rows[0].price+1}];
 const expected=marketQuoteGovernance({rows:conflictRows,roster,acquisition});
 assert.equal(expected.coverage.conflictReasons.PRICE_CONFLICT,1);
 assert.equal(expected.complete,false);
 const f=await fixture(t,{scenarioRows:conflictRows});
 const state=await f.request('/api/state');assert.equal(state.status,200);
 assert.deepEqual(state.body.marketQuoteGovernance,expected);
 assert.equal(state.body.marketQuoteGovernance.complete,false);
 assert.equal(state.body.marketQuoteGovernance.coverage.reason,'SOURCE_CONFLICT');
 const diag=await f.request('/api/diag');assert.equal(diag.status,200);
 assert.deepEqual(diag.body.marketQuoteGovernance,expected);
 assert.equal(state.body.marketQuoteGovernance.canTrade,false);
 assert.equal(state.body.marketQuoteGovernance.canNotify,false);
});

test('WB07 real HTTP keeps stale quotes incomplete and never refreshes the original clock',async t=>{
 const staleRows=rows.map(row=>({...row,quoteAt:at-16001,receivedAt:at-15001}));
 const expected=marketQuoteGovernance({rows:staleRows,roster,acquisition});
 assert.equal(expected.observationStates.stale,2);
 assert.equal(expected.coverage.covered,0);
 assert.equal(expected.complete,false);
 const f=await fixture(t,{scenarioRows:staleRows});
 const state=await f.request('/api/state');assert.equal(state.status,200);
 assert.deepEqual(state.body.marketQuoteGovernance,expected);
 assert.equal(state.body.marketQuoteGovernance.publishedAt,at);
 const diag=await f.request('/api/diag');assert.equal(diag.status,200);
 assert.deepEqual(diag.body.marketQuoteGovernance,expected);
});
