'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {projectBreadthDay,validateBreadthDayRecord,accumulateBreadthDays,
 readBreadthDaily,breadthRecoverySequence}=require('../src/core/market-breadth-daily');
const {analyzeMarketBreadth}=require('../src/core/market-breadth');
// Explicit capture shaped like eastmoney-market-snapshot output: dated,
// sourced, universe-sized, and carrying NO limit flags (never inferred).
const capture=(date,pcts,extra={})=>({date,source:'eastmoney-clist-unverified-live',
 universeSize:pcts.length,retrievedAt:date+'T07:05:00.000Z',startedAt:date+'T07:04:00.000Z',
 stocks:pcts.map((pctChange,i)=>({code:String(i+1).padStart(6,'0'),pctChange,amount:100*(i+1)})),
 ...extra});
const flagged=(date,rows)=>({date,source:'flagged-feed',universeSize:rows.length,
 retrievedAt:date+'T07:05:00.000Z',
 stocks:rows.map(([pctChange,limitUp,limitDown],i)=>
  ({code:String(i+1).padStart(6,'0'),pctChange,limitUp,limitDown}))});

test('projects one explicit capture reusing analyzeMarketBreadth counts',()=>{
 const snap=capture('2026-12-09',[2,-1,0,1,-2]);
 const day=projectBreadthDay(snap),raw=analyzeMarketBreadth(snap,{asOf:Date.parse(snap.retrievedAt)});
 assert.equal(day.status,'observed');
 for(const k of ['observed','universeSize','coverage','up','down','flat','breadthScore','advanceDeclineRatio'])
  assert.equal(day[k],raw[k],k);
 assert.equal(day.firstKnownStatus,'known');assert.equal(day.forwardFilled,false);
 assert.equal(day.canTrade,false);assert.equal(validateBreadthDayRecord(day).valid,true);
});

test('missing limit flags are null, never zero; full explicit flags count',()=>{
 const noFlags=projectBreadthDay(capture('2026-12-09',[10,-10,1,-1]));
 assert.equal(noFlags.limitUp,null);assert.equal(noFlags.limitDown,null);
 assert.equal(noFlags.limitUpFlagObserved,0);
 const full=projectBreadthDay(flagged('2026-12-09',[[10,true,false],[-10,false,true],[1,false,false]]));
 assert.equal(full.limitUp,1);assert.equal(full.limitDown,1);
 const partial=projectBreadthDay(flagged('2026-12-09',[[10,true,false],[1,undefined,false],[-1,false,false]]));
 assert.equal(partial.limitUp,null);assert.equal(partial.limitDown,0);
 assert.equal(partial.limitUpFlagObserved,2);
 const both=projectBreadthDay(flagged('2026-12-09',[[10,true,true],[1,false,false]]));
 assert.equal(both.limitUp,null);assert.equal(both.limitDown,null);assert.equal(both.limitFlagConflict,true);
});

test('unusable, future and time-error captures become unknown with null metrics',()=>{
 const low=projectBreadthDay({...capture('2026-12-09',[1,2]),universeSize:100});
 assert.equal(low.status,'unknown');assert.equal(low.up,null);assert.equal(low.breadthScore,null);
 assert.match(low.reason,/覆盖率/);
 const reversed=projectBreadthDay(capture('2026-12-09',[1,-1],
  {startedAt:'2026-12-09T08:00:00.000Z',retrievedAt:'2026-12-09T07:00:00.000Z'}));
 assert.equal(reversed.reason,'capture-clock-reversed');
 const early=projectBreadthDay(capture('2026-12-09',[1,-1],{retrievedAt:'2026-12-08T07:05:00.000Z',startedAt:undefined}));
 assert.equal(early.reason,'capture-known-before-market-date');
 const pit=projectBreadthDay(capture('2026-12-09',[1,-1]),{asOf:'2026-12-09T06:00:00.000Z'});
 assert.equal(pit.reason,'capture-not-known-at-cutoff');
 assert.equal(projectBreadthDay(null).status,'unknown');
 assert.equal(projectBreadthDay({date:'2026-13-01',source:'x',universeSize:1,stocks:[]}).date,null);
});

