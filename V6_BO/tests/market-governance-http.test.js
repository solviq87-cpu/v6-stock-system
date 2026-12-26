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
 quoteAt:at-1000,receivedAt:at-500,tradeDate:day,volume:10+index,volumeUnit:'lots',canTrade:true,
 amount:12000+index,amountUnit:'CNY',amountMethod:'reported',speed:index?0.2:-0.2}));
const acquisition={snapshotVersion:version,stockSnapshotAt:at,rosterSha256,publishedAt:at,startedAt:at-1000,
 listings:{day,expected:2,covered:2,missing:0,receivedAt:at-2000},sourceComparison:{outcome:'returned'}};
const quoteGovernance=marketQuoteGovernance({rows,roster,acquisition});

async function fixture(t,{mismatch=false,scenarioRows=rows,rosterBound=false}={}){
 assert.ok(source.includes(anchor));
 const governance=marketQuoteGovernance({rows:scenarioRows,roster,acquisition});
 const completePublication=rosterBound?{...acquisition,captureSession:{status:'continuous'},canTrade:false,canNotify:false,fullMarketCertified:false}:acquisition;
 const published=mismatch?{...completePublication,snapshotVersion:'e'.repeat(64),quoteGovernance:governance}:
  {...completePublication,quoteGovernance:governance};
 // Only this disposable HTTP process receives the explicitly synthetic verified
 // roster. The production reader, disk schema and source replay are unchanged.
 const board='沪市主板',rosterLiteral=`{day:${JSON.stringify(day)},codes:new Set(${JSON.stringify(codes)}),counts:{${JSON.stringify(board)}:${codes.length}},boards:new Map(${JSON.stringify(codes.map(code=>[code,board]))}),receivedAt:${at-2000},sha256:${JSON.stringify(rosterSha256)},identity:{verifiedMembership:true}}`;
 const bindRoster=rosterBound?`exchangeRoster.forDay=value=>value===${JSON.stringify(day)}?${rosterLiteral}:null;`:'';
 const serverSource=source.replace(anchor,anchor+`
  S.config.pushRole='replica'; // real read-only replica mode: no account adoption, notification or trading writes
  S.stocksAt=${at};S.stocksVersion=${JSON.stringify(version)};
  for(const [index,row] of ${JSON.stringify(scenarioRows)}.entries())Object.assign(S.stocks[index],row);
  S.marketAcquisition=${JSON.stringify(published)};
  ${bindRoster}
 `);
 const f=await createOpenFixture({serverSource,count:2,barEndAtLatestSession:true});
 t.after(()=>f.close());return f;
}

test('WB04 real isolated HTTP serves the same committed aggregate through state, diag and Muse',async t=>{
 const f=await fixture(t);
 assert.equal(quoteGovernance.status,'projected');assert.equal(quoteGovernance.complete,true);
 const first=await f.request('/api/state');assert.equal(first.status,200);
 assert.equal(first.body.marketClock.day,day);
 assert.equal(first.body.mood.mood,'未判定');assert.equal(first.body.mood.advice,'观望');
 assert.equal(first.body.mood.breadthQuality.decisionEligible,false);
 assert.equal(first.body.mood.breadthQuality.decisionMissingReason,'verified-current-roster-unavailable');
 assert.deepEqual(first.body.marketQuoteGovernance,quoteGovernance);
 assert.deepEqual(first.body.marketAcquisition.quoteGovernance,quoteGovernance);
 assert.deepEqual(first.body.marketQuoteGovernance.publishedAt,at);
 const again=await f.request('/api/state');
 assert.deepEqual(again.body.marketQuoteGovernance,first.body.marketQuoteGovernance,
  'a later read must not refresh the original publication clock');
 const diag=await f.request('/api/diag');assert.equal(diag.status,200);
 assert.deepEqual(diag.body.marketQuoteGovernance,first.body.marketQuoteGovernance);
 const denied=await f.request('/api/state','GET',null,f.viewerToken);
 assert.equal(denied.status,403);assert.equal(denied.body.marketQuoteGovernance,undefined);
 const second=await f.request('/api/state','GET',null,f.deviceToken);assert.equal(second.status,200);
 assert.deepEqual(second.body.marketQuoteGovernance,first.body.marketQuoteGovernance);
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

test('WB09 real HTTP retains the normal mood only for the exact roster-bound complete publication',async t=>{
 const boundRows=rows.map(row=>({...row,pct:1.5,quoteMode:'public-live-unverified',quoteFreshness:'recent-unverified'}));
 const f=await fixture(t,{scenarioRows:boundRows,rosterBound:true});
 const state=await f.request('/api/state');assert.equal(state.status,200);
 assert.equal(state.body.mood.mood,'偏暖',JSON.stringify({mood:state.body.mood,acquisition:state.body.marketAcquisition,clock:state.body.marketClock}));assert.equal(state.body.mood.advice,'观望');
 assert.equal(state.body.mood.breadthQuality.decisionEligible,true);
 assert.equal(state.body.mood.breadthQuality.coverage,1);assert.equal(state.body.mood.breadthQuality.universeSize,2);
 assert.equal(state.body.mood.breadthQuality.boardCoverage['沪市主板'].eligible,true);
 assert.equal(state.body.mood.breadthQuality.marketCapCoverage,null);
 assert.equal(state.body.mood.breadthQuality.fullMarketCertified,false);assert.match(state.body.mood.why,/样本涨2\/跌0\/平0/);
 const mobile=await f.request('/api/mobile-digest');assert.equal(mobile.status,200);
 assert.equal(mobile.body.mood.mood,'偏暖');assert.equal(mobile.body.mood.why,state.body.mood.why);
 const denied=await f.request('/api/state','GET',null,f.viewerToken);
 assert.equal(denied.status,403);assert.equal(denied.body.marketQuoteGovernance,undefined);
 const second=await f.request('/api/state','GET',null,f.deviceToken);assert.equal(second.status,200);
 assert.equal(second.body.mood.mood,'偏暖');assert.deepEqual(second.body.mood.breadthQuality,state.body.mood.breadthQuality);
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
