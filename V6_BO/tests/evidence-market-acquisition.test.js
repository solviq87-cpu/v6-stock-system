'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createMarketRecovery} = require('../src/research/market-recovery');
const {createShortlineV6Reader} = require('../src/research/shortline-v6-data');

const day = '2026-11-20';
const receivedAt = Date.parse(day + 'T16:30:00+08:00');
const row = (value, time) => ({date:day, source:'fixture', upLimit:value, knownAt:time});
function storage(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'market-acquisition-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  return path.join(dir, 'projection.json');
}

test('source rejection, empty response and recovered zero carry distinct bounded diagnoses', async t => {
  const file = storage(t);
  let clock = receivedAt, calls = 0, events = 0;
  const options = {file,getDay:() => day,clock:() => clock,
    collect:async () => {
      calls++;
      if (calls === 1) throw Object.assign(Error('private upstream text'), {status:429});
      if (calls === 2) return {rows:[]};
      return {rows:[row(0,clock)]};
    },save:async () => true,onCollected:() => events++};
  let run = createMarketRecovery(options);
  await Promise.all(Array.from({length:20}, () => run.tick()));
  assert.equal(calls,1);
  assert.equal(run.display().lastAttemptIssue,'rate-limited');
  const retryAt = run.display().nextRetryAt;
  assert.doesNotMatch(fs.readFileSync(file,'utf8'),/private upstream text/);
  run = createMarketRecovery(options);
  await run.tick();
  assert.equal(calls,1);
  clock = retryAt;
  await run.tick();
  assert.equal(calls,2);
  assert.equal(run.display().lastAttemptIssue,'no-current-measurements');
  assert.equal(run.display().lastSuccessAt,null);
  run = createMarketRecovery(options);
  await run.tick();
  assert.equal(calls,2);
  clock = run.display().nextRetryAt;
  await run.tick();
  assert.equal(calls,3);
  assert.equal(run.display().metrics.upLimit.value,0);
  assert.equal(run.display().lastAttemptIssue,null);
  assert.equal(events,1);
});

test('archive rejection retains prior measurements and identifies the failed stage',async () => {
  let clock = receivedAt, allowed = true;
  const run = createMarketRecovery({getDay:() => day,clock:() => clock,
    collect:async () => ({rows:[row(allowed?1:2,clock)]}),save:async () => allowed});
  await run.tick();
  clock=run.display().nextRetryAt;
  allowed=false;
  await run.tick();
  assert.equal(run.display().lastAttemptIssue,'archive-failed');
  assert.equal(run.display().lastSuccessAt,receivedAt);
  assert.equal(run.display().metrics.upLimit.value,1);
});

test('completed day rechecks after expiry and a revision reaches the original market projection',async () => {
  let clock=receivedAt,calls=0,events=0;
  const run=createMarketRecovery({getDay:() => day,clock:() => clock,save:async () => true,onCollected:() => events++,
    collect:async () => {
      calls++;
      const rows=['2026-11-18','2026-11-19',day].map(date => ({date,knownAt:clock,source:'test',
        upLimit:8+calls,downLimit:2,breakRate:20,height:2,leader:1,diffusion:5,premium:1,adv:20,dec:10,amount:123,trend:'多头',sh:'多头',cy:'多头'}));
      rows.at(-1).structurePools=[{date:day,source:'test',scope:'test',knownAt:clock,complete:true,totalCount:0,sealed:[]}];
      return {rows,indexSeries:['1.000001','0.399001','0.399006'].map(code=>({day,code,knownAt:clock})),
        coverage:[{kind:'market-distribution',scope:'test',day,knownAt:clock}],thsBrief:{day,source:'同花顺每日复盘',knownAt:clock}};
    }});
  await run.tick();
  assert.equal(run.display().phase,'ready');
  clock=run.display().nextRetryAt-1;
  await run.tick();
  assert.equal(calls,1);
  clock++;
  await Promise.all([run.tick(),run.tick()]);
  assert.equal(calls,2);
  assert.equal(events,2);
  assert.equal(run.display().metrics.upLimit.value,10);
});

test('same day rejected and empty concurrent adapter responses are distinguishable',async () => {
  const reader=createShortlineV6Reader({getState:() => ({}), clock:() => receivedAt,getLatestClosedDay:() => day,
    previousTradeDay:() => '2026-11-19',fetchPreviousPool:async () => null,
    marketBackfill:async () => {throw Object.assign(Error('secret URL'),{statusCode:403});},
    breadthFallback:async () => ({market:{}})});
  const run=createMarketRecovery({getDay:() => day,clock:() => receivedAt,collect:reader.readMarket,save:async () => true});
  await run.tick();
  assert.deepEqual(run.display().sources.map(s => s.reason),['access-denied','empty-response']);
  assert.doesNotMatch(JSON.stringify(run.display()),/secret URL/);
});