test('accumulation is idempotent, conflicts to unknown, and round-trips stored records',()=>{
 const a=capture('2026-12-08',[1,2,-1]),b=capture('2026-12-09',[1,-1,-2]);
 const acc=accumulateBreadthDays([b,a,a]);
 assert.deepEqual(acc.days.map(d=>d.date),['2026-12-08','2026-12-09']);
 assert.equal(acc.duplicates,1);assert.equal(acc.observedDays,2);
 const again=accumulateBreadthDays(acc.days);
 assert.deepEqual(again.days,acc.days);
 const conflict=accumulateBreadthDays([a,capture('2026-12-08',[-1,-2,1])]);
 assert.equal(conflict.days[0].status,'conflict');assert.equal(conflict.days[0].up,null);
 assert.deepEqual(conflict.conflicts,['2026-12-08']);
 assert.equal(conflict.days[0].conflictDigests.length,2);
 const tampered={...acc.days[0],up:99};
 const rejected=accumulateBreadthDays([tampered]);
 assert.equal(rejected.days.length,0);assert.equal(rejected.rejected[0].reason,'record-digest-mismatch');
});

test('reader marks missing expected days unknown without forward fill',()=>{
 const acc=accumulateBreadthDays([capture('2026-12-08',[1,2,-1]),capture('2026-12-10',[1,-1,-2])]);
 const read=readBreadthDaily(acc,{expectedDates:['2026-12-08','2026-12-09','2026-12-10']});
 assert.deepEqual(read.days.map(d=>d.status),['observed','unknown','observed']);
 assert.equal(read.days[1].reason,'missing-day');
 assert.equal(read.days[1].breadthScore,null);assert.equal(read.days[1].forwardFilled,false);
 assert.equal(read.observedDays,2);assert.equal(read.unknownDays,1);
 assert.equal(read.limitStructureDays,0);
 const storedOnly=readBreadthDaily(acc);
 assert.deepEqual(storedOnly.days.map(d=>d.date),['2026-12-08','2026-12-10']);
 assert.equal(storedOnly.expectedDatesProvided,false);
 assert.throws(()=>readBreadthDaily(acc,{expectedDates:['2026-02-30']}),/expectedDates/);
});

test('recovery sequence breaks runs at unknown days and never interpolates',()=>{
 const acc=accumulateBreadthDays([
  capture('2026-12-07',[-1,-2,1]),capture('2026-12-08',[1,2,-1]),capture('2026-12-10',[1,2,3])]);
 const read=readBreadthDaily(acc,
  {expectedDates:['2026-12-07','2026-12-08','2026-12-09','2026-12-10']});
 const seq=breadthRecoverySequence(read);
 assert.equal(seq.status,'descriptive-sequence');
 assert.deepEqual(seq.runs.map(r=>[r.from,r.to,r.length]),
  [['2026-12-07','2026-12-08',2],['2026-12-10','2026-12-10',1]]);
 assert.equal(seq.runs[0].breadthDelta,33.34);assert.equal(seq.runs[1].breadthDelta,null);
 assert.equal(seq.interpolated,false);assert.equal(seq.canTrade,false);
 const empty=breadthRecoverySequence(readBreadthDaily(accumulateBreadthDays([]),
  {expectedDates:['2026-12-09']}));
 assert.equal(empty.status,'insufficient-observed-days');assert.equal(empty.unknownDays,1);
});

test('bounds and programmer errors are explicit',()=>{
 assert.throws(()=>accumulateBreadthDays('nope'),/inputs/);
 assert.throws(()=>accumulateBreadthDays(new Array(1001).fill(null)),/inputs/);
 assert.throws(()=>projectBreadthDay(capture('2026-12-09',[1]),{asOf:'junk'}),/asOf/);
 assert.throws(()=>projectBreadthDay(capture('2026-12-09',[1]),{minCoverage:2}),/minCoverage/);
 const noClock=projectBreadthDay({...capture('2026-12-09',[1,-1]),retrievedAt:undefined,startedAt:undefined});
 assert.equal(noClock.status,'observed');assert.equal(noClock.firstKnownStatus,'unknown');
 assert.equal(noClock.knownAt,null);
});

