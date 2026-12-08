'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {replayStrategyEvidence}=require('../src/core/strategy-evidence-replay');
const dates=Array.from({length:40},(_,i)=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10));
const history={source:'fixture',asOf:dates.at(-1),splitDay:35,stocks:[{code:'000001',market:'main',bars:dates.map((date,i)=>({date,open:10+i*.1,high:11+i*.1,low:9+i*.1,close:10+i*.1,volume:10000}))}]};
const sig=(i,system='fourteen')=>({system,symbol:'000001',date:dates[i],observedThrough:dates[i],verdict:'pass',provenance:'native-test-fixture',evaluatorVersion:'v1'});
const bundle=signals=>({source:'test-fixture',generatedAt:'2026-11-05T00:00:00Z',signals});
test('separates in-sample and out-of-sample by both signal and label dates',()=>{const r=replayStrategyEvidence(history,bundle([sig(31),sig(33),sig(34),sig(35,'gpt')]));assert.equal(r.windows.inSample.systems.fourteen.paperTrades,1);assert.equal(r.windows.unassigned.systems.fourteen.paperTrades,2);assert.equal(r.windows.outOfSample.systems.gpt.paperTrades,1);assert.equal(r.canTrade,false);});
test('refuses lookahead and missing observation cutoff',()=>{assert.throws(()=>replayStrategyEvidence(history,bundle([{...sig(32),observedThrough:dates[33]}])),/未来数据/);assert.throws(()=>replayStrategyEvidence(history,bundle([{...sig(32),observedThrough:undefined}])),/观察截止/);});
test('does not invent results for strategies without evidence',()=>{const r=replayStrategyEvidence(history,bundle([sig(32)]));assert.equal(r.systems.python.status,'not-evaluated');assert.equal(r.windows.outOfSample.systems.python.winRatePct,null);});
test('rejects duplicate native evidence and invalid split',()=>{assert.throws(()=>replayStrategyEvidence(history,bundle([sig(32),sig(32)])),/重复/);assert.throws(()=>replayStrategyEvidence(history,bundle([]),{splitDay:39}),/分割/);});

test('sample-window stats expose drawdown and label small samples as insufficient',()=>{
 const history={source:'fixture',asOf:'2026-02-10',stocks:[{code:'000001',market:'main',bars:Array.from({length:40},(_,i)=>({date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),open:10+i*.01,high:10.5+i*.01,low:9.5+i*.01,close:10+i*.01,volume:10000}))}]};
 const dates=history.stocks[0].bars.map(x=>x.date);
 const signals=[{system:'fourteen',symbol:'000001',date:dates[5],verdict:'pass',provenance:'native-test',observedThrough:dates[5],evaluatorVersion:'test-v1'}];
 const result=replayStrategyEvidence(history,{source:'test',generatedAt:'2026-02-11T00:00:00Z',signals},{splitDay:20});
 const stat=result.windows.inSample.systems.fourteen;
 assert.equal(stat.status,'insufficient-sample');
 assert.equal(stat.paperTrades,1);
 assert.equal(typeof stat.maxDrawdownPct,'number');
 assert.equal(stat.metricsNote.includes('不作策略有效性结论'),true);
});

test('versioned replay reports only paired within-window opportunities and preserves late evidence exclusion',()=>{
 const systems=['fourteen','bazi','gpt','python'];
 const first=systems.map((system,i)=>({...sig(31,system),verdict:i?'fail':'pass'}));
 const second=systems.map((system,i)=>({...sig(35,system),verdict:i?'fail':'pass',knownAt:Date.parse(dates[36]+'T09:30:00+08:00')}));
 const r=replayStrategyEvidence(history,bundle([...first,...second]));
 assert.equal(r.windows.inSample.matchedAttribution.comparable,1);
 assert.deepEqual(r.windows.inSample.matchedAttribution.systems.fourteen.evaluatorVersions,['v1']);
 assert.equal(r.windows.outOfSample.matchedAttribution.comparable,0);
 assert.equal(r.windows.outOfSample.matchedAttribution.lateOrInvalidReceipt,1);
 assert.equal(r.windows.outOfSample.matchedAttribution.systems.fourteen.meanCashBaselinePolicyReturnPct,null);
});
test('replay bundle generation timestamp must be parseable but is not a historical signal receipt',()=>{
 assert.throws(()=>replayStrategyEvidence(history,{...bundle([sig(31)]),generatedAt:'not-a-date'}),/生成时间/);
 const r=replayStrategyEvidence(history,bundle([sig(31)]));
 assert.equal(r.windows.inSample.records[0].receipt.status,'undated-receipt');
});

