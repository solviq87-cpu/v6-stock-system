'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {strategyHealth}=require('../src/core/strategy-health-monitor');
const systems=['fourteen','bazi','gpt','python'];
const dates=Array.from({length:80},(_,i)=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10));
function fixture({deteriorates=false}={}){
 const version='native/v1',hash='a'.repeat(64),evidence='b'.repeat(64);
 const rows=dates.slice(0,-2).flatMap((signalDate,i)=>['000001','000002'].map(symbol=>({system:'fourteen',signalDate,symbol,verdict:'pass',evaluatorVersion:version,outcome:{status:'paper-estimate',entryDate:dates[i+1],exitDate:dates[i+2],netReturnPct:deteriorates&&i>=58?-2:2}})));
 const perSystem=f=>Object.fromEntries(systems.map(k=>[k,f(k)]));
 const returns=rows.map(r=>r.outcome.netReturnPct);
 const mean=+(returns.reduce((a,b)=>a+b,0)/returns.length).toFixed(4),win=+(100*returns.filter(v=>v>0).length/returns.length).toFixed(4);
 const native={coverage:perSystem(k=>({evaluated:k==='fourteen'?rows.length:0,unknown:0})),replay:{splitDay:0,splitDate:dates[0],datasetFingerprint:hash,evidenceBundleFingerprint:evidence,windows:{outOfSample:{records:rows,systems:perSystem(k=>({paperTrades:k==='fourteen'?rows.length:0,meanNetReturnPct:k==='fourteen'?mean:null,winRatePct:k==='fourteen'?win:null}))}}}};
 const portfolios={systems:perSystem(k=>({metrics:{closedTrades:k==='fourteen'?40:0,returnPct:2,maxDrawdownPct:1,halted:false},versionAttribution:k==='fourteen'?{status:'single-version',unattributedFills:0,versions:[{evaluatorVersion:version,closedTrades:40}]}:{status:'not-evaluated',unattributedFills:0,versions:[]}}))};
 const options={sessionDates:dates,universeCount:2,marketQuality:{reviewReady:true,dataFingerprint:hash}};
 return {native,portfolios,options};
}
const run=f=>strategyHealth(f.native,f.portfolios,f.options);
test('missing risk and mismatched dataset evidence cannot be shown as normal strategy health',()=>{
 for(const mutate of [f=>delete f.portfolios.systems.fourteen.metrics.maxDrawdownPct,f=>f.portfolios.systems.fourteen.metrics.halted=null,f=>f.native.replay.windows.outOfSample.systems.fourteen.meanNetReturnPct=NaN,f=>f.options.marketQuality.dataFingerprint='c'.repeat(64),f=>f.options.marketQuality.reviewReady=false,f=>delete f.native.replay.splitDay]){
  const f=fixture();mutate(f);const r=run(f).systems.fourteen;
  assert.equal(r.status,'research-warning');assert.equal(r.review.status,'insufficient-evidence');assert.equal(r.liveEligible,false);
 }
});
test('a different portfolio version or inconsistent attribution cannot recommend a strategy change',()=>{
 for(const mutate of [f=>f.portfolios.systems.fourteen.versionAttribution.versions[0].evaluatorVersion='native/v2',f=>f.portfolios.systems.fourteen.versionAttribution.versions[0].closedTrades=39,f=>f.portfolios.systems.fourteen.versionAttribution.status='mixed-version',f=>delete f.portfolios.systems.fourteen.versionAttribution]){
  const f=fixture({deteriorates:true});mutate(f);const r=run(f).systems.fourteen;
  assert.equal(r.review.status,'insufficient-evidence');assert.equal(r.review.automaticRetirement,false);
 }
});
test('comparable deterioration and drawdown produce distinct manual reviews and preserve historical inputs',()=>{
 const f=fixture({deteriorates:true}),before=JSON.stringify(f),r=run(f).systems.fourteen;
 assert.equal(r.review.status,'manual-weakness-review');assert.equal(r.review.changePp,-4);assert.equal(r.review.verifiedIneffective,false);
 assert.equal(r.review.preserveHistory,true);assert.equal(r.review.canApprove,false);assert.equal(r.review.changesProduction,false);assert.equal(JSON.stringify(f),before);
 assert.match(r.review.fingerprint,/^[a-f0-9]{64}$/);assert.equal(run(f).systems.fourteen.review.fingerprint,r.review.fingerprint);
 f.portfolios.systems.fourteen.metrics.maxDrawdownPct=16;assert.equal(run(f).systems.fourteen.review.status,'manual-risk-review');
 assert.notEqual(run(f).systems.fourteen.review.fingerprint,r.review.fingerprint);
});
test('all four strategies retain a separate review and none gains automatic running qualification',()=>{
 const f=fixture(),r=run(f);assert.equal(r.systems.fourteen.review.status,'continue-research');
 assert.deepEqual(Object.keys(r.systems),systems);
 for(const k of systems){const row=r.systems[k];assert.equal(row.liveEligible,false);assert.equal(row.review.automaticRetirement,false);assert.equal(row.review.canTrade,false);if(k!=='fourteen')assert.equal(row.review.status,'insufficient-evidence');}
 assert.equal(r.summary.productionReady,0);
});