test('original research entry consumes the accumulation without extra fetch or ranking change',async()=>{
 const {researchLiveMarket}=require('../src/core/live-market-research');
 const {createBreadthDailyTracker}=require('../src/core/market-breadth-daily');
 const tracker=createBreadthDailyTracker();let calls=0;
 const run=(date,pcts)=>researchLiveMarket({now:Date.parse(date+'T07:06:00.000Z'),
  breadthDailyTracker:tracker,breadthExpectedDates:['2026-12-08','2026-12-09','2026-12-10'],
  fetchSnapshot:async()=>{calls++;return capture(date,pcts);}});
 const first=await run('2026-12-08',[-1,-2,1]);
 assert.equal(first.breadthDaily.day.status,'observed');
 assert.equal(first.breadthDaily.day.limitUp,null);
 assert.equal(first.rankingModified,false);assert.equal(first.breadthDaily.promotionEligible,false);
 const second=await run('2026-12-10',[1,2,3]);
 assert.equal(calls,2);
 assert.equal(second.breadthDaily.observedDays,2);
 assert.equal(second.breadthDaily.unknownDays,1);
 assert.deepEqual(second.breadthDaily.recoverySequence.runs.map(r=>r.length),[1,1]);
 // Re-observing the identical capture is idempotent, not a second day.
 const repeat=await run('2026-12-10',[1,2,3]);
 assert.equal(repeat.breadthDaily.observedDays,2);
 assert.equal(tracker.exportRecords().length,2);
});

test('throwing tracker degrades to unknown, original entry still returns',async()=>{
 const {researchLiveMarket}=require('../src/core/live-market-research');
 const boom={observe(){throw Error('tracker exploded');},
  noteGap(){throw Error('gap exploded');},read(){throw Error('read exploded');}};
 const out=await researchLiveMarket({now:Date.parse('2026-12-08T07:06:00.000Z'),
  breadthDailyTracker:boom,fetchSnapshot:async()=>capture('2026-12-08',[-1,-2,1])});
 assert.equal(out.breadthDaily.status,'unknown');
 assert.match(out.breadthDaily.reason,/^breadth-daily-tracker-error:/);
 assert.equal(out.breadthDaily.promotionEligible,false);
 assert.equal(out.rankingModified,false);
 assert.ok(out.breadth); // original entry result intact
});
test('caller minCoverage below 0.8 cannot admit a low-coverage day',async()=>{
 const {researchLiveMarket}=require('../src/core/live-market-research');
 const {createBreadthDailyTracker}=require('../src/core/market-breadth-daily');
 const tracker=createBreadthDailyTracker();
 // 3 observed of universe 10 = 30% coverage; minCoverage 0.1 must not admit.
 const snap={...capture('2026-12-08',[1,-1,2]),universeSize:10};
 const out=await researchLiveMarket({now:Date.parse('2026-12-08T07:06:00.000Z'),
  minCoverage:0.1,breadthDailyTracker:tracker,fetchSnapshot:async()=>snap});
 assert.equal(out.breadthDaily.day.status,'unknown');
 assert.equal(out.breadthDaily.observedDays,0);
});
test('invalid expectedDates throws before storing; record bound is total',()=>{
 const {createBreadthDailyTracker}=require('../src/core/market-breadth-daily');
 const tracker=createBreadthDailyTracker();
 assert.throws(()=>tracker.observe(capture('2026-12-08',[1,-1]),
  {expectedDates:['not-a-date']}),/expectedDates/);
 assert.equal(tracker.exportRecords().length,0);
 const ok=tracker.observe(capture('2026-12-08',[1,-1]),{});
 assert.equal(ok.day.status,'observed');
 assert.equal(tracker.exportRecords().length,1);
});
