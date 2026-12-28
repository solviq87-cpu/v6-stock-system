'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {barsToIndicators,createHistoricalIndicatorContext,releaseHistoricalIndicatorContext,historicalIndicatorContextStats:stats}=require('../src/strategy/historical-indicators');
const bars=Array.from({length:95},(_,i)=>{
 const close=20+i/10+Math.sin(i)*.4;
 return {date:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),open:close,close,high:close+.8,low:close-.8,volume:1000+i*11};
});
function equalFresh(rows,context){const actual=barsToIndicators(rows,context);assert.deepEqual(actual,barsToIndicators(rows));return actual;}
test('execution-scoped formula DAG shares nodes, returns fresh values and ignores forged contexts',()=>{
 const context=createHistoricalIndicatorContext(),before=structuredClone(bars);
 const first=equalFresh(bars,context),cold=stats(context);
 assert.equal(cold.computed,13);assert.equal(cold.retainedNodes,13);
 first.macd.dif=999;first.kdj.k=999;
 equalFresh(structuredClone(bars),context);
 assert.equal(stats(context).computed,13);assert.equal(stats(context).hits,13);
 assert.deepEqual(bars,before);
 const fake={evaluate(){throw Error('untrusted evaluator');}};
 equalFresh(bars,fake);assert.equal(stats(fake),null);
 const isolated=createHistoricalIndicatorContext();equalFresh(bars,isolated);assert.equal(stats(isolated).hits,0);
 const snapshot=stats(context);snapshot.nodes.sma5=999;assert.equal(stats(context).nodes.sma5,1);
 releaseHistoricalIndicatorContext(context);assert.equal(stats(context),null);
 equalFresh(bars,context);assert.equal(stats(context),null,'released handles fall back to uncached math');
});
test('volume, high/low, close and metadata revisions invalidate only their formula dependencies',()=>{
 const context=createHistoricalIndicatorContext(),rows=structuredClone(bars);equalFresh(rows,context);
 rows[25].volume+=200;equalFresh(rows,context);
 assert.equal(stats(context).computed,15);
 assert.equal(stats(context).nodes['volume-sma5'],2);assert.equal(stats(context).nodes['volume-ratio-prior5'],2);
 assert.equal(stats(context).nodes.ema12,1);assert.equal(stats(context).nodes['kdj9-expanding'],1);
 rows[30].high+=.3;equalFresh(rows,context);assert.equal(stats(context).computed,16);
 assert.equal(stats(context).nodes['kdj9-expanding'],2);assert.equal(stats(context).nodes['macd-hist'],1);
 rows[40].close+=.1;equalFresh(rows,context);assert.equal(stats(context).computed,27);
 assert.equal(stats(context).nodes['volume-sma5'],2);
 const count=stats(context).computed;
 rows[45].open+=.1;rows[45].receivedAt=999;rows[45].source='new-source';equalFresh(rows,context);
 assert.equal(stats(context).computed,count,'non-formula fields are still validated, not cached as authority');
});
test('append, correction, backfill and prefix replay agree with full calculation and never mutate prior evidence',()=>{
 const context=createHistoricalIndicatorContext(),frozen=equalFresh(bars.slice(0,40),context),copy=structuredClone(frozen);
 for(const length of [41,60,95,27,1,80,40])equalFresh(bars.slice(0,length),context);
 const repaired=structuredClone(bars);repaired[1].close+=.2;equalFresh(repaired,context);
 const backfill=bars.filter((_,i)=>i!==17);equalFresh(backfill,context);equalFresh(bars,context);
 assert.deepEqual(frozen,copy);assert.deepEqual(equalFresh(bars.slice(0,40),context),copy);
});
test('cached valid math cannot bypass unfinished, invalid, missing, reordered or changed date guards',()=>{
 const context=createHistoricalIndicatorContext();equalFresh(bars,context);
 for(const patch of [{complete:false},{date:'2026-02-30'},{date:bars[0].date},{date:null},{high:1},{volume:-1},{close:NaN}]){
  const rows=structuredClone(bars);Object.assign(rows[25],patch);
  assert.equal(equalFresh(rows,context).valid,false,JSON.stringify(patch));equalFresh(bars,context);
 }
 assert.equal(equalFresh([],context).valid,false);assert.equal(equalFresh([...bars].reverse(),context).valid,false);
 const missing=structuredClone(bars);delete missing[25].volume;assert.equal(equalFresh(missing,context).valid,false);
});
test('context retains at most 2048 bars, releases oversized history and keeps legacy larger inputs valid',()=>{
 const context=createHistoricalIndicatorContext();equalFresh(bars,context);
 const large=Array.from({length:2049},(_,i)=>({...bars[i%bars.length],date:new Date(Date.UTC(2015,0,i+1)).toISOString().slice(0,10)}));
 assert.equal(equalFresh(large,context).valid,true);assert.equal(stats(context).retainedNodes,0);
 assert.equal(stats(context).retainedBars,0);assert.equal(stats(context).bypassed,1);
 equalFresh(bars,context);assert.equal(stats(context).retainedBars,95);
});
test('original feed, candidate, playbook and ladder paths share math but recheck freshness and hard risk',()=>{
 for(const withScore of [false,true]){
  const {validateFeed}=require('../src/strategy/feed-quality'),{evaluateCandidate}=require('../src/strategy/strategy-service');
  const {classifyLimitLadder}=require('../src/strategy/limit-ladder-engine');
  const now=Date.parse('2026-04-06T10:00:00+08:00'),context=createHistoricalIndicatorContext();
  const stock={code:'600001',bars:structuredClone(bars),feed:{source:'eastmoney',timestamp:now}};
  if(withScore)stock.sealQualityScore=0;
  const quality=validateFeed(stock,{now,maxAgeMs:15000,indicatorContext:context});assert.equal(quality.fresh,true);
  const result=evaluateCandidate({stock,indicatorContext:context});
  assert.deepEqual(result,evaluateCandidate({stock,indicatorContext:{}}));
  assert.deepEqual(classifyLimitLadder(stock,{asOf:now,indicatorContext:context}),classifyLimitLadder(stock,{asOf:now}));
  assert.equal(stats(context).computed,13);
  // 13 cached values per consumer. The full path still has three hits per
  // value. With no board scores, only the playbook and scanner use them.
  if(withScore)assert.equal(stats(context).hits,39);
  else assert.equal(stats(context).hits,26);
  assert.equal(validateFeed(stock,{now:now+15001,maxAgeMs:15000,indicatorContext:context}).fresh,false);
  stock.feed.source='simulated';assert.equal(validateFeed(stock,{now,requireReal:true,indicatorContext:context}).usable,false);
  stock.isST=true;assert.equal(evaluateCandidate({stock,indicatorContext:context}).pass,false);
  assert.equal(stats(context).computed,13,'quote and risk changes cannot inherit cached permission');
  releaseHistoricalIndicatorContext(context);
 }
});

