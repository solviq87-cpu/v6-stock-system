'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {classifyLimitLadder}=require('../src/strategy/research-v2-limit-ladder-engine');
const fixture=()=>{
 const bars=Array.from({length:34},(_,i)=>({date:new Date(Date.UTC(2026,9,1+i)).toISOString().slice(0,10),open:10,high:10,low:10,close:10,volume:10000}));
 const seal=(i,p,open=p,low=open)=>Object.assign(bars[i],{open,high:p,low,close:p});
 seal(27,11,10.2,10);seal(28,12.1);Object.assign(bars[29],{open:12,high:12,low:11,close:11.5});
 for(let i=30;i<=31;i++)Object.assign(bars[i],{open:11,high:11.5,low:10.5,close:11});
 seal(32,12.1,11.2,11);seal(33,13.31,12.2,12.1);
 return {code:'600001',market:'main',bars,tradingDates:bars.map(x=>x.date)};
};
test('stage samples separate historical continuation from open accessibility and leave the latest trigger unresolved',()=>{
 const stock=fixture(),before=structuredClone(stock),r=classifyLimitLadder(stock);
 assert.equal(r.streak,2);assert.equal(r.autoTrade,false);
 const x=r.continuationResearch;
 assert.equal(x.current.height,2);assert.equal(x.current.shape,'opened-below-limit-sealed');
 assert.equal(x.stages[0].observedTransitions,2);assert.equal(x.stages[0].nextCloseSealed,2);
 assert.equal(x.stages[0].nextOpenBelowUpperNotAtLower,1);assert.equal(x.stages[0].nextOpenBelowUpperAndSealed,1);
 assert.equal(x.currentCohort.observedTransitions,1);assert.equal(x.currentCohort.nextCloseSealed,0);
 assert.equal(x.probability,null);assert.equal(x.executionVerified,false);assert.deepEqual(stock,before);
});
test('an explicitly missing session cannot create a transition or a new streak origin',()=>{
 const dates=fixture();dates.bars[33].date='2026-11-05';dates.tradingDates=dates.bars.map(x=>x.date);
 dates.tradingDates.splice(33,0,'2026-11-03','2026-11-04');
 const x=classifyLimitLadder(dates).continuationResearch;
 assert.equal(x.current.height,null);assert.equal(x.currentCohort,null);assert.equal(x.status,'insufficient-evidence');
});
test('partial current bar and non-trading observation cannot be matured into a research signal',()=>{
 const s=fixture(),day=s.bars.at(-1).date;
 const r=classifyLimitLadder(s,{asOf:Date.parse(day+'T14:59:00+08:00')});
 assert.equal(r.continuationResearch.current,null);assert.equal(r.continuationResearch.status,'insufficient-evidence');
 s.bars.at(-1).volume=0;assert.equal(classifyLimitLadder(s).continuationResearch.current,null);
});
test('without supplied calendar report adjacent observations, never exchange-verified or predicted probability',()=>{
 const s=fixture();delete s.tradingDates;const r=classifyLimitLadder(s).continuationResearch;
 assert.equal(r.scope,'adjacent-observed-bars-only');assert.equal(r.exchangeCalendarVerified,false);assert.equal(r.probability,null);
});
test('both existing universe scanners carry the same descriptive research without changing original scores',()=>{
 const s=fixture(),now=Date.parse(s.bars.at(-1).date+'T15:10:00+08:00');s.feed={source:'imported',timestamp:now};
 for(const name of ['universe-scanner','research-v2-universe-scanner']){
  const row=require('../src/strategy/'+name).scanUniverse({stocks:[s],now}).items[0];
  assert.equal(row.quality.usable,true);assert.equal(row.ladder.streak,2);assert.equal(row.ladder.continuationResearch.current.height,2);
 }
});

test('immutable replay pairs retain the close cut-off, issuer, status and adjacent-bar identity',()=>{
 const {prepareLadderReplay}=require('../src/strategy/research-v2-limit-ladder-engine');
 const {bars}=fixture(),stock={symbol:'600001',market:'main',bars};
 const cutoff=Date.parse(bars.at(-1).date+'T15:10:00+08:00');
 const expected=(s,t)=>classifyLimitLadder(structuredClone(s),{asOf:t});
 const before=expected(stock,cutoff-1),after=expected(stock,cutoff);
 assert.notDeepEqual(before.continuationResearch,after.continuationResearch);
 prepareLadderReplay([stock]);
 assert.ok(Object.isFrozen(bars[0]));
 assert.deepEqual(classifyLimitLadder(stock),after);
 for(const t of [cutoff-1,cutoff,NaN,cutoff-86400000,cutoff])
  assert.deepEqual(classifyLimitLadder(stock,{asOf:t}),expected(stock,t));
 const changed=bars.slice();changed[32]={...bars[32],close:11.8};
 for(const sample of [{...stock,isST:true},{...stock,market:'star',symbol:'688001'},
   {...stock,bars:changed},{...stock,feed:{priceBasis:'adjusted'}},stock])
  assert.deepEqual(classifyLimitLadder(sample),expected(sample));
 const mutable=structuredClone(stock);
 mutable.bars[1].corporateAction={};
 prepareLadderReplay([mutable]);
 assert.equal(Object.isFrozen(mutable.bars[0]),false);
});
