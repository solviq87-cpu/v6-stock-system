'use strict';
// Batch40 #12/#13: panel budget degrade + refresh cadence SSOT reconciliation.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {REFRESH_LAYERS,SOURCE_CADENCE_MS,PANEL_INTERVALS,PANEL_UNBUDGETED,countdownState}=require('../src/core/refresh-cadence');
const {createPanelRefreshPolicy,INTERVALS}=require('../src/core/panel-refresh-policy');
const {createMarketSourceCadence}=require('../src/core/market-source-cadence');
const server=fs.readFileSync(path.resolve(__dirname,'..','server.js'),'utf8');

test('MD36 a slow wire followed by a fast wire cannot compress two scheduled receipts',async()=>{
 const {scheduleFocus}=require('../src/core/refresh-cadence');
 const timers=[],starts=[],arrivals=[],delays=[850,35,792,12,240];
 let clock=0;
 scheduleFocus(note=>{
  starts.push(clock);
  clock+=delays.shift();
  arrivals.push(clock);
  // The observation can be published later than transport completion.
  clock+=40;
  if(note)note(40);
  clock+=25;
 },5000,{now:()=>clock,later:(fn,ms)=>timers.push({fn,ms})});
 while(delays.length){
  assert.equal(timers.length,1);
  const timer=timers.shift();
  clock+=timer.ms;
  await timer.fn();
 }
 assert.deepEqual(starts,[5000,10850,15885,21677,26689]);
 assert.deepEqual(arrivals,[5850,10885,16677,21689,26929]);
 for(let i=1;i<arrivals.length;i++)assert.ok(arrivals[i]-arrivals[i-1]>=5000&&arrivals[i]-arrivals[i-1]<=10000);
});

test('MD36 no evidence, invalid ages, late callbacks and a stalled producer cannot extend a subsequent round',async()=>{
 const {scheduleFocus}=require('../src/core/refresh-cadence');
 let clock=0,previous;
 const timers=[],starts=[];
 scheduleFocus(note=>{
  starts.push(clock);
  clock+=100;
  if(previous)previous(0);
  previous=note;
  if(starts.length===2)for(const invalid of [undefined,null,NaN,Infinity,-1,1.5,'0',101])note?.(invalid);
  if(starts.length===3){clock+=12000;note?.(0);}
 },5000,{now:()=>clock,later:(fn,ms)=>timers.push({fn,ms})});
 for(let i=0;i<4;i++){const timer=timers.shift();clock+=timer.ms;await timer.fn();}
 assert.deepEqual(starts,[5000,10000,15000,27101]);
 assert.equal(timers.length,1);
});

test('cadence layers keep 重点5s/板块流60s/全市场10分钟 without conflating the 10s board tick',()=>{
 assert.equal(REFRESH_LAYERS.focus.producerMs,5000);
 assert.equal(REFRESH_LAYERS.allMarket.producerMs,600000);
 assert.equal(REFRESH_LAYERS.sectorFlow.sourceCadenceMs,60000);
 // Board producer ticks at 10s for limit pools; 60s is only sector-flow recollection.
 assert.equal(REFRESH_LAYERS.sectorFlow.producerMs,10000);
 assert.equal(REFRESH_LAYERS.limitPool.sourceCadenceMs,10000);
 assert.deepEqual({...SOURCE_CADENCE_MS},{'industry-flow':60000,'concept-flow':60000,'cls-review-pool':60000,'limit-up-clock':10000,'limit-down-count':10000});
});

test('panel intervals are the SSOT budgets with the new ten-minute universe budget',()=>{
 assert.equal(INTERVALS,PANEL_INTERVALS);
 assert.deepEqual({...INTERVALS},{allStocks:600000,global:60000,sectorsZT:60000,auction:60000,pre:120000,
  review:300000,nextplan:300000,myrules:360000,news:120000,pool:300000,bigmoney:60000,abmove:60000,strategycards:15000});
 assert.deepEqual([...PANEL_UNBUDGETED],['paper','holdings']);
});

