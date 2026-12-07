'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {buildStage4IndicatorEvidence:build}=require('../src/core/research-stage4-indicator-evidence');
const {kalmanLocalTrend}=require('../src/core/research-kalman-trend');
const {fetchPublicStockHistory}=require('../src/core/public-stock-history');
const E=require('../src/core/intelligence-evolution');
const S=require('../src/core/research-workspace-store');
const asOf=Date.parse('2026-12-04T16:00:00+08:00'),dates=['2026-12-01','2026-12-02','2026-12-03'];
const series=prices=>({symbol:'600001',source:'tencent',priceBasis:'unadjusted',sampleSet:'test',bars:prices.map((close,i)=>
 ({date:dates[i],open:close,high:close,low:close,close,knownAt:asOf,complete:true}))});
const item=(report,id)=>report.series[0].items.find(x=>x.taskId===id);

test('a failed original filter cannot publish its last successful prefix as the current indicator',()=>{
 for(const prices of [[1,1.7e308,1],[1e308,1,1e308]]){
  const source=series(prices),bars=source.bars.map(b=>({...b,day:b.date})),before=JSON.stringify(source);
  const raw=kalmanLocalTrend(bars),prefix=kalmanLocalTrend(bars.slice(0,2));
  assert.equal(raw.status,'unknown');assert.equal(raw.reason,'numerical-instability');assert.equal(raw.failedAt,dates[2]);
  assert.equal(raw.points.length,2);assert.deepEqual(raw.points,prefix.points,'the original causal prefix remains available as history');
  const report=build({asOf,ohlcSeries:[source]}),failed=item(report,'A03');
  assert.equal(report.series[0].observedThrough,dates[2]);
  assert.equal(failed.status,'unknown','the helper failed after its last ok point');
  assert.equal(failed.reason,raw.reason);assert.equal(failed.failedAt,raw.failedAt);assert.equal(failed.metrics,null);
  assert.ok(failed.researchOnly);assert.equal(failed.canTrade,false);assert.equal(failed.canNotify,false);assert.equal(failed.canTrain,false);
  assert.equal(JSON.stringify(source),before);
 }
});

test('valid last points, legal warmup and undefined constant regressions retain their original meanings',()=>{
 const source=series([100,101,102]),report=build({asOf,ohlcSeries:[source]});
 const raw=kalmanLocalTrend(source.bars.map(b=>({...b,day:b.date}))),last=raw.points.at(-1),actual=item(report,'A03');
 assert.equal(actual.status,'ok');assert.equal(actual.reason,null);assert.equal(actual.failedAt,undefined);
 assert.deepEqual(actual.metrics,{level:last.level,slope:last.slope,ema:last.ema,observed:last.observed});
 assert.equal(item(report,'A01').status,'unknown');assert.equal(item(report,'A01').reason,'insufficient-history');
 assert.deepEqual(item(report,'A01').metrics,{},'empty insufficient-history output retains the original shape');
 assert.equal(item(report,'A05').status,'warmup');assert.ok(Number.isFinite(item(report,'A05').metrics.value));
 const constant={...source,bars:Array.from({length:30},(_,i)=>({date:new Date(Date.UTC(2026,9,1+i)).toISOString().slice(0,10),
  open:100,high:100,low:100,close:100,knownAt:asOf,complete:true}))};
 const constantReport=build({asOf,ohlcSeries:[constant]});
 assert.equal(item(constantReport,'A01').status,'unknown');assert.equal(item(constantReport,'A01').reason,'constant-low-series');
 assert.equal(item(constantReport,'A01').metrics.slope,null);assert.equal(item(constantReport,'A03').status,'ok');
 const missing=structuredClone(source);missing.bars[2].close=null;
 assert.ok(build({asOf,ohlcSeries:[missing]}).series[0].items.every(x=>x.status==='unknown'&&x.metrics===null));
});

test('the original response normalizer and private diagnostic journal preserve a reachable finite-input failure',async t=>{
 t.mock.timers.enable({apis:['Date'],now:asOf});
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-indicator-failure-'));
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const root=path.join(tmp,'archive'),workspaceRoot=path.join(tmp,'workspace'),code='600001';
 // Actual response bytes exercise the original decimal parser. This is an
 // isolated numeric boundary fixture, never a claim about a market price.
 const prices=['1','17'+'0'.repeat(307),'1'];
 const raw=Buffer.from(JSON.stringify({code:0,data:{sh600001:{day:dates.map((date,i)=>
  [date,prices[i],prices[i],prices[i],prices[i],'10']),qt:{sh600001:['1','隔离数值边界','600001']}}}}));
 let requests=0;
 const history=await fetchPublicStockHistory({symbol:code,provider:'tencent',historyDays:3},
  {now:()=>asOf,requestJson:async()=>{requests++;return {raw};}});
 assert.equal(requests,1);assert.equal(history.status,'observed-unverified');assert.equal(history.priceBasis,'unadjusted');
 assert.deepEqual(history.errors,[]);assert.equal(history.stock.bars.length,3);assert.equal(history.stock.bars[1].close,1.7e308);
 const original=S.appendEvent(workspaceRoot,'analysis',{symbol:code,name:'隔离数值边界',provider:history.provider,
  priceBasis:history.priceBasis,asOf,observationHash:history.rawHash,bars:history.stock.bars,sampleSet:'test',systems:[]},
  {requestId:'indicator_failure_normalized_input',now:asOf});
 const events=S.readEvents(workspaceRoot,{asOf}),admitted=E.evidenceBars({bars:[]},events,asOf);
 assert.equal(admitted.length,3);assert.equal(admitted[1].close,1.7e308);assert.ok(admitted.every(x=>x.sampleSet==='test'));
 const {shortlineJob}=await import('../src/research/shortline/store.mjs');
 const archive=await shortlineJob({root,book:'main',replica:false});assert.equal(archive.ok,true);
 const saved=await E.runStoredEvolutionDiagnostics({root,workspaceRoot,query:{code,asOf},now:asOf,
  input:{symbol:code,asOf,requestId:'indicator_failure_original_diagnostics'}},{beforeCommit:()=>true});
 assert.equal(saved.ok,true);
 const all=S.readEvents(workspaceRoot,{asOf}),receipt=all.find(e=>e.hash===saved.recordId);
 assert.equal(receipt.kind,'diagnostic');assert.equal(receipt.data.protocol,'evolution-diagnostics-v1');
 assert.deepEqual(all.find(e=>e.hash===original.hash),events[0],'the original finite input is not rewritten');
 const diagnostic=item(saved.result.stage4Indicators,'A03');
 assert.equal(diagnostic.status,'unknown','the actual persisted diagnostic must not certify the old prefix');
 assert.equal(diagnostic.metrics,null);assert.equal(diagnostic.failedAt,dates[2]);
 assert.deepEqual(item(receipt.data.result.stage4Indicators,'A03'),diagnostic);
 const read=await E.buildEvolutionReport({archive:archive.state,events:all,code,asOf});
 assert.equal(read.sources.diagnosticRecord,saved.recordId);
 assert.deepEqual(item(read.statistics.diagnostics.stage4Indicators,'A03'),diagnostic);
 assert.equal(read.canTrade,false);assert.equal(read.canNotify,false);
});
