'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process'),path=require('node:path');
const root=path.resolve(__dirname,'..');
// Fresh child per case: the existing default collector identity is replaced
// only with a local fixture. No HTTP request, wall-clock wait or shared cache.
const child=String.raw`
const path=require('node:path');
for(const protocol of ['node:http','node:https'])for(const method of ['request','get'])require(protocol)[method]=()=>{throw Error('network-forbidden-in-isolated-clock-test');};
global.fetch=async()=>{throw Error('network-forbidden-in-isolated-clock-test');};
const input=JSON.parse(process.argv[1]),root=process.argv[2];
const start=Date.parse('2026-11-05T10:00:00+08:00');let clock=start;
const end=start+(input.captureOffset??30000),quoteAt=start+(input.quoteOffset??25000);
const snapshot={date:'2026-11-05',source:input.source||'eastmoney-clist-unverified-live',universeSize:2,
 startedAt:new Date(input.reversed?end+1:start).toISOString(),retrievedAt:new Date(end).toISOString(),
 stocks:[{code:'000001',pctChange:1,latestPrice:10,amount:1000000,vendorQuoteAt:quoteAt,...(input.conflict?{sourceConflict:true}:{})},
 {code:'600000',pctChange:-1,latestPrice:11,amount:500000,vendorQuoteAt:quoteAt}]};
const collector=path.join(root,'src/core/eastmoney-market-snapshot.js');
require.cache[collector]={id:collector,filename:collector,loaded:true,exports:{fetchEastmoneySnapshot:async()=>{clock=start+30000;return structuredClone(snapshot);}}};
Date.now=()=>clock;
const pipeline=require(path.join(root,'src/core/decision-research-pipeline.js'));
const candidates=[{code:'000001',name:'isolated research fixture',finalScore:99,...(input.isST?{isST:true}:{})}];
const args={now:start,candidates};
if(input.replay)args.fetchSnapshot=async()=>{clock=start+30000;return structuredClone(snapshot);};
pipeline.buildDecisionResearch(args).then(r=>console.log(JSON.stringify({start,decisionAt:r.market.snapshotTiming.decisionAt,
 marketStatus:r.market.snapshotTiming.status,review:r.ranked[0].opportunityReview,score:r.ranked[0].originalScore,
 canTrade:r.canTrade,rankingModified:r.productionRankingModified,gate:r.releaseGate.eligible}))).catch(e=>{console.error(e.stack);process.exitCode=1;});
`;
function run(input){const r=spawnSync(process.execPath,['-e',child,JSON.stringify(input),root],{cwd:root,encoding:'utf8',timeout:15000,env:process.env});assert.equal(r.status,0,r.stderr);const value=JSON.parse(r.stdout);assert.equal(value.canTrade,false);assert.equal(value.gate,false);assert.equal(value.rankingModified,false);assert.equal(value.score,99);assert.equal(value.review.canTrade,false);assert.equal(value.review.canNotify,false);return value;}
test('post-fetch current quote is reviewed at the existing authoritative decision time',()=>{
 const r=run({});assert.equal(r.decisionAt,r.start+30000);assert.equal(r.review.quoteStatus,'recent-source-unverified');assert.equal(r.review.quote.ageMs,5000);assert.equal(r.review.quote.quoteAt,r.start+25000);
});
test('a quote now40s old cannot inherit request-start10s freshness',()=>{
 const r=run({quoteOffset:-10000});assert.equal(r.review.quoteStatus,'stale-for-15s-gate');assert.equal(r.review.quote.ageMs,40000);
});
test('the original inclusive15s boundary is measured at decision completion',()=>{
 for(const [offset,status,age] of [[15000,'recent-source-unverified',15000],[14999,'stale-for-15s-gate',15001]]){const r=run({quoteOffset:offset});assert.equal(r.review.quoteStatus,status);assert.equal(r.review.quote.ageMs,age);}
});
test('future or reversed capture evidence remains unavailable',()=>{
 for(const input of [{captureOffset:40000},{reversed:true}]){const r=run(input);assert.equal(r.marketStatus,'blocked');assert.equal(r.review.quoteStatus,'unknown');assert.equal(r.review.quote,null);}
});
test('quotes later than the authoritative clock stay unknown',()=>{
 const r=run({quoteOffset:31000});assert.equal(r.review.quoteStatus,'unknown');assert.equal(r.review.quote,null);
});
test('freshness never overrides the original high-score ST risk veto',()=>{
 const r=run({isST:true});assert.equal(r.review.riskStatus,'blocked');assert.equal(r.review.executionStatus,'blocked-by-original-risk');assert.equal(r.review.originalScore,99);
});
test('an injected historical reader retains its original frozen decision clock',()=>{
 const r=run({replay:true,captureOffset:0,quoteOffset:-10000});assert.equal(r.decisionAt,r.start);assert.equal(r.review.quoteStatus,'recent-source-unverified');assert.equal(r.review.quote.ageMs,10000);
});
test('source conflicts or artificial provenance cannot be repaired by a newer decision clock',()=>{
 for(const input of [{conflict:true},{source:'synthetic-fixture'}]){const r=run(input);assert.equal(r.review.quoteStatus,'unknown');assert.equal(r.review.quote,null);}
});
test('an expired observation beyond the research window explains rejection only',()=>{
 const r=run({quoteOffset:-70000});
 assert.equal(r.review.quoteStatus,'stale-for-15s-gate');
 assert.equal(r.review.quote.ageMs,100000);
 assert.equal(r.review.canTrade,false);assert.equal(r.review.canNotify,false);
 for(const bad of [{reversed:true},{conflict:true}])assert.equal(run({quoteOffset:-70000,...bad}).review.quote,null);
});