test('invalid field clock stays out of the original archive and strategy input; empty retry preserves dated input',async () => {
  let clock=receivedAt,attempts=0,archived;
  const run=createMarketRecovery({getDay:() => day,clock:() => clock,save:async rows => {archived=rows;return true;},
    collect:async () => ++attempts===1?{rows:[
      row(100,Date.parse(day+'T09:35:00+08:00')),
      {...row(0,clock),downLimit:7,fieldSources:{downLimit:{source:'future',knownAt:clock+1}}}
    ]}:{rows:[]}});
  const first=await run.tick();
  assert.deepEqual(archived,first);
  assert.equal(first.length,1);
  assert.equal(first[0].upLimit,0);
  assert.equal(first[0].downLimit,undefined);
  assert.equal(run.display().metrics.downLimit,undefined);
  clock=run.display().nextRetryAt;
  assert.deepEqual(await run.tick(),first);
  assert.equal(run.display().lastSuccessAt,receivedAt);
  assert.equal(run.display().lastAttemptIssue,'no-current-measurements');
});

test('one synchronously failed adapter cannot prevent another from providing evidence',async () => {
  const reader=createShortlineV6Reader({getState:() => ({}),clock:() => receivedAt,getLatestClosedDay:() => day,
    previousTradeDay:() => '2026-11-19',fetchPreviousPool:async () => null,
    marketBackfill:() => {throw Object.assign(Error('temporary'),{code:'ECONNRESET'});},
    breadthFallback:() => ({market:{adv:0,dec:2},knownAt:receivedAt})});
  const run=createMarketRecovery({getDay:() => day,clock:() => receivedAt,collect:reader.readMarket,save:async () => true});
  await run.tick();
  assert.equal(run.display().metrics.adv.value,0);
  assert.equal(run.display().sources.find(s=>s.name==='涨跌停与历史反馈').reason,'network-unavailable');
});

test('background detail requests stay bounded and resume past repeatedly failing symbols',async () => {
  let clock=receivedAt,calls=[];
  const members=Array.from({length:31},(_,i)=>({code:String(600000+i),level:1}));
  const run=createMarketRecovery({getDay:()=>day,clock:()=>clock,save:async()=>true,
    collect:async()=>({rows:[{...row(31,clock),structurePools:[{date:day,source:'test',scope:'test',knownAt:clock,
      complete:true,totalCount:members.length,sealed:members}]}]}),
    readFlags:async code=>{calls.push(code);return null;}});
  for(let i=0;i<3;i++){
    const previous=calls.length;
    await run.tick();
    await new Promise(resolve=>setImmediate(resolve));
    assert.ok(calls.length-previous<=12);
    await run.tick();
    assert.ok(calls.length-previous<=12);
    clock+=30000;
  }
  assert.equal(new Set(calls).size,31);
  assert.ok(run.display().missingFields.includes('adv'));
  assert.ok(!run.display().missingFields.includes('upLimit'));
});

test('underlying adapter outage is exposed even with an earlier usable historical response',async ()=>{
  const {createMarketBackfill}=require('../src/research/shortline-market-backfill');
  let clock=receivedAt,fail=false,thsCalls=0;
  const backfill=createMarketBackfill({clock:()=>clock,providers:{
    ths:async date=>{
      thsCalls++;
      if(fail)throw Object.assign(Error('upstream detail'),{response:{status:403}});
      return {sealed:{tradeDate:date,source:'同花顺涨停聚焦',scope:'同花顺沪深主板、创业板和科创板池',
        complete:true,totalCount:1,records:[{symbol:'600001',consecutiveLimits:1,tags:['样本']}]}};
    },agu:async()=>null,east:async()=>null,ladder:async()=>null}});
  const reader=createShortlineV6Reader({getState:()=>({}),clock:()=>clock,getLatestClosedDay:()=>day,
    previousTradeDay:()=>null,marketBackfill:backfill});
  const run=createMarketRecovery({getDay:()=>day,clock:()=>clock,collect:reader.readMarket,save:async()=>true});
  await run.tick();
  assert.equal(run.display().metrics.upLimit.knownAt,receivedAt);
  clock+=3600001;
  fail=true;
  await run.tick();
  const issue=run.display().sources.find(s=>s.name.includes('同花顺')&&s.reason==='access-denied');
  assert.equal(issue.checkedAt,clock);
  assert.equal(issue.retainedAt,receivedAt);
  assert.equal(run.display().lastSuccessAt,receivedAt);
  assert.equal(run.display().metrics.upLimit.knownAt,receivedAt);
  assert.equal(thsCalls,2);
  assert.doesNotMatch(JSON.stringify(run.display()),/upstream detail/);
});