test('panel budget exceeded degrades to cache with retry time; unknown module cannot bypass',()=>{
 let at=Date.parse('2026-12-15T10:00:00+08:00');
 const policy=createPanelRefreshPolicy({now:()=>at});
 const first=policy.admit('allStocks');
 assert.deepEqual([first.allowed,first.degraded,first.intervalMs,first.nextAllowedAt],[true,false,600000,at+600000]);
 at+=1000;
 const over=policy.admit('allStocks');
 assert.deepEqual([over.allowed,over.degraded,over.reason,over.retryAfterMs,over.nextAllowedAt],
  [false,true,'budget-exceeded',599000,at+599000]);
 // Separate module keeps its own budget; explicit account actions stay unbudgeted.
 assert.equal(policy.admit('sectorsZT').allowed,true);
 assert.deepEqual([policy.admit('paper').allowed,policy.admit('paper').budgeted],[true,false]);
 const unknown=policy.admit('typo-module');
 assert.deepEqual([unknown.allowed,unknown.degraded,unknown.reason],[false,true,'unknown-panel-module']);
 at+=599000;assert.equal(policy.admit('allStocks').allowed,true);
});

test('server timers and source cadence calls consume the SSOT, no drift literals remain',()=>{
 assert.match(server,/require\('\.\/src\/core\/refresh-cadence'\)/);
 assert.match(server,/const TICK_MS = REFRESH_LAYERS\.focus\.producerMs/);
 assert.match(server,/const SECTORS_ZT_MS = REFRESH_LAYERS\.limitPool\.producerMs/);
 assert.match(server,/tracedInterval\('allstocks',baseRound,REFRESH_LAYERS\.allMarket\.producerMs,\(run,period\)=>\s*setTimeout\(\(\)=>\{\s*setInterval\(run,period\);\s*return run\(\);\s*\},require\('\.\/src\/core\/refresh-cadence'\)\.nextBaseDelay\(Date\.now\(\)\)\)/);
 assert.match(server,/tracedInterval\('global'[^\n]*REFRESH_LAYERS\.global\.producerMs\)/);
 for(const key of Object.keys(SOURCE_CADENCE_MS))
  assert.ok(server.includes(`SOURCE_CADENCE_MS['${key}']`),key+' wired from SSOT');
 assert.doesNotMatch(server,/readMarketSource\('(?:industry-flow|concept-flow|cls-review-pool)'[^)]*,\s*60000\s*,/);
 assert.doesNotMatch(server,/tracedInterval\('allstocks'[^\n]*90 \* 1000/);
 // Panel degrade path reports budget evidence, not a fake pull countdown.
 assert.match(server,/_cached\.push\(\{module:name,retryAfterMs:admission\.retryAfterMs,intervalMs:/);
});

test('countdown derives only from a real pull start; missing evidence stays unknown',()=>{
 const t0=Date.parse('2026-12-15T10:00:00+08:00');
 assert.deepEqual(countdownState('allMarket',{now:t0}),
  {layer:'allMarket',status:'unknown',producerMs:600000,lastStartedAt:null,lastFinishedAt:null,lastOk:null,ageMs:null,nextDueAt:null,remainingMs:null,overdue:false});
 const waiting=countdownState('focus',{lastStartedAt:t0,lastFinishedAt:t0+800,lastOk:true,now:t0+2000});
 assert.deepEqual([waiting.status,waiting.ageMs,waiting.remainingMs,waiting.nextDueAt,waiting.overdue],
  ['waiting',2000,3000,t0+5000,false]);
 const overdue=countdownState('sectorFlow',{lastStartedAt:t0,lastOk:false,now:t0+25000});
 assert.deepEqual([overdue.status,overdue.remainingMs,overdue.overdue,overdue.lastOk],['due',0,true,false]);
 assert.equal(countdownState('nope',{lastStartedAt:t0,now:t0}).status,'unknown-layer');
});

test('source cadence health next-eligible time tracks the real dispatch',async()=>{
 let now=100000,calls=0;
 const read=createMarketSourceCadence(()=>now);
 const first=await read('industry-flow','s1',SOURCE_CADENCE_MS['industry-flow'],()=>++calls);
 assert.equal(first.status,'fulfilled');
 const health=read.health('industry-flow');
 assert.deepEqual([health.dispatchedAt,health.minIntervalMs,health.nextEligibleAt],[100000,60000,160000]);
 now+=30000;
 const reused=await read('industry-flow','s1',SOURCE_CADENCE_MS['industry-flow'],()=>++calls);
 assert.equal(reused.reused,true);assert.equal(calls,1,'inside cadence the supplier is not re-collected');
 now+=30000;
 await read('industry-flow','s1',SOURCE_CADENCE_MS['industry-flow'],()=>++calls);
 assert.equal(calls,2);
});

test('nova snapshot poll consumes the focus cadence SSOT, no second literal clock',async()=>{
 // Browser cannot import the server CJS SSOT, so the exported frontend
 // constants are bound to it here: either side changing alone fails.
 const clientSource=fs.readFileSync(path.resolve(__dirname,'../public/nova/client.js'),'utf8');
 const appSource=fs.readFileSync(path.resolve(__dirname,'../public/nova/app.js'),'utf8');
 const client=await import('data:text/javascript;base64,'+Buffer.from(clientSource).toString('base64'));
 assert.equal(client.SNAPSHOT_POLL_MS,REFRESH_LAYERS.focus.producerMs);
 assert.equal(client.SNAPSHOT_POLL_CLOSED_MS,REFRESH_LAYERS.focus.producerMs*2);
 // 板块流60s/全市场10分钟 stay server clocks; nova must not re-derive them.
 assert.doesNotMatch(clientSource,/SNAPSHOT_POLL\w*\s*=\s*(?:60000|90000|600000)\b/);
 assert.match(appSource,/delay:\(\)=>state\?\.marketClock\?\.trading===false\?SNAPSHOT_POLL_CLOSED_MS:SNAPSHOT_POLL_MS/);
 assert.doesNotMatch(appSource,/delay:\(\)=>[^\n]*\b(?:5000|10000)\b/);
 assert.doesNotMatch(clientSource,/delay=\(\)=>5000|:5000;/);
});

test('one acquisition slot per ten minutes in continuous hours, no midday or weekend credit',()=>{
 const {baseCollectionSlot}=require('../src/core/refresh-cadence');
 const at=(t,d='2026-12-18')=>Date.parse(d+'T'+t+'+08:00');
 const slot=t=>baseCollectionSlot(at(t),true);
 for(const time of ['09:29:59','11:30:00','11:30:51','12:59:59','14:57:00','15:00:00'])assert.equal(slot(time),null);
 assert.equal(slot('09:30:00'),slot('09:39:59.999'));
 assert.equal(slot('09:40:00')-slot('09:30:00'),600000);
 assert.equal(slot('13:00:00'),at('13:00:00'));
 assert.equal(baseCollectionSlot(at('13:01:00'),false),null);
 assert.equal(baseCollectionSlot(at('13:01:00','2026-12-19'),true),null);
 assert.equal(REFRESH_LAYERS.focus.maxGapMs,10000);
 assert.equal(require('../src/core/quote-observation-view').QUOTE_NOTIFY_MAX_AGE_MS,15000);
});

test('base scan starts at the upcoming exchange bucket even after a late pre-open restart',()=>{
 const {nextBaseDelay}=require('../src/core/refresh-cadence');
 for(const [t,delay] of [['09:29:59.500',500],['12:59:59.000',1000],['13:00:00.000',600000],['13:02:00.000',480000]]){
  assert.equal(nextBaseDelay(Date.parse('2026-12-18T'+t+'+08:00')),delay);
 }
});

test('focus scheduler waits for settlement, skips backlog and preserves the minimum start gap',async()=>{
 const {scheduleFocus}=require('../src/core/refresh-cadence');
 const starts=[],timers=[];
 let now=0,finish;
 const fire=at=>{now=at;assert.equal(timers.length,1);return timers.shift().fn();};
 scheduleFocus(()=>{
  starts.push(now);
  if(starts.length===2)throw Error('probe');
  return new Promise(resolve=>{finish=resolve;});
 },REFRESH_LAYERS.focus.producerMs,{now:()=>now,later:(fn,ms)=>timers.push({fn,ms})});
 assert.equal(timers[0].ms,5000);
 await fire(4999);assert.equal(timers[0].ms,1);
 const first=fire(5000);
 assert.equal(timers.length,0);
 now=10260;finish();await first;
 assert.equal(timers[0].ms,1);
 await fire(10261);
 assert.equal(timers[0].ms,5000);
 const third=fire(15261);
 now=32100;finish();await third;
 assert.equal(timers.length,1);
 assert.equal(timers[0].ms,1);
 const fourth=fire(32101);
 now=33301;finish();await fourth;
 assert.equal(timers[0].ms,3800);
 assert.deepEqual(starts,[5000,10261,15261,32101]);
 assert.match(server,/tracedInterval\('market-tick'.+TICK_MS, require\('.\/src\/core\/refresh-cadence'\).scheduleFocus\)/);
});