test('holdout review rejects conflicting aggregate counts and returns',()=>{
 for(const mutate of [f=>f.native.replay.windows.outOfSample.systems.fourteen.paperTrades++,f=>f.native.replay.windows.outOfSample.systems.fourteen.meanNetReturnPct=1,f=>f.native.replay.windows.outOfSample.systems.fourteen.winRatePct=1,f=>f.native.coverage.fourteen.evaluated=1]){
  const f=fixture();mutate(f);const r=run(f).systems.fourteen;
  assert.equal(r.review.status,'insufficient-evidence');assert.equal(r.review.automaticRetirement,false);
 }
});
test('duplicates and invalid dates outside the rolling windows cannot certify holdout review',()=>{
 for(const mutate of [f=>f.native.replay.windows.outOfSample.records.push({...f.native.replay.windows.outOfSample.records[0]}),f=>f.native.replay.windows.outOfSample.records[0].signalDate='2026-02-30',f=>f.native.replay.windows.outOfSample.records[0].outcome.exitDate=dates[3],f=>f.native.replay.windows.outOfSample.records[0].outcome.netReturnPct=-101,f=>f.native.replay.splitDay=1]){
  const f=fixture();mutate(f);const r=run(f).systems.fourteen;
  assert.equal(r.review.status,'insufficient-evidence');assert.equal(r.review.canApprove,false);
 }
});
test('finite values whose aggregate overflows cannot form a healthy review',()=>{
 const f=fixture();for(const r of f.native.replay.windows.outOfSample.records)r.outcome.netReturnPct=Number.MAX_VALUE;
 f.native.replay.windows.outOfSample.systems.fourteen.meanNetReturnPct=Number.MAX_VALUE;
 const r=run(f).systems.fourteen;assert.equal(r.review.status,'insufficient-evidence');
 assert.equal(r.rollingDiagnosis.status,'unknown');assert.equal(r.rollingDiagnosis.changePp,null);
});
test('review receipt binds the independently observed account and actual holdout rows',()=>{
 const f=fixture(),r=run(f).systems.fourteen.review;
 assert.equal(r.status,'continue-research');assert.equal(r.holdoutIntegrity.status,'consistent');
 f.portfolios.systems.fourteen.metrics.returnPct=3;const b=run(f).systems.fourteen.review;assert.notEqual(b.fingerprint,r.fingerprint);
 const rows=f.native.replay.windows.outOfSample.records;[rows[0].symbol,rows[1].symbol]=[rows[1].symbol,rows[0].symbol];
 const c=run(f).systems.fourteen.review;assert.equal(c.status,'continue-research');assert.notEqual(c.fingerprint,b.fingerprint);
});