test('expanding extrema and terminal means agree with independent windows at every prefix',()=>{
 const context=createHistoricalIndicatorContext();
 for(const price of [i=>10+i/11,i=>30-i/11,i=>10,i=>10+(i*31%17)/7]){
  const rows=[];let k=50,d=50;
  for(let i=0;i<96;i++){
   const close=price(i),volume=i<6?0:100+i;
   rows.push({close,open:close,high:close,low:close,volume});
   const window=rows.slice(-9).map(x=>x.close);
   const high=Math.max(...window),low=Math.min(...window);
   k=(2*k+(high===low?50:(close-low)/(high-low)*100))/3;d=(2*d+k)/3;
   const round=v=>+v.toFixed(4),result=barsToIndicators(rows,context);
   assert.deepEqual(result.kdj,{k:round(k),d:round(d),j:round(3*k-2*d)});
   for(const n of [5,10,20])assert.equal(result['ma'+n],rows.length<n?null:
    round(rows.slice(-n).reduce((s,x)=>s+x.close,0)/n));
   const prior=rows.slice(-6,-1).reduce((s,x)=>s+x.volume,0)/5;
   assert.equal(result.volumeRatio,i>=5&&prior?round(volume/prior):null);
  }
 }
 releaseHistoricalIndicatorContext(context);
});

test('platform breakout uses prior five volumes at the original 1.5 threshold',()=>{
 const {evaluatePlaybooks}=require('../src/strategy/research-playbook-engine');
 const check=(prior,today)=>{
  const rows=bars.slice(0,27).map(b=>({...b,volume:prior}));
  Object.assign(rows.at(-1),{close:30,high:31,volume:today});
  const rule=evaluatePlaybooks({symbol:'600001',bars:rows}).playbooks.find(p=>p.id==='platform_breakout');
  assert.equal(rule.autoTrade,false);
  return rule.status;
 };
 assert.equal(check(100,150),'candidate');
 assert.equal(check(100,149),'not_matched');
 assert.equal(check(0,150),'not_matched');
});