test('replay bundle cannot claim an explicit source receipt after its own generation time',()=>{
 const recordedAt=Date.parse('2026-11-06T00:00:00Z');
 assert.throws(()=>replayStrategyEvidence(history,bundle([{...sig(31),recordedAt}])),/晚于证据包生成时间/);
});
test('finite extreme returns keep finite aggregate values and stable log-wealth drawdown',()=>{
 const {summarizeReplayReturns}=require('../src/core/strategy-evidence-replay');
 const returns=[1e308,1e308,-50],daily=returns.map(returnPct=>({returnPct}));
 const r=summarizeReplayReturns(returns,daily);
 assert.ok(Number.isFinite(r.meanNetReturnPct));assert.ok(Number.isFinite(r.profitFactor));
 assert.ok(Math.abs(r.profitFactor/4e306-1)<1e-12);assert.ok(Math.abs(r.maxDrawdownPct-50)<1e-8);
 assert.equal(summarizeReplayReturns([10],[{returnPct:-100}]).maxDrawdownPct,null);
});


test('legacy native reconstruction is isolated from imported timestamped evidence',()=>{
 const {replayNativeStrategyEvidence}=require('../src/core/strategy-evidence-replay');
 const b={source:'native-date-bounded-replay',generatedAt:'1970-01-01T00:00:00Z',signals:[sig(31)]};
 assert.throws(()=>replayStrategyEvidence(history,b),/生成时间/);
 const r=replayNativeStrategyEvidence(history,b);
 assert.equal(r.generationTimeStatus,'unknown-deterministic-replay');
 assert.equal(r.windows.inSample.records[0].receipt.status,'undated-receipt');
 assert.equal(r.canTrade,false);assert.equal(r.verifiedLive,false);
 for(const field of ['signalAt','knownAt','recordedAt']){
  assert.throws(()=>replayNativeStrategyEvidence(history,{...b,signals:[{...sig(31),[field]:null}]}),/原始时间回执/);
 }
 assert.throws(()=>replayNativeStrategyEvidence(history,{...b,source:'external'}),/生成时间/);
 assert.throws(()=>replayNativeStrategyEvidence(history,{...b,generatedAt:'2025-01-01T00:00:00Z'}),/晚于证据包生成时间/);
 assert.throws(()=>replayNativeStrategyEvidence(history,{...b,signals:[{...sig(31),observedThrough:dates[32]}]}),/未来数据/);
 assert.equal(replayNativeStrategyEvidence(history,bundle([sig(31)])).generationTimeStatus,undefined);
});

test('original replay preserves explicit availability and rejects source clocks later than the bundle',()=>{
 const s={...sig(31),availableAt:Date.parse(dates[32]+'T09:30:00+08:00')};
 const r=replayStrategyEvidence(history,bundle([s]));
 assert.equal(r.windows.inSample.records[0].outcome.status,'blocked');
 assert.equal(r.windows.inSample.matchedAttribution.systems.fourteen.funnel.selectedUnobservable,1);
 assert.throws(()=>replayStrategyEvidence(history,bundle([{...s,revisedAt:'2026-11-06T00:00:00Z'}])),/生成时间/);
 // L27: use the actual replay producer, not a manually manufactured entryPrice.
 const {buildPaperIntentPlan}=require('../src/core/strategy-paper-intent-plan');
 const {simulatePaperIntents}=require('../src/core/paper-intent-simulator');
 const limits={capital:10000,maxPositionPct:20};
 const replay=replayStrategyEvidence(history,bundle([sig(31)]));
 const record=replay.windows.inSample.records[0],bar=history.stocks[0].bars[32];
 const plan=buildPaperIntentPlan(replay,limits);
 assert.equal(plan.intentCount,1);assert.equal(plan.intents[0].referencePrice,bar.open);
 assert.equal(plan.intents[0].referencePriceBasis,'historical-entry-session-open');
 assert.equal(plan.canTrade,false);assert.equal(plan.executed,false);
 const account={cash:10000,positions:{},ledger:[]},before=JSON.stringify(account);
 const snapshot={datasetFingerprint:plan.datasetFingerprint,asOf:bar.date,symbols:[{symbol:record.symbol,price:bar.open,open:bar.open,volume:bar.volume,complete:true,tradable:true,stale:false}]};
 const applied=simulatePaperIntents(plan,snapshot,account);
 assert.equal(applied.fills.length,1);assert.equal(applied.accountMutated,false);assert.equal(applied.brokerConnected,false);assert.equal(JSON.stringify(account),before);
 assert.equal(simulatePaperIntents(plan,{...snapshot,symbols:[{...snapshot.symbols[0],suspended:true}]},account).fills.length,0);
 assert.equal(buildPaperIntentPlan(r,limits).intentCount,0);
 for(const patch of [{signalDate:bar.date},{signalDate:'2026-02-30'},{receipt:{status:'invalid-or-late'}},{outcome:{...record.outcome,status:'blocked'}}]){
  assert.equal(buildPaperIntentPlan({...replay,windows:{inSample:{records:[{...record,...patch}]}}},limits).intentCount,0);
 }
});
