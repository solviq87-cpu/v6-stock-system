'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {runNativeDaily}=require('../src/core/native-strategy-daily-runner');
const dates=Array.from({length:40},(_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10));
const history={source:'fixture',asOf:dates.at(-1),splitDay:32,stocks:[{code:'000001',bars:dates.map((date,i)=>({date,open:10+i*.1,high:11+i*.1,low:9+i*.1,close:10+i*.1,volume:10000}))}]};
test('native daily evaluates each date with prefix only, no fabricated Python or GPT results',()=>{
 const r=runNativeDaily(history,{splitDay:32});assert.equal(r.details.length,40);assert.equal(r.coverage.python.unknown,40);assert.equal(r.coverage.gpt.unknown,40);
 assert.equal(r.replay.systems.python.paperTrades,0);assert.equal(r.canTrade,false);
 assert.equal(r.replay.windows.outOfSample.systems.python.meanNetReturnPct,null);
});
test('native daily has reproducible provenance and no forward leakage from later bars',()=>{
 const r=runNativeDaily(history,{splitDay:32});const h=structuredClone(history);h.stocks[0].bars[39].close+=.5;
 const t=runNativeDaily(h,{splitDay:32});assert.deepEqual(r.details.slice(0,39),t.details.slice(0,39));
 assert.equal(r.replay.windows.inSample.systems.gpt.paperTrades,0);
});
test('rejects snapshot observed after signal date or for another stock',()=>{
 assert.throws(()=>runNativeDaily(history,{snapshots:{[`000001/${dates[20]}`]:{symbol:'000001',observedThrough:dates[21]}}}),/快照/);
 assert.throws(()=>runNativeDaily(history,{snapshots:{[`000001/${dates[20]}`]:{symbol:'000002',observedThrough:dates[20]}}}),/快照/);
});
test('missing GPT factor fields never become zero or fake research pass',()=>{
 const snapshots={[`000001/${dates[38]}`]:{symbol:'000001',observedThrough:dates[38],gptSnapshotObservedThrough:dates[38],gptSnapshot:{trendScore:99}}};
 const r=runNativeDaily(history,{snapshots});assert.equal(r.details[38].results.gpt.verdict,'unknown');
 assert.match(r.details[38].results.gpt.reason,/缺少完整/);
});

test('native runner rejects orphan, future and non-session evidence keys',()=>{
 const history={source:'fixture',asOf:'2025-02-09',stocks:[{code:'000001',bars:Array.from({length:40},(_,i)=>{const date=new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10);return {date,open:10,high:11,low:9,close:10,volume:1000};})}]};
 for(const key of ['000002/2025-01-01','000001/2025-04-01','000001/2025-01-01-extra']){
  assert.throws(()=>runNativeDaily(history,{snapshots:{[key]:{symbol:'000001',observedThrough:'2025-01-01'}}}),/快照包含未知股票/);
  assert.throws(()=>runNativeDaily(history,{pythonEvidence:{[key]:{}}}),/Python证据包含未知股票/);
 }
 assert.throws(()=>runNativeDaily(history,{snapshots:[]}),/快照必须是/);
});


test('default native clock is an explicit undated deterministic reconstruction, not a source receipt',()=>{
 const a=runNativeDaily(history),b=runNativeDaily(history);
 assert.deepEqual(a,b);
 assert.equal(a.replay.generatedAt,'1970-01-01T00:00:00Z');
 assert.equal(a.replay.generationTimeStatus,'unknown-deterministic-replay');
 assert.ok(Object.values(a.replay.windows).flatMap(x=>x.records).every(r=>r.receipt.status==='undated-receipt'));
 assert.equal(a.replay.canTrade,false);assert.equal(a.verifiedLive,false);
 assert.throws(()=>runNativeDaily(history,{generatedAt:'2024-12-31T00:00:00Z'}),/晚于证据包生成时间/);
 assert.throws(()=>runNativeDaily(history,{generatedAt:'not-a-date'}),/生成时间/);
 const explicit=runNativeDaily(history,{generatedAt:'2025-03-01T00:00:00Z'});
 assert.equal(explicit.replay.generationTimeStatus,undefined);
 assert.deepEqual(explicit.signals,a.signals);
});

test('a delayed close never enters earlier price-rule replay and does not suppress independent strategies',()=>{
 const old=runNativeDaily(history);
 const delayed=structuredClone(history),day=24,later=day+2;
 delayed.stocks[0].bars[day].knownAt=dates[later]+'T15:01:00+08:00';
 const changed=runNativeDaily(delayed);
 assert.deepEqual(changed.details.slice(0,day),old.details.slice(0,day));
 for(const key of ['fourteen','bazi']){
  assert.match(changed.details[day].results[key].reason,/收盘K线在决策时点不可用/);
  assert.deepEqual(changed.details[later].results[key],old.details[later].results[key]);
 }
 for (const key of ['gpt','python'])assert.deepEqual(changed.details[day].results[key],old.details[day].results[key]);
 // The intervening day can see only its own bar, never both sides of the gap.
 const afterGap=changed.details[day+1].results;
 assert.deepEqual(afterGap.bazi.insufficient,old.details[0].results.bazi.insufficient);
 assert.ok(afterGap.fourteen.known<=old.details[day+1].results.fourteen.known);
});
test('unfinished, wrong-security, pre-close and suspended daily bars cannot supply native price verdicts',()=>{
 for(const fields of [{isClosed:false},{code:'600000'},{knownAt:dates[10]+'T11:22:00+08:00'},{suspended:true},{volume:0},{knownAt:null}]){
  const h=structuredClone(history);Object.assign(h.stocks[0].bars[10],fields);
  if(fields.isClosed===false){
   assert.throws(()=>runNativeDaily(h),{message:'历史行情冲突、失效或未闭合证据: 000001/'+dates[10]});
   continue;
  }
  const r=runNativeDaily(h).details[10].results;
  for(const system of ['fourteen','bazi'])assert.equal(r[system].verdict,'unknown');
  assert.match(r.fourteen.reason,/收盘K线在决策时点不可用/);
 }
});

test('a malformed Python result is quarantined for its own security-day while the other verdicts survive',()=>{
 const date=dates[13],other=runNativeDaily(history).details[13].results;
 const malformed={symbol:'000001',date,observedThrough:date,evaluatorVersion:'invalid',rounds:[]};
 const r=runNativeDaily(history,{pythonEvidence:{['000001/'+date]:malformed}});
 const v=r.details[13].results;
 assert.equal(r.signals.length,dates.length*4);
 for(const system of ['fourteen','bazi','gpt'])assert.deepEqual(v[system],other[system]);
 assert.equal(v.python.verdict,'unknown');assert.deepEqual(v.python.rejectedDataInputs,['pythonEvidence']);
 assert.match(v.python.reason,/Python评估器版本无效/);
 assert.equal(r.canTrade,false);
});

test('date-only replay separates declared post-close evidence and unavailable observations',()=>{
 const input=structuredClone(history);
 const bars=input.stocks[0].bars;
 bars[0].firstKnownAt=dates[0]+'T15:01:00+08:00';
 bars[1].receivedAt=dates[2]+'T15:01:00+08:00';
 bars[2].knownAt=dates[2]+'T11:00:00+08:00';
 const out=runNativeDaily(input,{splitDay:32});
 assert.deepEqual(out.barTiming,{total:40,missingReceipt:37,visibleWithReceipt:1,unavailable:2});
 assert.match(out.limitations.join(' '),/37 根日线缺少收盘后可知时点/);
 assert.equal(out.canTrade,false);
});
