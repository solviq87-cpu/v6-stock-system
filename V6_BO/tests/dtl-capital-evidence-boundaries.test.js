'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {projectCapitalRecoveryOrder:project,projectRecoveryResearchCandidate:candidate}=require('../src/core/observed-market-regime');
const tradeDates=['2026-12-01','2026-12-02','2026-12-03','2026-12-04'];
const rows=tradeDates.slice(1).map((tradeDate,i)=>({tradeDate,netFlow:[-5,8,4][i]}));
const input={tradeDates,troughDate:tradeDates[0],capital:{scope:'all-a-share',rows},qs:{cumulativeRecoveryThreshold:5},asOf:Date.parse('2026-12-04T16:00:00+08:00')};
const declaration={hypothesis:'h',target:'t',refutation:'r',budget:{maxTrials:1}};
test('30.c duplicate cash-flow originals cannot choose a recovery date by input order',()=>{
 for(const rs of [[...rows,{...rows[1],netFlow:-80}],[{...rows[1],netFlow:-80},...rows]]){
  const r=project({...input,capital:{scope:'all-a-share',rows:rs}});
  assert.equal(r.recoveryDate,null);assert.equal(r.recoveryVerdict,'unknown');
  assert.deepEqual(r.duplicateDays,['2026-12-03']);
  assert.equal(candidate({recovery:r,declaration}).candidate,null);
 }
});
test('30.c calendar preserves invalid and unordered scope as invalid, never filters or reorders',()=>{
 for(const cal of [[tradeDates[0],tradeDates[2],tradeDates[1],tradeDates[3]],[...tradeDates,'2026-02-30']])
  assert.equal(project({...input,tradeDates:cal}).status,'invalid');
});
test('30.c future originals without a receipt clock do not establish recovery',()=>{
 const r=project({...input,asOf:Date.parse('2026-12-01T16:00:00+08:00')});
 assert.equal(r.recoveryDate,null);assert.equal(r.recoveryVerdict,'unknown');
 assert.equal(r.futureKnownExcluded,3);assert.equal(r.cumulativeNetFlow,null);
});
test('30.c an early receipt clock cannot certify a later daily cash flow',()=>{
 const r=project({...input,capital:{scope:'all-a-share',rows:rows.map(r=>({...r,firstKnownAt:Date.parse('2026-11-30T16:00:00+08:00')}))}});
 assert.equal(r.recoveryDate,null);assert.equal(r.recoveryVerdict,'unknown');
});
test('30.c invalid duplicate evidence cannot be filtered into a completed recovery',()=>{
 const r=project({...input,capital:{scope:'all-a-share',rows:[...rows,{...rows[0],netFlow:NaN}]}});
 assert.equal(r.recoveryDate,null);assert.equal(r.recoveryVerdict,'unknown');
 assert.equal(r.invalidRows,1);
});
test('30.c clean past cash flow retains the original finite descriptive result',()=>{
 const r=project(input);assert.equal(r.recoveryDate,'2026-12-04');assert.equal(r.cumulativeNetFlow,7);
 assert.equal(r.canTrade,false);assert.equal(r.acceptanceRegistered,false);
});

test('30.c an extra original outside the declared calendar blocks a recovered verdict',()=>{
 const r=project({...input,capital:{scope:'all-a-share',rows:[...rows,{tradeDate:'2026-12-05',netFlow:90}]}});
 assert.equal(r.outOfCalendarRows,1);assert.equal(r.recoveryDate,null);
 assert.equal(r.recoveryVerdict,'unknown');
 assert.equal(candidate({recovery:r,declaration}).candidate,null);
});
