'use strict';
// DTL 14.b/53.e/09.j/09.p long-window truncation: read window must be
// cohort(20) + maxHorizon(20) = 40 sessions so T+20 can mature.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const H=require('../src/core/pick-review-horizons');
const S=require('../src/core/research-workspace-store');
const weekdays=(start,n)=>{const out=[];let d=new Date(start+'T00:00:00Z');
 while(out.length<n){if(![0,6].includes(d.getUTCDay()))out.push(d.toISOString().slice(0,10));d=new Date(d.getTime()+86400000);}return out;};

test('read window is cohort plus max horizon and horizons are unchanged',()=>{
 assert.deepEqual([...H.horizons],[1,3,5,10,20]);
 assert.equal(H.cohortSessions,20);assert.equal(H.maxHorizonSessions,20);assert.equal(H.readWindowSessions,40);
});

test('40-session window lets 20 cohorts mature at T+20 instead of truncating all',()=>{
 const dates=weekdays('2026-08-03',80),through=dates[59];
 const expected=H.reviewExpectedDays(dates,through);
 assert.equal(expected.length,40);assert.equal(expected.at(-1),through);assert.equal(expected[0],dates[20]);
 // A cohort matures at T+20 when its 20th following session is <= through.
 const mature=expected.filter(day=>dates[dates.indexOf(day)+20]<=through);
 assert.equal(mature.length,20);
 // The old 20-session read window matured zero T+20 cohorts.
 const old=dates.filter(d=>d<=through).slice(-20);
 assert.equal(old.filter(day=>dates[dates.indexOf(day)+20]<=through).length,0);
 const disclosure=H.reviewReadWindowDisclosure(expected);
 assert.equal(disclosure.previousReadWindowSessions,20);assert.equal(disclosure.calendarShortfallSessions,0);
 assert.match(disclosure.comparability,/not-comparable/);
});

test('duplicate, out-of-order, invalid and future calendar rows never inflate the denominator',()=>{
 const dates=weekdays('2026-08-03',50),through=dates[44];
 const messy=[...dates].reverse().concat([dates[10],dates[10],'2026-02-30','not-a-date',null,42]);
 const expected=H.reviewExpectedDays(messy,through);
 assert.equal(expected.length,40);assert.equal(new Set(expected).size,40);
 assert.deepEqual(expected,[...expected].sort());assert.ok(expected.every(d=>d<=through));
 assert.deepEqual(H.reviewExpectedDays(dates,'2026-02-30'),[]);
 assert.deepEqual(H.reviewExpectedDays(null,through),[]);
});

test('short calendar yields a disclosed short window, never fabricated sessions',()=>{
 const dates=weekdays('2026-10-01',25),expected=H.reviewExpectedDays(dates,dates.at(-1));
 assert.equal(expected.length,25);
 assert.equal(H.reviewReadWindowDisclosure(expected).calendarShortfallSessions,15);
});

test('integration: research read discloses the 40-session basis and scaled row budget',t=>{
 const {seedPickLinkage}=require('./helpers/pick-linkage-fixture');
 const {readPickReviewResearch}=require('../src/core/daily-pick-review');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-long-window-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const f=seedPickLinkage(dir),r=readPickReviewResearch(f.cfg);
 assert.equal(r.reviewReadWindow.basis,'cohort-plus-max-horizon-v1');
 assert.equal(r.reviewReadWindow.readWindowSessions,40);
 assert.equal(r.strategyEvaluation.readWindow.readWindowSessions,40);
 assert.equal(r.producerStrategyEvaluation.readWindow.readWindowSessions,40);
 assert.equal(r.strategyEvaluation.rowBudget,2400);
 assert.equal(r.strategyEvaluation.summary.expectedDays,r.reviewReadWindow.expectedDays);
 assert.equal(r.strategyEvaluation.period.through,r.day);
 assert.deepEqual([...new Set(r.strategyEvaluation.groups.map(g=>g.horizon))].sort((a,b)=>a-b),[1,3,5,10,20]);
 // Repeated identical read is idempotent (same fingerprint, no journal writes).
 const again=readPickReviewResearch(f.cfg);
 assert.equal(again.strategyEvaluation.evidenceFingerprint,r.strategyEvaluation.evidenceFingerprint);
});

test('day series survives more than 20 selected days up to the read window',async()=>{
 const {frozenPickStrategyEvaluation}=require('../src/core/strategy-health-monitor');
 const dates=weekdays('2026-08-03',60),days=dates.slice(0,25);
 const close=d=>Date.parse(d+'T15:10:00+08:00');
 const reviews=days.map((day,i)=>({day,status:'selected',rows:[{role:'selected',code:'600000',
  freezeHash:S.digest(['freeze',i]),decisionId:S.digest(['decision',i]),ruleFingerprint:'b'.repeat(64),
  rule:'original',source:'tencent',priceBasis:'unadjusted',price:10,at:Date.parse(day+'T10:10:00+08:00'),
  strategies:[{id:'volume'}],
  windows:[{days:1,target:dates[i+1],status:'observed',changePct:10,source:'tencent',
   receivedAt:close(dates[i+1])+1000,archiveHash:'c'.repeat(64),observationHash:'d'.repeat(64),
   ohlc:{open:10,high:11,low:10,close:11}}]}]}));
 const asOf=close(dates[30]);
 const e=frozenPickStrategyEvaluation(reviews,{asOf,expectedDays:days});
 const g=e.groups.find(x=>x.horizon===1);
 assert.equal(g.selectedDays,25);assert.equal(g.observed,25);
 assert.equal(g.daySeries.length,25);
 const {readDaySeries}=await import('../public/nova/review-day-series.mjs');
 const chart=readDaySeries(g,e);
 assert.ok(chart);assert.equal(chart.rows.length,25);
});
