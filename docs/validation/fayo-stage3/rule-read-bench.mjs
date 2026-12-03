// Run with Node 22 from the repository, passing the checkout to measure.
// Fixed, synthetic records exercise only the existing native command projection.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {setImmediate as yieldBatch} from 'node:timers/promises';
import {monitorEventLoopDelay,performance} from 'node:perf_hooks';

const {evaluateSelectionCommand,parseSelectionCommand}=await import(pathToFileURL(resolve(process.argv[2]||'.','V6_BO/public/nova/command-selection.mjs')));
const day='2026-11-25',at=Date.parse(day+'T10:00:00+08:00');
const pool=Array.from({length:256},(_,i)=>({code:String(600000+i),name:'研究样本'+i,
  quoteSource:'tencent',tradeDate:day,quoteAt:at-500,receivedAt:at-100,
  score:65+i%36,price:7+i%13,turnover:i%8,pct:i%11-4,suspended:false}));
const query=parseSelectionCommand('组合【同口径】至少2项：精选评分前10且股价>9元且换手率>=2%且涨幅>3%且排除停牌');
assert.equal(query.ok,true);
const read=()=>evaluateSelectionCommand(query,{state:{pool,marketClock:{day}},day,now:at});
const ids=read().items.map(r=>r.code),hash=createHash('sha256').update(JSON.stringify(ids)).digest('hex');
for(let i=0;i<12;i++)read();
const lag=monitorEventLoopDelay({resolution:1});
lag.enable();
const before=process.cpuUsage(),start=performance.now(),samples=[];
for(let i=0;i<100;i++){
  const tick=performance.now(),result=read();
  samples.push(performance.now()-tick);
  assert.deepEqual(result.items.map(r=>r.code),ids);
  await yieldBatch();
}
lag.disable();
const elapsed=performance.now()-start,cpu=process.cpuUsage(before);
samples.sort((a,b)=>a-b);
console.log(JSON.stringify({node:process.version,sampleKind:'fixed-synthetic-only',
  rows:pool.length,observations:100,selected:ids.length,resultHash:hash,elapsedMs:elapsed,cpuMs:(cpu.user+cpu.system)/1000,
  peakRssKiB:process.resourceUsage().maxRSS,p50Ms:samples[49],p95Ms:samples[94],
  eventLoopP95Ms:lag.count?lag.percentile(95)/1e6:null,loopSampleCount:lag.count}));
